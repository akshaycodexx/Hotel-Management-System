<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Auth;
use App\Core\Logger;
use App\Core\Response;

/**
 * SuperAdmin-only access for SaaS Platform management.
 * Explicitly blocks impersonation tokens as defense-in-depth against nested impersonation.
 */
class SuperAdminOnly extends RoleMiddleware
{
    protected array $allowedRoles = [ROLE_SUPERADMIN];

    public function handle(callable $next): void
    {
        if (Auth::isImpersonating()) {
            Logger::warning('Blocked SuperAdmin endpoint call from impersonation token', [
                'actor' => Auth::actor(),
                'uri'   => $_SERVER['REQUEST_URI'] ?? '',
            ]);
            Response::forbidden('Exit restaurant impersonation before accessing SuperAdmin endpoints.');
            return;
        }

        parent::handle($next);
    }
}
