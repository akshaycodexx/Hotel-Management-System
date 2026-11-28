<?php
/**
 * Advanced Security Test — Stage 2:
 * Verifies Customer Session Tokens (X-Session-Token), IDOR Blocking,
 * Cross-Table Bill Isolation, and Cross-Tenant Staff Session Isolation.
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Auth;
use App\Core\Database;

$port = 18102;
$baseUrl = "http://127.0.0.1:{$port}/api";
$publicDir = BASE_PATH . DIRECTORY_SEPARATOR . 'public';

$nul = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
$proc = proc_open(
    sprintf('php -S 127.0.0.1:%d -t %s', $port, escapeshellarg($publicDir)),
    [0 => ['file', $nul, 'r'], 1 => ['file', $nul, 'w'], 2 => ['file', $nul, 'w']],
    $pipes
);
if (!is_resource($proc)) { echo "[FATAL] Could not start server.\n"; exit(1); }

$ready = false;
for ($i = 0; $i < 30; $i++) {
    $fp = @fsockopen('127.0.0.1', $port, $e1, $e2, 0.2);
    if ($fp) { fclose($fp); $ready = true; break; }
    usleep(150000);
}
if (!$ready) { proc_terminate($proc); echo "[FATAL] Server timeout.\n"; exit(1); }

function req2(string $method, string $url, ?string $bearer = null, ?string $sessionToken = null, ?array $body = null): array
{
    $headers = ['Accept: application/json', 'Content-Type: application/json'];
    if ($bearer) $headers[] = "Authorization: Bearer {$bearer}";
    if ($sessionToken) $headers[] = "X-Session-Token: {$sessionToken}";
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
function ok2(bool $cond, string $msg, ?array $dbg = null): void
{
    global $passed, $failed;
    if ($cond) { $passed++; echo "  [PASS] {$msg}\n"; }
    else { $failed++; echo "  [FAIL] {$msg} " . ($dbg ? json_encode($dbg) : '') . "\n"; }
}

echo "=================================================================\n";
echo "  Stage 2 Security Verification (Customer Session Tokens & IDOR)\n";
echo "=================================================================\n\n";

$db = Database::getInstance();
$createdSessionIds = [];
$tableOriginalStatuses = [];

try {
    $tenants = $db->fetchAll("SELECT TOP 2 id, name FROM dbo.tenants WHERE status = 'active' ORDER BY created_at ASC");
    $tA = $tenants[0];
    $tB = $tenants[1] ?? null;

    $tablesA = $db->fetchAll("SELECT TOP 2 id, table_code, status FROM dbo.tables WHERE tenant_id = :tid AND is_active = 1 ORDER BY table_code ASC", ['tid' => $tA['id']]);
    if (count($tablesA) < 2) {
        throw new RuntimeException("Need at least 2 tables in primary tenant for cross-table test.");
    }
    $tbl1 = $tablesA[0];
    $tbl2 = $tablesA[1];
    $tableOriginalStatuses[$tbl1['id']] = $tbl1['status'];
    $tableOriginalStatuses[$tbl2['id']] = $tbl2['status'];

    $bdate = current_business_date();

    // 1. Create Customer A session on Table 1 & Customer B session on Table 2
    echo "[1] Creating Customer A (Table 1) and Customer B (Table 2) sessions\n";
    $phoneA = '9811000001';
    $resA = req2('POST', "{$baseUrl}/sessions", null, null, [
        'table_id' => $tbl1['id'],
        'customer_name' => 'SecTest Alice',
        'customer_phone' => $phoneA,
        'business_date' => $bdate,
    ]);
    $sidA = $resA['json']['data']['id'] ?? null;
    $tokA = $resA['json']['data']['session_token'] ?? null;
    if ($sidA) $createdSessionIds[] = $sidA;
    ok2(($resA['status'] === 200 || $resA['status'] === 201) && !empty($sidA) && !empty($tokA), 'Customer A created session & received signed session_token', $resA);

    $resB = req2('POST', "{$baseUrl}/sessions", null, null, [
        'table_id' => $tbl2['id'],
        'customer_name' => 'SecTest Bob',
        'customer_phone' => '9811000002',
        'business_date' => $bdate,
    ]);
    $sidB = $resB['json']['data']['id'] ?? null;
    $tokB = $resB['json']['data']['session_token'] ?? null;
    if ($sidB) $createdSessionIds[] = $sidB;
    ok2(($resB['status'] === 200 || $resB['status'] === 201) && !empty($sidB) && !empty($tokB), 'Customer B created session & received signed session_token', $resB);

    // 2. Anonymous IDOR attacks against Customer A MUST ALL return 401
    echo "\n[2] Anonymous IDOR blocking (no token)\n";
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}")['status'] === 401, 'Anon GET /sessions/{sidA} -> 401');
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/bill")['status'] === 401, 'Anon GET /sessions/{sidA}/bill -> 401');
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/rounds")['status'] === 401, 'Anon GET /sessions/{sidA}/rounds -> 401');
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/receipt")['status'] === 401, 'Anon GET /sessions/{sidA}/receipt -> 401');
    ok2(req2('POST', "{$baseUrl}/sessions/{$sidA}/request-bill")['status'] === 401, 'Anon POST /sessions/{sidA}/request-bill -> 401');
    ok2(req2('POST', "{$baseUrl}/rounds/lock", null, null, ['session_id' => $sidA, 'items' => [['busy_item_id' => '1', 'item_name' => 'X', 'unit_price' => 10, 'quantity' => 1]]])['status'] === 401, 'Anon POST /rounds/lock -> 401');
    ok2(req2('POST', "{$baseUrl}/payments/{$sidA}/submit", null, null, ['method' => 'cash', 'amount' => 100])['status'] === 401, 'Anon POST /payments/{sidA}/submit -> 401');
    ok2(req2('GET', "{$baseUrl}/tables/{$tbl1['id']}/bill")['status'] === 401, 'Anon GET /tables/{tbl1}/bill -> 401');
    ok2(req2('GET', "{$baseUrl}/notifications/session/{$sidA}")['status'] === 401, 'Anon GET /notifications/session/{sidA} -> 401');

    // 3. Cross-Customer / Cross-Table IDOR (Bob's token trying to access Alice's session & Table 1 bill!)
    echo "\n[3] Cross-Customer & Cross-Table IDOR blocking (Bob -> Alice)\n";
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}", null, $tokB)['status'] === 401, 'Bob token GET Alice /sessions/{sidA} -> 401');
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/bill", null, $tokB)['status'] === 401, 'Bob token GET Alice /sessions/{sidA}/bill -> 401');
    ok2(req2('POST', "{$baseUrl}/sessions/{$sidA}/request-bill", null, $tokB)['status'] === 401, 'Bob token POST Alice /request-bill -> 401');
    ok2(req2('POST', "{$baseUrl}/rounds/lock", null, $tokB, ['session_id' => $sidA, 'items' => [['busy_item_id' => '1', 'item_name' => 'X', 'unit_price' => 10, 'quantity' => 1]]])['status'] === 401, 'Bob token POST fake order into Alice session -> 401');
    ok2(req2('POST', "{$baseUrl}/payments/{$sidA}/submit", null, $tokB, ['method' => 'cash', 'amount' => 100])['status'] === 401, 'Bob token POST fake payment into Alice session -> 401');
    ok2(req2('GET', "{$baseUrl}/tables/{$tbl1['id']}/bill", null, $tokB)['status'] === 401, 'Bob token (Table 2) GET Table 1 consolidated bill -> 401');

    // 4. Legitimate Customer A with her own X-Session-Token works 100% smoothly!
    echo "\n[4] Legitimate Customer A flow with own X-Session-Token\n";
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}", null, $tokA)['status'] === 200, 'Alice GET own /sessions/{sidA} -> 200 OK');
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/bill", null, $tokA)['status'] === 200, 'Alice GET own /sessions/{sidA}/bill -> 200 OK');
    ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/rounds", null, $tokA)['status'] === 200, 'Alice GET own /sessions/{sidA}/rounds -> 200 OK');
    ok2(req2('GET', "{$baseUrl}/tables/{$tbl1['id']}/bill", null, $tokA)['status'] === 200, 'Alice GET own Table 1 consolidated bill -> 200 OK');
    ok2(req2('GET', "{$baseUrl}/notifications/session/{$sidA}", null, $tokA)['status'] === 200, 'Alice GET own notifications -> 200 OK');

    // 5. Staff Same-Tenant vs Cross-Tenant Session Access
    echo "\n[5] Staff Same-Tenant Allowed vs Cross-Tenant Blocked\n";
    $adminA = $db->fetchOne("SELECT TOP 1 id, username, role, tenant_id, token_version FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1", ['tid' => $tA['id']]);
    $adminB = $tB ? $db->fetchOne("SELECT TOP 1 id, username, role, tenant_id, token_version FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1", ['tid' => $tB['id']]) : null;

    if ($adminA) {
        $jwtA = Auth::generateToken(['id' => $adminA['id'], 'name' => $adminA['username'], 'role' => 'Admin', 'is_super_user' => true, 'tenant_id' => $adminA['tenant_id'], 'token_version' => (int) ($adminA['token_version'] ?? 1)])['token'];
        ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/bill", $jwtA)['status'] === 200, 'Same-tenant Admin A GET /sessions/{sidA}/bill -> 200 OK');
        ok2(req2('GET', "{$baseUrl}/tables/{$tbl1['id']}/bill", $jwtA)['status'] === 200, 'Same-tenant Admin A GET /tables/{tbl1}/bill -> 200 OK');
    }
    if ($adminB) {
        $jwtB = Auth::generateToken(['id' => $adminB['id'], 'name' => $adminB['username'], 'role' => 'Admin', 'is_super_user' => true, 'tenant_id' => $adminB['tenant_id'], 'token_version' => (int) ($adminB['token_version'] ?? 1)])['token'];
        ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/bill", $jwtB)['status'] === 401, 'Cross-tenant Admin B GET Tenant A /sessions/{sidA}/bill -> 401 Blocked');
        ok2(req2('GET', "{$baseUrl}/tables/{$tbl1['id']}/bill", $jwtB)['status'] === 401, 'Cross-tenant Admin B GET Tenant A /tables/{tbl1}/bill -> 401 Blocked');

        // 6. Same-Browser Dual-Header Priority: valid X-Session-Token MUST succeed even if wrong-tenant Staff Bearer is also present
        echo "\n[6] Same-Browser Dual-Header & Lookup Lifecycle\n";
        ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}", $jwtB, $tokA)['status'] === 200, 'Alice X-Session-Token + Cross-Tenant Staff Bearer GET /sessions/{sidA} -> 200 OK');
        ok2(req2('GET', "{$baseUrl}/sessions/{$sidA}/bill", $jwtB, $tokA)['status'] === 200, 'Alice X-Session-Token + Cross-Tenant Staff Bearer GET /sessions/{sidA}/bill -> 200 OK');
        ok2(req2('GET', "{$baseUrl}/tables/{$tbl1['id']}/bill", $jwtB, $tokA)['status'] === 200, 'Alice X-Session-Token + Cross-Tenant Staff Bearer GET /tables/{tbl1}/bill -> 200 OK');
    }

    // Lookup returns active session + fresh session_token, and ignores Closed sessions
    $lookupActive = req2('GET', "{$baseUrl}/sessions/lookup?table_id={$tbl1['id']}&phone={$phoneA}&business_date={$bdate}");
    ok2($lookupActive['status'] === 200 && ($lookupActive['json']['data']['id'] ?? null) === $sidA && !empty($lookupActive['json']['data']['session_token']), 'Lookup active session returns session + signed session_token', $lookupActive);

    // Close Alice's session and confirm lookup returns null (so QR re-scan creates a brand-new session!)
    $db->execute("UPDATE dbo.dining_sessions SET status = 'Closed', payment_status = 'Completed' WHERE id = :sid", ['sid' => $sidA]);
    $lookupClosed = req2('GET', "{$baseUrl}/sessions/lookup?table_id={$tbl1['id']}&phone={$phoneA}&business_date={$bdate}");
    ok2($lookupClosed['status'] === 200 && empty($lookupClosed['json']['data']), 'Lookup after session Closed/Completed returns null (fresh QR scan asks Name+Phone)', $lookupClosed);
} finally {
    // Clean up test sessions & restore table statuses
    foreach ($createdSessionIds as $sid) {
        try {
            $db->execute("DELETE FROM dbo.audit_logs WHERE session_id = :sid", ['sid' => $sid]);
            $db->execute("DELETE FROM dbo.dining_sessions WHERE id = :sid", ['sid' => $sid]);
        } catch (Throwable) {}
    }
    foreach ($tableOriginalStatuses as $tid => $st) {
        try {
            $db->execute("UPDATE dbo.tables SET status = :st WHERE id = :tid", ['st' => $st, 'tid' => $tid]);
        } catch (Throwable) {}
    }

    proc_terminate($proc);
    foreach ($pipes as $p) { if (is_resource($p)) fclose($p); }
    proc_close($proc);
}

echo "\n=================================================================\n";
echo "  STAGE 2 RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);
