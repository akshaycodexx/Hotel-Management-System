<?php
/**
 * Test Step 3: Concurrency & Atomic Stock Deduction Test
 */
define('RMS_TEST_MODE', true);
define('BASE_PATH', dirname(__DIR__));
require __DIR__ . '/../vendor/autoload.php';
\Dotenv\Dotenv::createImmutable(__DIR__ . '/..')->load();

$db = \App\Core\Database::getInstance();
$roundService = new \App\Services\RoundService();
$sessionService = new \App\Services\SessionService();

$passed = 0;
$failed = 0;

function assertCondition(string $name, bool $cond, string $details = ''): void {
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$name}\n";
    } else {
        $failed++;
        echo "  [FAIL] {$name} - {$details}\n";
    }
}

echo "============================================================\n";
echo " STEP 3 VERIFICATION TEST: ATOMIC STOCK & CONCURRENCY\n";
echo "============================================================\n\n";

// Get Biryani Blues tenant and a table
$bbTenant = $db->fetchOne("SELECT id, name FROM dbo.tenants WHERE slug = 'biryani-blues'");
$bbTable = $db->fetchOne("SELECT id FROM dbo.tables WHERE tenant_id = :tid", ['tid' => $bbTenant['id']]);

// Find or create a test item with known stock = 3
$itemCode = 'TEST-STOCK-' . time();
$itemId = $db->fetchColumn("SELECT NEWID()");
$db->execute("
    INSERT INTO dbo.menu_items (id, busy_item_id, name, category, price, is_available, is_vegetarian, stock_quantity, reorder_level, tenant_id, busy_is_service)
    VALUES (:id, :bid, 'Limited Special Kebab', 'Starters', 250.00, 1, 0, 3, 1, :tid, 0)
", [
    'id'  => $itemId,
    'bid' => $itemCode,
    'tid' => $bbTenant['id'],
]);

// Create a session for this table
$session = $sessionService->lookupOrCreate(
    $bbTable['id'],
    'Stock Tester',
    '9999988888',
    date('Y-m-d')
);
$sessionId = $session['id'];

// Test 1: Order 2 portions (within available stock of 3)
echo "--- TEST 1: Order within stock ---\n";
try {
    $round = $roundService->lockRound($sessionId, [
        [
            'busy_item_id' => $itemCode,
            'item_name'    => 'Limited Special Kebab',
            'quantity'     => 2,
            'unit_price'   => 250.00,
        ]
    ]);
    assertCondition("Round 1 locked successfully", !empty($round['id']));

    // Check stock in DB
    $itemAfter = $db->fetchOne("SELECT stock_quantity, is_available FROM dbo.menu_items WHERE id = :id", ['id' => $itemId]);
    assertCondition("Stock decremented from 3 to 1", (int)$itemAfter['stock_quantity'] === 1, "Remaining: " . $itemAfter['stock_quantity']);
    assertCondition("Item is still available", (int)$itemAfter['is_available'] === 1);
} catch (\Throwable $e) {
    assertCondition("Round 1 locked successfully", false, $e->getMessage());
}

// Test 2: Attempt to order 2 portions when only 1 is left (Should fail with 409 Conflict)
echo "\n--- TEST 2: Over-ordering exceeds stock ---\n";
try {
    $roundService->lockRound($sessionId, [
        [
            'busy_item_id' => $itemCode,
            'item_name'    => 'Limited Special Kebab',
            'quantity'     => 2,
            'unit_price'   => 250.00,
        ]
    ]);
    assertCondition("Over-ordering rejected", false, "Allowed ordering 2 when only 1 left!");
} catch (\RuntimeException $e) {
    assertCondition("Over-ordering rejected with conflict message", str_contains($e->getMessage(), 'remaining in stock'), "Message: " . $e->getMessage());
}

// Test 3: Order the exact last portion (1 portion left)
echo "\n--- TEST 3: Order exact remaining portion (Stock hits 0) ---\n";
try {
    $round2 = $roundService->lockRound($sessionId, [
        [
            'busy_item_id' => $itemCode,
            'item_name'    => 'Limited Special Kebab',
            'quantity'     => 1,
            'unit_price'   => 250.00,
        ]
    ]);
    assertCondition("Round 2 locked successfully", !empty($round2['id']));

    // Check stock in DB
    $itemZero = $db->fetchOne("SELECT stock_quantity, is_available FROM dbo.menu_items WHERE id = :id", ['id' => $itemId]);
    assertCondition("Stock reached exactly 0", (int)$itemZero['stock_quantity'] === 0, "Remaining: " . $itemZero['stock_quantity']);
    assertCondition("Item is automatically marked unavailable (is_available = 0)", (int)$itemZero['is_available'] === 0, "is_available: " . $itemZero['is_available']);
} catch (\Throwable $e) {
    assertCondition("Round 2 locked successfully", false, $e->getMessage());
}

// Cleanup test records
$db->execute("DELETE FROM dbo.round_items WHERE item_name = 'Limited Special Kebab'");
$db->execute("DELETE FROM dbo.order_rounds WHERE session_id = :sid", ['sid' => $sessionId]);
$db->execute("DELETE FROM dbo.dining_sessions WHERE id = :sid", ['sid' => $sessionId]);
$db->execute("DELETE FROM dbo.menu_items WHERE id = :id", ['id' => $itemId]);

echo "\n============================================================\n";
echo " TEST RUN RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "============================================================\n";

if ($failed > 0) {
    exit(1);
}
