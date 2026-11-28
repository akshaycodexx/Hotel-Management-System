<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;

/**
 * BUSY Database Configuration Controller
 * 
 * ⚠️ SECURITY NOTE:
 *   BUSY database passwords are NEVER stored in dbo.app_settings.
 *   They are encrypted with AES-256-GCM and stored in the server's .env
 *   file as BUSY_INTEGRATION_PASS. This controller only manages
 *   non-sensitive configuration (paths, servers, etc.).
 */
class BusyConfigController
{
    private Database $db;

    private const DEFAULT_CONFIG = [
        'busy_db_type'              => 'xml_files',
        'busy_db_server'            => 'localhost',
        'busy_db_port'              => '581',
        'busy_db_instance'          => 'MSSQL',
        'busy_db_name'              => 'BusyMain',
        'busy_db_user'              => 'sa',
        'busy_db_trust_cert'        => 'true',
        'busy_access_path'          => 'C:\\BusyWin\\DATA\\COMP0001\\db.bds',
        'busy_xml_output_dir'       => 'C:\\BUSY_Imports',
        'busy_xml_processed_dir'    => 'C:\\BUSY_Processed',
        'busy_xml_watch_enabled'    => 'true',
        'busy_xml_watch_interval_ms' => '15000',
        'busy_company_code'         => 'COMP0001',
    ];

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * GET /api/busy/config
     * Returns BUSY config (excludes ALL password fields).
     */
    public function getConfig(): void
    {
        $tenantId = Auth::activeTenantId();
        $isDefaultTenant = ($tenantId === (defined('DEFAULT_TENANT_ID') ? DEFAULT_TENANT_ID : '11111111-1111-1111-1111-111111111111'));

        // Start with defaults
        $config = self::DEFAULT_CONFIG;

        // If client restaurant, check tenant-isolated config first
        if (!$isDefaultTenant) {
            $tenantRows = $this->db->fetchAll(
                "SELECT setting_key, setting_value FROM dbo.tenant_busy_configs WHERE tenant_id = :tid",
                ['tid' => $tenantId]
            );
            if (!empty($tenantRows)) {
                foreach ($tenantRows as $row) {
                    $config[$row['setting_key']] = $row['setting_value'];
                }
                $config['busy_password_configured'] = is_busy_password_configured();
                Response::success($config);
                return;
            }
        }

        // ✅ Load only non-sensitive settings — passwords live in .env
        $rows = $this->db->fetchAll(
            "SELECT setting_key, setting_value FROM dbo.app_settings
             WHERE setting_key LIKE 'busy_%'
               AND setting_key NOT LIKE '%password%'"
        );

        foreach ($rows as $row) {
            $config[$row['setting_key']] = $row['setting_value'];
        }

        // ✅ Read-only status flag — frontend shows "Password loaded from .env"
        $config['busy_password_configured'] = is_busy_password_configured();

        Response::success($config);
    }

