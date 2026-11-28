<?php
/**
 * ═══════════════════════════════════════════════════════════
 * Restaurant Management System — Hardened API Entry Point
 * ═══════════════════════════════════════════════════════════
 */

declare(strict_types=1);

// Set strict PHP limits to prevent DoS
ini_set('memory_limit', '256M');
ini_set('max_execution_time', '30');
ini_set('max_input_time', '30');
ini_set('post_max_size', '10M');
ini_set('upload_max_filesize', '5M');
ini_set('max_input_vars', '1000');

// Start timing for performance metrics
define('APP_START', microtime(true));
define('BASE_PATH', dirname(__DIR__));

// Register global error/exception handlers FIRST
set_error_handler(function ($severity, $message, $file, $line) {
    if (!(error_reporting() & $severity)) return false;
    throw new ErrorException($message, 0, $severity, $file, $line);
});

set_exception_handler(function (\Throwable $e) {
    error_log(sprintf(
        "[FATAL] %s: %s in %s:%d",
        get_class($e),
        $e->getMessage(),
        $e->getFile(),
        $e->getLine()
    ));

    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => false,
            'message' => 'Internal server error',
            'code' => 'INTERNAL_ERROR',
        ]);
    }
    exit;
});

register_shutdown_function(function () {
    $error = error_get_last();
    if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        error_log(sprintf(
            "[SHUTDOWN] %s in %s:%d",
            $error['message'],
            $error['file'],
            $error['line']
        ));

        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'success' => false,
                'message' => 'Server error - request could not be completed',
                'code' => 'FATAL_ERROR',
            ]);
        }
    }
});

// Load Composer autoloader (wrapped in try-catch)
try {
    require BASE_PATH . '/vendor/autoload.php';

    // Load environment variables
    $dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
    $dotenv->safeLoad();
} catch (\Throwable $e) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode([
        'success' => false,
        'message' => 'Server configuration error',
    ]);
    exit;
}

// Set error reporting based on environment
if (($_ENV['APP_DEBUG'] ?? 'false') === 'true') {
    error_reporting(E_ALL);
    ini_set('display_errors', '1');
} else {
    error_reporting(0);
    ini_set('display_errors', '0');
}

// Set timezone
date_default_timezone_set($_ENV['APP_TIMEZONE'] ?? 'UTC');

// Set security headers
header('Content-Type: application/json; charset=utf-8');
header('X-Powered-By: RestaurantMS');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('X-XSS-Protection: 1; mode=block');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Permissions-Policy: geolocation=(), microphone=(), camera=()');

// Block suspicious request methods
$allowedMethods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD'];
$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? '');
if (!in_array($method, $allowedMethods, true)) {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Method not allowed']);
    exit;
}

// Reject requests with abnormally large body
$contentLength = (int) ($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($contentLength > 10 * 1024 * 1024) { // 10 MB max
    http_response_code(413);
    echo json_encode(['success' => false, 'message' => 'Request body too large']);
    exit;
}

// Reject requests with suspicious URI (path traversal, null bytes)
$uri = $_SERVER['REQUEST_URI'] ?? '/';
if (
    strpos($uri, '../') !== false ||
    strpos($uri, "\0") !== false ||
    strpos($uri, '..\\') !== false ||
    preg_match('/[\x00-\x1F\x7F]/', $uri)
) {
    http_response_code(400);
    echo json_encode(['success' => false, 'message' => 'Invalid request']);
    exit;
}

// Handle CORS preflight
try {
    require BASE_PATH . '/src/Middleware/CorsMiddleware.php';
    App\Middleware\CorsMiddleware::handle();
} catch (\Throwable $e) {
    error_log('CORS middleware error: ' . $e->getMessage());
}

// Rate limiting check
try {
    require_once BASE_PATH . '/src/Core/RateLimiter.php';
    App\Core\RateLimiter::check();
} catch (\Throwable $e) {
    error_log('Rate limiter error: ' . $e->getMessage());
}

// ─── AUTO-SYNC: Fetch users from Busy in background ─────────────────────
// Runs on every request but throttled to every 5 minutes.
// Non-blocking: errors logged but don't affect the request.
if (class_exists('App\Services\BusyUserSyncService')) {
    try {
        $syncService = new App\Services\BusyUserSyncService();
        $syncService->autoSyncIfDue();
    } catch (\Throwable $e) {
        App\Core\Logger::warning('Auto-sync bootstrap failed: ' . $e->getMessage());
    }
}

// Main application dispatch
try {
    $router = new App\Core\Router();
    require BASE_PATH . '/routes/api.php';
    $router->dispatch();
} catch (\Throwable $e) {
    App\Core\Logger::error('Router error: ' . $e->getMessage(), [
        'file'  => $e->getFile(),
        'line'  => $e->getLine(),
        'uri'   => $_SERVER['REQUEST_URI'] ?? '',
        'ip'    => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
    ]);

    if (!headers_sent()) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => ($_ENV['APP_DEBUG'] ?? 'false') === 'true'
                ? $e->getMessage()
                : 'Internal server error',
            'code' => 'DISPATCH_ERROR',
        ]);
    }
}