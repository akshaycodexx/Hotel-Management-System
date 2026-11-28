<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Database;
use App\Core\Logger;
use PDO;

/**
 * Public setup endpoints.
 * No authentication required — these run BEFORE any user can log in.
 * 
 * Flow:
 *   1. Frontend checks /api/setup/status
 *   2. If not configured → show setup UI
 *   3. User submits config → /api/setup/configure
 *   4. Backend saves + tests connection
 *   5. If success → frontend redirects to login
 */
class SetupController
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * GET /api/setup/status
     * Returns whether Busy is configured and connectable.
     * Called on every app load to decide: show setup or login.
     */
    public function status(): void
    {
        $result = [
            'is_configured' => false,
            'is_connected'  => false,
            'config_type'   => null,
            'error'         => null,
        ];

        try {
            // Check if config exists
            $config = $this->getConfig();

            if (empty($config['busy_db_type']) || empty($config['path_or_server'])) {
                $result['error'] = 'Busy database not configured.';
                Response::success($result);
                return;
            }

            $result['is_configured'] = true;
            $result['config_type']   = $config['busy_db_type'];

            // Test connection
            try {
                $this->testConnection($config);
                $result['is_connected'] = true;
            } catch (\Throwable $e) {
                $result['is_connected'] = false;
                $result['error'] = 'Connection failed: ' . $e->getMessage();
            }
        } catch (\Throwable $e) {
            $result['error'] = 'Setup check failed: ' . $e->getMessage();
        }

        Response::success($result);
    }

    /**
     * POST /api/setup/configure
     * Saves Busy DB configuration and tests connection.
     * Body: { type, path, password } for Access
     *    OR { type, server, port, instance, database, username, password } for SQL Server
     */
    public function configure(): void
    {
        // Security check: If Busy is already configured, require authenticated Admin
        $existingConfig = $this->getConfig();
        $isConfigured = !empty($existingConfig['busy_db_type']) && !empty($existingConfig['path_or_server']);
        if ($isConfigured) {
            $user = \App\Core\Auth::user();
            if (!$user || ($user['role'] ?? '') !== 'Admin') {
                Response::error(
                    'Setup is already completed. Administrator privileges are required to change configuration.',
                    HTTP_FORBIDDEN,
                    'SETUP_LOCKED'
                );
                return;
            }
        }

        $body = Request::body();
        $type = trim((string) ($body['type'] ?? ''));

        if (!in_array($type, ['msaccess', 'sqlserver'], true)) {
            Response::error(
                'Invalid configuration type. Must be "msaccess" or "sqlserver".',
                HTTP_UNPROCESSABLE
            );
            return;
        }

        try {
            if ($type === 'msaccess') {
                $path     = trim((string) ($body['path'] ?? ''));

                if (empty($path)) {
                    Response::error('Busy data folder path is required.', HTTP_UNPROCESSABLE);
                    return;
                }

                // Normalize — strip filename if user included it
                $path = rtrim($path, '\\/');
                if (preg_match('/\.(bds|mdb|accdb)$/i', $path)) {
                    $path = dirname($path);
                }

                // Test connection before saving
                $config = [
                    'busy_db_type'   => 'msaccess',
                    'path_or_server' => $path,
                    'password'       => busy_password(),
                ];
                $this->testConnection($config);

                // Save to DB
                $this->saveSetting('busy_db_type', 'msaccess');
                $this->saveSetting('busy_access_path', $path);

            } elseif ($type === 'sqlserver') {
                $server   = trim((string) ($body['server'] ?? ''));
                $port     = trim((string) ($body['port'] ?? ''));
                $instance = trim((string) ($body['instance'] ?? ''));
                $database = trim((string) ($body['database'] ?? ''));
                $username = trim((string) ($body['username'] ?? ''));
                $password = (string) ($body['password'] ?? '');

                if (empty($server) || empty($database)) {
                    Response::error('Server and database name are required.', HTTP_UNPROCESSABLE);
                    return;
                }

                // Test connection
                $config = [
                    'busy_db_type'   => 'sqlserver',
                    'path_or_server' => $server,
                    'port'           => $port,
                    'instance'       => $instance,
                    'database'       => $database,
                    'db_username'    => $username,
                    'password'       => $password,
                ];
                $this->testConnection($config);

                // Save
                $this->saveSetting('busy_db_type', 'sqlserver');
                $this->saveSetting('busy_db_server', $server);
                $this->saveSetting('busy_db_port', $port);
                $this->saveSetting('busy_db_instance', $instance);
                $this->saveSetting('busy_db_name', $database);
                $this->saveSetting('busy_db_user', $username);
            }

            // Count users found
            $userCount = 0;
            try {
                $busy = new \App\Services\BusyAuthService();
                $users = $busy->listBusyUsers();
                $userCount = count($users);
            } catch (\Throwable $e) {
                // Non-fatal
            }

            Response::success([
                'configured'  => true,
                'type'        => $type,
                'users_found' => $userCount,
            ], 'Busy database configured successfully');

        } catch (\Throwable $e) {
            Logger::error('Setup configure failed: ' . $e->getMessage());
            Response::error(
                'Configuration failed: ' . $e->getMessage(),
                HTTP_BAD_REQUEST,
                'SETUP_FAILED'
            );
        }
    }

    /**
     * POST /api/setup/reset
     * Clears Busy configuration. Requires being logged in as Admin.
     */
    public function reset(): void
    {
        // Only allow if authenticated as Admin
        $user = \App\Core\Auth::user();
        if (!$user || ($user['role'] ?? '') !== 'Admin') {
            Response::error('Admin access required.', HTTP_FORBIDDEN);
            return;
        }

        try {
            $this->db->execute(
                "DELETE FROM dbo.app_settings WHERE setting_key LIKE 'busy_%'"
            );

            Response::success(null, 'Busy configuration cleared. Setup required on next load.');
        } catch (\Throwable $e) {
            Response::error('Reset failed: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    // ═══════════════════════════════════════════════════════════════════
    // PRIVATE HELPERS
    // ═══════════════════════════════════════════════════════════════════

    private function getConfig(): array
    {
        $rows = $this->db->fetchAll(
            "SELECT setting_key, setting_value FROM dbo.app_settings
             WHERE setting_key LIKE 'busy_%'"
        );

        $config = [];
        foreach ($rows as $r) {
            $config[$r['setting_key']] = $r['setting_value'];
        }

        $type = $config['busy_db_type'] ?? '';

        if ($type === 'msaccess') {
            return [
                'busy_db_type'   => 'msaccess',
                'path_or_server' => $config['busy_access_path'] ?? '',
                'password'       => busy_password(),
            ];
        } elseif ($type === 'sqlserver') {
            return [
                'busy_db_type'   => 'sqlserver',
                'path_or_server' => $config['busy_db_server'] ?? '',
                'port'           => $config['busy_db_port'] ?? '',
                'instance'       => $config['busy_db_instance'] ?? '',
                'database'       => $config['busy_db_name'] ?? '',
                'db_username'    => $config['busy_db_user'] ?? '',
                'password'       => busy_password(),
            ];
        }

        return ['busy_db_type' => '', 'path_or_server' => '', 'password' => ''];
    }

    private function testConnection(array $config): void
    {
        $type = $config['busy_db_type'] ?? '';

        if ($type === 'msaccess') {
            $folder = $config['path_or_server'] ?? '';
            $pass   = $config['password'] ?? '';

            if (empty($folder)) {
                throw new \RuntimeException('Busy folder path is empty.');
            }

            // Find db.bds
            $file = rtrim($folder, '\\/') . DIRECTORY_SEPARATOR . 'db.bds';
            if (!file_exists($file)) {
                throw new \RuntimeException(
                    "db.bds not found in: {$folder}. Verify the folder path."
                );
            }

            if (!extension_loaded('pdo_odbc')) {
                throw new \RuntimeException('PHP PDO ODBC extension not enabled.');
            }

            $dsn = sprintf(
                "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=%s;Uid=Admin;Pwd=%s;",
                $file, $pass
            );

            $conn = new PDO($dsn);
            $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

            // Verify UserPreferences table exists
            $stmt = $conn->query(
                "SELECT COUNT(*) AS cnt FROM UserPreferences WHERE Name IS NOT NULL"
            );
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            if ((int) ($row['cnt'] ?? 0) === 0) {
                throw new \RuntimeException('Connected but no users found in UserPreferences table.');
            }

        } elseif ($type === 'sqlserver') {
            $server   = $config['path_or_server'] ?? '';
            $port     = $config['port'] ?? '';
            $instance = $config['instance'] ?? '';
            $database = $config['database'] ?? '';
            $user     = $config['db_username'] ?? '';
            $pass     = $config['password'] ?? '';

            $serverStr = $server;
            if ($port) $serverStr .= ",{$port}";
            if ($instance) $serverStr .= "\\{$instance}";

            $dsn = "sqlsrv:Server={$serverStr};Database={$database}";
            $conn = new PDO($dsn, $user, $pass);
            $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

            // Simple test query
            $conn->query("SELECT 1");
        } else {
            throw new \RuntimeException('Unknown database type: ' . $type);
        }
    }

    private function saveSetting(string $key, string $value): void
    {
        $exists = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.app_settings WHERE setting_key = :key",
            ['key' => $key]
        );

        if ($exists > 0) {
            $this->db->execute(
                "UPDATE dbo.app_settings
                 SET setting_value = :val, updated_at = GETUTCDATE()
                 WHERE setting_key = :key",
                ['val' => $value, 'key' => $key]
            );
        } else {
            $this->db->execute(
                "INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group)
                 VALUES (:key, :val, 'busy_db')",
                ['key' => $key, 'val' => $value]
            );
        }
    }
}