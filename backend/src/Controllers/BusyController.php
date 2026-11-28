<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Database;
use App\Core\Logger;
use App\Core\Validator;
use App\Services\BusyIntegrationService;
use App\Services\BusyWaiterService;

/**
 * BUSY Integration endpoints
 */
class BusyController
{
    private BusyIntegrationService $service;
    private BusyWaiterService $waiterService;

    public function __construct()
    {
        $this->service = new BusyIntegrationService();
        $this->waiterService = new BusyWaiterService();
    }

    /**
     * GET /api/busy/health
     */
    public function health(): void
    {
        $result = $this->service->healthCheck();
        Response::success($result);
    }

    /**
     * POST /api/menu/sync
     */
    // public function syncMenu(): void
    // {
    //     try {
    //         $result = $this->service->syncMenu();
    //         Response::success($result, 'Menu synchronized successfully');
    //     } catch (\RuntimeException $e) {
    //         Response::error(
    //             $e->getMessage(),
    //             $e->getCode() ?: HTTP_SERVICE_UNAVAILABLE,
    //             'MENU_SYNC_FAILED'
    //         );
    //     }
    // }

        /**
     * POST /api/menu/sync
     * Sync menu items from BUSY — reads directly from .bds files
     */
    public function syncMenu(): void
    {
        try {
            $db = Database::getInstance();

            // Get BUSY config
            $busyConfig = [];
            $rows = $db->fetchAll(
                "SELECT setting_key, setting_value FROM dbo.app_settings
                 WHERE setting_key LIKE 'busy_%'"
            );
            foreach ($rows as $row) {
                $busyConfig[$row['setting_key']] = $row['setting_value'];
            }

            $dbType = $busyConfig['busy_db_type'] ?? 'xml_files';

            if ($dbType === 'msaccess' || $dbType === 'bds') {
                // Direct BDS connection
                $result = $this->syncFromBds($busyConfig);
                Response::success($result, 'Menu synced from BUSY database');
            } elseif ($dbType === 'xml_files' || $dbType === 'sqlserver') {
                // Queue sync job for middleware (XML or SQL Server)
                $jobId = generate_uuid();
                $db->execute(
                    "INSERT INTO dbo.busy_sync_queue (
                        id, operation, entity_type, entity_id,
                        payload, priority, status
                     ) VALUES (
                        :id, 'sync_menu', 'menu', 'MANUAL_SYNC',
                        :payload, 1, 'pending'
                     )",
                    [
                        'id' => $jobId,
                        'payload' => json_encode(['triggered_at' => date('c')]),
                    ]
                );
                Response::success(['job_id' => $jobId], 'Menu sync queued');
            } else {
                Response::error('Unsupported integration mode: ' . $dbType, HTTP_BAD_REQUEST);
            }
        } catch (\Throwable $e) {
            Logger::error('Menu sync failed: ' . $e->getMessage());
            Response::error('Sync failed: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * Sync items directly from BUSY .bds files using ODBC
     */
        /**
     * Sync items directly from BUSY .bds files using ODBC
     */
    private function syncFromBds(array $config): array
    {
        $basePath = $config['busy_access_path'] ?? '';
        $baseDir = $basePath;
        if (preg_match('/\.(bds|mdb|accdb)$/i', $basePath)) {
            $baseDir = dirname($basePath);
        }
        $baseDir = rtrim($baseDir, '/\\');

        // Find stock database
        $stockDb = null;
        $files = @scandir($baseDir);
        if ($files === false) {
            throw new \RuntimeException("BUSY folder not accessible: {$baseDir}");
        }
        $stockFiles = array_filter($files, fn($f) => preg_match('/^db1\d+\.bds$/i', $f));

        if (!empty($stockFiles)) {
            rsort($stockFiles);
            $stockDb = $baseDir . '\\' . reset($stockFiles);
        }

        if (!$stockDb || !file_exists($stockDb)) {
            throw new \RuntimeException("Stock database not found in {$baseDir}");
        }

        $tableName = 'MASTER1';

        $passwordsToTry = ['ILoveMyINDIA', 'HelloWorld'];
        try {
            $decrypted = busy_password();
            if ($decrypted) array_unshift($passwordsToTry, $decrypted);
        } catch (\Throwable $e) {}
        if (!empty($config['busy_access_password'])) {
            array_unshift($passwordsToTry, $config['busy_access_password']);
        }
        $passwordsToTry = array_unique(array_filter($passwordsToTry));

        $conn = null;
        $lastError = '';
        foreach ($passwordsToTry as $pwd) {
            $dsn = "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq={$stockDb};Uid=Admin;Pwd={$pwd};";
            try {
                $conn = new \PDO($dsn);
                $conn->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
                break;
            } catch (\PDOException $e) {
                $lastError = $e->getMessage();
            }
        }

        if (!$conn) {
            throw new \RuntimeException('Cannot connect to BUSY stock DB: ' . $lastError);
        }

        // Fetch items with stock (D1 = OPStock in BUSY 17/18/21)
        $sql = "SELECT
                    Items.Code AS BusyMasterCode,
                    Items.Name AS ItemName,
                    Groups.Name AS GroupName,
                    Items.D1 AS StockQty,
                    IIF(Items.D2 IS NOT NULL AND Items.D2 > 0, Items.D2, Items.D3) AS Price,
                    CM1Table.Name AS Unit,
                    Items.D16 AS Discount,
                    CM8Table.Name AS GST
                FROM ( ( ( ( {$tableName} AS Items
                LEFT JOIN {$tableName} AS Groups ON Items.ParentGrp = Groups.Code )
                LEFT JOIN {$tableName} AS CM1Table ON Items.CM1 = CM1Table.Code )
                LEFT JOIN {$tableName} AS CM2Table ON Items.CM2 = CM2Table.Code )
                LEFT JOIN {$tableName} AS CM8Table ON Items.CM8 = CM8Table.Code )
                WHERE Items.MasterType = 6";

        $stmt = $conn->query($sql);
        $busyItems = $stmt->fetchAll(\PDO::FETCH_ASSOC);

        // Fetch groups
        $groupStmt = $conn->query("SELECT Name FROM {$tableName} WHERE MasterType = 5");
        $busyGroups = $groupStmt->fetchAll(\PDO::FETCH_ASSOC);

        $conn = null;

        Logger::info("Fetched " . count($busyItems) . " items from BUSY");

        // Save to database (strictly scoped to the active restaurant tenant!)
        $db = Database::getInstance();
        $tenantId = \App\Core\Auth::activeTenantId();
        $this->ensureMenuItemsSchema($db);
        $itemsCreated = 0;
        $itemsUpdated = 0;
        $syncedCodes = [];

        // Save categories
        foreach ($busyGroups as $group) {
            if (empty($group['Name'])) continue;

            $exists = (int) $db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.menu_categories WHERE name = ?",
                [$group['Name']]
            );

            if (!$exists) {
                $db->execute(
                    "INSERT INTO dbo.menu_categories (name, display_name) VALUES (?, ?)",
                    [$group['Name'], $group['Name']]
                );
            }
        }

        // Save items for the active tenant
        foreach ($busyItems as $item) {
            $itemName = trim($item['ItemName'] ?? '');
            $groupName = trim($item['GroupName'] ?? 'Uncategorized');

            if (empty($itemName)) continue;

            $catPart = strtoupper(substr(preg_replace('/[^A-Za-z]/', '', $groupName), 0, 5));
            $legacyCode = $catPart . '-' . strtoupper(substr(preg_replace('/[^A-Za-z]/', '', $itemName), 0, 5));
            $busyMasterCode = !empty($item['BusyMasterCode']) ? $item['BusyMasterCode'] : null;
            $itemCode = $busyMasterCode ? "BUSY-{$busyMasterCode}" : $legacyCode;

            $price = (float) ($item['Price'] ?? 0);
            $stockQty = (float) ($item['StockQty'] ?? 0);
            $isAvailable = 1; // BUSY menu items are service/kitchen items by default
            $unit = trim($item['Unit'] ?? 'PCS');
            $discount = (float) ($item['Discount'] ?? 0);
            $gst = trim($item['GST'] ?? '');

            // Parse GST rate
            $gstRate = 0;
            if ($gst && preg_match('/(\d+(\.\d+)?)/', $gst, $m)) {
                $gstRate = (float) $m[1];
            }

            // Find existing item by busy_item_id (new or legacy) OR exact name
            $existing = $db->fetchOne(
                "SELECT id, busy_item_id, image_url, description FROM dbo.menu_items 
                 WHERE (busy_item_id = ? OR busy_item_id = ? OR LOWER(name) = ?) AND tenant_id = ?",
                [$itemCode, $legacyCode, strtolower($itemName), $tenantId]
            );

            if ($existing) {
                $targetBusyId = !empty($existing['busy_item_id']) ? $existing['busy_item_id'] : $itemCode;
                $syncedCodes[] = $targetBusyId;

                $db->execute(
                    "UPDATE dbo.menu_items SET
                        busy_item_id = ?,
                        name = ?, category = ?, price = ?,
                        stock_quantity = ?,
                        busy_unit = ?, busy_discount = ?,
                        busy_gst_rate = ?,
                        tax_rate = ?, busy_tax_category = ?,
                        busy_is_service = 1,
                        is_available = ?,
                        is_deleted = 0,
                        last_synced_at = GETUTCDATE(),
                        updated_at = GETUTCDATE()
                     WHERE id = ? AND tenant_id = ?",
                    [
                        $targetBusyId,
                        $itemName,
                        $groupName,
                        $price,
                        $stockQty,
                        $unit,
                        $discount,
                        $gstRate,
                        $gstRate > 0 ? $gstRate / 100 : 0,
                        $gst,
                        $isAvailable,
                        $existing['id'],
                        $tenantId,
                    ]
                );
                $itemsUpdated++;
            } else {
                $syncedCodes[] = $itemCode;
                $db->execute(
                    "INSERT INTO dbo.menu_items (
                        tenant_id, busy_item_id, name, category, price,
                        stock_quantity,
                        busy_unit, busy_discount, busy_gst_rate, tax_rate,
                        busy_tax_category, busy_is_service, is_available, is_deleted, last_synced_at
                     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, GETUTCDATE())",
                    [
                        $tenantId,
                        $itemCode,
                        $itemName,
                        $groupName,
                        $price,
                        $stockQty,
                        $unit,
                        $discount,
                        $gstRate,
                        $gstRate > 0 ? $gstRate / 100 : 0,
                        $gst,
                        $isAvailable,
                    ]
                );
                $itemsCreated++;
            }
        }

        // Remove un-synced starter/demo items for this tenant once real BUSY items are fetched
        if (!empty($syncedCodes)) {
            try {
                $db->execute(
                    "UPDATE dbo.menu_items
                     SET is_deleted = 1, is_available = 0, updated_at = GETUTCDATE()
                     WHERE tenant_id = ?
                       AND last_synced_at IS NULL",
                    [$tenantId]
                );
            } catch (\Throwable $e) {
                Logger::warning('Failed to hide non-BUSY starter items after BUSY sync: ' . $e->getMessage());
            }
        }

        // Auto-create missing categories
        try {
            $missing = $db->fetchAll(
                "SELECT DISTINCT category FROM dbo.menu_items
                 WHERE category NOT IN (SELECT name FROM dbo.menu_categories)"
            );
            foreach ($missing as $m) {
                $db->execute(
                    "INSERT INTO dbo.menu_categories (name, display_name) VALUES (?, ?)",
                    [$m['category'], $m['category']]
                );
            }
        } catch (\Throwable $e) { /* ignore */ }

        try { $db->execute("EXEC dbo.sp_UpdateCategoryItemCounts"); } catch (\Throwable $e) { /* ignore */ }

        // Update sync timestamp
        try {
            $db->execute(
                "UPDATE dbo.app_settings SET setting_value = ?, updated_at = GETUTCDATE() WHERE setting_key = 'busy_last_sync_at'",
                [date('c')]
            );
            $db->execute(
                "UPDATE dbo.app_settings SET setting_value = ?, updated_at = GETUTCDATE() WHERE setting_key = 'busy_last_sync_count'",
                [(string) count($busyItems)]
            );
        } catch (\Throwable $e) { /* ignore */ }

        return [
            'source' => 'bds_direct',
            'stock_db' => basename($stockDb),
            'items_fetched' => count($busyItems),
            'items_created' => $itemsCreated,
            'items_updated' => $itemsUpdated,
            'categories' => count($busyGroups),
            'synced_at' => date('c'),
        ];
    }

