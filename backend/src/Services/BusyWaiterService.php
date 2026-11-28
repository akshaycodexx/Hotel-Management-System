<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use RuntimeException;

class BusyWaiterService
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    private function connectToBusy(): \PDO
    {
        $config = [];
        $rows = $this->db->fetchAll(
            "SELECT setting_key, setting_value FROM dbo.app_settings
             WHERE setting_key LIKE 'busy_%'
             AND setting_key NOT LIKE '%password%'"
        );
        foreach ($rows as $row) {
            $config[$row['setting_key']] = $row['setting_value'];
        }

        $basePath = $config['busy_access_path'] ?? '';
        $passwordsToTry = ['ILoveMyINDIA', 'HelloWorld'];
        try {
            $decrypted = busy_password();
            if ($decrypted) array_unshift($passwordsToTry, $decrypted);
        } catch (\Throwable $e) {}
        if (!empty($config['busy_access_password'])) {
            array_unshift($passwordsToTry, $config['busy_access_password']);
        }
        $passwordsToTry = array_unique(array_filter($passwordsToTry));

        $baseDir = $basePath;
        if (preg_match('/\.(bds|mdb|accdb)$/i', $basePath)) {
            $baseDir = dirname($basePath);
        }
        $baseDir = rtrim($baseDir, '/\\');

        $files = @scandir($baseDir);
        if ($files === false) {
            throw new RuntimeException("BUSY folder not accessible: {$baseDir}");
        }
        $stockFiles = array_filter($files, fn($f) => preg_match('/^db1\d+\.bds$/i', $f));

        if (empty($stockFiles)) {
            throw new RuntimeException("Stock database not found in {$baseDir}");
        }

        rsort($stockFiles);
        $stockDb = $baseDir . '\\' . reset($stockFiles);

        $conn = null;
        $connError = '';
        foreach ($passwordsToTry as $pwd) {
            $dsn = "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq={$stockDb};Uid=Admin;Pwd={$pwd};";
            try {
                $conn = new \PDO($dsn);
                $conn->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
                break;
            } catch (\PDOException $e) {
                $connError = $e->getMessage();
            }
        }

        if (!$conn) {
            throw new RuntimeException("Cannot connect to BUSY stock database: {$connError}");
        }
        return $conn;
    }

    /**
     * All waiter records from BUSY (MasterType = 19), including Code.
     * @return array<int, array{Code:string, WaiterName:string}>
     */
    public function getAllBusyWaiters(): array
    {
        $conn = $this->connectToBusy();

        // ─── Include Code column ───
        $stmt = $conn->query(
            "SELECT Code AS Code, Name AS WaiterName
             FROM MASTER1
             WHERE MasterType = 19
             ORDER BY Name"
        );
        $waiters = $stmt->fetchAll(\PDO::FETCH_ASSOC);

        $conn = null;

        // Normalize (trim + string cast)
        return array_map(fn($w) => [
            'Code'       => trim((string) ($w['Code'] ?? '')),
            'WaiterName' => trim((string) ($w['WaiterName'] ?? '')),
        ], $waiters);
    }

    /**
     * Waiters not yet linked. Filters by BOTH code AND name.
     */
    public function getAvailableWaiters(?string $excludeUserId = null): array
    {
        $allWaiters = $this->getAllBusyWaiters();

        // Fetch taken code + name pairs
        $sql = "SELECT busy_waiter_name, busy_waiter_code
                FROM dbo.users
                WHERE role = 'Waiter'
                  AND (busy_waiter_name IS NOT NULL OR busy_waiter_code IS NOT NULL)"
             . ($excludeUserId ? " AND id != :id" : "");

        $takenRows = $this->db->fetchAll(
            $sql,
            $excludeUserId ? ['id' => $excludeUserId] : []
        );

        $takenCodes = [];
        $takenNames = [];
        foreach ($takenRows as $row) {
            if (!empty($row['busy_waiter_code'])) {
                $takenCodes[] = strtolower(trim((string) $row['busy_waiter_code']));
            }
            if (!empty($row['busy_waiter_name'])) {
                $takenNames[] = strtolower(trim((string) $row['busy_waiter_name']));
            }
        }

        return array_values(array_filter(
            $allWaiters,
            function ($w) use ($takenCodes, $takenNames) {
                $codeKey = strtolower($w['Code']);
                $nameKey = strtolower($w['WaiterName']);

                // Excluded if EITHER the code OR the name is already taken
                if ($codeKey !== '' && in_array($codeKey, $takenCodes, true)) {
                    return false;
                }
                if ($nameKey !== '' && in_array($nameKey, $takenNames, true)) {
                    return false;
                }
                return true;
            }
        ));
    }
}