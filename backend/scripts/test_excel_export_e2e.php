<?php
/**
 * Structured Billing & History Excel Export E2E & Security Verification Suite
 */

define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Auth;
use App\Core\Database;

$port = 18127;
$baseUrl = "http://127.0.0.1:{$port}/api";
$publicDir = BASE_PATH . DIRECTORY_SEPARATOR . 'public';

$nullSink = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
$proc = proc_open(
    sprintf('php -S 127.0.0.1:%d -t %s', $port, escapeshellarg($publicDir)),
    [0 => ['pipe', 'r'], 1 => ['file', $nullSink, 'w'], 2 => ['file', $nullSink, 'w']],
    $pipes
);
if (!is_resource($proc)) {
    fwrite(STDERR, "Failed to start PHP server\n");
    exit(1);
}

$ready = false;
for ($i = 0; $i < 30; $i++) {
    usleep(150000);
    $fp = @fsockopen('127.0.0.1', $port, $errno, $errstr, 0.2);
    if ($fp) {
        fclose($fp);
        $ready = true;
        break;
    }
}
if (!$ready) {
    proc_terminate($proc);
    fwrite(STDERR, "PHP server did not start\n");
    exit(1);
}

$passed = 0;
$failed = 0;

function xlOk(bool $cond, string $label, $debug = null): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}";
        if ($debug !== null) echo " -> " . json_encode($debug);
        echo "\n";
    }
}

function xlReq(string $method, string $url, ?string $bearer = null): array
{
    $headers = ['Accept: application/json'];
    if ($bearer) $headers[] = "Authorization: Bearer {$bearer}";
    $ctx = stream_context_create([
        'http' => [
            'method'        => $method,
            'header'        => implode("\r\n", $headers) . "\r\n",
            'ignore_errors' => true,
            'timeout'       => 15,
        ],
    ]);
    $raw = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (!empty($http_response_header[0]) && preg_match('/HTTP\/\d+\.\d+\s+(\d+)/', $http_response_header[0], $m)) {
        $status = (int) $m[1];
    }
    return ['status' => $status, 'json' => $raw ? json_decode($raw, true) : null];
}

$db = Database::getInstance();
$tempUsers = [];

echo "=================================================================\n";
echo "  Structured Billing Excel Export E2E & Security Suite\n";
echo "=================================================================\n\n";

