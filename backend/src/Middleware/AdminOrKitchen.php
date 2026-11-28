<?php

declare(strict_types=1);

namespace App\Middleware;

/**
 * Admin or Kitchen Staff access
 */
class AdminOrKitchen extends RoleMiddleware
{
    protected array $allowedRoles = [ROLE_ADMIN, ROLE_KITCHEN];
}