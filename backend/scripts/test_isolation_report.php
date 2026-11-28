<?php
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';
$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

$db = App\Core\Database::getInstance();
$reportService = new App\Services\ReportService();
$tableService = new App\Services\TableService();
$kitchenService = new App\Services\KitchenService();

// Test 1: Simulate logging in as bb-admin
$userBB = $db->fetchOne("SELECT id, username, name, role, tenant_id FROM dbo.users WHERE username = 'bb-admin'");
$tokenData = App\Core\Auth::generateToken([
    'id' => $userBB['id'],
    'name' => $userBB['username'],
    'role' => $userBB['role'],
    'tenant_id' => $userBB['tenant_id'],
    'tenant_name' => 'Biryani Blues & Kebabs',
    'tenant_slug' => 'biryani-blues',
]);

// Set fake request bearer token
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenData['token'];

// Clear cached user in Auth
$ref = new ReflectionClass(App\Core\Auth::class);
$prop = $ref->getProperty('currentUser');
$prop->setAccessible(true);
$prop->setValue(null, null);

echo "ACTIVE USER: " . App\Core\Auth::user()['name'] . "\n";
echo "ACTIVE TENANT: " . App\Core\Auth::activeTenantId() . "\n";

$bbStats = $reportService->getDashboardStats();
echo "BB DASHBOARD STATS:\n";
print_r($bbStats);

$bbTables = $tableService->getAll();
echo "BB TABLE COUNT: " . count($bbTables) . "\n";

$bbKitchen = $kitchenService->getQueue();
echo "BB KITCHEN QUEUE COUNT: " . count($bbKitchen) . "\n";

// Test 2: Simulate logging in as Main Restaurant Admin
$tokenMain = App\Core\Auth::generateToken([
    'id' => '11111111-1111-1111-1111-111111111111',
    'name' => 'superadmin',
    'role' => 'Admin',
    'tenant_id' => '11111111-1111-1111-1111-111111111111',
    'tenant_name' => 'Main Restaurant & Bar',
    'tenant_slug' => 'main-restaurant',
]);
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $tokenMain['token'];
$prop->setValue(null, null);

echo "\n-------------------------------------------------\n";
echo "ACTIVE USER: " . App\Core\Auth::user()['name'] . "\n";
echo "ACTIVE TENANT: " . App\Core\Auth::activeTenantId() . "\n";

$mainStats = $reportService->getDashboardStats();
echo "MAIN DASHBOARD STATS:\n";
print_r($mainStats);

$mainTables = $tableService->getAll();
echo "MAIN TABLE COUNT: " . count($mainTables) . "\n";

