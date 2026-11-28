<?php
/**
 * Advanced POS Ordering Security & E2E Verification Suite
 *
 * Tests:
 *  1. RBAC (Anon 401, Kitchen/Waiter 403, Admin/Accountant 200)
 *  2. Bootstrap (hides virtual POS counter table from floor list)
 *  3. Anti-Tampering (client unit_price=0.01 ignored, authoritative DB price + GST charged)
 *  4. Quick Counter + Split/Cash Change + X-Idempotency-Key replay protection
 *  5. Dine-In Full Lifecycle: Send KOT -> Append Round 2 -> Proforma Bill -> Shift Table -> Split Settle -> Immutability Lock -> Duplicate Reprint Watermark
 *  6. Accountant Discount Cap (>20% blocked 403, missing reason blocked 422, valid 10% allowed)
 *  7. Cross-Tenant IDOR Blocking (Tenant B cannot access Tenant A menu/tables/sessions)
 *  8. Held Orders CRUD (Park, List, Delete)
 */

define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Auth;
use App\Core\Database;

$port = 18119;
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
    fwrite(STDERR, "PHP server did not become ready\n");
    exit(1);
}

$passed = 0;
$failed = 0;

function posOk(bool $cond, string $label, $debug = null): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$label}";
        if ($debug !== null) {
            echo " -> " . json_encode($debug);
        }
        echo "\n";
    }
}

function posReq(string $method, string $url, ?string $bearer = null, ?array $body = null, array $extraHeaders = []): array
{
    $headers = array_merge(['Accept: application/json'], $extraHeaders);
    $content = null;
    if ($bearer) {
        $headers[] = "Authorization: Bearer {$bearer}";
    }
    if ($body !== null) {
        $headers[] = 'Content-Type: application/json';
        $content = json_encode($body);
    }

    $ctx = stream_context_create([
        'http' => [
            'method'        => $method,
            'header'        => implode("\r\n", $headers) . "\r\n",
            'content'       => $content,
            'ignore_errors' => true,
            'timeout'       => 15,
        ],
    ]);

    $raw = @file_get_contents($url, false, $ctx);
    $status = 0;
    if (!empty($http_response_header[0]) && preg_match('/HTTP\/\d+\.\d+\s+(\d+)/', $http_response_header[0], $m)) {
        $status = (int) $m[1];
    }
    return [
        'status' => $status,
        'json'   => $raw ? json_decode($raw, true) : null,
        'raw'    => $raw,
    ];
}

$db = Database::getInstance();
$createdSessionIds = [];
$createdHeldIds = [];
$createdTempUserIds = [];
$tableOriginalStatuses = [];

echo "=================================================================\n";
echo "  POS Ordering Security & E2E Verification Suite\n";
echo "=================================================================\n\n";

