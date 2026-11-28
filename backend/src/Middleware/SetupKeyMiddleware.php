<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Response;
use App\Core\Request;

/**
 * Protects setup endpoints with a shared secret key.
 * Key is sent via X-Setup-Key header or ?setup_key= query param.
 */
class SetupKeyMiddleware
{
    public function handle(): bool
    {
        $expectedKey = $_ENV['BUSY_WEBHOOK_SECRET'] ?? getenv('BUSY_WEBHOOK_SECRET') ?? '';

        if (empty($expectedKey)) {
            Response::error(
                'Setup access is disabled. Set SETUP_ACCESS_KEY in server environment.',
                HTTP_FORBIDDEN,
                'SETUP_DISABLED'
            );
            return false;
        }

        // Accept key from header or query string
        $providedKey = Request::header('X-Setup-Key')
                    ?? ($_GET['setup_key'] ?? '')
                    ?? (Request::body()['setup_key'] ?? '');

        if (empty($providedKey) || !hash_equals($expectedKey, $providedKey)) {
            Response::error(
                'Invalid or missing setup key.',
                HTTP_UNAUTHORIZED,
                'INVALID_SETUP_KEY'
            );
            return false;
        }

        return true;
    }
}