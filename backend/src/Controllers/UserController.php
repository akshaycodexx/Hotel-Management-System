<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Services\BusyAuthService;
use App\Services\UserRoleService;

class UserController
{
    private BusyAuthService $busy;
    private UserRoleService $roles;

    public function __construct()
    {
        $this->busy  = new BusyAuthService();
        $this->roles = new UserRoleService();
    }

    /**
     * GET /api/users
     */
    public function index(): void
    {
        try {
            $busyUsers   = $this->busy->listBusyUsers();
            $assignments = $this->roles->getAllAssignments();

            $roleMap = [];
            foreach ($assignments as $a) {
                $roleMap[strtolower($a['username'])] = $a;
            }

            $merged = [];
            foreach ($busyUsers as $bu) {
                $key        = strtolower($bu['name']);
                $assignment = $roleMap[$key] ?? null;

                $merged[] = [
                    'name'             => $bu['name'],
                    'is_super_user'    => $bu['is_super_user'],
                    'role'             => $bu['is_super_user']
                                           ? 'Admin'
                                           : ($assignment['role'] ?? 'Pending'),
                    'is_role_assigned' => $bu['is_super_user'] || $assignment !== null,
                    'is_active'        => (bool) ($assignment['is_active'] ?? true),
                    'busy_waiter_name' => $assignment['busy_waiter_name'] ?? null,
                    'busy_waiter_code' => $assignment['busy_waiter_code'] ?? null,
                    'assigned_by'      => $assignment['assigned_by'] ?? null,
                    'assigned_at'      => $assignment['assigned_at'] ?? null,
                    'last_login_at'    => $assignment['last_login_at'] ?? null,
                ];
            }

            Response::success($merged);
        } catch (\Throwable $e) {
            \App\Core\Logger::error('Users index: ' . $e->getMessage());
            Response::error('Failed to load users: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * POST /api/users/{username}/assign-role
     */
    public function assignRole(string $username): void
    {
        $body     = Request::body();
        $role     = trim((string) ($body['role'] ?? ''));
        $password = (string) ($body['password'] ?? '');
        $bwn      = $body['busy_waiter_name'] ?? null;
        $bwc      = $body['busy_waiter_code'] ?? null;   // ← NEW

        if ($role === '') {
            Response::error('Role is required.', HTTP_UNPROCESSABLE);
            return;
        }
        if (strlen($password) < 6) {
            Response::error('Password must be at least 6 characters.', HTTP_UNPROCESSABLE);
            return;
        }

        // If role is Waiter and no external BUSY waiter was selected, auto-use username
        if (strcasecmp($role, 'Waiter') === 0) {
            $cleanUser = urldecode($username);
            if (empty($bwn)) {
                $bwn = $cleanUser;
            }
            if (empty($bwc)) {
                $bwc = 'W-' . strtoupper(substr(md5($cleanUser), 0, 4));
            }
        }

        try {
            $result = $this->roles->assignRole(
                urldecode($username),
                $role,
                $password,
                $bwn,
                $bwc
            );
            Response::success($result, 'Role assigned successfully');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/users/{username}/revoke-role
     */
    public function revokeRole(string $username): void
    {
        try {
            $this->roles->revokeRole(urldecode($username));
            Response::success(null, 'Role revoked');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/users/{username}/deactivate
     */
    public function deactivate(string $username): void
    {
        try {
            $this->roles->setActive(urldecode($username), false);
            Response::success(null, 'User deactivated');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/users/{username}/reactivate
     */
    public function reactivate(string $username): void
    {
        try {
            $this->roles->setActive(urldecode($username), true);
            Response::success(null, 'User reactivated');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * GET /api/users/waiters
     * Returns waiters from BUSY, excluding those already linked to a user
     * (either by matching busy_waiter_code OR busy_waiter_name).
     */
    public function listWaiters(): void
    {
        try {
            $waiters = $this->busy->listBusyWaiters();

            // Gather all taken names + codes from local DB
            $assignments = $this->roles->getAllAssignments();
            $takenNames  = [];
            $takenCodes  = [];
            foreach ($assignments as $a) {
                if (!empty($a['busy_waiter_name'])) {
                    $takenNames[] = strtolower(trim((string) $a['busy_waiter_name']));
                }
                if (!empty($a['busy_waiter_code'])) {
                    $takenCodes[] = strtolower(trim((string) $a['busy_waiter_code']));
                }
            }

            // Filter — hide any waiter whose code OR name is already assigned
            $available = array_values(array_filter(
                $waiters,
                function ($w) use ($takenNames, $takenCodes) {
                    $code = strtolower(trim((string) ($w['Code'] ?? '')));
                    $name = strtolower(trim((string) ($w['WaiterName'] ?? '')));

                    if ($code !== '' && in_array($code, $takenCodes, true)) return false;
                    if ($name !== '' && in_array($name, $takenNames, true)) return false;
                    return true;
                }
            ));

            // Shape output for frontend
            $result = array_map(fn($w) => [
                'Code'        => (string) ($w['Code'] ?? ''),
                'WaiterName'  => (string) ($w['WaiterName'] ?? ''),
                'is_assigned' => false,   // pre-filtered
            ], $available);

            Response::success($result);
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_INTERNAL_ERROR);
        } catch (\Throwable $e) {
            \App\Core\Logger::error('listWaiters failed: ' . $e->getMessage());
            Response::error('Failed to load waiters: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }
}