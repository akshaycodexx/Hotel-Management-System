<?php
define('RMS_TEST_MODE', true);
define('BASE_PATH', dirname(__DIR__));
require __DIR__ . '/../vendor/autoload.php';
\Dotenv\Dotenv::createImmutable(__DIR__ . '/..')->load();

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
echo " STEP 6 VERIFICATION TEST: RATE LIMITING MIDDLEWARE\n";
echo "============================================================\n\n";

$_SERVER['REMOTE_ADDR'] = '192.168.1.100';
$_SERVER['REQUEST_URI'] = '/api/auth/login';

$limiter = new \App\Middleware\RateLimitMiddleware(3, 60);

// Clear any existing cache for this IP/URI
$cacheFile = BASE_PATH . '/storage/cache/rate_limits/' . md5('192.168.1.100_/api/auth/login') . '.json';
if (file_exists($cacheFile)) {
    unlink($cacheFile);
}

$hits = 0;
$dummyNext = function() use (&$hits) {
    $hits++;
};

// Hit 1
$limiter->handle($dummyNext);
assertCondition("Request 1 allowed", $hits === 1);

// Hit 2
$limiter->handle($dummyNext);
assertCondition("Request 2 allowed", $hits === 2);

// Hit 3
$limiter->handle($dummyNext);
assertCondition("Request 3 allowed", $hits === 3);

// Hit 4 (Should be blocked by rate limit)
ob_start();
$limiter->handle($dummyNext);
$resp = ob_get_clean();

assertCondition("Request 4 blocked (next handler not called)", $hits === 3);
$blockedJson = json_decode($resp, true);
assertCondition("Response code is RATE_LIMIT_EXCEEDED", ($blockedJson['code'] ?? '') === 'RATE_LIMIT_EXCEEDED');
assertCondition("Response message warns user", str_contains($blockedJson['message'] ?? '', 'Too many requests'));

// Cleanup
if (file_exists($cacheFile)) {
    unlink($cacheFile);
}

echo "\n============================================================\n";
echo " TEST RUN RESULTS: {$passed} PASSED, {$failed} FAILED\n";
echo "============================================================\n";

if ($failed > 0) {
    exit(1);
}

