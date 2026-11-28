<?php

declare(strict_types=1);

namespace App\Core;

use Firebase\JWT\JWT;
use Firebase\JWT\Key;
use Firebase\JWT\ExpiredException;
use Firebase\JWT\SignatureInvalidException;

/**
 * JWT-based authentication & RFC 8693 Impersonation helper.
 *
 * Supports:
 *   - Standard access tokens (jti + token_version + UUID-first tenant-scoped DB verification)
 *   - Short-lived SuperAdmin impersonation tokens with cryptographically signed `act` claim
 *   - Server-side token revocation via dbo.revoked_tokens (for logout & impersonation exit)
 */
class Auth
{
    private static ?array $currentUser = null;
    private static ?array $currentPayload = null;

    /**
     * Generate a standard access JWT token for a user.
     */
    public static function generateToken(array $user, ?int $ttlSeconds = null): array
    {
        $now       = time();
        $expiresIn = $ttlSeconds ?? ((int) env('JWT_EXPIRE_HOURS', 24) * 3600);
        $expiresAt = $now + $expiresIn;
        $jti       = generate_uuid();

        $payload = [
            'iss'        => env('JWT_ISSUER', 'RestaurantMS'),
            'iat'        => $now,
            'exp'        => $expiresAt,
            'jti'        => $jti,
            'sub'        => (string) ($user['id'] ?? $user['name'] ?? ''),
            'tv'         => (int) ($user['token_version'] ?? 1),
            'token_type' => 'access',
            'user'       => [
                'id'            => $user['id'] ?? strtolower((string) ($user['name'] ?? '')),
                'name'          => $user['name'] ?? '',
                'role'          => $user['role'] ?? '',
                'is_super_user' => (bool) ($user['is_super_user'] ?? false),
                'tenant_id'     => $user['tenant_id'] ?? null,
                'tenant_slug'   => $user['tenant_slug'] ?? null,
                'tenant_name'   => $user['tenant_name'] ?? null,
            ],
        ];

        $token = JWT::encode(
            $payload,
            self::getSecret(),
            env('JWT_ALGORITHM', 'HS256')
        );

        return [
            'token'      => $token,
            'jti'        => $jti,
            'expires_at' => date('c', $expiresAt),
            'expires_in' => $expiresIn,
        ];
    }

    /**
     * Generate a short-lived RFC 8693 Impersonation JWT token carrying a signed `act` (Actor) claim.
     */
    public static function generateImpersonationToken(
        array $targetUser,
        array $actorSuperAdmin,
        ?string $parentJti = null,
        ?int $ttlSeconds = null
    ): array {
        $now       = time();
        $defaultMinutes = max(5, (int) env('JWT_IMPERSONATE_MINUTES', 60));
        $expiresIn = $ttlSeconds ?? ($defaultMinutes * 60);
        $expiresAt = $now + $expiresIn;
        $jti       = generate_uuid();
        $startedAt = date('c', $now);

        $payload = [
            'iss'        => env('JWT_ISSUER', 'RestaurantMS'),
            'iat'        => $now,
            'exp'        => $expiresAt,
            'jti'        => $jti,
            'sub'        => (string) ($targetUser['id'] ?? $actorSuperAdmin['id'] ?? ''),
            'tv'         => (int) ($targetUser['token_version'] ?? 1),
            'token_type' => 'impersonation',
            'user'       => [
                'id'                       => $targetUser['id'] ?? $actorSuperAdmin['id'],
                'name'                     => $targetUser['name'] ?? 'SuperAdmin Support',
                'role'                     => $targetUser['role'] ?? 'Admin',
                'is_super_user'            => true,
                'tenant_id'                => $targetUser['tenant_id'] ?? null,
                'tenant_slug'              => $targetUser['tenant_slug'] ?? null,
                'tenant_name'              => $targetUser['tenant_name'] ?? null,
                'tenant_status'            => $targetUser['tenant_status'] ?? 'active',
                'is_virtual_impersonation' => (bool) ($targetUser['is_virtual_impersonation'] ?? false),
            ],
            'act'        => [
                'sub'        => (string) ($actorSuperAdmin['id'] ?? ''),
                'name'       => (string) ($actorSuperAdmin['name'] ?? ''),
                'role'       => 'SuperAdmin',
                'tv'         => (int) ($actorSuperAdmin['token_version'] ?? 1),
                'parent_jti' => $parentJti,
                'started_at' => $startedAt,
            ],
        ];

        $token = JWT::encode(
            $payload,
            self::getSecret(),
            env('JWT_ALGORITHM', 'HS256')
        );

        return [
            'token'      => $token,
            'jti'        => $jti,
            'started_at' => $startedAt,
            'expires_at' => date('c', $expiresAt),
            'expires_in' => $expiresIn,
        ];
    }

