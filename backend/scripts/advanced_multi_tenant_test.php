<?php
/**
 * Advanced Multi-Tenant Isolation Automated Verification Test Suite
 * 
 * Tests strict data partitioning across Tenants:
 * - Biryani Blues & Kebabs (Slug: biryani-blues, User: bb-admin)
 * - Main Restaurant & Bar (Legacy Default, User: superadmin)
 * - Royal Spice Multi-Cuisine (Slug: royal-spice)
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
use App\Controllers\SettingsController;
use App\Services\ReportService;
use App\Services\TableService;
use App\Services\KitchenService;
use App\Services\RoundService;
use App\Services\SessionService;
use App\Services\UserRoleService;
use App\Services\TenantService;

$db = Database::getInstance();
$passed = 0;
$failed = 0;

function assertCondition(string $name, bool $condition, string $detail = ''): void
{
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
echo " ADVANCED MULTI-TENANT ISOLATION TEST SUITE\n";
echo "============================================================\n\n";

// --- Setup tokens ---
$userBB = $db->fetchOne("SELECT id, username, name, role, tenant_id FROM dbo.users WHERE username = 'bb-admin'");
if (!$userBB) {
    die("FATAL: User bb-admin not found in database.\n");
}
$tenantBB = $db->fetchOne("SELECT id, name, slug FROM dbo.tenants WHERE id = :id", ['id' => $userBB['tenant_id']]);

$tokenBB = Auth::generateToken([
    'id' => $userBB['id'],
    'name' => $userBB['username'],
    'role' => $userBB['role'],
    'tenant_id' => $userBB['tenant_id'],
    'tenant_name' => $tenantBB['name'],
    'tenant_slug' => $tenantBB['slug'],
]);

$tokenMain = Auth::generateToken([
    'id' => '11111111-1111-1111-1111-111111111111',
    'name' => 'superadmin',
    'role' => 'Admin',
    'tenant_id' => '11111111-1111-1111-1111-111111111111',
    'tenant_name' => 'Main Restaurant & Bar',
    'tenant_slug' => 'main-restaurant',
]);

// -------------------------------------------------------------
// TEST SUITE 1: 1-Click Impersonation & Token Payload
// -------------------------------------------------------------
echo "--- TEST 1: TenantService::impersonate() ---\n";
$tenantService = new TenantService();
$impResult = $tenantService->impersonate($tenantBB['id']);
assertCondition("Impersonate returns JWT token", !empty($impResult['token']));
assertCondition("Impersonate returns correct tenant_id", $impResult['user']['tenant_id'] === $tenantBB['id']);
assertCondition("Impersonate returns correct tenant_name", $impResult['user']['tenant_name'] === 'Biryani Blues & Kebabs');
assertCondition("Impersonate returns correct tenant_slug", $impResult['user']['tenant_slug'] === 'biryani-blues');

$decoded = Auth::verifyToken($impResult['token']);
assertCondition("Decoded token preserves tenant_name", ($decoded['user']->tenant_name ?? '') === 'Biryani Blues & Kebabs');

// -------------------------------------------------------------
// TEST SUITE 2: Dynamic Settings Resolution
// -------------------------------------------------------------
echo "\n--- TEST 2: Dynamic Settings Resolution ---\n";
// Case 2A: bb-admin Bearer Token
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
Request::reset();
Auth::logout();

ob_start();
(new SettingsController())->publicSettings();
$rawJsonBB = ob_get_clean();
$respBB = json_decode($rawJsonBB, true);
$bbSettingsName = $respBB['data']['restaurant_name'] ?? '';
assertCondition("bb-admin resolves its own restaurant_name", $bbSettingsName === 'Biryani Blues & Kebabs', "Got: '{$bbSettingsName}'");
assertCondition("bb-admin tax_rate is numeric 5.0", isset($respBB['data']['tax_rate']) && (float) $respBB['data']['tax_rate'] === 5.0);

// Case 2B: superadmin Bearer Token
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenMain['token'];
Request::reset();
Auth::logout();

ob_start();
(new SettingsController())->publicSettings();
$rawJsonMain = ob_get_clean();
$respMain = json_decode($rawJsonMain, true);
$mainSettingsName = $respMain['data']['restaurant_name'] ?? '';
assertCondition("superadmin resolves legacy default name", in_array($mainSettingsName, ['King Restro & Plaza', 'Main Restaurant & Bar'], true), "Got: '{$mainSettingsName}'");

// Case 2C: Public slug query parameter without auth
unset($_SERVER['HTTP_AUTHORIZATION']);
$_GET['slug'] = 'royal-spice';
Request::reset();
Auth::logout();

ob_start();
(new SettingsController())->publicSettings();
$rawJsonRoyal = ob_get_clean();
$respRoyal = json_decode($rawJsonRoyal, true);
$royalSettingsName = $respRoyal['data']['restaurant_name'] ?? '';
assertCondition("Public ?slug=royal-spice resolves Royal Spice", $royalSettingsName === 'Royal Spice Multi-Cuisine', "Got: '{$royalSettingsName}'");
unset($_GET['slug']);

// -------------------------------------------------------------
// TEST SUITE 3: Dashboard Stats Partitioning
// -------------------------------------------------------------
echo "\n--- TEST 3: ReportService::getDashboardStats() Isolation ---\n";
$reportService = new ReportService();

// bb-admin
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
Request::reset();
Auth::logout();
$bbStats = $reportService->getDashboardStats();
assertCondition("bb-admin total_tables is strictly 5 (not 16)", $bbStats['total_tables'] === 5, "Count: {$bbStats['total_tables']}");
assertCondition("bb-admin pending_approvals is 0", $bbStats['pending_approvals'] === 0, "Count: {$bbStats['pending_approvals']}");
assertCondition("bb-admin kitchen_queue_count is 0", $bbStats['kitchen_queue_count'] === 0, "Count: {$bbStats['kitchen_queue_count']}");

// superadmin
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenMain['token'];
Request::reset();
Auth::logout();
$mainStats = $reportService->getDashboardStats();
assertCondition("superadmin total_tables is 6 (its own)", $mainStats['total_tables'] === 6, "Count: {$mainStats['total_tables']}");
assertCondition("superadmin pending_approvals is 0 (closed sessions excluded)", $mainStats['pending_approvals'] === 0, "Count: {$mainStats['pending_approvals']}");
assertCondition("superadmin kitchen_queue_count is 0 (closed sessions excluded)", $mainStats['kitchen_queue_count'] === 0, "Count: {$mainStats['kitchen_queue_count']}");

// -------------------------------------------------------------
// TEST SUITE 4: Table Service & Kitchen Queue Isolation
// -------------------------------------------------------------
echo "\n--- TEST 4: Table & Kitchen Service Isolation ---\n";
$tableService = new TableService();
$kitchenService = new KitchenService();
$roundService = new RoundService();

// bb-admin
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
Request::reset();
Auth::logout();
$bbTables = $tableService->getAll();
$bbAllBelongToBB = true;
foreach ($bbTables as $t) {
    if (($t['tenant_id'] ?? '') !== $tenantBB['id']) {
        $bbAllBelongToBB = false;
        break;
    }
}
assertCondition("bb-admin tables count is exactly 5", count($bbTables) === 5, "Count: " . count($bbTables));
assertCondition("bb-admin tables all belong to Biryani Blues tenant_id", $bbAllBelongToBB);

$bbKitchenQueue = $kitchenService->getQueue();
assertCondition("bb-admin kitchen queue has 0 active rounds", count($bbKitchenQueue) === 0, "Count: " . count($bbKitchenQueue));

$bbPendingRounds = $roundService->getPendingApproval();
assertCondition("bb-admin pending approval rounds is strictly 0", count($bbPendingRounds) === 0, "Count: " . count($bbPendingRounds));

// superadmin
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenMain['token'];
Request::reset();
Auth::logout();
$mainTables = $tableService->getAll();
$mainAllBelongToMain = true;
foreach ($mainTables as $t) {
    if (($t['tenant_id'] ?? '') !== '11111111-1111-1111-1111-111111111111') {
        $mainAllBelongToMain = false;
        break;
    }
}
assertCondition("superadmin tables count is exactly 6", count($mainTables) === 6, "Count: " . count($mainTables));
assertCondition("superadmin tables all belong to default tenant", $mainAllBelongToMain);

// -------------------------------------------------------------
// TEST SUITE 5: Active Session & Order Isolation Test
// -------------------------------------------------------------
echo "\n--- TEST 5: Active Session & Order Isolation ---\n";
$sessionService = new SessionService();

// Find a table for Biryani Blues
$bbTable = $bbTables[0] ?? null;
if ($bbTable) {
    // 1. Create a session for Biryani Blues table
    $testPhone = '9999900001';
    $session = $sessionService->lookupOrCreate($bbTable['id'], 'Test Diner', $testPhone, date('Y-m-d'));
    assertCondition("Session created for Biryani Blues table", !empty($session['id']));
    assertCondition("Session has Biryani Blues tenant_id", ($session['tenant_id'] ?? '') === $tenantBB['id']);

    // 2. Query sessions as bb-admin
    $_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
    Request::reset();
    Auth::logout();
    $bbSessions = $sessionService->getAll(['status' => 'Active']);
    $bbSessionIds = array_column($bbSessions['sessions'], 'id');
    assertCondition("bb-admin sees the active session", in_array($session['id'], $bbSessionIds, true));

    // 3. Query sessions as superadmin
    $_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenMain['token'];
    Request::reset();
    Auth::logout();
    $mainSessions = $sessionService->getAll(['status' => 'Active']);
    $mainSessionIds = array_column($mainSessions['sessions'], 'id');
    assertCondition("superadmin CANNOT see Biryani Blues active session", !in_array($session['id'], $mainSessionIds, true));

    // 4. Clean up test session
    $db->execute("DELETE FROM dbo.dining_sessions WHERE id = :id", ['id' => $session['id']]);
    $db->execute("UPDATE dbo.tables SET status = 'Available' WHERE id = :id", ['id' => $bbTable['id']]);
}

// -------------------------------------------------------------
// TEST SUITE 6: Staff / Users Isolation
// -------------------------------------------------------------
echo "\n--- TEST 6: UserRoleService Isolation ---\n";
$userRoleService = new UserRoleService();

// bb-admin
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenBB['token'];
Request::reset();
Auth::logout();
$bbStaff = $userRoleService->getAllAssignments();
$bbStaffUsernames = array_column($bbStaff, 'username');
assertCondition("bb-admin staff contains bb-admin", in_array('bb-admin', $bbStaffUsernames, true));
assertCondition("bb-admin staff DOES NOT contain superadmin or default staff", !in_array('superadmin', $bbStaffUsernames, true));

// superadmin
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenMain['token'];
Request::reset();
Auth::logout();
$mainStaff = $userRoleService->getAllAssignments();
$mainStaffUsernames = array_column($mainStaff, 'username');
assertCondition("superadmin staff DOES NOT contain bb-admin", !in_array('bb-admin', $mainStaffUsernames, true));

// -------------------------------------------------------------
// SUMMARY
// -------------------------------------------------------------
echo "\n============================================================\n";
echo " TEST RUN RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "============================================================\n";

if ($failed > 0) {
    exit(1);
}
