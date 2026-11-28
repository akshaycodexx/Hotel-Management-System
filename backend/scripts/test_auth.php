<?php
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

echo "=========================================================\n";
echo "   Test 1: SuperAdmin Login & JWT Token Issuance\n";
echo "=========================================================\n\n";

$authService = new App\Services\AuthService();

// 1. Correct password
try {
    echo "[TEST 1A] Logging in as SuperAdmin (valid credentials)...\n";
    $result = $authService->login('superadmin', 'SuperAdmin@123');
    echo "  -> SUCCESS! Logged in as: " . $result['user']['name'] . " (" . $result['user']['role'] . ")\n";
    echo "  -> Token generated (length " . strlen($result['token']) . ")\n";

    // Verify token
    $decoded = App\Core\Auth::verifyToken($result['token']);
    echo "  -> Token payload valid: " . json_encode($decoded['user']) . "\n\n";
} catch (Exception $e) {
    echo "  -> FAILED: " . $e->getMessage() . "\n\n";
    exit(1);
}

// 2. Wrong password
try {
    echo "[TEST 1B] Logging in as SuperAdmin (invalid password)...\n";
    $authService->login('superadmin', 'WrongPass@999');
    echo "  -> FAILED: Expected exception was not thrown!\n";
    exit(1);
} catch (Exception $e) {
    echo "  -> PASS: Caught expected error: " . $e->getMessage() . "\n\n";
}

echo "All Auth tests passed successfully!\n";