    /**
     * Generate a short-lived HMAC-SHA256 customer session token scoped strictly to one dining session + table.
     * Prevents IDOR, cross-table bill snooping, fake order injection, and fake payment submissions.
     */
    public static function generateCustomerSessionToken(array $session): string
    {
        $now = time();
        $ttl = 12 * 3600; // 12 hours
        $payload = [
            'iss'        => env('JWT_ISSUER', 'RestaurantMS'),
            'iat'        => $now,
            'exp'        => $now + $ttl,
            'token_type' => 'customer_session',
            'sid'        => (string) ($session['id'] ?? ''),
            'tid'        => (string) ($session['table_id'] ?? ''),
            'tenant_id'  => $session['tenant_id'] ?? null,
        ];

        return JWT::encode($payload, self::getSecret(), env('JWT_ALGORITHM', 'HS256'));
    }

    /**
     * Verify a customer session token from X-Session-Token header (or explicit token).
     */
    public static function verifyCustomerSessionToken(?string $explicitToken = null): ?array
    {
        $token = $explicitToken ?? Request::headers('x-session-token');
        if (!$token || !is_string($token)) {
            return null;
        }

        $payload = self::verifyToken(trim($token));
        if (!$payload || ($payload['token_type'] ?? '') !== 'customer_session') {
            return null;
        }

        if (!is_valid_uuid((string) ($payload['sid'] ?? ''))) {
            return null;
        }

        return $payload;
    }

    /**
     * Authorize access to a specific dining session (either matching X-Session-Token OR valid Staff JWT in same tenant).
     */
    public static function authorizeSessionAccess(string $sessionId): bool
    {
        if (!is_valid_uuid($sessionId)) {
            return false;
        }

        // 1. Check customer X-Session-Token FIRST (so diners — or staff testing QR in same browser — always work)
        $cust = self::verifyCustomerSessionToken();
        if ($cust && strtolower((string) $cust['sid']) === strtolower($sessionId)) {
            return true;
        }

        // 2. Otherwise check authenticated staff (must belong to same tenant as the session)
        $staff = self::attempt();
        if ($staff !== null) {
            if (($staff['role'] ?? '') === 'SuperAdmin' && !self::isImpersonating()) {
                return true;
            }
            $staffTid = $staff['tenant_id'] ?? null;
            if (!$staffTid) {
                return true;
            }
            try {
                $sessTid = Database::getInstance()->fetchColumn(
                    "SELECT tenant_id FROM dbo.dining_sessions WHERE id = :sid",
                    ['sid' => $sessionId]
                );
                if (!$sessTid) {
                    return true; // Let controller return clean 404
                }
                return strtolower((string) $sessTid) === strtolower((string) $staffTid);
            } catch (\Throwable) {
                return false;
            }
        }

        return false;
    }

    /**
     * Authorize access to a table's consolidated bill (either customer seated at that exact table OR Staff JWT in same tenant).
     */
    public static function authorizeTableBillAccess(string $tableId): bool
    {
        if (!is_valid_uuid($tableId)) {
            return false;
        }

        // 1. Check customer X-Session-Token FIRST
        $cust = self::verifyCustomerSessionToken();
        if ($cust && strtolower((string) ($cust['tid'] ?? '')) === strtolower($tableId)) {
            return true;
        }

        // 2. Otherwise check authenticated staff in the same tenant
        $staff = self::attempt();
        if ($staff !== null) {
            if (($staff['role'] ?? '') === 'SuperAdmin' && !self::isImpersonating()) {
                return true;
            }
            $staffTid = $staff['tenant_id'] ?? null;
            if (!$staffTid) {
                return true;
            }
            try {
                $tblTid = Database::getInstance()->fetchColumn(
                    "SELECT tenant_id FROM dbo.tables WHERE id = :tid",
                    ['tid' => $tableId]
                );
                if (!$tblTid) {
                    return true; // Let controller return clean 404
                }
                return strtolower((string) $tblTid) === strtolower((string) $staffTid);
            } catch (\Throwable) {
                return false;
            }
        }

        return false;
    }

