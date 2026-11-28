<?php
declare(strict_types=1);

namespace App\Middleware;

/**
 * Admin, Accountant, or Waiter (for round approval/rejection)
 */
class AccountantOrWaiter extends RoleMiddleware
{
    protected array $allowedRoles = [
        ROLE_ADMIN,
        ROLE_ACCOUNTANT,
        ROLE_WAITER,
    ];
}