<?php
define('RMS_TEST_MODE', true);
define('BASE_PATH', dirname(__DIR__));
require __DIR__ . '/../vendor/autoload.php';
\Dotenv\Dotenv::createImmutable(__DIR__ . '/..')->load();

$db = \App\Core\Database::getInstance();
$busyController = new \App\Controllers\BusyConfigController();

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
echo " STEP 5 VERIFICATION TEST: TENANT BUSY CONFIG ISOLATION\n";
echo "============================================================\n\n";

$bbTenant = $db->fetchOne("SELECT id, name FROM dbo.tenants WHERE slug = 'biryani-blues'");
$userBB = $db->fetchOne("SELECT id, username, role, tenant_id FROM dbo.users WHERE username = 'bb-admin'");

// Simulate request as bb-admin
\App\Core\Auth::setUser([
    'id'          => $userBB['id'],
    'name'        => 'bb-admin',
    'role'        => 'Admin',
    'tenant_id'   => $bbTenant['id'],
    'tenant_slug' => 'biryani-blues',
    'tenant_name' => $bbTenant['name'],
]);

// Set custom request body
\App\Core\Request::setBody([
    'busy_company_code' => 'BB_COMP999',
    'busy_access_path'  => 'C:\\BiryaniBlues\\BusyData',
    'busy_db_type'      => 'msaccess',
]);

// Execute saveConfig
ob_start();
$busyController->saveConfig();
$output = ob_get_clean();
echo "SAVE OUTPUT: " . $output . PHP_EOL;

// Check if saved to tenant_busy_configs
$bbSaved = $db->fetchOne(
    "SELECT setting_value FROM dbo.tenant_busy_configs WHERE tenant_id = :tid AND setting_key = 'busy_company_code'",
    ['tid' => $bbTenant['id']]
);
assertCondition("Biryani Blues saved to tenant_busy_configs", $bbSaved && $bbSaved['setting_value'] === 'BB_COMP999');

// Check that global app_settings was NOT overwritten
$globalSetting = $db->fetchOne(
    "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'busy_company_code'"
);
assertCondition("Global app_settings was NOT overwritten", $globalSetting['setting_value'] !== 'BB_COMP999', "Global value: " . $globalSetting['setting_value']);

// Now test getConfig as bb-admin
ob_start();
$busyController->getConfig();
$bbGetOutput = ob_get_clean();
$bbConfig = json_decode($bbGetOutput, true)['data'] ?? [];
assertCondition("bb-admin retrieves its isolated company code", ($bbConfig['busy_company_code'] ?? '') === 'BB_COMP999');

// Now simulate superadmin / main restaurant
\App\Core\Auth::setUser([
    'id'          => '00000000-0000-0000-0000-000000000001',
    'name'        => 'superadmin',
    'role'        => 'SuperAdmin',
    'tenant_id'   => '11111111-1111-1111-1111-111111111111',
    'tenant_slug' => 'main-restaurant',
    'tenant_name' => 'Main Restaurant & Bar',
]);

ob_start();
$busyController->getConfig();
$mainGetOutput = ob_get_clean();
$mainConfig = json_decode($mainGetOutput, true)['data'] ?? [];
assertCondition("Main restaurant retains global company code", ($mainConfig['busy_company_code'] ?? '') !== 'BB_COMP999');

// Cleanup
$db->execute("DELETE FROM dbo.tenant_busy_configs WHERE tenant_id = :tid", ['tid' => $bbTenant['id']]);

echo "\n============================================================\n";
echo " TEST RUN RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "============================================================\n";

if ($failed > 0) {
    exit(1);
}
