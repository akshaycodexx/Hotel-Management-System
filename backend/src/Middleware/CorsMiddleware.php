<?php

declare(strict_types=1);

namespace App\Middleware;

/**
 * CORS middleware — handles preflight and adds CORS headers
 */
class CorsMiddleware
{
    /**
     * Static handler called from index.php before routing
     */
    public static function handle(): void
    {
        $config = require BASE_PATH . '/config/cors.php';

        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        $allowedOrigins = $config['allowed_origins'];

        // Check if origin is allowed
        if (in_array('*', $allowedOrigins, true)) {
            header('Access-Control-Allow-Origin: *');
        } elseif (in_array($origin, $allowedOrigins, true) || preg_match('#^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$#i', $origin)) {
            header("Access-Control-Allow-Origin: {$origin}");
            header('Vary: Origin');
        }

        // Standard CORS headers
        header('Access-Control-Allow-Methods: ' . implode(', ', $config['allowed_methods']));
        header('Access-Control-Allow-Headers: ' . implode(', ', $config['allowed_headers']));
        header('Access-Control-Expose-Headers: ' . implode(', ', $config['exposed_headers']));
        header('Access-Control-Max-Age: ' . $config['max_age']);

        if ($config['allow_credentials']) {
            header('Access-Control-Allow-Credentials: true');
        }

        // Handle preflight request
        if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
            http_response_code(204);
            exit;
        }
    }
}