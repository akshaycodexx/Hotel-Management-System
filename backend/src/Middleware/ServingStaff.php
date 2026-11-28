<?php

declare(strict_types=1);

namespace App\Middleware;

/**
 * Admin, Kitchen Staff, or Waiter (for order preparation/serving)
 */
class ServingStaff extends RoleMiddleware
{
    protected array $allowedRoles = [
        ROLE_ADMIN,
        ROLE_KITCHEN,
        ROLE_WAITER,
    ];
}