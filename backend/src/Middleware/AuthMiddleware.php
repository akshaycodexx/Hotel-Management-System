<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Auth;
use App\Core\Response;
use App\Core\Logger;

/**
 * Authentication middleware — validates JWT token
 */
class AuthMiddleware
{
    public function handle(callable $next): void
    {
        // Allow internal middleware requests authenticated with X-Webhook-Secret
        $secret = $_SERVER['HTTP_X_WEBHOOK_SECRET'] ?? '';
        $expectedSecret = $_ENV['BUSY_WEBHOOK_SECRET'] ?? '';
        if (!empty($expectedSecret) && !empty($secret) && hash_equals($expectedSecret, $secret)) {
            $next();
            return;
        }

        $user = Auth::attempt();

        if (!$user) {
            Logger::info('Unauthorized request', [
                'uri' => $_SERVER['REQUEST_URI'] ?? '',
                'ip'  => client_ip(),
            ]);

            Response::unauthorized(
                'Authentication required. Please provide a valid Bearer token.'
            );
            return;
        }

        // User is authenticated, continue to next handler
        $next();
    }
}