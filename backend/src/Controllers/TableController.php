<?php
declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Core\Database;
use App\Services\TableService;

class TableController
{
    private TableService $service;

    public function __construct()
    {
        $this->service = new TableService();
    }

    public function index(): void
    {
        $filters = Request::only(['status', 'location', 'is_active']);

        if (isset($filters['is_active'])) {
            $filters['is_active'] = filter_var($filters['is_active'], FILTER_VALIDATE_BOOLEAN);
        }

        $tables = $this->service->getAll($filters);
        Response::success($tables);
    }

    public function show(string $id = '', string $code = ''): void
    {
        $target = $id !== '' ? $id : $code;
        $cleanId = trim(urldecode($target));
        $tenantId = Request::query('tenant_id');
        $table = is_valid_uuid($cleanId)
            ? $this->service->getById($cleanId)
            : $this->service->getByCode($cleanId, $tenantId);

        if (!$table) {
            Response::notFound('Table not found.');
            return;
        }

        Response::success($table);
    }

    // public function create(): void
    // {
    //     // table_code is NOT accepted from the client — auto-generated in service
    //     $data = Validator::make(Request::body(), [
    //         'table_name' => 'required|string|min:1|max:100',
    //         'capacity'   => 'required|integer|min:1|max:50',
    //         'location'   => 'string|max:100',
    //     ])->validated();

    //     try {
    //         $table = $this->service->create($data);
    //         Response::success($table, 'Table created', HTTP_CREATED);
    //     } catch (\RuntimeException $e) {
    //         Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
    //     }
    // }

    public function update(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }

        // table_code is excluded — it cannot be updated
        $data = Request::only(['table_name', 'capacity', 'location', 'qr_code_url', 'status', 'is_active']);

