<?php
/**
 * Rigorous End-to-End Test Suite for SaaS Multi-Tenant Engine
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

echo "=========================================================\n";
echo "   SaaS Multi-Tenancy Engine Test Suite\n";
echo "=========================================================\n\n";

$tenantService = new App\Services\TenantService();
$authService   = new App\Services\AuthService();
$db            = App\Core\Database::getInstance();

// Cleanup any old test tenant
$testSlug = 'royal-spice';
$existing = $db->fetchOne("SELECT id FROM dbo.tenants WHERE slug = :s", ['s' => $testSlug]);
if ($existing) {
    echo "Cleaning up previous test tenant...\n";
    $tid = $existing['id'];
    $db->execute("DELETE FROM dbo.tables WHERE tenant_id = :id", ['id' => $tid]);
    $db->execute("DELETE FROM dbo.menu_categories WHERE tenant_id = :id", ['id' => $tid]);
    $db->execute("DELETE FROM dbo.users WHERE tenant_id = :id", ['id' => $tid]);
    $db->execute("DELETE FROM dbo.tenants WHERE id = :id", ['id' => $tid]);
}

// -------------------------------------------------------------
// TEST 1: Dashboard Stats
// -------------------------------------------------------------
echo "[TEST 1] Testing TenantService::getDashboardStats()...\n";
$stats = $tenantService->getDashboardStats();
assert(isset($stats['total_tenants']), 'total_tenants should be present');
assert(isset($stats['active_tenants']), 'active_tenants should be present');
echo "  -> PASS: Total Tenants: {$stats['total_tenants']}, Active: {$stats['active_tenants']}, MRR: ₹{$stats['mrr']}\n\n";

// -------------------------------------------------------------
// TEST 2: Onboard New Restaurant (Tenant)
// -------------------------------------------------------------
echo "[TEST 2] Testing TenantService::createTenant() with auto-provisioning...\n";
$tenantData = [
    'name'                => 'Royal Spice Multi-Cuisine',
    'slug'                => $testSlug,
    'tagline'             => 'Authentic Flavours & Tandoor',
    'owner_name'          => 'Vikram Sharma',
    'owner_phone'         => '9811223344',
    'owner_email'         => 'vikram@royalspice.com',
    'address'             => 'Shop 12, Main Market, Sector 18',
    'city'                => 'Noida',
    'state'               => 'Uttar Pradesh',
    'gst_number'          => '09AAAAA0000A1Z5',
    'fssai_license'       => '12721055000123',
    'subscription_plan'   => 'Professional',
    'subscription_price'  => 18000.00,
    'duration_months'     => 12,
    'max_tables'          => 20,
    'admin_username'      => 'royaladmin',
    'admin_password'      => 'Royal@2026',
];

$creation = $tenantService->createTenant($tenantData);
assert(!empty($creation['tenant_id']), 'tenant_id should be returned');
$tenantId = $creation['tenant_id'];
echo "  -> PASS: Tenant created successfully! ID: {$tenantId}\n";
echo "  -> Admin Username: {$creation['admin_username']} | Initial Tables: {$creation['table_count']}\n";

// Verify database records were auto-provisioned
$userCount = (int) $db->fetchColumn("SELECT COUNT(*) FROM dbo.users WHERE tenant_id = :id", ['id' => $tenantId]);
$tableCount = (int) $db->fetchColumn("SELECT COUNT(*) FROM dbo.tables WHERE tenant_id = :id", ['id' => $tenantId]);
$catCount = (int) $db->fetchColumn("SELECT COUNT(*) FROM dbo.menu_categories WHERE tenant_id = :id", ['id' => $tenantId]);

echo "  -> DB Verification: Users: {$userCount}, Tables: {$tableCount}, Menu Categories: {$catCount}\n";
assert($userCount >= 1, "At least 1 admin user should be created");
assert($tableCount >= 5, "At least 5 default tables should be created");
assert($catCount >= 5, "At least 5 default menu categories should be created");
echo "  -> PASS: Auto-provisioning verified 100%!\n\n";

// -------------------------------------------------------------
// TEST 3: Duplicate Slug Prevention
// -------------------------------------------------------------
echo "[TEST 3] Testing duplicate slug conflict rejection...\n";
try {
    $tenantService->createTenant([
        'name'        => 'Another Royal Spice',
        'slug'        => $testSlug, // Same slug
        'owner_name'  => 'Test Person',
        'owner_phone' => '9999999999'
    ]);
    echo "  -> FAILED: Expected conflict exception was not thrown!\n";
    exit(1);
} catch (Exception $e) {
    echo "  -> PASS: Caught expected conflict: " . $e->getMessage() . "\n\n";
}

// -------------------------------------------------------------
// TEST 4: List Tenants with Search Filter
// -------------------------------------------------------------
echo "[TEST 4] Testing TenantService::listTenants() with search...\n";
$list = $tenantService->listTenants(['search' => 'Royal Spice']);
assert(count($list) >= 1, "Should find at least 1 tenant for 'Royal Spice'");
echo "  -> PASS: Found {$list[0]['name']} (slug: {$list[0]['slug']}) with {$list[0]['table_count']} tables and {$list[0]['user_count']} user(s).\n\n";

// -------------------------------------------------------------
// TEST 5: Public Slug Resolution
// -------------------------------------------------------------
echo "[TEST 5] Testing TenantService::resolveSlug('{$testSlug}')...\n";
$resolved = $tenantService->resolveSlug($testSlug);
assert($resolved['name'] === 'Royal Spice Multi-Cuisine', 'Name should match');
assert($resolved['is_operational'] === true, 'Tenant should be operational');
echo "  -> PASS: Resolved '{$resolved['name']}' | Operational: " . ($resolved['is_operational'] ? 'YES' : 'NO') . "\n\n";

// -------------------------------------------------------------
// TEST 6: Restaurant Admin Login
// -------------------------------------------------------------
echo "[TEST 6] Testing login with new restaurant admin credentials ('royaladmin', 'Royal@2026')...\n";
$loginResult = $authService->login('royaladmin', 'Royal@2026');
assert($loginResult['user']['role'] === 'Admin', 'Role should be Admin');
assert($loginResult['user']['tenant_slug'] === $testSlug, 'Tenant slug should be royal-spice');
echo "  -> PASS: Logged in successfully as: {$loginResult['user']['name']} ({$loginResult['user']['role']}) for restaurant: '{$loginResult['user']['tenant_name']}'\n\n";

// -------------------------------------------------------------
// TEST 7: Kill Switch (Suspend Restaurant) & Login Blocking
// -------------------------------------------------------------
echo "[TEST 7] Testing Kill Switch (Suspend Restaurant)...\n";
$toggle = $tenantService->toggleStatus($tenantId, 'suspended');
echo "  -> Toggled status to: {$toggle['status']} (is_active: " . ($toggle['is_active'] ? '1' : '0') . ")\n";

echo "  -> Verifying login is BLOCKED when suspended...\n";
try {
    $authService->login('royaladmin', 'Royal@2026');
    echo "  -> FAILED: Login should be blocked when restaurant is suspended!\n";
    exit(1);
} catch (Exception $e) {
    echo "  -> PASS: Login successfully blocked! Error: " . $e->getMessage() . "\n";
}

echo "  -> Re-activating restaurant (Unsuspend)...\n";
$reActive = $tenantService->toggleStatus($tenantId, 'active');
$loginAfterUnsuspend = $authService->login('royaladmin', 'Royal@2026');
assert(!empty($loginAfterUnsuspend['token']), "Token should be issued after unsuspend");
echo "  -> PASS: Login succeeds after un-suspending!\n\n";

// -------------------------------------------------------------
// TEST 8: SuperAdmin Impersonation
// -------------------------------------------------------------
echo "[TEST 8] Testing SuperAdmin Impersonation (1-click login into restaurant)...\n";
$impersonation = $tenantService->impersonate($tenantId);
assert(!empty($impersonation['token']), "Impersonation token should be generated");
$tokenDecoded = App\Core\Auth::verifyToken($impersonation['token']);
assert($tokenDecoded['user']['tenant_slug'] === $testSlug, "Impersonated token should belong to royal-spice");
echo "  -> PASS: Impersonation token generated for '{$impersonation['user']['name']}' ({$impersonation['user']['role']})\n\n";

echo "=========================================================\n";
echo "   ALL 8 SAAS TESTS PASSED WITH 100% SUCCESS!   \n";
echo "=========================================================\n";

