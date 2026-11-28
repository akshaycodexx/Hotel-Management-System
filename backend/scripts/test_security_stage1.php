<?php
/**
 * Advanced Security Test — Stage 1:
 * Verifies settle-bill Access Control, Multi-Tenant Isolation, Payment Method Validation,
 * and network-info Authentication + LAN IP Caching.
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Auth;
use App\Core\Database;

$port = 18101;
$baseUrl = "http://127.0.0.1:{$port}/api";
$publicDir = BASE_PATH . DIRECTORY_SEPARATOR . 'public';

$proc = proc_open(
    sprintf('php -S 127.0.0.1:%d -t %s', $port, escapeshellarg($publicDir)),
    [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
    $pipes
);
if (!is_resource($proc)) {
    echo "[FATAL] Could not start temporary PHP server.\n";
    exit(1);
}

$ready = false;
for ($i = 0; $i < 30; $i++) {
    $fp = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.2);
    if ($fp) { fclose($fp); $ready = true; break; }
    usleep(150000);
}
if (!$ready) { proc_terminate($proc); echo "[FATAL] Server timeout.\n"; exit(1); }

function req(string $method, string $url, ?string $token = null, ?array $body = null): array
{
    $headers = ['Accept: application/json', 'Content-Type: application/json'];
    if ($token) $headers[] = "Authorization: Bearer {$token}";
    $opts = ['http' => ['method' => $method, 'header' => implode("\r\n", $headers) . "\r\n", 'ignore_errors' => true, 'timeout' => 10]];
    if ($body !== null) $opts['http']['content'] = json_encode($body);
    $raw = @file_get_contents($url, false, stream_context_create($opts));
    $status = 0;
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) {
        $status = (int) $m[1];
    }
    return ['status' => $status, 'json' => $raw ? json_decode($raw, true) : null];
}

$passed = 0; $failed = 0;
function ok(bool $cond, string $msg, ?array $dbg = null): void
{
    global $passed, $failed;
    if ($cond) { $passed++; echo "  [PASS] {$msg}\n"; }
    else { $failed++; echo "  [FAIL] {$msg} " . ($dbg ? json_encode($dbg) : '') . "\n"; }
}

echo "=================================================================\n";
echo "  Stage 1 Security Verification (settle-bill + network-info)\n";
echo "=================================================================\n\n";

$db = Database::getInstance();

try {
    // Get 2 distinct tenants + their tables/admins
    $tenants = $db->fetchAll("SELECT TOP 2 id, name, slug FROM dbo.tenants WHERE status = 'active' ORDER BY created_at ASC");
    $tA = $tenants[0] ?? null;
    $tB = $tenants[1] ?? null;

    $tableA = $db->fetchOne("SELECT TOP 1 id, table_code, tenant_id FROM dbo.tables WHERE tenant_id = :tid", ['tid' => $tA['id']]);
    $tableB = $tB ? $db->fetchOne("SELECT TOP 1 id, table_code, tenant_id FROM dbo.tables WHERE tenant_id = :tid", ['tid' => $tB['id']]) : null;

    $adminA = $db->fetchOne("SELECT TOP 1 id, username, role, tenant_id, token_version FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1", ['tid' => $tA['id']]);
    $waiterUser = $db->fetchOne("SELECT TOP 1 id, username, role, tenant_id, token_version FROM dbo.users WHERE role IN ('Waiter', 'Kitchen Staff') AND is_active = 1");

    $tokenAdminA = $adminA ? Auth::generateToken([
        'id' => $adminA['id'], 'name' => $adminA['username'], 'role' => 'Admin',
        'is_super_user' => true, 'tenant_id' => $adminA['tenant_id'],
        'token_version' => (int) ($adminA['token_version'] ?? 1),
    ])['token'] : null;

    $tokenWaiter = $waiterUser ? Auth::generateToken([
        'id' => $waiterUser['id'], 'name' => $waiterUser['username'], 'role' => $waiterUser['role'],
        'is_super_user' => false, 'tenant_id' => $waiterUser['tenant_id'],
        'token_version' => (int) ($waiterUser['token_version'] ?? 1),
    ])['token'] : null;

    // 1. Anonymous settle-bill MUST be 401
    $r1 = req('POST', "{$baseUrl}/tables/{$tableA['id']}/settle-bill", null, ['payment_method' => 'Cash']);
    ok($r1['status'] === 401, 'Anonymous POST /tables/{uuid}/settle-bill -> 401 Unauthorized', $r1);

    // 2. Anonymous settle-bill by table_code MUST be 401
    $r2 = req('POST', "{$baseUrl}/tables/{$tableA['table_code']}/settle-bill", null, ['payment_method' => 'Cash']);
    ok($r2['status'] === 401, 'Anonymous POST /tables/{table_code}/settle-bill -> 401 Unauthorized', $r2);

    // 3. Anonymous GET /system/network-info MUST be 401
    $r3 = req('GET', "{$baseUrl}/system/network-info");
    ok($r3['status'] === 401, 'Anonymous GET /system/network-info -> 401 Unauthorized', $r3);

    // 4. Waiter/Kitchen calling settle-bill MUST be 403
    if ($tokenWaiter) {
        $r4 = req('POST', "{$baseUrl}/tables/{$tableA['id']}/settle-bill", $tokenWaiter, ['payment_method' => 'Cash']);
        ok($r4['status'] === 403, 'Waiter/Kitchen POST /tables/{id}/settle-bill -> 403 Forbidden', $r4);
    }

    // 5. Cross-tenant Admin A trying to settle Tenant B's table MUST be 403!
    if ($tokenAdminA && $tableB) {
        $r5 = req('POST', "{$baseUrl}/tables/{$tableB['id']}/settle-bill", $tokenAdminA, ['payment_method' => 'Cash']);
        ok($r5['status'] === 403, 'Cross-Tenant Admin A settling Tenant B table -> 403 Forbidden', $r5);
    }

    // 6. Invalid payment_method rejected with 422
    if ($tokenAdminA) {
        $r6 = req('POST', "{$baseUrl}/tables/{$tableA['id']}/settle-bill", $tokenAdminA, ['payment_method' => 'InvalidCrypto']);
        ok($r6['status'] === 422, 'Admin settling with invalid payment_method -> 422 Unprocessable', $r6);

        // 7. Authenticated Admin CAN call GET /system/network-info -> 200 OK & populates cache
        $r7 = req('GET', "{$baseUrl}/system/network-info", $tokenAdminA);
        ok($r7['status'] === 200 && !empty($r7['json']['data']['local_ip']), 'Authenticated Staff GET /system/network-info -> 200 OK', $r7);
        ok(file_exists(BASE_PATH . '/storage/cache/lan_ip.cache'), 'LAN IP cached on disk (prevents repeated shell_exec)');
    }
} finally {
    proc_terminate($proc);
    foreach ($pipes as $p) { if (is_resource($p)) fclose($p); }
    proc_close($proc);
}

echo "\n=================================================================\n";
echo "  STAGE 1 RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);