        try {
            $table = $this->service->update($id, $data);
            Response::success($table, 'Table updated');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/tables/{id}/deactivate
     * Soft delete — keeps history, just stops it accepting orders.
     */
    public function deactivate(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $this->service->deactivate($id);
            Response::success(null, 'Table deactivated');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/tables/{id}/reactivate
     */
    public function reactivate(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }
    
        try {
            $table = $this->service->reactivate($id);
            Response::success($table, 'Table reactivated');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }
    
    /**
     * DELETE /api/tables/{id}
     * Permanent removal — only allowed if no session history exists.
    */
    public function delete(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $this->service->delete($id);
            Response::success(null, 'Table permanently deleted');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }
    

    public function qrCode(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }

        $table = $this->service->getById($id);
        if (!$table) {
            Response::notFound('Table not found.');
            return;
        }

        $appUrl = $this->getFrontendUrl();
        $qrUrl  = "{$appUrl}/table/{$id}";

        $this->service->update($id, ['qr_code_url' => $qrUrl]);

        Response::success([
            'table_id'        => $id,
            'busy_table_code' => $table['busy_table_code'],
            'table_name'      => $table['table_name'],
            'qr_url'          => $qrUrl,
            'qr_content'      => $qrUrl,
            'capacity'        => $table['capacity'],
            'location'        => $table['location'],
        ]);
    }

    /**
     * POST /api/tables/{id}/reserve
     */
    public function reserve(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }

        $body = Request::body();
        try {
            $table = $this->service->reserve($id, $body);
            Response::success($table, 'Table reserved successfully.');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/tables/{id}/cancel-reserve
     */
    public function cancelReservation(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $table = $this->service->cancelReservation($id);
            Response::success($table, 'Reservation cancelled successfully.');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/tables/{id}/check-in
     */
    public function checkIn(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid table ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $table = $this->service->checkInReservation($id);
            Response::success($table, 'Guest checked in successfully.');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * GET /api/tables/{id}/bill
     * Consolidated bill across all active diners at this table
     */
    public function tableBill(string $id): void
    {
        $cleanId = trim(urldecode($id));
        $tableId = is_valid_uuid($cleanId) ? $cleanId : null;
        if (!$tableId) {
            $tbl = $this->service->getByCode($cleanId);
            $tableId = $tbl['id'] ?? null;
        }

        if (!$tableId) {
            Response::notFound('Table not found.');
            return;
        }

        if (!\App\Core\Auth::authorizeTableBillAccess($tableId)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        try {
            $bill = $this->service->getConsolidatedTableBill($tableId);
            Response::success($bill);
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /**
     * POST /api/tables/{id}/settle-bill
     * Settle and close all active diner sessions on this table
     */
    public function settleBill(string $id): void
    {
        $cleanId = trim(urldecode($id));
        $tableId = is_valid_uuid($cleanId) ? $cleanId : null;
        if (!$tableId) {
            $tbl = $this->service->getByCode($cleanId, \App\Core\Auth::tenantId());
            $tableId = $tbl['id'] ?? null;
        }

        if (!$tableId) {
            Response::notFound('Table not found.');
            return;
        }

        $body = Request::body();
        try {
            $result = $this->service->settleTableBill($tableId, $body);
            Response::success($result, 'Consolidated table bill settled successfully.');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }


    /**
     * GET /api/tables/busy/list
     * Returns tables discovered in BUSY with their local import status.
     */
    public function listBusyTables(): void
    {
        try {
            $tables = $this->service->listBusyTablesWithStatus();
            Response::success($tables);
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_INTERNAL_ERROR);
        } catch (\Throwable $e) {
            \App\Core\Logger::error('listBusyTables failed: ' . $e->getMessage());
            Response::error('Failed to load BUSY tables: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }
    
    /**
     * POST /api/tables/busy/import
     * Body: { "busy_codes": ["1327","1328", ...] }
     */
    public function importFromBusy(): void
    {
        $body  = Request::body();
        $codes = $body['busy_codes'] ?? [];
    
        if (!is_array($codes) || empty($codes)) {
            Response::error('busy_codes must be a non-empty array.', HTTP_UNPROCESSABLE);
            return;
        }
    
        try {
            $result = $this->service->importFromBusy($codes);
            Response::success(
                $result,
                "Imported {$result['imported']}, updated {$result['updated']}"
            );
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        } catch (\Throwable $e) {
            \App\Core\Logger::error('importFromBusy failed: ' . $e->getMessage());
            Response::error('Import failed: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    public function networkInfo(): void
    {
        $ip = $this->detectLocalLanIp();
        Response::success([
            'local_ip'      => $ip,
            'frontend_port' => 5173,
            'backend_port'  => 8000,
            'mobile_url'    => "http://{$ip}:5173",
            'hostname'      => gethostname(),
        ]);
    }

    private function getFrontendUrl(): string
    {
        // 1. If FRONTEND_URL is set in .env and is a custom domain (not local LAN IP/localhost)
        $envUrl = trim($_ENV['FRONTEND_URL'] ?? '');
        if (!empty($envUrl) && !preg_match('#^https?://(localhost|127\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)#i', $envUrl)) {
            return rtrim($envUrl, '/');
        }

        // 2. Validate HTTP_ORIGIN if accessing from mobile phone/LAN IP
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin && preg_match('#^https?://(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$#i', $origin)) {
            return rtrim($origin, '/');
        }

        // 3. Validate HTTP_HOST if accessing from mobile phone/LAN IP
        $host = $_SERVER['HTTP_HOST'] ?? '';
        if ($host) {
            $hostOnly = explode(':', $host)[0];
            if (preg_match('/^(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/', $hostOnly)) {
                return "http://{$hostOnly}:5173";
            }
        }

        // 4. Dynamically detect computer's current active Wi-Fi LAN IP
        $ip = $this->detectLocalLanIp();
        if ($ip && $ip !== '127.0.0.1') {
            return "http://{$ip}:5173";
        }

        // 5. Fallback to FRONTEND_URL if present
        if (!empty($envUrl) && !str_contains($envUrl, 'localhost') && !str_contains($envUrl, '127.0.0.1')) {
            return rtrim($envUrl, '/');
        }

        return "http://127.0.0.1:5173";
    }

    private function detectLocalLanIp(): string
    {
        // Cache LAN IP for 60s to prevent spawning shell_exec('ipconfig') on every request
        $cacheFile = BASE_PATH . '/storage/cache/lan_ip.cache';
        if (file_exists($cacheFile) && (time() - (int) @filemtime($cacheFile)) < 60) {
            $cached = trim((string) @file_get_contents($cacheFile));
            if (filter_var($cached, FILTER_VALIDATE_IP)) {
                return $cached;
            }
        }

        $detected = null;
        if (PHP_OS_FAMILY === 'Windows') {
            $output = @shell_exec('ipconfig');
            if ($output && preg_match_all('/IPv4 Address[ .]*:[ ]*([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+)/', $output, $matches)) {
                // Priority 1: Standard Wi-Fi / Router IP (192.168.x.x)
                foreach ($matches[1] as $ip) {
                    if (str_starts_with($ip, '192.168.')) {
                        $detected = $ip;
                        break;
                    }
                }
                // Priority 2: Enterprise LAN (10.x.x.x)
                if (!$detected) {
                    foreach ($matches[1] as $ip) {
                        if (str_starts_with($ip, '10.')) {
                            $detected = $ip;
                            break;
                        }
                    }
                }
                // Priority 3: Any physical IP (ignore WSL/Hyper-V virtual 172.x and loopback)
                if (!$detected) {
                    foreach ($matches[1] as $ip) {
                        if (!str_starts_with($ip, '172.') && !str_starts_with($ip, '127.')) {
                            $detected = $ip;
                            break;
                        }
                    }
                }
                if (!$detected && !empty($matches[1])) {
                    $detected = $matches[1][0];
                }
            }
        }

        if (!$detected) {
            $hostIp = @gethostbyname(@gethostname());
            if ($hostIp && !str_starts_with($hostIp, '127.') && !str_starts_with($hostIp, '172.')) {
                $detected = $hostIp;
            }
        }

        $finalIp = $detected ?: '192.168.1.175';
        @mkdir(dirname($cacheFile), 0755, true);
        @file_put_contents($cacheFile, $finalIp, LOCK_EX);
        return $finalIp;
    }
}
