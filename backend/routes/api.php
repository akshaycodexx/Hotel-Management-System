<?php

use App\Controllers\AuthController;
use App\Controllers\HealthController;
use App\Controllers\SessionController;
use App\Controllers\RoundController;
use App\Controllers\MenuController;
use App\Controllers\KitchenController;
use App\Controllers\PaymentController;
use App\Controllers\TableController;
use App\Controllers\UserController;
use App\Controllers\NotificationController;
use App\Controllers\ReportController;
use App\Controllers\AuditController;
use App\Controllers\SettingsController;
use App\Controllers\BusyController;
use App\Controllers\BusyConfigController;
use App\Middleware\AuthMiddleware;
use App\Middleware\AdminOnly;
use App\Middleware\AdminOrAccountant;
use App\Middleware\ServingStaff;
use App\Controllers\SetupController;
use App\Controllers\FileSystemController;
use App\Middleware\AccountantOrWaiter;
use App\Middleware\AdminOrKitchen;
use App\Middleware\AdminOrWaiter;
use App\Middleware\SuperAdminOnly;
use App\Middleware\RateLimitMiddleware;
use App\Controllers\SuperAdminController;
use App\Controllers\PosController;
// use App\Controllers\WaiterController;

/** @var App\Core\Router $router */

$router->group(['prefix' => '/api'], function ($r) {

    // PUBLIC
    $r->get('/health', [HealthController::class, 'check']);
    $r->get('/settings/public', [SettingsController::class, 'publicSettings']);
    $r->get('/setup/status', [SetupController::class, 'status']);
    $r->post('/setup/configure', [SetupController::class, 'configure']);
    $r->post('/auth/login', [AuthController::class, 'login'], [RateLimitMiddleware::class]);
    $r->get('/tenants/resolve/{slug}', [SuperAdminController::class, 'resolveSlug']);

    // AUTHENTICATED — ALL STAFF
    $r->group(['middleware' => [AuthMiddleware::class]], function ($r) {
        $r->post('/auth/logout', [AuthController::class, 'logout']);
        $r->get('/auth/me', [AuthController::class, 'me']);
        $r->post('/auth/refresh', [AuthController::class, 'refresh']);
        $r->post('/auth/change-password', [AuthController::class, 'changePassword']);
        $r->post('/auth/impersonation/exit', [AuthController::class, 'exitImpersonation']);

        $r->get('/sessions', [SessionController::class, 'index']);
        $r->get('/sessions/active', [SessionController::class, 'active']);
        $r->get('/tables', [TableController::class, 'index']);
        $r->get('/system/network-info', [TableController::class, 'networkInfo']);

        $r->get('/notifications/unread', [NotificationController::class, 'unread']);
        $r->post('/notifications/{id}/read', [NotificationController::class, 'markRead']);
        $r->post('/notifications/mark-all-read', [NotificationController::class, 'markAllRead']);

        $r->get('/reports/dashboard-stats', [ReportController::class, 'dashboardStats']);
        $r->get('/reports/dashboard-analytics', [ReportController::class, 'dashboardAnalytics']);
    });

    // ═══════════════════════════════════════════════════════
    // WAITER PANEL — Waiter can manage their assigned orders
    // ═══════════════════════════════════════════════════════
    // $r->group(['middleware' => [AuthMiddleware::class], 'prefix' => '/waiter'], function ($r) {
    //     $r->get('/queue',                   [WaiterController::class, 'queue']);        // orders assigned to waiter
    //     $r->get('/stats',                   [WaiterController::class, 'stats']);
    //     $r->get('/sessions',                [WaiterController::class, 'sessions']);     // waiter's active sessions
    //     $r->post('/rounds/{id}/accept',     [WaiterController::class, 'accept']);       // send to kitchen
    //     $r->post('/rounds/{id}/served',     [WaiterController::class, 'markServed']);   // mark served (visible on KDS)
    // });

    // ═══════════════════════════════════════════════════════
    // APPROVAL & FLOOR — Admin, Accountant, and Waiter
    // ═══════════════════════════════════════════════════════
    $r->group(['middleware' => [AuthMiddleware::class, AccountantOrWaiter::class]], function ($r) {
        $r->get('/rounds/pending-approval', [RoundController::class, 'pendingApproval']);
        $r->post('/rounds/{id}/approve', [RoundController::class, 'approve']);
        $r->post('/rounds/{id}/reject', [RoundController::class, 'reject']);
        $r->post('/tables/{id}/reserve', [TableController::class, 'reserve']);
        $r->post('/tables/{id}/cancel-reserve', [TableController::class, 'cancelReservation']);
        $r->post('/tables/{id}/check-in', [TableController::class, 'checkIn']);
    });

    // ═══════════════════════════════════════════════════════
    // KITCHEN ONLY — cooking workflow
    // ═══════════════════════════════════════════════════════
    $r->group(['middleware' => [AuthMiddleware::class, AdminOrKitchen::class]], function ($r) {
        $r->post('/kitchen/rounds/{id}/accept', [KitchenController::class, 'accept']);
        $r->post('/kitchen/rounds/{id}/preparing', [KitchenController::class, 'preparing']);
        $r->post('/kitchen/rounds/{id}/ready', [KitchenController::class, 'ready']);
        $r->patch('/rounds/{id}/status', [RoundController::class, 'updateStatus']);
    });

    // ACCOUNTANT + ADMIN
    $r->group(['middleware' => [AuthMiddleware::class, AdminOrAccountant::class]], function ($r) {
        $r->post('/sessions/{id}/cancel', [SessionController::class, 'cancel']);
        $r->post('/sessions/{id}/archive', [SessionController::class, 'archive']);

        $r->get('/menu/sync/status', [MenuController::class, 'syncStatus']);
        $r->post('/menu/availability', [MenuController::class, 'updateAvailability']);

        $r->post('/payments/{sessionId}/confirm', [PaymentController::class, 'confirm']);
        $r->get('/payments/summary', [PaymentController::class, 'summary']);
        $r->get('/payments/{sessionId}', [PaymentController::class, 'show']);
        $r->get('/payments', [PaymentController::class, 'index']);
        $r->post('/payments/{sessionId}/refund', [PaymentController::class, 'refund']);
        $r->post('/payments/{sessionId}/waive', [PaymentController::class, 'waive']);
        $r->get('/payments/{sessionId}/receipt', [PaymentController::class, 'receipt']);
        $r->post('/tables/{id}/settle-bill', [TableController::class, 'settleBill']);

        // POS TERMINAL — Dine-In, Takeaway & Quick Counter Ordering + Instant Settlement
        $r->get('/pos/bootstrap', [PosController::class, 'bootstrap']);
        $r->get('/pos/frequently-ordered', [PosController::class, 'frequentlyOrdered']);
        $r->get('/pos/live-orders', [PosController::class, 'liveOrders']);
        $r->get('/pos/history', [PosController::class, 'history']);
        $r->get('/pos/customer-lookup', [PosController::class, 'customerLookup']);
        $r->post('/pos/orders', [PosController::class, 'createOrder']);
        $r->get('/pos/sessions/{id}/running', [PosController::class, 'runningSession']);
        $r->post('/pos/sessions/{id}/print-bill', [PosController::class, 'printBill']);
        $r->post('/pos/sessions/{id}/shift-table', [PosController::class, 'shiftTable']);
        $r->post('/pos/sessions/{id}/settle', [PosController::class, 'settleSession']);
        $r->post('/pos/sessions/{id}/complete', [PosController::class, 'completeSession']);
        $r->post('/pos/sessions/{id}/reprint', [PosController::class, 'recordReprint']);
        $r->get('/pos/held-orders', [PosController::class, 'listHeldOrders']);
        $r->post('/pos/held-orders', [PosController::class, 'holdOrder']);
        $r->delete('/pos/held-orders/{id}', [PosController::class, 'deleteHeldOrder']);

        // POS Menu & Category Management (Direct from Terminal)
        $r->post('/menu/items', [MenuController::class, 'create']);
        $r->put('/menu/items/{id}', [MenuController::class, 'update']);
        $r->delete('/menu/items/{id}', [MenuController::class, 'destroy']);
        $r->post('/menu/categories', [MenuController::class, 'createCategory']);
        $r->put('/menu/categories/{id}', [MenuController::class, 'updateCategory']);
        $r->delete('/menu/categories/{id}', [MenuController::class, 'destroyCategory']);
        $r->post('/menu/upload-image', [MenuController::class, 'uploadImage']);

        $r->get('/reports/dashboard-analytics', [ReportController::class, 'dashboardAnalytics']);
        $r->get('/reports/daily-sales', [ReportController::class, 'dailySales']);
        $r->get('/reports/table-utilization', [ReportController::class, 'tableUtilization']);
        $r->get('/reports/item-popularity', [ReportController::class, 'itemPopularity']);
        $r->get('/reports/round-analytics', [ReportController::class, 'roundAnalytics']);
        $r->get('/reports/payment-breakdown', [ReportController::class, 'paymentBreakdown']);
        $r->get('/reports/rejections', [ReportController::class, 'rejections']);
        $r->get('/reports/kitchen-performance', [ReportController::class, 'kitchenPerformance']);
        $r->get('/reports/session-duration', [ReportController::class, 'sessionDuration']);
        $r->get('/reports/busy-reconciliation', [ReportController::class, 'busyReconciliation']);
        $r->get('/reports/billing-export', [ReportController::class, 'billingExport']);
        $r->post('/reports/export', [ReportController::class, 'export']);

        $r->get('/audit-logs', [AuditController::class, 'index']);

        $r->post('/menu/sync', [BusyController::class, 'syncMenu']);
        $r->post('/sessions/{id}/busy-sync', [BusyController::class, 'syncSession']);
        $r->post('/sessions/{id}/busy-invoice', [BusyController::class, 'finalizeInvoice']);
        $r->post('/sessions/{id}/export-to-busy', [BusyController::class, 'exportSalesOrder']);
        $r->post('/rounds/{id}/busy-sync', [BusyController::class, 'syncRound']);
        $r->get('/busy/health', [BusyController::class, 'health']);
        $r->get('/busy/sync-log', [BusyController::class, 'syncLog']);
        $r->get('/busy/queue', [BusyController::class, 'queue']);
        $r->post('/busy/retry-failed', [BusyController::class, 'retryFailed']);
    });

    // PUBLIC — CUSTOMER FLOW
    $r->group(['prefix' => '/sessions'], function ($r) {
        $r->get('/lookup', [SessionController::class, 'lookup']);
        $r->post('', [SessionController::class, 'create']);
        $r->get('/{id}', [SessionController::class, 'show']);
        $r->get('/{id}/bill', [SessionController::class, 'bill']);
        $r->get('/{sessionId}/receipt', [PaymentController::class, 'receipt']);
        $r->get('/{id}/rounds', [SessionController::class, 'rounds']);
        $r->post('/{id}/request-bill', [SessionController::class, 'requestBill']);
        $r->post('/{id}/leave', [SessionController::class, 'leave']);
    });

    $r->get('/customer/orders', [SessionController::class, 'customerOrderHistory']);
    $r->delete('/customer/orders/{id}', [SessionController::class, 'deleteCustomerOrderHistory']);
    $r->post('/customer/orders/clear', [SessionController::class, 'clearCustomerOrderHistory']);

    $r->get('/notifications/session/{sessionId}', [NotificationController::class, 'forSession']);
    $r->post('/notifications/session/{sessionId}/mark-all-read', [NotificationController::class, 'markAllReadForSession']);
    $r->post('/payments/{sessionId}/submit', [PaymentController::class, 'submit'], [RateLimitMiddleware::class]);

    $r->post('/rounds/lock', [RoundController::class, 'create']);
    $r->get('/rounds/{id}', [RoundController::class, 'show']);

    $r->group(['prefix' => '/menu'], function ($r) {
        $r->get('/items', [MenuController::class, 'items']);
        $r->get('/items/{id}', [MenuController::class, 'show']);
        $r->get('/categories', [MenuController::class, 'categories']);
        $r->get('/search', [MenuController::class, 'search']);
    });

    $r->get('/tables/{id}', [TableController::class, 'show']);
    $r->get('/tables/code/{code}', [TableController::class, 'show']);
    $r->get('/tables/{id}/bill', [TableController::class, 'tableBill']);

    // WEBHOOKS
    $r->post('/busy/webhook', [BusyController::class, 'webhook']);
    $r->post('/busy/jobs/{id}/complete', [BusyController::class, 'completeJob']);
    $r->post('/busy/jobs/{id}/fail', [BusyController::class, 'failJob']);
    $r->post('/busy/menu/sync', [BusyController::class, 'syncMenu']);

    // ═══════════════════════════════════════════════════════
    // KITCHEN + WAITER + ADMIN (view queue/stats)
    // ═══════════════════════════════════════════════════════
    $r->group(['middleware' => [AuthMiddleware::class, ServingStaff::class]], function ($r) {
        $r->get('/kitchen/queue', [KitchenController::class, 'queue']);
        $r->get('/kitchen/stats', [KitchenController::class, 'stats']);
        $r->get('/kitchen/history', [KitchenController::class, 'history']);
    });

    // ═══════════════════════════════════════════════════════
    // WAITER + ADMIN ONLY (serving food to tables)
    // ═══════════════════════════════════════════════════════
    $r->group(['middleware' => [AuthMiddleware::class, AdminOrWaiter::class]], function ($r) {
        $r->post('/kitchen/rounds/{id}/served', [KitchenController::class, 'served']);
    });

    // ADMIN ONLY
    $r->group(['middleware' => [AuthMiddleware::class, AdminOnly::class]], function ($r) {
        $r->post('/setup/reset', [SetupController::class, 'reset']);

        // Manual Menu & Category Management (Non-BUSY / Direct POS)
        $r->post('/menu/items', [MenuController::class, 'create']);
        $r->put('/menu/items/{id}', [MenuController::class, 'update']);
        $r->delete('/menu/items/{id}', [MenuController::class, 'destroy']);
        $r->post('/menu/categories', [MenuController::class, 'createCategory']);
        $r->put('/menu/categories/{id}', [MenuController::class, 'updateCategory']);
        $r->delete('/menu/categories/{id}', [MenuController::class, 'destroyCategory']);
        $r->post('/menu/upload-image', [MenuController::class, 'uploadImage']);

        $r->get('/users', [UserController::class, 'index']);
        $r->post('/users/{username}/assign-role', [UserController::class, 'assignRole']);
        $r->post('/users/{username}/revoke-role', [UserController::class, 'revokeRole']);
        $r->post('/users/{username}/deactivate', [UserController::class, 'deactivate']);
        $r->post('/users/{username}/reactivate', [UserController::class, 'reactivate']);
        $r->get('/users/waiters', [UserController::class, 'listWaiters']);

        $r->get('/tables', [TableController::class, 'index']);
        $r->get('/tables/busy/list', [TableController::class, 'listBusyTables']);
        $r->post('/tables/busy/import', [TableController::class, 'importFromBusy']);
        $r->patch('/tables/{id}', [TableController::class, 'update']);
        $r->delete('/tables/{id}', [TableController::class, 'delete']);
        $r->post('/tables/{id}/deactivate', [TableController::class, 'deactivate']);
        $r->post('/tables/{id}/reactivate', [TableController::class, 'reactivate']);
        $r->get('/tables/{id}/qr', [TableController::class, 'qrCode']);
        $r->post('/tables/{id}/reserve', [TableController::class, 'reserve']);
        $r->post('/tables/{id}/cancel-reserve', [TableController::class, 'cancelReservation']);
        $r->post('/tables/{id}/check-in', [TableController::class, 'checkIn']);
        $r->get('/tables/{id}/bill', [TableController::class, 'tableBill']);

        $r->get('/settings', [SettingsController::class, 'index']);
        $r->get('/settings/group/{group}', [SettingsController::class, 'group']);
        $r->get('/settings/{key}', [SettingsController::class, 'show']);
        $r->patch('/settings/{key}', [SettingsController::class, 'update']);
        $r->post('/settings/bulk', [SettingsController::class, 'bulkUpdate']);

        $r->get('/busy/config', [BusyConfigController::class, 'getConfig']);
        $r->post('/busy/config', [BusyConfigController::class, 'saveConfig']);
        $r->post('/busy/config/test', [BusyConfigController::class, 'testConnection']);
        $r->get('/busy/config/test-status', [BusyConfigController::class, 'testStatus']);
        $r->get('/busy/customers', [BusyConfigController::class, 'listCustomers']);
        $r->post('/busy/customers/{phone}/retry', [BusyConfigController::class, 'retryCustomerSync']);
        $r->get('/busy/waiters/available', [BusyController::class, 'availableWaiters']);
    });

    // ═══════════════════════════════════════════════════════
    // SUPER ADMIN SAAS PLATFORM MANAGEMENT
    // ═══════════════════════════════════════════════════════
    $r->group(['middleware' => [AuthMiddleware::class, SuperAdminOnly::class], 'prefix' => '/superadmin'], function ($r) {
        $r->get('/fs/browse', [FileSystemController::class, 'browse']);
        $r->get('/dashboard-stats', [SuperAdminController::class, 'dashboardStats']);
        $r->get('/tenants', [SuperAdminController::class, 'listTenants']);
        $r->get('/tenants/{id}', [SuperAdminController::class, 'getTenant']);
        $r->post('/tenants', [SuperAdminController::class, 'createTenant']);
        $r->put('/tenants/{id}', [SuperAdminController::class, 'updateTenant']);
        $r->delete('/tenants/{id}', [SuperAdminController::class, 'deleteTenant']);
        $r->patch('/tenants/{id}/toggle-status', [SuperAdminController::class, 'toggleStatus']);
        $r->post('/tenants/{id}/impersonate', [SuperAdminController::class, 'impersonate']);
        $r->post('/tenants/{id}/users', [SuperAdminController::class, 'createTenantUser']);
        $r->put('/tenants/{id}/users/{userId}', [SuperAdminController::class, 'updateTenantUser']);
        $r->patch('/tenants/{id}/users/{userId}/toggle-status', [SuperAdminController::class, 'toggleTenantUserStatus']);
        $r->delete('/tenants/{id}/users/{userId}', [SuperAdminController::class, 'deleteTenantUser']);
    });
});