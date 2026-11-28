<?php
/**
 * Test Step 1 & 2: Customer Menu Scoping & Security Hardening
 */

declare(strict_types=1);

define('RMS_TEST_MODE', true);
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';
$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

use App\Core\Database;
use App\Core\Auth;
use App\Core\Request;
use App\Services\MenuService;
use App\Services\TableService;

$db = Database::getInstance();
$passed = 0;
$failed = 0;

function assertCondition(string $name, bool $condition, string $detail = ''): void {
    global $passed, $failed;
    if ($condition) {
        $passed++;
        echo "  [PASS] {$name}" . ($detail ? " ({$detail})" : '') . "\n";
    } else {
        $failed++;
        echo "  [FAIL] {$name}" . ($detail ? " ({$detail})" : '') . "\n";
    }
}

echo "============================================================\n";
echo " STEP 1 & 2 VERIFICATION TEST: MENU SCOPING & SECURITY\n";
echo "============================================================\n\n";

$tenantBB = $db->fetchOne("SELECT id, name, slug FROM dbo.tenants WHERE slug = 'biryani-blues'");
$userBB = $db->fetchOne("SELECT id, username, role, tenant_id FROM dbo.users WHERE username = 'bb-admin'");
$tokenBB = Auth::generateToken([
    'id'          => $userBB['id'],
    'name'        => $userBB['username'],
    'role'        => $userBB['role'],
    'tenant_id'   => $userBB['tenant_id'],
    'tenant_name' => $tenantBB['name'],
    'tenant_slug' => $tenantBB['slug'],
]);

$bbTable = $db->fetchOne("SELECT TOP 1 id, table_name, tenant_id FROM dbo.tables WHERE tenant_id = :tid", ['tid' => $tenantBB['id']]);
$mainTable = $db->fetchOne("SELECT TOP 1 id, table_name, tenant_id FROM dbo.tables WHERE tenant_id = '11111111-1111-1111-1111-111111111111'");

$menuService = new MenuService();
$tableService = new TableService();

// -------------------------------------------------------------
// TEST 1: Unauthenticated Customer Menu Scoping via table_id
// -------------------------------------------------------------
echo "--- TEST 1: Unauthenticated Diner Menu Scoping ---\n";
unset($_SERVER['HTTP_AUTHORIZATION']);
Request::reset();
Auth::logout();

// Customer scans Biryani Blues Table
$bbMenuItems = $menuService->getItems(['table_id' => $bbTable['id']]);
$bbItemNames = array_column($bbMenuItems['items'], 'name');
assertCondition("Customer at BB Table receives menu items", count($bbMenuItems['items']) > 0, "Count: " . count($bbMenuItems['items']));
assertCondition("Customer at BB Table sees 'Hyderabadi Chicken Dum Biryani'", in_array('Hyderabadi Chicken Dum Biryani', $bbItemNames, true));

// Customer scans Main Restaurant Table
$mainMenuItems = $menuService->getItems(['table_id' => $mainTable['id']]);
$mainItemNames = array_column($mainMenuItems['items'], 'name');
assertCondition("Customer at Main Table DOES NOT see Biryani Blues dishes", !in_array('Hyderabadi Chicken Dum Biryani', $mainItemNames, true));

// Table lookup includes tenant_name
$bbTableDetail = $tableService->getById($bbTable['id']);
assertCondition("Table detail returns tenant_name for customer UI", ($bbTableDetail['tenant_name'] ?? '') === 'Biryani Blues & Kebabs', "Got: " . ($bbTableDetail['tenant_name'] ?? 'none'));

// -------------------------------------------------------------
// TEST 2: Manual Menu Management CRUD (No BUSY required)
// -------------------------------------------------------------
echo "\n--- TEST 2: Manual Menu Management CRUD ---\n";
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
Request::reset();
Auth::logout();

// Create Item
$newItem = $menuService->createItem([
    'name'        => 'Special Mutton Seekh Kebab',
    'category'    => 'Starters',
    'price'       => 350.00,
    'description' => 'Charcoal grilled spicy minced mutton.',
    'is_vegetarian' => 0,
]);
assertCondition("bb-admin creates custom menu item", !empty($newItem['id']));
assertCondition("New item has tenant_id stamped", ($newItem['tenant_id'] ?? '') === $tenantBB['id']);

// Update Item
$updatedItem = $menuService->updateItem($newItem['id'], [
    'price' => 380.00,
    'description' => 'Updated charcoal grilled spicy mutton.',
]);
assertCondition("bb-admin updates custom menu item price", (float)$updatedItem['price'] === 380.00, "Price: " . $updatedItem['price']);

// Verify Isolation: superadmin cannot see or update this item
$superToken = Auth::generateToken([
    'id'        => '11111111-1111-1111-1111-111111111111',
    'name'      => 'superadmin',
    'role'      => 'Admin',
    'tenant_id' => '11111111-1111-1111-1111-111111111111',
]);
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $superToken['token'];
Request::reset();
Auth::logout();

$superMenuItems = $menuService->getItems();
$superItemIds = array_column($superMenuItems['items'], 'id');
assertCondition("Main Restaurant cannot see Biryani Blues custom item", !in_array($newItem['id'], $superItemIds, true));

// Delete Item as bb-admin
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
Request::reset();
Auth::logout();
$deleted = $menuService->deleteItem($newItem['id']);
assertCondition("bb-admin deletes custom menu item", $deleted === true);

// Verify soft-deleted item no longer appears in getItems
$bbAfterDelete = $menuService->getItems();
$bbAfterIds = array_column($bbAfterDelete['items'], 'id');
assertCondition("Deleted item does not appear on active menu", !in_array($newItem['id'], $bbAfterIds, true));

// -------------------------------------------------------------
// TEST 3: Security Check - Host Filesystem Browse Access
// -------------------------------------------------------------
echo "\n--- TEST 3: Security Check - Filesystem Restriction ---\n";
$superAdminOnlyMiddleware = new App\Middleware\SuperAdminOnly();

// bb-admin role is Admin (client restaurant admin)
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
Request::reset();
Auth::logout();
$executedNext = false;
ob_start();
$superAdminOnlyMiddleware->handle(function() use (&$executedNext) {
    $executedNext = true;
});
ob_end_clean();
assertCondition("SuperAdminOnly middleware BLOCKS client restaurant admin", $executedNext === false);

// Real SuperAdmin account
$superUser = $db->fetchOne("SELECT id, username, role FROM dbo.users WHERE role = 'SuperAdmin'");
$superAdminToken = Auth::generateToken([
    'id'   => $superUser['id'] ?? '00000000-0000-0000-0000-000000000000',
    'name' => $superUser['username'] ?? 'superadmin',
    'role' => 'SuperAdmin',
]);

$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $superAdminToken['token'];
Request::reset();
Auth::logout();
$executedNextSuper = false;
ob_start();
$superAdminOnlyMiddleware->handle(function() use (&$executedNextSuper) {
    $executedNextSuper = true;
});
ob_end_clean();
assertCondition("SuperAdminOnly middleware ALLOWS SuperAdmin", $executedNextSuper === true);

// -------------------------------------------------------------
// SUMMARY
// -------------------------------------------------------------
echo "\n============================================================\n";
echo " TEST RUN RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "============================================================\n";

if ($failed > 0) {
    exit(1);
}
