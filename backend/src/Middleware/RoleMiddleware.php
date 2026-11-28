<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Auth;
use App\Core\Response;
use App\Core\Logger;

/**
 * Base class for role-based access control
 * Extend this class and set $allowedRoles
 */
abstract class RoleMiddleware
{
    protected array $allowedRoles = [];

    public function handle(callable $next): void
    {
        $user = Auth::user();
        if (!$user) {
            Response::unauthorized('Authentication required');
            return;
        }

        if (!in_array($user['role'], $this->allowedRoles, true)) {
            Logger::warning('Forbidden access attempt', [
                'user_id'  => $user['id'],
                'role'     => $user['role'],
                'required' => $this->allowedRoles,
                'uri'      => $_SERVER['REQUEST_URI'] ?? '',
            ]);

            Response::forbidden(
                'Insufficient permissions. Required role: ' .
                implode(' or ', $this->allowedRoles)
            );
            return;
        }

        $next();
    }
}