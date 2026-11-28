<?php

declare(strict_types=1);

namespace App\Middleware;

/**
 * Admin-only access
 */
class AdminOnly extends RoleMiddleware
{
    protected array $allowedRoles = [ROLE_ADMIN];
}