try {
    $tenantA = $db->fetchOne("SELECT TOP 1 id, name FROM dbo.tenants WHERE slug = 'agri-phd-chaiwala'")
        ?: $db->fetchOne("SELECT TOP 1 id, name FROM dbo.tenants WHERE status = 'active'");
    $tenantB = $db->fetchOne("SELECT TOP 1 id, name FROM dbo.tenants WHERE id <> :id AND status = 'active'", ['id' => $tenantA['id']]);

    $adminA = $db->fetchOne(
        "SELECT TOP 1 id, username, name, token_version FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1",
        ['tid' => $tenantA['id']]
    );
    $jwtAdminA = Auth::generateToken([
        'id' => $adminA['id'], 'name' => $adminA['name'] ?? $adminA['username'], 'role' => 'Admin',
        'is_super_user' => true, 'tenant_id' => $tenantA['id'], 'token_version' => (int) ($adminA['token_version'] ?? 1),
    ])['token'];

    // Temp Accountant & Kitchen users
    $accUid = generate_uuid();
    $kitUid = generate_uuid();
    $tempUsers = [$accUid, $kitUid];
    $hash = Auth::hashPassword('ExcelTest@123');
    $db->execute(
        "INSERT INTO dbo.users (id, username, name, email, password_hash, role, is_active, tenant_id, token_version, created_at, updated_at)
         VALUES (:id, :u, 'Excel Cashier', :e, :ph, 'Accountant', 1, :tid, 1, GETUTCDATE(), GETUTCDATE())",
        ['id' => $accUid, 'u' => 'xl_acc_' . substr($accUid, 0, 6), 'e' => 'xl_acc_' . substr($accUid, 0, 6) . '@test.local', 'ph' => $hash, 'tid' => $tenantA['id']]
    );
    $db->execute(
        "INSERT INTO dbo.users (id, username, name, email, password_hash, role, is_active, tenant_id, token_version, created_at, updated_at)
         VALUES (:id, :u, 'Excel Chef', :e, :ph, 'Kitchen Staff', 1, :tid, 1, GETUTCDATE(), GETUTCDATE())",
        ['id' => $kitUid, 'u' => 'xl_kit_' . substr($kitUid, 0, 6), 'e' => 'xl_kit_' . substr($kitUid, 0, 6) . '@test.local', 'ph' => $hash, 'tid' => $tenantA['id']]
    );

    $jwtAccA = Auth::generateToken([
        'id' => $accUid, 'name' => 'Excel Cashier', 'role' => 'Accountant',
        'is_super_user' => false, 'tenant_id' => $tenantA['id'], 'token_version' => 1,
    ])['token'];
    $jwtKitA = Auth::generateToken([
        'id' => $kitUid, 'name' => 'Excel Chef', 'role' => 'Kitchen Staff',
        'is_super_user' => false, 'tenant_id' => $tenantA['id'], 'token_version' => 1,
    ])['token'];

    $jwtAdminB = null;
    if ($tenantB) {
        $adminB = $db->fetchOne(
            "SELECT TOP 1 id, username, name, token_version FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1",
            ['tid' => $tenantB['id']]
        );
        if ($adminB) {
            $jwtAdminB = Auth::generateToken([
                'id' => $adminB['id'], 'name' => $adminB['name'] ?? $adminB['username'], 'role' => 'Admin',
                'is_super_user' => true, 'tenant_id' => $tenantB['id'], 'token_version' => (int) ($adminB['token_version'] ?? 1),
            ])['token'];
        }
    }

    // [1] RBAC & Role Scoping
    echo "[1] RBAC & Audit Sheet Scoping\n";
    xlOk(xlReq('GET', "{$baseUrl}/reports/billing-export")['status'] === 401, 'Anonymous GET /reports/billing-export -> 401');
    xlOk(xlReq('GET', "{$baseUrl}/reports/billing-export", $jwtKitA)['status'] === 403, 'Kitchen Staff GET /reports/billing-export -> 403');

    $today = date('Y-m-d');
    $admRes = xlReq('GET', "{$baseUrl}/reports/billing-export?date={$today}", $jwtAdminA);
    xlOk($admRes['status'] === 200 && ($admRes['json']['data']['meta']['include_audit'] ?? false) === true, 'Admin gets 200 OK with include_audit=true');

    $accRes = xlReq('GET', "{$baseUrl}/reports/billing-export?date={$today}", $jwtAccA);
    xlOk(
        $accRes['status'] === 200
            && ($accRes['json']['data']['meta']['include_audit'] ?? true) === false
            && empty($accRes['json']['data']['audit_events']),
        'Accountant gets 200 OK with include_audit=false and empty audit_events'
    );

    // [2] Exact Paisa Reconciliation & Zero-Fake-Data Hygiene
    echo "\n[2] Exact Paisa Reconciliation & Data Hygiene\n";
    $d = $admRes['json']['data'];
    $bills = $d['bills'] ?? [];
    $paidBillSum = 0.0;
    $hasDummyPhone = false;
    $hasRawPosTable = false;
    foreach ($bills as $b) {
        if ($b['payment_status'] === 'Paid') $paidBillSum += (float) $b['grand_total'];
        if (($b['customer_phone'] ?? '') === '0000000000') $hasDummyPhone = true;
        if (str_starts_with((string) ($b['table'] ?? ''), 'POS-')) $hasRawPosTable = true;
    }
    $paidBillSum = round($paidBillSum, 2);
    $payBreakSum = round(array_sum(array_column($d['payment_breakdown'] ?? [], 'amount')), 2);
    $dailySum = round(array_sum(array_column($d['daily_breakdown'] ?? [], 'total_revenue')), 2);
    $summaryPaid = round((float) ($d['summary']['paid_revenue'] ?? 0), 2);

    xlOk(abs($summaryPaid - $paidBillSum) < 0.02, "Summary paid_revenue (₹{$summaryPaid}) === Bill-Wise Paid Sum (₹{$paidBillSum})");
    xlOk(abs($summaryPaid - $payBreakSum) < 0.02, "Summary paid_revenue (₹{$summaryPaid}) === Payment Breakdown Sum (₹{$payBreakSum})");
    xlOk(abs($summaryPaid - $dailySum) < 0.02, "Summary paid_revenue (₹{$summaryPaid}) === Day-Wise Sum (₹{$dailySum})");
    xlOk(!$hasDummyPhone, 'Zero dummy "0000000000" walk-in phones leaked into export');
    xlOk(!$hasRawPosTable, 'Zero internal "POS-xxxx" virtual table codes leaked into export');
    xlOk(is_array($d['gst_slabs']) && is_array($d['items_summary']) && is_array($d['hourly_breakdown']) && is_array($d['cashier_collection']), 'All 5 structured sheet payloads present (GST slabs, items_summary, hourly, cashier)');

    // [3] Period Modes & Time-Wise Shift Filters
    echo "\n[3] Day / Range / Month / Year & Time-Wise Shift Filters\n";
    $yr = date('Y');
    $mo = date('n');
    $monthRes = xlReq('GET', "{$baseUrl}/reports/billing-export?month={$mo}&year={$yr}", $jwtAdminA);
    xlOk($monthRes['status'] === 200 && ($monthRes['json']['data']['summary']['total_bills'] ?? 0) >= count($bills), 'Per-Month filter returns >= Today bills');

    $yearRes = xlReq('GET', "{$baseUrl}/reports/billing-export?year={$yr}", $jwtAdminA);
    xlOk($yearRes['status'] === 200 && ($yearRes['json']['data']['summary']['total_bills'] ?? 0) >= ($monthRes['json']['data']['summary']['total_bills'] ?? 0), 'Per-Year filter returns >= Month bills');

    $rangeRes = xlReq('GET', "{$baseUrl}/reports/billing-export?date_from={$yr}-01-01&date_to={$today}", $jwtAdminA);
    xlOk($rangeRes['status'] === 200 && ($rangeRes['json']['data']['summary']['total_bills'] ?? 0) >= count($bills), 'Date-Range filter succeeds');

    $fullTimeRes = xlReq('GET', "{$baseUrl}/reports/billing-export?date={$today}&time_from=00:00&time_to=23:59", $jwtAdminA);
    xlOk($fullTimeRes['status'] === 200 && count($fullTimeRes['json']['data']['bills'] ?? []) === count($bills), 'Time-Wise full-day filter (00:00-23:59) matches exact bill count');

    $emptySlotRes = xlReq('GET', "{$baseUrl}/reports/billing-export?date={$today}&time_from=03:00&time_to=03:05", $jwtAdminA);
    xlOk($emptySlotRes['status'] === 200 && count($emptySlotRes['json']['data']['bills'] ?? []) === 0, 'Time-Wise narrow empty window (03:00-03:05) filters out non-matching bills');

    $posTimeHist = xlReq('GET', "{$baseUrl}/pos/history?date={$today}&time_from=00:00&time_to=23:59", $jwtAdminA);
    xlOk($posTimeHist['status'] === 200, 'POS /history time_from + time_to filter returns 200 OK');

    // [4] Cross-Tenant Isolation
    echo "\n[4] Cross-Tenant Isolation\n";
    if ($jwtAdminB && !empty($bills)) {
        $tenantABillNo = $bills[0]['bill_no'];
        $bRes = xlReq('GET', "{$baseUrl}/reports/billing-export?date={$today}", $jwtAdminB);
        $bBillNos = array_column($bRes['json']['data']['bills'] ?? [], 'bill_no');
        xlOk($bRes['status'] === 200 && !in_array($tenantABillNo, $bBillNos, true), 'Tenant B export NEVER sees Tenant A bills');
    }
} finally {
    foreach ($tempUsers as $uid) {
        try {
            $db->execute("DELETE FROM dbo.audit_logs WHERE performed_by = :uid", ['uid' => $uid]);
            $db->execute("DELETE FROM dbo.users WHERE id = :uid", ['uid' => $uid]);
        } catch (Throwable) {}
    }
    proc_terminate($proc);
    foreach ($pipes as $p) {
        if (is_resource($p)) fclose($p);
    }
    proc_close($proc);
}

echo "\n=================================================================\n";
echo "  EXCEL EXPORT E2E RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);
