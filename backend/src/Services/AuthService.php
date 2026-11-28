<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;
use RuntimeException;

/**
 * Login:
 *   1. Check username exists in Busy (live) → get SuperUser flag
 *   2. SuperUser + no local record → auto-create with typed password (trust-on-first-use)
 *   3. Verify typed password against local bcrypt hash
 *   4. Issue JWT
 *
 * Why not use Busy's password:
 *   Busy uses proprietary binary encryption that cannot be reversed or matched.
 *   Even the reference Busy integration code says "implement custom validation here"
 *   because there IS no standard way to verify Busy passwords externally.
 */
class AuthService
{
    private Database $db;
    private AuditService $audit;
    private BusyAuthService $busy;
    private UserRoleService $roles;

    public function __construct()
    {
        $this->db    = Database::getInstance();
        $this->audit = new AuditService();
        $this->busy  = new BusyAuthService();
        $this->roles = new UserRoleService();
    }

    public function login(string $username, string $password): array
    {
        $username = trim($username);

        if ($username === '' || $password === '') {
            throw new RuntimeException('Username and password are required.', HTTP_UNAUTHORIZED);
        }

        // ── Step 1: Direct lookup in local `users` table (SuperAdmin & Multi-Tenant accounts) ──
        $localUser = $this->db->fetchOne(
            "SELECT u.id, u.username, u.name, u.email, u.password_hash, u.role, u.is_active,
                    u.busy_waiter_name, u.tenant_id, u.token_version,
                    t.name AS tenant_name, t.slug AS tenant_slug, t.status AS tenant_status
             FROM dbo.users u
             LEFT JOIN dbo.tenants t ON u.tenant_id = t.id
             WHERE LOWER(u.username) = LOWER(:u1) OR LOWER(u.email) = LOWER(:u2)",
            ['u1' => $username, 'u2' => $username]
        );

        if ($localUser) {
            if (!(bool)$localUser['is_active']) {
                throw new RuntimeException('Your account has been deactivated.', HTTP_FORBIDDEN);
            }

            // SuperAdmin login
            if ($localUser['role'] === 'SuperAdmin') {
                if (!Auth::verifyPassword($password, $localUser['password_hash'] ?? '')) {
                    throw new RuntimeException('Invalid username or password.', HTTP_UNAUTHORIZED);
                }
                return $this->issueToken($localUser['username'], 'SuperAdmin', true, $localUser);
            }

            // Tenant status enforcement (Kill Switch / Subscription Expiry)
            if (!empty($localUser['tenant_id'])) {
                $status = strtolower($localUser['tenant_status'] ?? 'active');
                if ($status === 'suspended') {
                    throw new RuntimeException(
                        'This restaurant account is currently suspended. Please contact software administrator.',
                        HTTP_FORBIDDEN
                    );
                }
                if ($status === 'expired') {
                    throw new RuntimeException(
                        'Your restaurant subscription has expired. Please contact software administrator to renew.',
                        HTTP_FORBIDDEN
                    );
                }
            }

            // Verify password against local hash
            if (!empty($localUser['password_hash']) && Auth::verifyPassword($password, $localUser['password_hash'])) {
                $isSuperUser = ($localUser['role'] === 'Admin');
                return $this->issueToken($localUser['username'], $localUser['role'], $isSuperUser, $localUser);
            }
        }

        // ── Step 2: Fallback to Busy Accounting user verification (if configured) ──
        try {
            $busyUser = $this->busy->findBusyUser($username);
        } catch (\Throwable $e) {
            $busyUser = null;
        }

        if ($busyUser) {
            $busyName    = $busyUser['name'];
            $isSuperUser = $busyUser['is_super_user'];
            $roleRecord  = $this->roles->getAssignedRole($busyName);

            if ($isSuperUser && !$roleRecord) {
                Logger::info("First-time SuperUser login: auto-creating {$busyName}");
                $this->roles->createWithPassword($busyName, 'Admin', $password, 'busy-auto');
                $roleRecord = $this->roles->getAssignedRole($busyName);
                return $this->issueToken($busyName, 'Admin', true, $roleRecord);
            }

            if (!$roleRecord) {
                throw new RuntimeException(
                    $isSuperUser
                        ? 'System error: failed to create admin record.'
                        : 'Your account is awaiting role assignment from an administrator.',
                    HTTP_FORBIDDEN
                );
            }

            if (!$roleRecord['is_active']) {
                throw new RuntimeException('Your account has been deactivated.', HTTP_FORBIDDEN);
            }

            if ($this->roles->verifyPassword($busyName, $password)) {
                $role = $isSuperUser ? 'Admin' : $roleRecord['role'];
                return $this->issueToken($busyName, $role, $isSuperUser, $roleRecord);
            }
        }

        throw new RuntimeException('Invalid username or password.', HTTP_UNAUTHORIZED);
    }

