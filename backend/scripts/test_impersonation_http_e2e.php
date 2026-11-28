<?php
/**
 * Live HTTP End-to-End Integration Test for SuperAdmin Impersonation, Auth & Security.
 * Exercises the FULL HTTP stack: Router -> AuthMiddleware -> RoleMiddleware -> Controllers -> DB.
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Auth;
use App\Core\Database;

$port = 18099;
$baseUrl = "http://127.0.0.1:{$port}/api";
$publicDir = BASE_PATH . DIRECTORY_SEPARATOR . 'public';

// Start temporary PHP HTTP server
$cmd = sprintf('php -S 127.0.0.1:%d -t %s', $port, escapeshellarg($publicDir));
$descriptors = [
    0 => ['pipe', 'r'],
    1 => ['pipe', 'w'],
    2 => ['pipe', 'w'],
];
$proc = proc_open($cmd, $descriptors, $pipes);
if (!is_resource($proc)) {
    echo "[FATAL] Could not start temporary PHP server.\n";
    exit(1);
}

// Wait for server readiness
$ready = false;
for ($i = 0; $i < 30; $i++) {
    $fp = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.2);
    if ($fp) {
        fclose($fp);
        $ready = true;
        break;
    }
    usleep(150000);
}

if (!$ready) {
    proc_terminate($proc);
    echo "[FATAL] Temporary PHP server failed to become ready.\n";
    exit(1);
}

function httpReq(string $method, string $url, ?string $token = null, ?array $body = null): array
{
    $headers = [
        'Accept: application/json',
        'Content-Type: application/json',
    ];
    if ($token) {
        $headers[] = "Authorization: Bearer {$token}";
    }

    $opts = [
        'http' => [
            'method'        => $method,
            'header'        => implode("\r\n", $headers) . "\r\n",
            'ignore_errors' => true,
            'timeout'       => 10,
        ],
    ];
    if ($body !== null) {
        $opts['http']['content'] = json_encode($body);
    }

    $ctx = stream_context_create($opts);
    $raw = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
        $status = (int) $m[1];
    }

    return [
        'status' => $status,
        'json'   => $raw ? json_decode($raw, true) : null,
        'raw'    => $raw,
    ];
}

$passed = 0;
$failed = 0;
$cleanupJtis = [];
$db = Database::getInstance();

function check(bool $ok, string $msg, ?array $debug = null): void
{
    global $passed, $failed;
    if ($ok) {
        $passed++;
        echo "  [PASS] {$msg}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$msg}\n";
        if ($debug !== null) {
            echo "         Debug: " . json_encode($debug) . "\n";
        }
    }
}

echo "=================================================================\n";
echo "  Live HTTP E2E Test: Impersonation + Auth/JWT + Security\n";
echo "=================================================================\n\n";

try {
    // Prepare SuperAdmin & Tenant from DB
    $saRow = $db->fetchOne("SELECT TOP 1 id, username, role, token_version FROM dbo.users WHERE role = 'SuperAdmin' AND is_active = 1");
    $tenant = $db->fetchOne("SELECT TOP 1 id, name, slug FROM dbo.tenants ORDER BY created_at ASC");

    $saTok = Auth::generateToken([
        'id'            => $saRow['id'],
        'name'          => $saRow['username'],
        'role'          => 'SuperAdmin',
        'is_super_user' => true,
        'tenant_id'     => null,
        'token_version' => (int) ($saRow['token_version'] ?? 1),
    ]);
    $saJwt = $saTok['token'];
    $cleanupJtis[] = $saTok['jti'];

    // 1. SuperAdmin calls GET /api/superadmin/tenants -> 200
    echo "[HTTP 1] SuperAdmin accesses /api/superadmin/tenants\n";
    $r1 = httpReq('GET', "{$baseUrl}/superadmin/tenants", $saJwt);
    check($r1['status'] === 200 && ($r1['json']['success'] ?? false) === true, 'GET /superadmin/tenants -> 200 OK', $r1);

    // 2. SuperAdmin calls POST /api/superadmin/tenants/{id}/impersonate -> 200
    echo "\n[HTTP 2] SuperAdmin starts impersonation\n";
    $r2 = httpReq('POST', "{$baseUrl}/superadmin/tenants/{$tenant['id']}/impersonate", $saJwt);
    $impJwt = $r2['json']['data']['token'] ?? null;
    $impDecoded = $impJwt ? Auth::verifyToken($impJwt) : null;
    if (!empty($impDecoded['jti'])) $cleanupJtis[] = $impDecoded['jti'];
    check($r2['status'] === 200 && !empty($impJwt), 'POST /superadmin/tenants/{id}/impersonate -> 200 OK + token', $r2);
    check(($r2['json']['data']['user']['impersonation']['active'] ?? false) === true, 'Response user carries impersonation.active = true');

    // 3. Impersonated token calls GET /api/auth/me -> 200 with impersonation metadata
    echo "\n[HTTP 3] Impersonated token calls /api/auth/me & /api/tables\n";
    $r3 = httpReq('GET', "{$baseUrl}/auth/me", $impJwt);
    check($r3['status'] === 200 && ($r3['json']['data']['impersonation']['active'] ?? false) === true, 'GET /auth/me returns impersonation.active = true', $r3);
    check(($r3['json']['data']['tenant_id'] ?? '') === $tenant['id'], 'GET /auth/me scoped to target tenant_id');

    $rTables = httpReq('GET', "{$baseUrl}/tables", $impJwt);
    check($rTables['status'] === 200, 'GET /tables succeeds with impersonation token', $rTables);

    // 4. Security guards during impersonation: /superadmin/tenants (403), /auth/refresh (403), /auth/change-password (403)
    echo "\n[HTTP 4] Security guards during impersonation\n";
    $rSaBlocked = httpReq('GET', "{$baseUrl}/superadmin/tenants", $impJwt);
    check($rSaBlocked['status'] === 403, 'GET /superadmin/tenants with impersonation token -> 403 Forbidden', $rSaBlocked);

    $rRefreshBlocked = httpReq('POST', "{$baseUrl}/auth/refresh", $impJwt);
    check($rRefreshBlocked['status'] === 403, 'POST /auth/refresh with impersonation token -> 403 Forbidden', $rRefreshBlocked);

    $rPwBlocked = httpReq('POST', "{$baseUrl}/auth/change-password", $impJwt, [
        'current_password' => 'anything',
        'new_password'     => 'newpass123',
        'confirm_password' => 'newpass123',
    ]);
    check($rPwBlocked['status'] === 403, 'POST /auth/change-password while impersonating -> 403 Forbidden', $rPwBlocked);

    // 5. Tab 1 (original SuperAdmin token) STILL WORKS simultaneously while Tab 2 is impersonating!
    echo "\n[HTTP 5] Multi-Tab check: Original SuperAdmin token still works in Tab 1\n";
    $rTab1 = httpReq('GET', "{$baseUrl}/superadmin/tenants", $saJwt);
    check($rTab1['status'] === 200, 'Original SuperAdmin token in Tab 1 still returns 200 OK', $rTab1);

    // 6. Exit impersonation via POST /api/auth/impersonation/exit -> 200 + fresh SuperAdmin token
    echo "\n[HTTP 6] Exit impersonation via POST /api/auth/impersonation/exit\n";
    $rExit = httpReq('POST', "{$baseUrl}/auth/impersonation/exit", $impJwt);
    $restoredJwt = $rExit['json']['data']['token'] ?? null;
    check($rExit['status'] === 200 && !empty($restoredJwt), 'POST /auth/impersonation/exit -> 200 OK + fresh SuperAdmin token', $rExit);
    check(($rExit['json']['data']['user']['role'] ?? '') === 'SuperAdmin', 'Restored user role === SuperAdmin');

    // 7. Old impersonation token is IMMEDIATELY dead (401)
    echo "\n[HTTP 7] Post-exit token verification\n";
    $rDead = httpReq('GET', "{$baseUrl}/auth/me", $impJwt);
    check($rDead['status'] === 401, 'Old impersonation token immediately returns 401 Unauthorized after exit', $rDead);

    // 8. Fresh SuperAdmin token immediately accesses /api/superadmin/tenants (200)
    $rBack = httpReq('GET', "{$baseUrl}/superadmin/tenants", $restoredJwt);
    check($rBack['status'] === 200, 'Restored SuperAdmin token immediately accesses /superadmin/tenants -> 200 OK', $rBack);

    // 9. Calling exitImpersonation as non-impersonating user returns 403
    $rExitAgain = httpReq('POST', "{$baseUrl}/auth/impersonation/exit", $restoredJwt);
    check($rExitAgain['status'] === 403, 'POST /auth/impersonation/exit when NOT impersonating -> 403 Forbidden', $rExitAgain);

    // 10. Real server-side logout revokes token immediately (401 on subsequent /auth/me)
    echo "\n[HTTP 8] Real Server-Side Logout Verification\n";
    $restoredDecoded = Auth::verifyToken($restoredJwt);
    if (!empty($restoredDecoded['jti'])) $cleanupJtis[] = $restoredDecoded['jti'];

    $rLogout = httpReq('POST', "{$baseUrl}/auth/logout", $restoredJwt);
    check($rLogout['status'] === 200, 'POST /auth/logout -> 200 OK', $rLogout);

    $rAfterLogout = httpReq('GET', "{$baseUrl}/auth/me", $restoredJwt);
    check($rAfterLogout['status'] === 401, 'Token immediately returns 401 Unauthorized after POST /auth/logout', $rAfterLogout);

} finally {
    // Stop temporary server
    proc_terminate($proc);
    foreach ($pipes as $p) {
        if (is_resource($p)) fclose($p);
    }
    proc_close($proc);

    // Clean up test JTI entries
    foreach (array_filter($cleanupJtis) as $jti) {
        try {
            $db->execute("DELETE FROM dbo.revoked_tokens WHERE jti = :jti", ['jti' => $jti]);
            $db->execute("DELETE FROM dbo.impersonation_sessions WHERE jti = :jti", ['jti' => $jti]);
        } catch (Throwable) {}
    }
}

echo "\n=================================================================\n";
echo "  HTTP E2E RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);
