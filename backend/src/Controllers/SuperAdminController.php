<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Logger;
use App\Services\TenantService;
use Throwable;

class SuperAdminController
{
    private TenantService $tenantService;

    public function __construct()
    {
        $this->tenantService = new TenantService();
    }

    /**
     * GET /api/superadmin/dashboard-stats?period=monthly|yearly&year=2026|all
     */
    public function dashboardStats(): void
    {
        try {
            $period = (string) Request::query('period', 'monthly');
            $yearParam = trim((string) Request::query('year', ''));
            if (strtolower($yearParam) === 'all') {
                $year = 'all';
            } elseif ($yearParam !== '' && is_numeric($yearParam)) {
                $year = (int) $yearParam;
            } else {
                $year = null;
            }
            $stats = $this->tenantService->getDashboardStats($period, $year);
            Response::success($stats);
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::dashboardStats error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_INTERNAL_ERROR));
        }
    }

    /**
     * GET /api/superadmin/tenants
     */
    public function listTenants(): void
    {
        try {
            $filters = [
                'search' => Request::query('search', ''),
                'status' => Request::query('status', ''),
                'plan'   => Request::query('plan', ''),
            ];

            $tenants = $this->tenantService->listTenants($filters);
            Response::success(['data' => $tenants, 'count' => count($tenants)]);
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::listTenants error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_INTERNAL_ERROR));
        }
    }

    /**
     * GET /api/superadmin/tenants/{id}
     */
    public function getTenant(string $id): void
    {
        try {
            $data = $this->tenantService->getTenant($id);
            Response::success($data);
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::getTenant error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_NOT_FOUND));
        }
    }

    /**
     * POST /api/superadmin/tenants
     */
    public function createTenant(): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $result = $this->tenantService->createTenant($body);
            Response::success($result, 'Restaurant created successfully', HTTP_CREATED);
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::createTenant error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * PUT /api/superadmin/tenants/{id}
     */
    public function updateTenant(string $id): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $updated = $this->tenantService->updateTenant($id, $body);
            Response::success(['data' => $updated], 'Restaurant updated successfully.');
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::updateTenant error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * PATCH /api/superadmin/tenants/{id}/toggle-status
     */
    public function toggleStatus(string $id): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $target = $body['status'] ?? null;
            $result = $this->tenantService->toggleStatus($id, $target);
            Response::success($result, $result['message'] ?? 'Status updated');
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::toggleStatus error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * POST /api/superadmin/tenants/{id}/impersonate
     */
    public function impersonate(string $id): void
    {
        try {
            $result = $this->tenantService->impersonate($id);
            Response::success($result, 'Impersonation token generated');
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::impersonate error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * DELETE /api/superadmin/tenants/{id}
     */
    public function deleteTenant(string $id): void
    {
        try {
            $result = $this->tenantService->deleteTenant($id);
            Response::success($result, $result['message'] ?? 'Restaurant deleted');
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::deleteTenant error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * POST /api/superadmin/tenants/{id}/users
     */
    public function createTenantUser(string $id): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $result = $this->tenantService->createTenantUser($id, $body);
            Response::success($result, $result['message'] ?? 'User created', HTTP_CREATED);
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::createTenantUser error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * PUT /api/superadmin/tenants/{id}/users/{userId}
     */
    public function updateTenantUser(string $id, string $userId): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $result = $this->tenantService->updateTenantUser($id, $userId, $body);
            Response::success($result, $result['message'] ?? 'User updated');
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::updateTenantUser error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * PATCH /api/superadmin/tenants/{id}/users/{userId}/toggle-status
     */
    public function toggleTenantUserStatus(string $id, string $userId): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $targetActive = array_key_exists('is_active', $body) ? (bool)$body['is_active'] : null;
            $result = $this->tenantService->toggleTenantUserStatus($id, $userId, $targetActive);
            Response::success($result, $result['message'] ?? 'User status updated');
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::toggleTenantUserStatus error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * DELETE /api/superadmin/tenants/{id}/users/{userId}
     */
    public function deleteTenantUser(string $id, string $userId): void
    {
        try {
            $result = $this->tenantService->deleteTenantUser($id, $userId);
            Response::success($result, $result['message'] ?? 'User deleted');
        } catch (Throwable $e) {
            Logger::error("SuperAdminController::deleteTenantUser error: " . $e->getMessage());
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_BAD_REQUEST));
        }
    }

    /**
     * GET /api/tenants/resolve/{slug} (Public)
     */
    public function resolveSlug(string $slug): void
    {
        try {
            $result = $this->tenantService->resolveSlug($slug);
            Response::success($result);
        } catch (Throwable $e) {
            Logger::warning("SuperAdminController::resolveSlug not found: " . $slug);
            Response::error($e->getMessage(), (int)($e->getCode() ?: HTTP_NOT_FOUND));
        }
    }
}