    private function issueToken(string $name, string $role, bool $isSuper, ?array $record): array
    {
        $userId = $record['id'] ?? null;
        if (!$userId || !is_valid_uuid((string) $userId)) {
            try {
                $dbUser = \App\Core\Database::getInstance()->fetchOne(
                    "SELECT id FROM dbo.users WHERE LOWER(username) = LOWER(:u)",
                    ['u' => $name]
                );
                $userId = $dbUser['id'] ?? null;
            } catch (\Throwable $e) {
                // Ignore
            }
        }

        $user = [
            'id'               => $userId ?? strtolower($name),
            'name'             => $name,
            'role'             => $role,
            'is_super_user'    => $isSuper,
            'is_active'        => true,
            'is_role_assigned' => true,
            'busy_waiter_name' => $record['busy_waiter_name'] ?? null,
            'tenant_id'        => $record['tenant_id'] ?? null,
            'tenant_slug'      => $record['tenant_slug'] ?? null,
            'tenant_name'      => $record['tenant_name'] ?? null,
            'token_version'    => (int) ($record['token_version'] ?? 1),
            'impersonation'    => null,
        ];

        try { $this->roles->markLoggedIn($name); } catch (\Throwable $e) { /* ok */ }

        $token = Auth::generateToken($user);
        Auth::setUser($user);
        $this->audit->log(EVENT_LOGIN, "User {$name} logged in ({$role})");

        return [
            'user'       => $user,
            'token'      => $token['token'],
            'expires_at' => $token['expires_at'],
        ];
    }

    public function logout(): void
    {
        $user    = Auth::user();
        $payload = Auth::currentPayload();
        $jti     = $payload['jti'] ?? null;
        $exp     = isset($payload['exp']) ? (int) $payload['exp'] : null;

        if ($user) {
            if (Auth::isImpersonating()) {
                $actor     = Auth::actor();
                $parentJti = $actor['parent_jti'] ?? null;

                // Revoke BOTH the impersonation token AND the parent SuperAdmin session token
                // Note: Does NOT affect the restaurant's own staff tokens!
                Auth::revokeToken($jti, $actor['id'] ?? null, $exp, 'logout');
                if ($parentJti) {
                    Auth::revokeToken($parentJti, $actor['id'] ?? null, time() + 86400, 'logout');
                }

                try {
                    if ($jti && is_valid_uuid((string) $jti)) {
                        $this->db->execute(
                            "UPDATE dbo.impersonation_sessions
                             SET ended_at = SYSUTCDATETIME(), end_reason = 'logout'
                             WHERE jti = :jti AND ended_at IS NULL",
                            ['jti' => $jti]
                        );
                    }
                } catch (\Throwable $e) {
                    Logger::warning('Failed updating impersonation session on logout: ' . $e->getMessage());
                }

                $this->audit->log(
                    EVENT_LOGOUT,
                    "SuperAdmin {$actor['name']} signed out while inspecting {$user['tenant_name']}"
                );
            } else {
                Auth::revokeToken($jti, $user['id'] ?? null, $exp, 'logout');
                $this->audit->log(EVENT_LOGOUT, "User {$user['name']} logged out");
            }
        }

        Auth::logout();
    }

    public function changePassword(string $userId, string $current, string $new): void
    {
        $user = Auth::user();
        if (!$user) throw new RuntimeException('Not authenticated.', HTTP_UNAUTHORIZED);

        if (Auth::isImpersonating()) {
            throw new RuntimeException(
                'Password cannot be changed while impersonating a restaurant. Use SuperAdmin Tenant Users management instead.',
                HTTP_FORBIDDEN
            );
        }

        if (!$this->roles->verifyPassword($user['name'], $current)) {
            throw new RuntimeException('Current password is incorrect.', HTTP_UNAUTHORIZED);
        }

        $this->roles->setPassword($user['name'], $new);

        // Rotate token_version so old tokens on other devices are invalidated
        try {
            if (is_valid_uuid((string) ($user['id'] ?? ''))) {
                $this->db->execute(
                    "UPDATE dbo.users SET token_version = ISNULL(token_version, 1) + 1, updated_at = SYSUTCDATETIME() WHERE id = :id",
                    ['id' => $user['id']]
                );
            }
        } catch (\Throwable $e) {
            Logger::warning('token_version bump on password change skipped: ' . $e->getMessage());
        }

        $this->audit->log('PASSWORD_CHANGED', "{$user['name']} changed password");
    }

    public function getUser(string $userId): ?array
    {
        return Auth::user();
    }
}