    /**
     * Decode and verify a JWT token.
     */
    public static function verifyToken(string $token): ?array
    {
        try {
            JWT::$leeway = 300; // 5-minute clock-skew tolerance to prevent sudden token expiration
            $decoded = JWT::decode(
                $token,
                new Key(self::getSecret(), env('JWT_ALGORITHM', 'HS256'))
            );
            return json_decode(json_encode($decoded), true);
        } catch (ExpiredException) {
            Logger::info('Auth token expired');
            return null;
        } catch (SignatureInvalidException) {
            Logger::warning('Invalid JWT signature');
            return null;
        } catch (\Throwable $e) {
            Logger::warning('JWT decode error: ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Revoke a token JTI server-side in dbo.revoked_tokens.
     */
    public static function revokeToken(
        ?string $jti,
        ?string $userId = null,
        ?int $exp = null,
        string $reason = 'logout'
    ): void {
        if (!$jti || !is_valid_uuid($jti)) {
            return;
        }

        try {
            $db = Database::getInstance();
            $expiresAt = gmdate('Y-m-d H:i:s', $exp && $exp > time() ? $exp : (time() + 86400));
            $safeUserId = ($userId && is_valid_uuid($userId)) ? $userId : null;

            $db->execute(
                "IF NOT EXISTS (SELECT 1 FROM dbo.revoked_tokens WHERE jti = :jti_chk)
                 INSERT INTO dbo.revoked_tokens (jti, user_id, reason, expires_at)
                 VALUES (:jti, :uid, :reason, :exp)",
                [
                    'jti_chk' => $jti,
                    'jti'     => $jti,
                    'uid'     => $safeUserId,
                    'reason'  => substr($reason, 0, 50),
                    'exp'     => $expiresAt,
                ]
            );

            // Opportunistic cleanup of already-expired revocations
            $db->execute("DELETE FROM dbo.revoked_tokens WHERE expires_at < SYSUTCDATETIME()");
        } catch (\Throwable $e) {
            Logger::warning('Token revocation failed: ' . $e->getMessage());
        }
    }

    /**
     * Check if a token JTI has been revoked server-side.
     */
    public static function isTokenRevoked(?string $jti): bool
    {
        if (!$jti || !is_valid_uuid($jti)) {
            return false;
        }

        try {
            $found = Database::getInstance()->fetchColumn(
                "SELECT 1 FROM dbo.revoked_tokens WHERE jti = :jti",
                ['jti' => $jti]
            );
            return (bool) $found;
        } catch (\Throwable $e) {
            // Do not crash if table hasn't been migrated yet
            Logger::warning('Revocation check skipped: ' . $e->getMessage());
            return false;
        }
    }

    /**
     * Attempt to authenticate the current request (or an explicit token for testing).
     */
    public static function attempt(?string $explicitToken = null): ?array
    {
        if ($explicitToken === null && self::$currentUser !== null) {
            return self::$currentUser;
        }

        $token = $explicitToken ?? Request::bearerToken();
        if (!$token) {
            return null;
        }

        $payload = self::verifyToken($token);
        if (!$payload || !isset($payload['user']) || !is_array($payload['user'])) {
            return null;
        }

        // 1. Check server-side JTI revocation
        $jti = isset($payload['jti']) ? (string) $payload['jti'] : null;
        if ($jti && self::isTokenRevoked($jti)) {
            Logger::info('Rejected revoked JWT', ['jti' => $jti]);
            return null;
        }

        $tokenType = (string) ($payload['token_type'] ?? 'access');
        $hasActor  = !empty($payload['act']) && is_array($payload['act']);

        // 2. Branch A: SuperAdmin Impersonation Token (RFC 8693 `act` claim)
        if ($tokenType === 'impersonation' || $hasActor) {
            return self::authenticateImpersonation($payload);
        }

        // 3. Branch B: Standard Access Token
        return self::authenticateStandard($payload);
    }

    /**
     * Validate an RFC 8693 impersonation token against DB.
     */
    private static function authenticateImpersonation(array $payload): ?array
    {
        $tokenUser = (array) $payload['user'];
        $act       = (array) ($payload['act'] ?? []);

        $actorId   = (string) ($act['sub'] ?? '');
        $actorRole = (string) ($act['role'] ?? '');
        $parentJti = isset($act['parent_jti']) && $act['parent_jti'] !== '' ? (string) $act['parent_jti'] : null;
        $tenantId  = isset($tokenUser['tenant_id']) ? (string) $tokenUser['tenant_id'] : '';

        if ($actorRole !== 'SuperAdmin' || !is_valid_uuid($actorId) || !is_valid_uuid($tenantId)) {
            Logger::warning('Invalid impersonation JWT claims');
            return null;
        }

        // If the parent SuperAdmin session was logged out/revoked, invalidate child impersonations too
        if ($parentJti && self::isTokenRevoked($parentJti)) {
            Logger::info('Rejected impersonation token: parent SuperAdmin session revoked', [
                'parent_jti' => $parentJti,
            ]);
            return null;
        }

        try {
            $db = Database::getInstance();

            // Verify acting SuperAdmin is still active and token_version matches
            $actor = $db->fetchOne(
                "SELECT id, username, role, is_active, token_version
                 FROM dbo.users
                 WHERE id = :id AND role = 'SuperAdmin' AND is_active = 1",
                ['id' => $actorId]
            );

            if (!$actor) {
                Logger::warning('Impersonation denied: acting SuperAdmin inactive or deleted', ['actor_id' => $actorId]);
                return null;
            }

            if (isset($act['tv']) && (int) ($actor['token_version'] ?? 1) !== (int) $act['tv']) {
                Logger::warning('Impersonation denied: acting SuperAdmin token_version rotated', ['actor_id' => $actorId]);
                return null;
            }

            // Verify target tenant exists (SuperAdmin CAN inspect suspended/expired tenants)
            $tenant = $db->fetchOne(
                "SELECT id, name, slug, status, is_active
                 FROM dbo.tenants
                 WHERE id = :tid",
                ['tid' => $tenantId]
            );

            if (!$tenant) {
                Logger::warning('Impersonation denied: target tenant not found', ['tenant_id' => $tenantId]);
                return null;
            }

            $isVirtual    = (bool) ($tokenUser['is_virtual_impersonation'] ?? false);
            $effectiveId  = (string) ($tokenUser['id'] ?? $actor['id']);
            $effectiveName = (string) ($tokenUser['name'] ?? 'SuperAdmin Support');
            $effectiveRole = (string) ($tokenUser['role'] ?? 'Admin');

            if (!$isVirtual && is_valid_uuid($effectiveId)) {
                $targetRow = $db->fetchOne(
                    "SELECT id, username, role, busy_waiter_name
                     FROM dbo.users
                     WHERE id = :uid AND tenant_id = :tid",
                    ['uid' => $effectiveId, 'tid' => $tenantId]
                );

                if ($targetRow) {
                    $effectiveId   = $targetRow['id'];
                    $effectiveName = $targetRow['username'];
                    $effectiveRole = $targetRow['role'];
                } else {
                    // Target user was deleted mid-impersonation; fall back cleanly to virtual support identity
                    $isVirtual     = true;
                    $effectiveId   = $actor['id'];
                    $effectiveName = 'SuperAdmin Support';
                    $effectiveRole = 'Admin';
                }
            }

            self::$currentPayload = $payload;
            self::$currentUser = [
                'id'                       => $effectiveId,
                'name'                     => $effectiveName,
                'role'                     => $effectiveRole,
                'is_active'                => true,
                'is_super_user'            => true,
                'is_role_assigned'         => true,
                'busy_waiter_name'         => null,
                'tenant_id'                => $tenant['id'],
                'tenant_slug'              => $tenant['slug'],
                'tenant_name'              => $tenant['name'],
                'tenant_status'            => $tenant['status'],
                'is_virtual_impersonation' => $isVirtual,
                'impersonation'            => [
                    'active'        => true,
                    'actor_id'      => $actor['id'],
                    'actor_name'    => $actor['username'],
                    'actor_role'    => 'SuperAdmin',
                    'started_at'    => $act['started_at'] ?? null,
                    'expires_at'    => date('c', (int) ($payload['exp'] ?? time())),
                    'tenant_status' => $tenant['status'],
                    'jti'           => $payload['jti'] ?? null,
                    'parent_jti'    => $parentJti,
                ],
            ];

            return self::$currentUser;
        } catch (\Throwable $e) {
            Logger::error('Impersonation verification DB error: ' . $e->getMessage());
            return null;
        }
    }

    /**
     * Validate a standard access token against DB using UUID-first + tenant-scoped lookup.
     */
    private static function authenticateStandard(array $payload): ?array
    {
        $tokenUser = (array) $payload['user'];
        $username  = (string) ($tokenUser['name'] ?? '');
        $tokenId   = isset($tokenUser['id']) ? (string) $tokenUser['id'] : '';
        $tokenTid  = isset($tokenUser['tenant_id']) && $tokenUser['tenant_id'] !== '' ? (string) $tokenUser['tenant_id'] : null;

        if ($username === '' && !is_valid_uuid($tokenId)) {
            Logger::warning('JWT has no valid user identifier');
            return null;
        }

        try {
            $db = Database::getInstance();
            $freshUser = null;

            // 1. Primary lookup: by exact UUID (eliminates cross-tenant username collisions!)
            if (is_valid_uuid($tokenId)) {
                $freshUser = $db->fetchOne(
                    "SELECT u.id, u.username, u.role, u.is_active, u.busy_waiter_name, u.tenant_id,
                            u.token_version,
                            t.name AS tenant_name, t.slug AS tenant_slug, t.status AS tenant_status
                     FROM dbo.users u
                     LEFT JOIN dbo.tenants t ON u.tenant_id = t.id
                     WHERE u.id = :id
                       AND u.is_active = 1",
                    ['id' => $tokenId]
                );
            }

            // 2. Fallback lookup for legacy Busy users without UUID: strictly tenant-scoped!
            if (!$freshUser && $username !== '') {
                if ($tokenTid && is_valid_uuid($tokenTid)) {
                    $freshUser = $db->fetchOne(
                        "SELECT u.id, u.username, u.role, u.is_active, u.busy_waiter_name, u.tenant_id,
                                u.token_version,
                                t.name AS tenant_name, t.slug AS tenant_slug, t.status AS tenant_status
                         FROM dbo.users u
                         LEFT JOIN dbo.tenants t ON u.tenant_id = t.id
                         WHERE LOWER(u.username) = LOWER(:username)
                           AND u.tenant_id = :tid
                           AND u.is_active = 1",
                        ['username' => $username, 'tid' => $tokenTid]
                    );
                } else {
                    $freshUser = $db->fetchOne(
                        "SELECT u.id, u.username, u.role, u.is_active, u.busy_waiter_name, u.tenant_id,
                                u.token_version,
                                t.name AS tenant_name, t.slug AS tenant_slug, t.status AS tenant_status
                         FROM dbo.users u
                         LEFT JOIN dbo.tenants t ON u.tenant_id = t.id
                         WHERE LOWER(u.username) = LOWER(:username)
                           AND u.tenant_id IS NULL
                           AND u.is_active = 1",
                        ['username' => $username]
                    );
                }
            }

            if ($freshUser) {
                // Enforce token_version match when present in token
                if (isset($payload['tv']) && (int) ($freshUser['token_version'] ?? 1) !== (int) $payload['tv']) {
                    Logger::info('Rejected token due to token_version mismatch', ['user_id' => $freshUser['id']]);
                    return null;
                }

                // Enforce tenant status for non-SuperAdmin users
                if ($freshUser['role'] !== 'SuperAdmin' && !empty($freshUser['tenant_id'])) {
                    $tStatus = strtolower((string) ($freshUser['tenant_status'] ?? 'active'));
                    if ($tStatus === 'suspended' || $tStatus === 'expired') {
                        Logger::warning("Access denied: Tenant '{$freshUser['tenant_slug']}' is {$tStatus}");
                        return null;
                    }
                }

                self::$currentPayload = $payload;
                self::$currentUser = [
                    'id'               => $freshUser['id'],
                    'name'             => $freshUser['username'],
                    'role'             => $freshUser['role'],
                    'is_active'        => (bool) $freshUser['is_active'],
                    'is_super_user'    => (bool) ($tokenUser['is_super_user'] ?? false),
                    'is_role_assigned' => true,
                    'busy_waiter_name' => $freshUser['busy_waiter_name'] ?? null,
                    'tenant_id'        => $freshUser['tenant_id'] ?? null,
                    'tenant_slug'      => $freshUser['tenant_slug'] ?? null,
                    'tenant_name'      => $freshUser['tenant_name'] ?? null,
                    'tenant_status'    => $freshUser['tenant_status'] ?? null,
                    'token_version'    => (int) ($freshUser['token_version'] ?? 1),
                    'impersonation'    => null,
                ];
            } else {
                // Busy SuperUser fallback (no local DB record)
                $isSuperUser = (bool) ($tokenUser['is_super_user'] ?? false);
                $role        = (string) ($tokenUser['role'] ?? '');

                if ($isSuperUser && $role === 'Admin') {
                    self::$currentPayload = $payload;
                    self::$currentUser = [
                        'id'               => $tokenUser['id'] ?? strtolower($username),
                        'name'             => $username,
                        'role'             => 'Admin',
                        'is_active'        => true,
                        'is_super_user'    => true,
                        'is_role_assigned' => true,
                        'busy_waiter_name' => null,
                        'tenant_id'        => $tokenUser['tenant_id'] ?? null,
                        'tenant_slug'      => $tokenUser['tenant_slug'] ?? null,
                        'tenant_name'      => $tokenUser['tenant_name'] ?? null,
                        'token_version'    => (int) ($payload['tv'] ?? 1),
                        'impersonation'    => null,
                    ];
                } else {
                    Logger::warning('Token valid but user not found/inactive', [
                        'username' => $username,
                        'id'       => $tokenId,
                    ]);
                    return null;
                }
            }
        } catch (\Throwable $e) {
            Logger::warning('User verification DB error: ' . $e->getMessage());

            $isSuperUser = (bool) ($tokenUser['is_super_user'] ?? false);
            if ($isSuperUser) {
                self::$currentPayload = $payload;
                self::$currentUser = [
                    'id'               => $tokenUser['id'] ?? strtolower($username),
                    'name'             => $username,
                    'role'             => $tokenUser['role'] ?? 'Admin',
                    'is_active'        => true,
                    'is_super_user'    => true,
                    'is_role_assigned' => true,
                    'busy_waiter_name' => null,
                    'tenant_id'        => $tokenUser['tenant_id'] ?? null,
                    'tenant_slug'      => $tokenUser['tenant_slug'] ?? null,
                    'tenant_name'      => $tokenUser['tenant_name'] ?? null,
                    'impersonation'    => null,
                ];
            } else {
                return null;
            }
        }

        return self::$currentUser;
    }

    /**
     * Check whether the current authenticated session is an active SuperAdmin impersonation.
     */
    public static function isImpersonating(): bool
    {
        $user = self::user();
        return (bool) ($user['impersonation']['active'] ?? false);
    }

    /**
     * Get the acting SuperAdmin info during impersonation, or null if not impersonating.
     */
    public static function actor(): ?array
    {
        $user = self::user();
        if (empty($user['impersonation']['active'])) {
            return null;
        }
        return [
            'id'         => $user['impersonation']['actor_id'] ?? null,
            'name'       => $user['impersonation']['actor_name'] ?? null,
            'role'       => $user['impersonation']['actor_role'] ?? 'SuperAdmin',
            'parent_jti' => $user['impersonation']['parent_jti'] ?? null,
            'started_at' => $user['impersonation']['started_at'] ?? null,
        ];
    }

    /**
     * Get the decoded JWT payload for the current request.
     */
    public static function currentPayload(): ?array
    {
        if (self::$currentPayload === null) {
            self::attempt();
        }
        return self::$currentPayload;
    }

    /**
     * Get the current JWT's JTI (UUID) if present.
     */
    public static function currentJti(): ?string
    {
        $payload = self::currentPayload();
        $jti = $payload['jti'] ?? null;
        return ($jti && is_valid_uuid((string) $jti)) ? (string) $jti : null;
    }

    /**
     * Get current user tenant ID.
     */
    public static function tenantId(): ?string
    {
        $user = self::user();
        return $user['tenant_id'] ?? null;
    }

    /**
     * Get active tenant ID, falling back to default tenant ID.
     */
    public static function activeTenantId(): string
    {
        return self::tenantId() ?? (defined('DEFAULT_TENANT_ID') ? DEFAULT_TENANT_ID : '11111111-1111-1111-1111-111111111111');
    }

    /**
     * Get current user tenant name.
     */
    public static function tenantName(): ?string
    {
        $user = self::user();
        return $user['tenant_name'] ?? null;
    }

    /**
     * Get current user tenant slug.
     */
    public static function tenantSlug(): ?string
    {
        $user = self::user();
        return $user['tenant_slug'] ?? null;
    }

    /**
     * Check if current user is a real (non-impersonating) SuperAdmin.
     */
    public static function isSuperAdmin(): bool
    {
        $user = self::user();
        return ($user['role'] ?? '') === 'SuperAdmin' && !self::isImpersonating();
    }

    /**
     * Get current authenticated user.
     */
    public static function user(): ?array
    {
        return self::$currentUser ?? self::attempt();
    }

    /**
     * Get current user ID (UUID).
     */
    public static function id(): ?string
    {
        $user = self::user();
        $id = $user['id'] ?? null;
        if ($id && is_valid_uuid((string) $id)) {
            return (string) $id;
        }

        $username = $user['name'] ?? ($id ?? null);
        if ($username) {
            try {
                $tid = $user['tenant_id'] ?? null;
                if ($tid && is_valid_uuid((string) $tid)) {
                    $uuid = Database::getInstance()->fetchColumn(
                        "SELECT id FROM dbo.users WHERE LOWER(username) = LOWER(:u) AND tenant_id = :tid",
                        ['u' => (string) $username, 'tid' => (string) $tid]
                    );
                } else {
                    $uuid = Database::getInstance()->fetchColumn(
                        "SELECT id FROM dbo.users WHERE LOWER(username) = LOWER(:u) AND tenant_id IS NULL",
                        ['u' => (string) $username]
                    );
                }
                if ($uuid && is_valid_uuid((string) $uuid)) {
                    if (self::$currentUser) {
                        self::$currentUser['id'] = (string) $uuid;
                    }
                    return (string) $uuid;
                }
            } catch (\Throwable $e) {
                Logger::warning('Failed to resolve user UUID in Auth::id(): ' . $e->getMessage());
            }
        }

        return $id ? (string) $id : null;
    }

    /**
     * Get current user role.
     */
    public static function role(): ?string
    {
        $user = self::user();
        return $user['role'] ?? null;
    }

    /**
     * Check if a user is authenticated.
     */
    public static function check(): bool
    {
        return self::user() !== null;
    }

    /**
     * Check if current user has a specific role.
     */
    public static function hasRole(string ...$roles): bool
    {
        $user = self::user();
        if (!$user) return false;
        return in_array($user['role'], $roles, true);
    }

    /**
     * Set current user (used during login or testing).
     */
    public static function setUser(array $user, ?array $payload = null): void
    {
        self::$currentUser = $user;
        if ($payload !== null) {
            self::$currentPayload = $payload;
        }
    }

    /**
     * Clear current request user & payload cache.
     */
    public static function logout(): void
    {
        self::$currentUser = null;
        self::$currentPayload = null;
    }

    /**
     * Alias for clearing static request state (useful in tests).
     */
    public static function reset(): void
    {
        self::logout();
    }

    /**
     * Hash a password.
     */
    public static function hashPassword(string $password): string
    {
        return password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
    }

    /**
     * Verify a password against its hash.
     */
    public static function verifyPassword(string $password, string $hash): bool
    {
        return password_verify($password, $hash);
    }

    /**
     * Get JWT secret with validation.
     */
    private static function getSecret(): string
    {
        $secret = env('JWT_SECRET', '');
        if (empty($secret) || strlen($secret) < 32) {
            Logger::critical('JWT_SECRET is missing or too short');
            throw new \RuntimeException(
                'JWT_SECRET must be at least 32 characters.'
            );
        }
        return $secret;
    }
}
