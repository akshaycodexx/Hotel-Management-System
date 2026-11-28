<?php

declare(strict_types=1);

namespace App\Middleware;

/**
 * Admin or Waiter access (e.g. for delivering/serving orders to tables)
 */
class AdminOrWaiter extends RoleMiddleware
{
    protected array $allowedRoles = [ROLE_ADMIN, ROLE_WAITER];
}

