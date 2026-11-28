<?php
require_once __DIR__ . '/../vendor/autoload.php';

if (file_exists(__DIR__ . '/../.env')) {
    $dotenv = Dotenv\Dotenv::createImmutable(__DIR__ . '/..');
    $dotenv->load();
}

require_once __DIR__ . '/../src/Helpers/constants.php';
require_once __DIR__ . '/../src/Helpers/functions.php';

echo "═══════════════════════════════════════════════\n";
echo "  BUSY Password Diagnostic\n";
echo "═══════════════════════════════════════════════\n\n";

// Test 1: Is APP_ENCRYPTION_KEY set?
$key = env('APP_ENCRYPTION_KEY', '');
echo "1. APP_ENCRYPTION_KEY:\n";
echo "   Set:    " . (!empty($key) ? "✅ Yes" : "❌ NO") . "\n";
echo "   Length: " . strlen($key) . " chars (should be 64)\n";
echo "   Format: " . (ctype_xdigit($key) ? "✅ Valid hex" : "❌ Invalid") . "\n\n";

// Test 2: Is BUSY_INTEGRATION_PASS set?
$token = env('BUSY_INTEGRATION_PASS', '');
echo "2. BUSY_INTEGRATION_PASS:\n";
echo "   Set:    " . (!empty($token) ? "✅ Yes" : "❌ NO") . "\n";
echo "   Prefix: " . substr($token, 0, 5) . "...\n";
echo "   Format: " . (str_starts_with($token, 'ENC1:') ? "✅ Encrypted" : "❌ Not encrypted") . "\n\n";

// Test 3: Can we decrypt it?
echo "3. Decryption test:\n";
try {
    $password = busy_password();
    echo "   Result: ✅ Decrypted successfully\n";
    echo "   Length: " . strlen($password) . " chars\n";
    echo "   First:  " . substr($password, 0, 1) . "*****\n";
    echo "   Last:   " . substr($password, -1) . "\n\n";
    
    echo "4. Suspected password issues:\n";
    if (strlen($password) === 0) {
        echo "   ❌ Password is EMPTY!\n";
    } elseif (strlen($password) < 4) {
        echo "   ⚠️  Password suspiciously short\n";
    } elseif (str_contains($password, ' ')) {
        echo "   ⚠️  Password contains spaces (unusual)\n";
    } else {
        echo "   ✅ Password looks reasonable\n";
    }
    
    echo "\n5. Compare with expected:\n";
    echo "   The password you encrypted should EXACTLY match your BUSY password.\n";
    echo "   Common typos to check:\n";
    echo "   - HELLOWORD vs HELLOWORLD (missing L)\n";
    echo "   - Extra spaces before/after\n";
    echo "   - Case sensitivity (Hello vs HELLO)\n";
    echo "   - Wrong password entirely\n";
    
} catch (\Throwable $e) {
    echo "   ❌ FAILED: " . $e->getMessage() . "\n";
}

echo "\n═══════════════════════════════════════════════\n";