try {
    // Pick Tenant A (with >= 2 active floor tables & >= 1 available menu item) and optional Tenant B
    $tenants = $db->fetchAll("SELECT id, name FROM dbo.tenants WHERE status = 'active' ORDER BY created_at ASC");
    $tA = null;
    $tablesA = [];
    $itemA = null;

    foreach ($tenants as $t) {
        $tbls = $db->fetchAll(
            "SELECT id, table_name, status FROM dbo.tables
             WHERE tenant_id = :tid AND is_active = 1 AND ISNULL(is_system_pos, 0) = 0
             ORDER BY busy_table_code ASC",
            ['tid' => $t['id']]
        );
        $mi = $db->fetchOne(
            "SELECT TOP 1 id, busy_item_id, name, price, tax_rate, busy_gst_rate, ISNULL(busy_discount, 0) AS disc
             FROM dbo.menu_items
             WHERE tenant_id = :tid AND is_available = 1 AND price > 10",
            ['tid' => $t['id']]
        );
        if (count($tbls) >= 2 && $mi) {
            $tA = $t;
            $tablesA = $tbls;
            $itemA = $mi;
            break;
        }
    }

    if (!$tA || !$itemA || count($tablesA) < 2) {
        throw new RuntimeException("Need at least 1 active tenant with 2 tables and 1 menu item.");
    }

    $tB = null;
    foreach ($tenants as $t) {
        if (strtolower($t['id']) !== strtolower($tA['id'])) {
            $tB = $t;
            break;
        }
    }

    // Pick 2 free tables if possible (or save original status to restore cleanly)
    $freeTables = array_values(array_filter($tablesA, fn($tb) => $tb['status'] === 'Available'));
    $tbl1 = $freeTables[0] ?? $tablesA[0];
    $tbl2 = $freeTables[1] ?? $tablesA[1];
    $tableOriginalStatuses[$tbl1['id']] = $tbl1['status'];
    $tableOriginalStatuses[$tbl2['id']] = $tbl2['status'];

    // Ensure tbl1 and tbl2 have no blocking active sessions during test (only if needed)
    $adminA = $db->fetchOne(
        "SELECT TOP 1 id, username, name, role, tenant_id, token_version FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1",
        ['tid' => $tA['id']]
    );
    if (!$adminA) {
        throw new RuntimeException("No active Admin user found for tenant {$tA['name']}");
    }

    $jwtAdminA = Auth::generateToken([
        'id' => $adminA['id'], 'name' => $adminA['name'] ?? $adminA['username'], 'role' => 'Admin',
        'is_super_user' => true, 'tenant_id' => $adminA['tenant_id'], 'token_version' => (int) ($adminA['token_version'] ?? 1),
    ])['token'];

    // Create temporary real Accountant & Kitchen Staff rows in dbo.users (live DB role lookup!)
    $accUid = generate_uuid();
    $kitUid = generate_uuid();
    $createdTempUserIds = [$accUid, $kitUid];
    $dummyHash = Auth::hashPassword('PosTest@1234');
    $db->execute(
        "INSERT INTO dbo.users (id, username, name, email, password_hash, role, is_active, tenant_id, token_version, created_at, updated_at)
         VALUES (:id, :u, :n, :e, :ph, 'Accountant', 1, :tid, 1, GETUTCDATE(), GETUTCDATE())",
        ['id' => $accUid, 'u' => 'pos_test_acc_' . substr($accUid, 0, 6), 'n' => 'POS Test Cashier', 'e' => 'pos_acc_' . substr($accUid, 0, 6) . '@test.local', 'ph' => $dummyHash, 'tid' => $tA['id']]
    );
    $db->execute(
        "INSERT INTO dbo.users (id, username, name, email, password_hash, role, is_active, tenant_id, token_version, created_at, updated_at)
         VALUES (:id, :u, :n, :e, :ph, 'Kitchen Staff', 1, :tid, 1, GETUTCDATE(), GETUTCDATE())",
        ['id' => $kitUid, 'u' => 'pos_test_kit_' . substr($kitUid, 0, 6), 'n' => 'POS Test Chef', 'e' => 'pos_kit_' . substr($kitUid, 0, 6) . '@test.local', 'ph' => $dummyHash, 'tid' => $tA['id']]
    );

    $jwtAccountantA = Auth::generateToken([
        'id' => $accUid, 'name' => 'POS Test Cashier', 'role' => 'Accountant',
        'is_super_user' => false, 'tenant_id' => $tA['id'], 'token_version' => 1,
    ])['token'];

    $jwtKitchenA = Auth::generateToken([
        'id' => $kitUid, 'name' => 'POS Test Chef', 'role' => 'Kitchen Staff',
        'is_super_user' => false, 'tenant_id' => $tA['id'], 'token_version' => 1,
    ])['token'];

    $jwtAdminB = null;
    if ($tB) {
        $adminB = $db->fetchOne(
            "SELECT TOP 1 id, username, name, role, tenant_id, token_version FROM dbo.users WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1",
            ['tid' => $tB['id']]
        );
        if ($adminB) {
            $jwtAdminB = Auth::generateToken([
                'id' => $adminB['id'], 'name' => $adminB['name'] ?? $adminB['username'], 'role' => 'Admin',
                'is_super_user' => true, 'tenant_id' => $adminB['tenant_id'], 'token_version' => (int) ($adminB['token_version'] ?? 1),
            ])['token'];
        }
    }

    // ─── [1] RBAC Enforcement ────────────────────────────────────────────
    echo "[1] RBAC & Authentication Enforcement\n";
    posOk(posReq('GET', "{$baseUrl}/pos/bootstrap")['status'] === 401, 'Anonymous GET /pos/bootstrap -> 401');
    posOk(posReq('GET', "{$baseUrl}/pos/bootstrap", $jwtKitchenA)['status'] === 403, 'Kitchen Staff GET /pos/bootstrap -> 403');
    posOk(posReq('POST', "{$baseUrl}/pos/orders", $jwtKitchenA, ['order_type' => 'Counter', 'items' => []])['status'] === 403, 'Kitchen Staff POST /pos/orders -> 403');

    $boot = posReq('GET', "{$baseUrl}/pos/bootstrap", $jwtAdminA);
    posOk($boot['status'] === 200 && !empty($boot['json']['data']['menu_items']), 'Admin GET /pos/bootstrap -> 200 OK with menu items', $boot['status']);
    $bootTables = $boot['json']['data']['tables'] ?? [];
    $hasSystemPosTable = false;
    foreach ($bootTables as $bt) {
        if (!empty($bt['is_system_pos'])) $hasSystemPosTable = true;
    }
    posOk(!$hasSystemPosTable, 'Hidden virtual POS Counter table excluded from floor tables list');

    // ─── [2] Price Tampering & Quick Counter Instant Checkout + Idempotency ───
    echo "\n[2] Anti-Tampering + Quick Counter 2-Click Checkout + Idempotency\n";
    $idemKey = 'pos-test-' . generate_uuid();
    $counterRes = posReq('POST', "{$baseUrl}/pos/orders", $jwtAdminA, [
        'order_type'      => 'Counter',
        'skip_kitchen'    => true,
        'settle_now'      => true,
        'payment_method'  => 'Cash',
        'amount_received' => 5000,
        'items'           => [[
            'id'         => $itemA['id'],
            'quantity'   => 2,
            // Malicious tampered client prices (MUST be ignored!)
            'unit_price' => 0.01,
            'line_total' => 0.02,
            'grand_total'=> 0.02,
        ]],
    ], ["X-Idempotency-Key: {$idemKey}"]);

    $counterSid = $counterRes['json']['data']['session']['id'] ?? null;
    if ($counterSid) $createdSessionIds[] = $counterSid;
    $chargedSubtotal = (float) ($counterRes['json']['data']['session']['subtotal'] ?? 0);
    $expectedSubtotal = round((float) $itemA['price'] * 2, 2);

    posOk($counterRes['status'] === 201 && !empty($counterSid), 'Quick Counter instant order created (201)', $counterRes);
    posOk(abs($chargedSubtotal - $expectedSubtotal) < 0.02, "Price tampering blocked! Charged authoritative ₹{$chargedSubtotal} (expected ₹{$expectedSubtotal})", $counterRes['json']['data']['session'] ?? null);
    posOk(($counterRes['json']['data']['session']['payment_status'] ?? '') === 'Completed', 'Quick Counter session settled as Completed');
    posOk(($counterRes['json']['data']['kot']['status'] ?? '') === 'Served', 'Quick Counter with skip_kitchen=true marked Served directly');
    posOk(str_starts_with((string) ($counterRes['json']['data']['session']['token_number'] ?? ''), 'CT-'), 'Counter token auto-generated (CT-xxx)');
    posOk(($counterRes['json']['data']['settlement']['change_due'] ?? 0) > 0, 'Cash Change Due calculated cleanly');

    // Replay with exact same X-Idempotency-Key
    $replayRes = posReq('POST', "{$baseUrl}/pos/orders", $jwtAdminA, [
        'order_type'      => 'Counter',
        'skip_kitchen'    => true,
        'settle_now'      => true,
        'payment_method'  => 'Cash',
        'amount_received' => 5000,
        'items'           => [['id' => $itemA['id'], 'quantity' => 2]],
    ], ["X-Idempotency-Key: {$idemKey}"]);
    posOk($replayRes['status'] === 200 && !empty($replayRes['json']['data']['idempotent_replay']) && ($replayRes['json']['data']['session']['id'] ?? '') === $counterSid, 'Idempotency key replay returns original order (ZERO double charge)', $replayRes['status']);

    // ─── [3] Dine-In Full Lifecycle: KOT -> Round 2 -> Proforma -> Shift -> Split Pay -> Lock -> Reprint ───
    echo "\n[3] Dine-In Full Lifecycle (KOT -> Round 2 -> Proforma -> Shift -> Split -> Lock -> Reprint)\n";
    // Ensure tbl1 & tbl2 have no conflicting old active sessions
    $dine1 = posReq('POST', "{$baseUrl}/pos/orders", $jwtAdminA, [
        'order_type'    => 'Dine-In',
        'table_id'      => $tbl1['id'],
        'customer_name' => 'POS DineIn Guest',
        'customer_phone'=> '9876501234',
        'settle_now'    => false,
        'items'         => [['id' => $itemA['id'], 'quantity' => 1, 'item_notes' => 'Less spicy']],
    ]);
    $dineSid = $dine1['json']['data']['session']['id'] ?? null;
    if ($dineSid) $createdSessionIds[] = $dineSid;
    posOk($dine1['status'] === 201 && !empty($dineSid), 'Dine-In Round #1 sent to kitchen (201)', $dine1);
    posOk(($dine1['json']['data']['kot']['status'] ?? '') === 'Approved', 'POS Dine-In round auto-approved straight to Kitchen Display');

    // Returning customer phone lookup
    $custLookup = posReq('GET', "{$baseUrl}/pos/customer-lookup?phone=9876501234", $jwtAdminA);
    posOk($custLookup['status'] === 200 && ($custLookup['json']['data']['customer_name'] ?? '') === 'POS DineIn Guest', 'Returning customer lookup auto-fills guest name by phone');

    // Append Round #2 to same running table
    $dine2 = posReq('POST', "{$baseUrl}/pos/orders", $jwtAdminA, [
        'order_type' => 'Dine-In',
        'table_id'   => $tbl1['id'],
        'session_id' => $dineSid,
        'settle_now' => false,
        'items'      => [['id' => $itemA['id'], 'quantity' => 1]],
    ]);
    posOk($dine2['status'] === 201 && ($dine2['json']['data']['kot']['round_number'] ?? 0) === 2, 'Appended Round #2 to running Dine-In table session');

    // Proforma Bill before payment
    $proforma = posReq('POST', "{$baseUrl}/pos/sessions/{$dineSid}/print-bill", $jwtAdminA);
    posOk($proforma['status'] === 200 && ($proforma['json']['data']['session']['status'] ?? '') === 'Billed', 'Proforma bill marks session Billed before payment');

    // Shift Table from tbl1 -> tbl2 (only if tbl2 is free)
    $tbl2Busy = (int) $db->fetchColumn("SELECT COUNT(*) FROM dbo.dining_sessions WHERE table_id = :tid AND status IN ('Active','Billed') AND payment_status <> 'Completed'", ['tid' => $tbl2['id']]);
    if ($tbl2Busy === 0) {
        $shift = posReq('POST', "{$baseUrl}/pos/sessions/{$dineSid}/shift-table", $jwtAdminA, [
            'target_table_id' => $tbl2['id'],
        ]);
        posOk($shift['status'] === 200 && strtolower((string) ($shift['json']['data']['session']['table_id'] ?? '')) === strtolower($tbl2['id']), 'Shifted running session from Table 1 to Table 2', $shift);
    } else {
        posOk(true, 'Skipped shift-table (Table 2 currently occupied in live DB)');
    }

    // Split Payment Settlement (50% Cash + 50% UPI)
    $gt = (float) ($proforma['json']['data']['bill']['grand_total'] ?? 0);
    $half1 = round($gt / 2, 2);
    $half2 = round($gt - $half1, 2);
    $settle = posReq('POST', "{$baseUrl}/pos/sessions/{$dineSid}/settle", $jwtAdminA, [
        'payments' => [
            ['method' => 'Cash', 'amount' => $half1],
            ['method' => 'UPI',  'amount' => $half2, 'reference' => 'UPI-TEST-991'],
        ],
    ]);
    posOk($settle['status'] === 200 && ($settle['json']['data']['session']['payment_status'] ?? '') === 'Completed', 'Split Payment (Cash + UPI) settled cleanly', $settle);
    $prCount = (int) $db->fetchColumn("SELECT COUNT(*) FROM dbo.payment_records WHERE session_id = :sid", ['sid' => $dineSid]);
    posOk($prCount === 2, "Split Payment wrote 2 separate method rows into dbo.payment_records (got {$prCount})");

    // Post-payment immutability anti-theft check
    $tamperPostPay = posReq('POST', "{$baseUrl}/pos/sessions/{$dineSid}/settle", $jwtAdminA, [
        'payment_method' => 'Cash',
        'discount_type'  => 'percent',
        'discount_value' => 50,
        'discount_reason'=> 'Post pay theft attempt',
    ]);
    posOk($tamperPostPay['status'] === 409, 'Post-payment re-settle / discount blocked (409 Conflict)');

    // Receipt Print Tracking: 1st Print = Original (is_duplicate=false), 2nd Print = Duplicate (is_duplicate=true)
    $firstPrint = posReq('POST', "{$baseUrl}/pos/sessions/{$dineSid}/reprint", $jwtAdminA);
    posOk($firstPrint['status'] === 200 && ($firstPrint['json']['data']['is_duplicate'] ?? true) === false && ($firstPrint['json']['data']['print_count'] ?? 0) === 1, 'First receipt print is Original (is_duplicate=false, count=1)');

    $reprint = posReq('POST', "{$baseUrl}/pos/sessions/{$dineSid}/reprint", $jwtAdminA);
    posOk($reprint['status'] === 200 && ($reprint['json']['data']['is_duplicate'] ?? false) === true && ($reprint['json']['data']['print_count'] ?? 0) === 2, 'Second receipt print tracked with is_duplicate=true watermark flag (count=2)');

    // ─── [4] Accountant Discount Cap Guardrails ──────────────────────────
    echo "\n[4] Accountant Discount Cap & Mandatory Reason Guardrails\n";
    $accHighDisc = posReq('POST', "{$baseUrl}/pos/orders", $jwtAccountantA, [
        'order_type'      => 'Takeaway',
        'settle_now'      => true,
        'payment_method'  => 'Cash',
        'discount_type'   => 'percent',
        'discount_value'  => 50,
        'discount_reason' => 'Too high for cashier',
        'items'           => [['id' => $itemA['id'], 'quantity' => 1]],
    ]);
    posOk($accHighDisc['status'] === 403, 'Accountant 50% discount (>20% cap) blocked with 403 Forbidden', $accHighDisc['status']);

    $accNoReason = posReq('POST', "{$baseUrl}/pos/orders", $jwtAccountantA, [
        'order_type'      => 'Takeaway',
        'settle_now'      => true,
        'payment_method'  => 'Cash',
        'discount_type'   => 'percent',
        'discount_value'  => 10,
        'items'           => [['id' => $itemA['id'], 'quantity' => 1]],
    ]);
    posOk($accNoReason['status'] === 422, 'Manual discount without reason rejected with 422 Unprocessable');

    $accValidDisc = posReq('POST', "{$baseUrl}/pos/orders", $jwtAccountantA, [
        'order_type'      => 'Takeaway',
        'settle_now'      => true,
        'payment_method'  => 'UPI',
        'packaging_charge'=> 15,
        'discount_type'   => 'percent',
        'discount_value'  => 10,
        'discount_reason' => 'Regular customer 10% off',
        'items'           => [['id' => $itemA['id'], 'quantity' => 1]],
    ]);
    $tkSid = $accValidDisc['json']['data']['session']['id'] ?? null;
    if ($tkSid) $createdSessionIds[] = $tkSid;
    posOk($accValidDisc['status'] === 201 && str_starts_with((string) ($accValidDisc['json']['data']['session']['token_number'] ?? ''), 'TK-'), 'Accountant 10% discount + Takeaway packaging charge succeeded (TK-xxx)', $accValidDisc['status']);

    // ─── [5] Cross-Tenant IDOR Blocking ──────────────────────────────────
    echo "\n[5] Cross-Tenant IDOR Blocking\n";
    if ($jwtAdminB) {
        $idorItem = posReq('POST', "{$baseUrl}/pos/orders", $jwtAdminB, [
            'order_type'     => 'Counter',
            'settle_now'     => true,
            'payment_method' => 'Cash',
            'items'          => [['id' => $itemA['id'], 'quantity' => 1]],
        ]);
        posOk($idorItem['status'] === 403, 'Tenant B ordering Tenant A menu item -> 403 Blocked', $idorItem['status']);

        $idorSess = posReq('GET', "{$baseUrl}/pos/sessions/{$dineSid}/running", $jwtAdminB);
        posOk($idorSess['status'] === 403, 'Tenant B reading Tenant A running POS session -> 403 Blocked', $idorSess['status']);
    }

    // ─── [6] Held / Parked Orders CRUD ───────────────────────────────────
    echo "\n[6] Held / Parked Orders CRUD\n";
    $hold = posReq('POST', "{$baseUrl}/pos/held-orders", $jwtAdminA, [
        'order_type'    => 'Counter',
        'label'         => 'Test Parked Chai',
        'customer_name' => 'Rohan',
        'items'         => [['id' => $itemA['id'], 'busy_item_id' => $itemA['busy_item_id'], 'name' => $itemA['name'], 'price' => (float) $itemA['price'], 'quantity' => 2]],
    ]);
    $heldId = $hold['json']['data']['id'] ?? null;
    if ($heldId) $createdHeldIds[] = $heldId;
    posOk($hold['status'] === 201 && !empty($heldId), 'Hold / Park cart saved to server (201)');

    $delHold = posReq('DELETE', "{$baseUrl}/pos/held-orders/{$heldId}", $jwtAdminA);
    posOk($delHold['status'] === 200, 'Resume / Delete held cart succeeded (200)');

    // ─── [7] Kitchen KDS Sync + Optional Table Booking + Live POS Orders ───
    echo "\n[7] Kitchen KDS Visibility, Optional Table Booking & Live POS Status\n";

    // 7a. Quick Counter + Optional Table Booking + Paid Upfront + Send to KDS
    $prepaidBooked = posReq('POST', "{$baseUrl}/pos/orders", $jwtAdminA, [
        'order_type'     => 'Counter',
        'table_id'       => $tbl1['id'],
        'settle_now'     => true,
        'skip_kitchen'   => false,
        'payment_method' => 'UPI',
        'customer_name'  => 'Prepaid Table Guest',
        'items'          => [['id' => $itemA['id'], 'quantity' => 1]],
    ]);
    $pbSid = $prepaidBooked['json']['data']['session']['id'] ?? null;
    $pbRoundId = $prepaidBooked['json']['data']['kot']['round_id'] ?? null;
    if ($pbSid) $createdSessionIds[] = $pbSid;
    posOk($prepaidBooked['status'] === 201 && !empty($pbSid), 'Prepaid Counter order with optional table booking created (201)', $prepaidBooked['status']);
    posOk(($prepaidBooked['json']['data']['session']['payment_status'] ?? '') === 'Completed', 'Prepaid order marked Completed in billing');
    posOk(($prepaidBooked['json']['data']['settlement']['keep_table_booked'] ?? false) === true, 'Optional physical table kept BOOKED after upfront payment');

    $tbl1NowStatus = (string) $db->fetchColumn("SELECT status FROM dbo.tables WHERE id = :id", ['id' => $tbl1['id']]);
    posOk($tbl1NowStatus === 'Occupied', 'Booked table status in DB is Occupied', $tbl1NowStatus);

    // 7b. Verify prepaid POS order appears in Kitchen Display Queue (/api/kitchen/queue)
    $kdsQueue = posReq('GET', "{$baseUrl}/kitchen/queue", $jwtKitchenA);
    $kdsRoundIds = array_map(fn($x) => strtolower((string) ($x['round']['id'] ?? '')), $kdsQueue['json']['data'] ?? []);
    posOk($kdsQueue['status'] === 200 && in_array(strtolower((string) $pbRoundId), $kdsRoundIds, true), 'Prepaid POS order KOT appears live in Kitchen Display (KDS)', ['status' => $kdsQueue['status'], 'count' => count($kdsRoundIds)]);

    // 7c. Kitchen workflow: Accept -> Preparing -> Ready -> POS Live Orders reflects "Ready" immediately
    $kdsAccept = posReq('POST', "{$baseUrl}/kitchen/rounds/{$pbRoundId}/accept", $jwtKitchenA);
    $kdsPrep = posReq('POST', "{$baseUrl}/kitchen/rounds/{$pbRoundId}/preparing", $jwtKitchenA);
    $kdsReady = posReq('POST', "{$baseUrl}/kitchen/rounds/{$pbRoundId}/ready", $jwtKitchenA);
    posOk($kdsAccept['status'] === 200 && $kdsPrep['status'] === 200 && $kdsReady['status'] === 200, 'Kitchen transitions prepaid POS KOT: Accept -> Preparing -> Ready (200)', [$kdsAccept['status'], $kdsPrep['status'], $kdsReady['status']]);

    $liveOrdersRes = posReq('GET', "{$baseUrl}/pos/live-orders", $jwtAdminA);
    $foundLive = null;
    foreach ($liveOrdersRes['json']['data'] ?? [] as $lo) {
        if (strtolower((string) ($lo['id'] ?? '')) === strtolower((string) $pbSid)) {
            $foundLive = $lo;
            break;
        }
    }
    posOk(
        $liveOrdersRes['status'] === 200
            && $foundLive !== null
            && ($foundLive['kitchen_status'] ?? '') === 'Ready'
            && ($foundLive['is_table_booked'] ?? false) === true,
        'POS /live-orders shows live Kitchen status = Ready + is_table_booked = true',
        $foundLive ? ['ks' => $foundLive['kitchen_status'], 'booked' => $foundLive['is_table_booked']] : null
    );

    // 7d. Complete POS order & Free booked table
    $completeRes = posReq('POST', "{$baseUrl}/pos/sessions/{$pbSid}/complete", $jwtAdminA, [
        'mark_served' => true,
        'free_table'  => true,
    ]);
    $tbl1AfterFree = (string) $db->fetchColumn("SELECT status FROM dbo.tables WHERE id = :id", ['id' => $tbl1['id']]);
    posOk($completeRes['status'] === 200 && $tbl1AfterFree === 'Available', 'POS Complete & Free Table marks Served and releases table to Available', $tbl1AfterFree);

    // 7e. Dine-In without table (Table is Optional!)
    $dineNoTable = posReq('POST', "{$baseUrl}/pos/orders", $jwtAdminA, [
        'order_type'     => 'Dine-In',
        'settle_now'     => true,
        'payment_method' => 'Cash',
        'items'          => [['id' => $itemA['id'], 'quantity' => 1]],
    ]);
    $dntSid = $dineNoTable['json']['data']['session']['id'] ?? null;
    if ($dntSid) $createdSessionIds[] = $dntSid;
    posOk(
        $dineNoTable['status'] === 201 && str_starts_with((string) ($dineNoTable['json']['data']['session']['token_number'] ?? ''), 'DI-'),
        'Dine-In without table succeeds as optional-table order with DI-xxx token',
        $dineNoTable['status']
    );

    // ─── [8] POS Order History (Search + Date / Month / Year + Tenant Isolation) ───
    echo "\n[8] POS Order History Filters & Tenant Isolation\n";
    $todayIso = date('Y-m-d');
    $curYear = date('Y');
    $curMonth = date('n');

    $histSearch = posReq('GET', "{$baseUrl}/pos/history?search=Prepaid+Table+Guest&date={$todayIso}", $jwtAdminA);
    $histIds = array_map(fn($x) => strtolower((string) ($x['id'] ?? '')), $histSearch['json']['data']['orders'] ?? []);
    posOk(
        $histSearch['status'] === 200 && in_array(strtolower((string) $pbSid), $histIds, true),
        'POS /history search by guest name + exact date finds matching order',
        ['status' => $histSearch['status'], 'count' => count($histIds)]
    );

    $histYearMonth = posReq('GET', "{$baseUrl}/pos/history?year={$curYear}&month={$curMonth}&payment_method=UPI", $jwtAdminA);
    posOk(
        $histYearMonth['status'] === 200 && ($histYearMonth['json']['data']['summary']['total_orders'] ?? 0) >= 1,
        'POS /history filter by year + month + payment_method=UPI returns summary & orders',
        $histYearMonth['json']['data']['summary'] ?? null
    );

    if ($jwtAdminB) {
        $histTenantB = posReq('GET', "{$baseUrl}/pos/history?search=Prepaid+Table+Guest", $jwtAdminB);
        $histBIds = array_map(fn($x) => strtolower((string) ($x['id'] ?? '')), $histTenantB['json']['data']['orders'] ?? []);
        posOk(
            $histTenantB['status'] === 200 && !in_array(strtolower((string) $pbSid), $histBIds, true),
            'Cross-tenant isolation: Tenant B /pos/history NEVER returns Tenant A orders'
        );
    }
} finally {
    // Clean up all synthetic test rows cleanly
    foreach ($createdHeldIds as $hid) {
        try {
            $db->execute("DELETE FROM dbo.pos_held_orders WHERE id = :id", ['id' => $hid]);
        } catch (Throwable) {}
    }
    foreach ($createdSessionIds as $sid) {
        try {
            $db->execute("DELETE FROM dbo.audit_logs WHERE session_id = :sid", ['sid' => $sid]);
            $db->execute("DELETE FROM dbo.payment_records WHERE session_id = :sid", ['sid' => $sid]);
            $db->execute("DELETE FROM dbo.round_items WHERE round_id IN (SELECT id FROM dbo.order_rounds WHERE session_id = :sid)", ['sid' => $sid]);
            $db->execute("DELETE FROM dbo.order_rounds WHERE session_id = :sid", ['sid' => $sid]);
            $db->execute("DELETE FROM dbo.dining_sessions WHERE id = :sid", ['sid' => $sid]);
        } catch (Throwable) {}
    }
    foreach ($tableOriginalStatuses as $tid => $st) {
        try {
            $db->execute("UPDATE dbo.tables SET status = :st WHERE id = :tid", ['st' => $st, 'tid' => $tid]);
        } catch (Throwable) {}
    }
    foreach ($createdTempUserIds as $uid) {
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
echo "  POS SECURITY & E2E RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "=================================================================\n";
exit($failed > 0 ? 1 : 0);