    private function ensureMenuItemsSchema(Database $db): void
    {
        $columns = [
            'stock_quantity'         => 'DECIMAL(12, 3) NULL DEFAULT 0',
            'reorder_level'          => 'DECIMAL(12, 3) NULL DEFAULT 5',
            'busy_discount'          => 'DECIMAL(10, 2) NULL DEFAULT 0',
            'busy_alt_unit'          => 'NVARCHAR(30) NULL',
            'busy_conversion_factor' => 'DECIMAL(10, 4) NULL DEFAULT 1',
            'stock_quantity_alt'     => 'DECIMAL(12, 3) NULL DEFAULT 0',
            'busy_sales_account'     => 'NVARCHAR(100) NULL',
            'busy_purchase_account'  => 'NVARCHAR(100) NULL',
            'busy_tax_rate_local'    => 'DECIMAL(5, 2) NULL DEFAULT 0',
            'busy_tax_rate_central'  => 'DECIMAL(5, 2) NULL DEFAULT 0',
        ];

        foreach ($columns as $col => $def) {
            try {
                $db->execute("IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = '{$col}' AND object_id = OBJECT_ID('dbo.menu_items')) ALTER TABLE dbo.menu_items ADD {$col} {$def}");
            } catch (\Throwable $e) {
                Logger::warning("Could not add column {$col} to menu_items: " . $e->getMessage());
            }
        }
    }

