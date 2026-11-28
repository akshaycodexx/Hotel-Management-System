<?php

declare(strict_types=1);

namespace App\Middleware;

/**
 * All staff (any authenticated user with a valid role)
 */
class AllStaff extends RoleMiddleware
{
    protected array $allowedRoles = [
        ROLE_ADMIN,
        ROLE_ACCOUNTANT,
        ROLE_KITCHEN,
        ROLE_WAITER,
    ];
}