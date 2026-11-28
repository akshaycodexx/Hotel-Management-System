<?php
/**
 * Test Router Dispatching for SuperAdmin & Public Multi-Tenant Endpoints
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

echo "=========================================================\n";
echo "   Testing API Route Dispatching & Authorization\n";
echo "=========================================================\n\n";

$authService = new App\Services\AuthService();
$superAdminLogin = $authService->login('superadmin', 'SuperAdmin@123');
$superAdminToken = $superAdminLogin['token'];

$regularLogin = $authService->login('royaladmin', 'Royal@2026');
$regularToken = $regularLogin['token'];

function simulateRequest(string $method, string $uri, ?string $token = null, array $body = []): array {
    $_SERVER['REQUEST_METHOD'] = $method;
    $_SERVER['REQUEST_URI'] = $uri;
    $_SERVER['HTTP_ACCEPT'] = 'application/json';
    
    if ($token) {
        $_SERVER['HTTP_AUTHORIZATION'] = 'Bearer ' . $token;
    } else {
        unset($_SERVER['HTTP_AUTHORIZATION']);
    }

    App\Core\Auth::logout();

    $router = new App\Core\Router();
    require BASE_PATH . '/routes/api.php';

    ob_start();
    $router->dispatch();
    $output = ob_get_clean();
    $status = http_response_code();

    return [
        'status' => $status,
        'body'   => json_decode($output, true) ?: $output,
    ];
}

// 1. Public Resolve Slug
echo "[TEST 1] GET /api/tenants/resolve/royal-spice (Public)...\n";
$res1 = simulateRequest('GET', '/api/tenants/resolve/royal-spice');
echo "  -> Status: {$res1['status']}\n";
assert($res1['status'] === 200, "Should return 200 OK");
assert($res1['body']['slug'] === 'royal-spice', "Slug should match");
echo "  -> PASS: Public resolution works without token.\n\n";

// 2. Unauthenticated SuperAdmin access
echo "[TEST 2] GET /api/superadmin/tenants (No token)...\n";
$res2 = simulateRequest('GET', '/api/superadmin/tenants');
echo "  -> Status: {$res2['status']}\n";
assert($res2['status'] === 401, "Should be 401 Unauthorized");
echo "  -> PASS: Blocked unauthenticated access.\n\n";

// 3. Regular Admin attempting SuperAdmin access
echo "[TEST 3] GET /api/superadmin/tenants (Tenant Admin token)...\n";
$res3 = simulateRequest('GET', '/api/superadmin/tenants', $regularToken);
echo "  -> Status: {$res3['status']}\n";
assert($res3['status'] === 403, "Should be 403 Forbidden");
echo "  -> PASS: Blocked non-superadmin access.\n\n";

// 4. SuperAdmin authorized access
echo "[TEST 4] GET /api/superadmin/tenants (SuperAdmin token)...\n";
$res4 = simulateRequest('GET', '/api/superadmin/tenants', $superAdminToken);
echo "  -> Status: {$res4['status']}\n";
assert($res4['status'] === 200, "Should be 200 OK");
assert(is_array($res4['body']['data']), "Data should be an array");
echo "  -> PASS: Returned " . count($res4['body']['data']) . " tenant(s).\n\n";

// 5. SuperAdmin dashboard stats
echo "[TEST 5] GET /api/superadmin/dashboard-stats (SuperAdmin token)...\n";
$res5 = simulateRequest('GET', '/api/superadmin/dashboard-stats', $superAdminToken);
echo "  -> Status: {$res5['status']}\n";
assert($res5['status'] === 200, "Should be 200 OK");
echo "  -> PASS: Active Tenants: {$res5['body']['active_tenants']}, Platform Revenue: ₹{$res5['body']['platform_total_revenue']}\n\n";

echo "=========================================================\n";
echo "   ALL ROUTER & AUTH MIDDLEWARE TESTS PASSED 100%!  \n";
echo "=========================================================\n";

