<?php

declare(strict_types=1);

namespace App\Middleware;

/**
 * Admin or Accountant access
 */
class AdminOrAccountant extends RoleMiddleware
{
    protected array $allowedRoles = [ROLE_ADMIN, ROLE_ACCOUNTANT];
}