    /**
     * POST /api/busy/config
     * Saves BUSY config. Passwords in request body are ALWAYS stripped.
     */
    public function saveConfig(): void
    {
        try {
            $data = Request::body();

            if (empty($data) || !is_array($data)) {
                Response::error('No configuration data received', HTTP_UNPROCESSABLE);
                return;
            }

            $forbiddenKeys = ['busy_access_password', 'busy_db_password', 'password'];
            foreach ($forbiddenKeys as $key) {
                unset($data[$key]);
            }

            // Resolve updated_by as a valid GUID (or NULL)
            $updatedBy = $this->resolveUserGuid();

            // Whitelist + group mapping (no password keys)
            $keyGroups = [
                'busy_db_type'                => 'busy_db',
                'busy_company_code'           => 'busy_db',
                'busy_db_server'              => 'busy_db',
                'busy_db_port'                => 'busy_db',
                'busy_db_instance'            => 'busy_db',
                'busy_db_name'                => 'busy_db',
                'busy_db_user'                => 'busy_db',
                'busy_db_trust_cert'          => 'busy_db',
                'busy_xml_output_dir'         => 'busy_db',
                'busy_xml_processed_dir'     => 'busy_db',
                'busy_xml_watch_enabled'      => 'busy_db',
                'busy_xml_watch_interval_ms'  => 'busy_db',
                'busy_access_path'            => 'busy_db',
            ];

            $tenantId = Auth::activeTenantId();
            $isDefaultTenant = ($tenantId === (defined('DEFAULT_TENANT_ID') ? DEFAULT_TENANT_ID : '11111111-1111-1111-1111-111111111111'));

            if (!$isDefaultTenant) {
                // Client restaurant: persist strictly to isolated dbo.tenant_busy_configs
                foreach ($data as $key => $value) {
                    if (!isset($keyGroups[$key])) continue;
                    $stringValue = is_null($value) ? '' : (string) $value;
                    $group       = $keyGroups[$key];

                    $this->db->execute(
                        "MERGE dbo.tenant_busy_configs AS target
                         USING (SELECT :tid AS tenant_id, :key AS setting_key) AS source
                         ON (target.tenant_id = source.tenant_id AND target.setting_key = source.setting_key)
                         WHEN MATCHED THEN
                             UPDATE SET setting_value = :val, setting_group = :grp, updated_at = GETUTCDATE()
                         WHEN NOT MATCHED THEN
                             INSERT (tenant_id, setting_key, setting_value, setting_group)
                             VALUES (:tid2, :key2, :val2, :grp2);",
                        [
                            'tid'  => $tenantId,
                            'key'  => $key,
                            'val'  => $stringValue,
                            'grp'  => $group,
                            'tid2' => $tenantId,
                            'key2' => $key,
                            'val2' => $stringValue,
                            'grp2' => $group,
                        ]
                    );
                    $saved[$key] = $stringValue;
                }

                Response::success($saved, 'Restaurant BUSY settings saved successfully');
                return;
            }

            $saved = [];
            foreach ($data as $key => $value) {
                if (!isset($keyGroups[$key])) continue;

                $stringValue = is_null($value) ? '' : (string) $value;
                $group       = $keyGroups[$key];

                $exists = (int) $this->db->fetchColumn(
                    "SELECT COUNT(*) FROM dbo.app_settings WHERE setting_key = :key",
                    ['key' => $key]
                );

                if ($exists > 0) {
                    $this->db->execute(
                        "UPDATE dbo.app_settings
                            SET setting_value = :value,
                                setting_group = :grp,
                                is_encrypted  = 0,
                                updated_by    = :uid,
                                updated_at    = SYSUTCDATETIME()
                          WHERE setting_key = :key",
                        [
                            'key'   => $key,
                            'value' => $stringValue,
                            'grp'   => $group,
                            'uid'   => $updatedBy,
                        ]
                    );
                } else {
                    $this->db->execute(
                        "INSERT INTO dbo.app_settings
                            (id, setting_key, setting_value, setting_group,
                             is_encrypted, updated_by, updated_at, created_at)
                         VALUES
                            (NEWID(), :key, :value, :grp,
                             0, :uid, SYSUTCDATETIME(), SYSUTCDATETIME())",
                        [
                            'key'   => $key,
                            'value' => $stringValue,
                            'grp'   => $group,
                            'uid'   => $updatedBy,
                        ]
                    );
                }

                $saved[] = $key;
            }

            Logger::info(
                'BUSY config saved (' . count($saved) . ' keys, password unchanged — managed via .env)'
            );

            Response::success(
                ['saved' => $saved, 'count' => count($saved)],
                'Configuration saved successfully'
            );
        } catch (\Throwable $e) {
            Logger::error('BusyConfig saveConfig failed: ' . $e->getMessage());
            Response::error(
                'Save failed: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR
            );
        }
    }

    /**
     * Resolve authenticated user's GUID (or NULL).
     * Never returns username strings — column is uniqueidentifier.
     */
    private function resolveUserGuid(): ?string
    {
        $candidate = Auth::id();

        if (is_string($candidate) && $this->isValidGuid($candidate)) {
            return $candidate;
        }

        if (is_string($candidate) && $candidate !== '') {
            try {
                $row = $this->db->fetchOne(
                    "SELECT TOP 1 id FROM dbo.app_users WHERE username = :u",
                    ['u' => $candidate]
                );
                if ($row && !empty($row['id']) && $this->isValidGuid((string)$row['id'])) {
                    return (string) $row['id'];
                }
            } catch (\Throwable) {
                // Table may not exist or column differs — fall through
            }
        }

        return null;
    }

    private function isValidGuid(string $value): bool
    {
        return (bool) preg_match(
            '/^\{?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\}?$/i',
            $value
        );
    }