    /**
     * POST /api/sessions/{id}/busy-sync
     */
    public function syncSession(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $ref = $this->service->createDraftSalesOrder($id);
            Response::success(
                ['synced' => (bool) $ref, 'busy_ref' => $ref],
                $ref ? 'Session synced with BUSY' : 'BUSY sync failed or skipped'
            );
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/rounds/{id}/busy-sync
     */
    public function syncRound(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $success = $this->service->appendRoundItems($id);
            Response::success(
                ['synced' => $success],
                $success ? 'Round synced with BUSY' : 'BUSY sync failed'
            );
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/sessions/{id}/busy-invoice
     */
    public function finalizeInvoice(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $invoiceRef = $this->service->finalizeInvoice($id);
            Response::success(
                ['invoice_ref' => $invoiceRef],
                $invoiceRef ? 'Invoice generated' : 'Invoice generation failed'
            );
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/busy/retry-failed
     */
    public function retryFailed(): void
    {
        $stats = $this->service->retryFailed();
        Response::success($stats, 'Retry completed');
    }

    /**
     * GET /api/busy/sync-log
     */
    public function syncLog(): void
    {
        [$page, $perPage] = array_values(Request::pagination(20));
        $filters = Request::only(['entity_type', 'status', 'date_from']);

        $result = $this->service->getSyncLog($filters, $page, $perPage);
        Response::paginated($result['logs'], $result['total'], $page, $perPage);
    }



    /**
     * POST /api/busy/webhook
     */
    public function webhook(): void
    {
        // Verify webhook secret
        $secret = Request::headers('x-webhook-secret');
        $expectedSecret = $_ENV['BUSY_WEBHOOK_SECRET'] ?? '';

        if (empty($expectedSecret)) {
            \App\Core\Logger::error('BUSY_WEBHOOK_SECRET not configured in backend .env');
            Response::error('Server misconfigured — webhook secret missing', HTTP_INTERNAL_ERROR);
            return;
        }

        if (!$secret || !hash_equals($expectedSecret, $secret)) {
            \App\Core\Logger::warning('Webhook auth failed', [
                'ip' => client_ip(),
                'has_header' => !empty($secret),
            ]);
            Response::unauthorized('Invalid webhook secret');
            return;
        }

        $data = Validator::make(Request::body(), [
            'message_type' => 'required|string|in:stock_update,item_change,price_change,customer_data',
            'payload'      => 'required|array',
        ])->validated();

        try {
            $db = \App\Core\Database::getInstance();

            $db->execute(
                "INSERT INTO dbo.busy_inbound_queue (
                    message_type, payload, source
                 ) VALUES (
                    :type, :payload, 'busy_middleware'
                 )",
                [
                    'type'    => $data['message_type'],
                    'payload' => json_encode($data['payload']),
                ]
            );

            switch ($data['message_type']) {
                case 'stock_update':
                    $this->processStockUpdate($data['payload']);
                    break;
                case 'item_change':
                    $this->processItemChange($data['payload']);
                    break;
                case 'price_change':
                    $this->processPriceChange($data['payload']);
                    break;
            }

            Response::success(null, 'Data received and processed');

        } catch (\Throwable $e) {
            \App\Core\Logger::error('Webhook processing failed', [
                'type'  => $data['message_type'],
                'error' => $e->getMessage(),
            ]);
            $msg = (($_ENV['APP_DEBUG'] ?? 'false') === 'true')
                ? 'Failed to process webhook: ' . $e->getMessage()
                : 'Failed to process webhook';
            Response::serverError($msg);
        }
    }

    /**
     * POST /api/busy/jobs/{id}/complete
     */
    public function completeJob(string $id): void
    {
        $secret = Request::headers('x-webhook-secret');
        $expectedSecret = $_ENV['BUSY_WEBHOOK_SECRET'] ?? '';

        if (empty($expectedSecret) || !$secret || !hash_equals($expectedSecret, $secret)) {
            \App\Core\Logger::warning('CompleteJob auth failed', ['job_id' => $id]);
            Response::unauthorized('Invalid webhook secret');
            return;
        }

        $data = Validator::make(Request::body(), [
            'busy_reference' => 'string|max:200',
            'response_data'  => 'array',
        ])->validated();

        try {
            $db = \App\Core\Database::getInstance();

            $db->callProcedure('dbo.sp_CompleteBusyJob', [
                'job_id'         => $id,
                'busy_reference' => $data['busy_reference'] ?? null,
                'response_data'  => isset($data['response_data'])
                    ? json_encode($data['response_data'])
                    : null,
            ]);

            Response::success(null, 'Job marked as complete');
        } catch (\Throwable $e) {
            Response::error('Failed to complete job: ' . $e->getMessage());
        }
    }

    /**
     * POST /api/busy/jobs/{id}/fail
     */
    public function failJob(string $id): void
    {
        $secret = Request::headers('x-webhook-secret');
        $expectedSecret = $_ENV['BUSY_WEBHOOK_SECRET'] ?? '';

        if (empty($expectedSecret) || !$secret || !hash_equals($expectedSecret, $secret)) {
            \App\Core\Logger::warning('FailJob auth failed', ['job_id' => $id]);
            Response::unauthorized('Invalid webhook secret');
            return;
        }

        $data = Validator::make(Request::body(), [
            'error_message' => 'required|string|max:2000',
        ])->validated();

        try {
            $db = \App\Core\Database::getInstance();

            $db->callProcedure('dbo.sp_FailBusyJob', [
                'job_id'        => $id,
                'error_message' => $data['error_message'],
            ]);

            Response::success(null, 'Job failure recorded');
        } catch (\Throwable $e) {
            Response::error('Failed to record error: ' . $e->getMessage());
        }
    }

    /**
     * GET /api/busy/queue
     * View queue status (admin only)
     */
    public function queue(): void
    {
        [$page, $perPage] = array_values(Request::pagination(20));
        $filters = Request::only(['entity_type', 'status', 'operation']);

        $result = $this->service->getSyncLog($filters, $page, $perPage);
        Response::paginated($result['logs'], $result['total'], $page, $perPage);
    }

    // ═══════════════════════════════════════════════════════
    // PRIVATE PROCESSORS
    // ═══════════════════════════════════════════════════════

    private function processStockUpdate(array $payload): void
    {
        $db = \App\Core\Database::getInstance();
        $notifService = new \App\Services\NotificationService();
        $tenantId = (isset($payload['tenant_id']) && is_valid_uuid((string) $payload['tenant_id']))
            ? (string) $payload['tenant_id']
            : (defined('DEFAULT_TENANT_ID') ? DEFAULT_TENANT_ID : '11111111-1111-1111-1111-111111111111');

        foreach ($payload['items'] ?? [] as $item) {
            $stock = (float) ($item['stock_quantity'] ?? 0);
            $bid   = (string) ($item['item_code'] ?? '');
            if (empty($bid)) continue;

            $isAvailable = $stock > 0 ? 1 : 0;

            $db->execute(
                "UPDATE dbo.menu_items
                 SET stock_quantity = :stock,
                     is_available   = :available,
                     updated_at     = GETUTCDATE()
                 WHERE busy_item_id = :bid
                   AND tenant_id    = :tid",
                [
                    'stock'     => $stock,
                    'available' => $isAvailable,
                    'bid'       => $bid,
                    'tid'       => $tenantId,
                ]
            );

            // Fetch row to check reorder level & trigger notifications (tenant-scoped)
            $row = $db->fetchOne(
                "SELECT id, name, reorder_level, busy_is_service
                 FROM dbo.menu_items
                 WHERE busy_item_id = :bid
                   AND tenant_id    = :tid",
                ['bid' => $bid, 'tid' => $tenantId]
            );

            if ($row && empty($row['busy_is_service'])) {
                $reorder = (float) ($row['reorder_level'] ?? 5);
                if ($stock <= 0) {
                    $notifService->notifyStockout((string)$row['id'], (string)$row['name']);
                } elseif ($stock <= $reorder) {
                    $notifService->notifyLowStock((string)$row['id'], (string)$row['name'], $stock, $reorder);
                }
            }
        }
    }

    private function processItemChange(array $payload): void
    {
        $db = \App\Core\Database::getInstance();
        $logger = \App\Core\Logger::class;
                    
        $logger::info('BUSY sync received', [
            'items' => count($payload['items'] ?? []),
            'categories' => count($payload['categories'] ?? []),
        ]);
                    
        // Process categories
        foreach ($payload['categories'] ?? [] as $cat) {
            if (empty($cat['name'])) continue;
                    
            try {
                $exists = (int) $db->fetchColumn(
                    "SELECT COUNT(*) FROM dbo.menu_categories WHERE name = :name",
                    ['name' => $cat['name']]
                );
                    
                if (!$exists) {
                    $db->execute(
                        "INSERT INTO dbo.menu_categories (name, display_name, sort_order, busy_group_code, busy_parent_group_code)
                         VALUES (:name, :display, :sort, :code, :parent)",
                        [
                            'name'    => $cat['name'],
                            'display' => $cat['display_name'] ?? $cat['name'],
                            'sort'    => (int) ($cat['sort_order'] ?? 0),
                            'code'    => $cat['busy_group_code'] ?? null,
                            'parent'  => $cat['busy_parent_group_code'] ?? null,
                        ]
                    );
                } else {
                    $db->execute(
                        "UPDATE dbo.menu_categories
                         SET display_name = :display, busy_group_code = :code,
                             busy_parent_group_code = :parent, updated_at = GETUTCDATE()
                         WHERE name = :name",
                        [
                            'name'    => $cat['name'],
                            'display' => $cat['display_name'] ?? $cat['name'],
                            'code'    => $cat['busy_group_code'] ?? null,
                            'parent'  => $cat['busy_parent_group_code'] ?? null,
                        ]
                    );
                }
            } catch (\Throwable $e) {
                $logger::warning("Category save failed: {$cat['name']}: " . $e->getMessage());
            }
        }
                    
        // Process items with ALL details
        $created = 0;
        $updated = 0;
                    
        foreach ($payload['items'] ?? [] as $item) {
            if (empty($item['item_code']) || empty($item['item_name'])) continue;
                    
            try {
                $isService = true;
                $stockQty = (float) ($item['stock_quantity'] ?? 0);
                $isAvailable = $item['is_active'] ?? true;
                    
                $exists = (int) $db->fetchColumn(
                    "SELECT COUNT(*) FROM dbo.menu_items WHERE busy_item_id = :bid",
                    ['bid' => $item['item_code']]
                );
                    
                $data = [
                    'bid'                => (string) $item['item_code'],
                    'name'               => (string) ($item['item_name'] ?? 'Unnamed'),
                    'print_name'         => $item['print_name'] ?? null,
                    'alias'              => $item['alias'] ?? null,
                    'category'           => (string) ($item['category'] ?? 'Uncategorized'),
                    'group_code'         => $item['group_code'] ?? null,
                    'price'              => (float) ($item['rate'] ?? 0),
                    'purchase_rate'      => (float) ($item['purchase_rate'] ?? 0),
                    'mrp'                => (float) ($item['mrp'] ?? 0),
                    'stock_quantity'     => $stockQty,
                    'stock_quantity_alt' => (float) ($item['stock_quantity_alt'] ?? 0),
                    'unit'               => $item['unit'] ?? 'PCS',
                    'alt_unit'           => $item['alt_unit'] ?? null,
                    'conv_factor'        => (float) ($item['conversion_factor'] ?? 1),
                    'hsn_code'           => $item['hsn_code'] ?? null,
                    'gst_rate'           => (float) ($item['gst_rate'] ?? 0),
                    'tax_rate'           => (float) ($item['tax_percent'] ?? 0) > 0
                        ? (float) ($item['tax_percent']) / 100
                        : 0.0,
                    'tax_category'       => $item['tax_category'] ?? null,
                    'tax_local'          => (float) ($item['tax_rate_local'] ?? 0),
                    'tax_central'        => (float) ($item['tax_rate_central'] ?? 0),
                    'sales_acc'          => $item['sales_account'] ?? null,
                    'purchase_acc'       => $item['purchase_account'] ?? null,
                    'description'        => $item['description'] ?? null,
                    'is_service'         => 1,
                    'available'          => $isAvailable ? 1 : 0,
                ];
                    
                if ($exists) {
                    $db->execute(
                        "UPDATE dbo.menu_items SET
                            name = :name,
                            busy_print_name = :print_name,
                            busy_alias = :alias,
                            category = :category,
                            busy_item_group_code = :group_code,
                            price = :price,
                            busy_purchase_rate = :purchase_rate,
                            busy_mrp = :mrp,
                            stock_quantity = :stock_quantity,
                            stock_quantity_alt = :stock_quantity_alt,
                            busy_unit = :unit,
                            busy_alt_unit = :alt_unit,
                            busy_conversion_factor = :conv_factor,
                            busy_hsn_code = :hsn_code,
                            busy_gst_rate = :gst_rate,
                            tax_rate = :tax_rate,
                            busy_tax_category = :tax_category,
                            busy_tax_rate_local = :tax_local,
                            busy_tax_rate_central = :tax_central,
                            busy_sales_account = :sales_acc,
                            busy_purchase_account = :purchase_acc,
                            description = :description,
                            busy_is_service = :is_service,
                            is_available = :available,
                            last_synced_at = GETUTCDATE(),
                            updated_at = GETUTCDATE()
                         WHERE busy_item_id = :bid",
                        $data
                    );
                    $updated++;
                } else {
                    $db->execute(
                        "INSERT INTO dbo.menu_items (
                            busy_item_id, name, busy_print_name, busy_alias,
                            category, busy_item_group_code,
                            price, busy_purchase_rate, busy_mrp,
                            stock_quantity, stock_quantity_alt,
                            busy_unit, busy_alt_unit, busy_conversion_factor,
                            busy_hsn_code, busy_gst_rate, tax_rate,
                            busy_tax_category, busy_tax_rate_local, busy_tax_rate_central,
                            busy_sales_account, busy_purchase_account,
                            description, busy_is_service, is_available,
                            last_synced_at
                         ) VALUES (
                            :bid, :name, :print_name, :alias,
                            :category, :group_code,
                            :price, :purchase_rate, :mrp,
                            :stock_quantity, :stock_quantity_alt,
                            :unit, :alt_unit, :conv_factor,
                            :hsn_code, :gst_rate, :tax_rate,
                            :tax_category, :tax_local, :tax_central,
                            :sales_acc, :purchase_acc,
                            :description, :is_service, :available,
                            GETUTCDATE()
                         )",
                        $data
                    );
                    $created++;
                }

                // Check stock and notify if out of stock or low stock
                if (!$isService) {
                    $notifService = new \App\Services\NotificationService();
                    $reorder = (float) ($item['reorder_level'] ?? 5);
                    $itemName = (string) ($item['item_name'] ?? 'Item');
                    $itemId = (string) ($item['item_code'] ?? '');
                    if ($stockQty <= 0) {
                        $notifService->notifyStockout($itemId, $itemName);
                    } elseif ($stockQty <= $reorder) {
                        $notifService->notifyLowStock($itemId, $itemName, $stockQty, $reorder);
                    }
                }
            } catch (\Throwable $e) {
                $logger::warning("Item save failed: " . ($item['item_name'] ?? 'unknown') . ': ' . $e->getMessage());
            }
        }
                    
        // Auto-create missing categories
        try {
            $missing = $db->fetchAll(
                "SELECT DISTINCT category FROM dbo.menu_items
                 WHERE category IS NOT NULL AND category != ''
                   AND category NOT IN (SELECT name FROM dbo.menu_categories)"
            );
            foreach ($missing as $m) {
                $db->execute(
                    "INSERT INTO dbo.menu_categories (name, display_name) VALUES (:n, :n)",
                    ['n' => $m['category']]
                );
            }
        } catch (\Throwable $e) { /* ignore */ }
                    
        // Update category counts
        try { $db->execute("EXEC dbo.sp_UpdateCategoryItemCounts"); } catch (\Throwable $e) { /* ignore */ }
                    
        $logger::info("BUSY sync: created={$created}, updated={$updated}");
    }

    private function processPriceChange(array $payload): void
    {
        $db = \App\Core\Database::getInstance();
        $tenantId = (isset($payload['tenant_id']) && is_valid_uuid((string) $payload['tenant_id']))
            ? (string) $payload['tenant_id']
            : (defined('DEFAULT_TENANT_ID') ? DEFAULT_TENANT_ID : '11111111-1111-1111-1111-111111111111');

        foreach ($payload['items'] ?? [] as $item) {
            $db->execute(
                "UPDATE dbo.menu_items
                 SET price = :price, updated_at = GETUTCDATE()
                 WHERE busy_item_id = :bid
                   AND tenant_id    = :tid",
                [
                    'bid'   => $item['item_code'],
                    'price' => (float) $item['new_price'],
                    'tid'   => $tenantId,
                ]
            );
        }
    }

        /**
     * POST /api/sessions/{id}/export-to-busy
     * Generates a BUSY-compatible sales order DAT file
     */
    public function exportSalesOrder(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $db = Database::getInstance();

            // Get session data for export
            $sessionService = new \App\Services\SessionService();
            $exportData = $sessionService->getSessionForBusyExport($id);

            if (!$exportData) {
                Response::notFound('Session not found');
                return;
            }

            // Queue the export job for middleware
            $jobId = generate_uuid();
            $db->execute(
                "INSERT INTO dbo.busy_sync_queue (
                    id, operation, entity_type, entity_id,
                    payload, priority, status
                 ) VALUES (
                    :id, 'create_sales_order', 'session', :eid,
                    :payload, 2, 'pending'
                 )",
                [
                    'id'      => $jobId,
                    'eid'     => $id,
                    'payload' => json_encode($exportData),
                ]
            );

            Response::success([
                'job_id' => $jobId,
                'message' => 'Sales order export queued for BUSY',
            ]);
        } catch (\Throwable $e) {
            Logger::error('Export failed: ' . $e->getMessage());
            Response::error('Export failed: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }
    public function availableWaiters(): void
    {
        try {
            $excludeUserId = Request::query()['exclude_user_id'] ?? null;
            $waiters = $this->waiterService->getAvailableWaiters($excludeUserId);
            Response::success($waiters);
        } catch (\Throwable $e) {
            Logger::error('Failed to fetch Busy waiters: ' . $e->getMessage());
            Response::error(
                'Could not load Busy waiters: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR,
                'BUSY_WAITERS_FAILED'
            );
        }
    }
}