    /**
     * POST /api/busy/config/test
     */
    public function testConnection(): void
    {
        try {
            // ✅ Verify password is properly configured in .env before testing
            if (!is_busy_password_configured()) {
                Response::error(
                    'BUSY password not configured in .env. ' .
                    'System administrator must run: php scripts/encrypt_secret.php "<password>"',
                    HTTP_BAD_REQUEST,
                    'PASSWORD_NOT_CONFIGURED'
                );
                return;
            }

            // Check if busy_sync_queue table exists
            if (!$this->tableExists('busy_sync_queue')) {
                Response::error(
                    'BUSY sync queue table not found. Please run database migrations.',
                    HTTP_INTERNAL_ERROR,
                    'MIGRATION_REQUIRED'
                );
                return;
            }

            // Check if config exists first
            $config = $this->db->fetchAll(
                "SELECT setting_key, setting_value
                 FROM dbo.app_settings
                 WHERE setting_key LIKE 'busy_%'
                   AND setting_key NOT LIKE '%password%'"
            );

            if (empty($config)) {
                Response::error(
                    'No BUSY configuration found. Save configuration first.',
                    HTTP_UNPROCESSABLE,
                    'NO_CONFIG'
                );
                return;
            }

            // Clear any pending test jobs (avoid duplicates)
            $this->db->execute(
                "UPDATE dbo.busy_sync_queue
                 SET status = 'cancelled'
                 WHERE operation = 'test_connection'
                   AND status = 'pending'"
            );

            // Create new test job
            $jobId = generate_uuid();
            $payload = json_encode([
                'triggered_at' => date('c'),
                'triggered_by' => Auth::id() ?? 'system',
            ]);

            $this->db->execute(
                "INSERT INTO dbo.busy_sync_queue (
                    id, operation, entity_type, entity_id,
                    payload, priority, max_attempts, status, next_attempt_at
                 ) VALUES (
                    :id, 'test_connection', 'config', 'CONNECTION_TEST',
                    :payload, 1, 1, 'pending', GETUTCDATE()
                 )",
                [
                    'id'      => $jobId,
                    'payload' => $payload,
                ]
            );

            Response::success(
                [
                    'job_id'  => $jobId,
                    'message' => 'Test queued. Middleware will process it shortly.',
                ],
                'Test connection initiated'
            );
        } catch (\Throwable $e) {
            Logger::error('testConnection failed: ' . $e->getMessage());
            Response::error(
                'Failed to start test: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR
            );
        }
    }

    /**
     * GET /api/busy/config/test-status
     */
    public function testStatus(): void
    {
        try {
            if (!$this->tableExists('busy_sync_queue')) {
                Response::success(['status' => 'not_tested']);
                return;
            }

            $latest = $this->db->fetchOne(
                "SELECT TOP 1
                    id, status, error_message, response_data,
                    created_at, completed_at, attempt_count
                 FROM dbo.busy_sync_queue
                 WHERE operation = 'test_connection'
                 ORDER BY created_at DESC"
            );

            if (!$latest) {
                Response::success(['status' => 'not_tested']);
                return;
            }

            $result = [
                'test_id'      => $latest['id'],
                'status'       => $latest['status'],
                'started_at'   => $latest['created_at'],
                'completed_at' => $latest['completed_at'],
            ];

            if ($latest['status'] === 'completed') {
                $result['success'] = true;
                $result['details'] = json_decode($latest['response_data'] ?? '{}', true);
            } elseif ($latest['status'] === 'failed') {
                $result['success'] = false;
                $result['error']   = $latest['error_message'];
            } else {
                $result['success'] = null;
                $result['message'] = 'Test in progress...';
            }

            Response::success($result);
        } catch (\Throwable $e) {
            Logger::error('testStatus failed: ' . $e->getMessage());
            Response::error(
                'Failed to check status: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR
            );
        }
    }

    /**
     * GET /api/busy/customers
     */
    public function listCustomers(): void
    {
        try {
            if (!$this->tableExists('busy_customers')) {
                Response::paginated([], 0, 1, 20);
                return;
            }

            [$page, $perPage] = array_values(Request::pagination(20));
            $offset = ($page - 1) * $perPage;

            $customers = $this->db->fetchAll(
                "SELECT * FROM dbo.busy_customers
                 ORDER BY created_at DESC
                 OFFSET {$offset} ROWS FETCH NEXT {$perPage} ROWS ONLY"
            );

            $total = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.busy_customers"
            );

            Response::paginated($customers, $total, $page, $perPage);
        } catch (\Throwable $e) {
            Response::error('Failed: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * POST /api/busy/customers/{phone}/retry
     */
    public function retryCustomerSync(string $phone): void
    {
        try {
            $customer = $this->db->fetchOne(
                "SELECT * FROM dbo.busy_customers WHERE customer_phone = :phone",
                ['phone' => $phone]
            );

            if (!$customer) {
                Response::notFound('Customer not found');
                return;
            }

            $jobId = generate_uuid();
            $payload = json_encode([
                'phone'        => $customer['customer_phone'],
                'name'         => $customer['customer_name'],
                'ledger_group' => $customer['busy_ledger_group'] ?? 'Sundry Debtors',
            ]);

            $this->db->execute(
                "INSERT INTO dbo.busy_sync_queue (
                    id, operation, entity_type, entity_id,
                    payload, priority, status
                 ) VALUES (
                    :id, 'create_customer', 'customer', :phone,
                    :payload, 2, 'pending'
                 )",
                [
                    'id'      => $jobId,
                    'phone'   => $phone,
                    'payload' => $payload,
                ]
            );

            Response::success(['job_id' => $jobId], 'Customer sync queued');
        } catch (\Throwable $e) {
            Response::error('Failed: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    // ═══════════════════════════════════════════════════════
    // PRIVATE HELPERS
    // ═══════════════════════════════════════════════════════

    private function tableExists(string $tableName): bool
    {
        try {
            $count = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM sys.tables
                 WHERE name = :name AND schema_id = SCHEMA_ID('dbo')",
                ['name' => $tableName]
            );
            return $count > 0;
        } catch (\Throwable) {
            return false;
        }
    }
}