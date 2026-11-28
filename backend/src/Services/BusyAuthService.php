<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Logger;
use App\Core\BusyPathHelper;
use PDO;
use RuntimeException;

/**
 * Reads user identity from Busy db.bds.
 * Gets: Name, SuperUser flag.
 * Does NOT get: password (Busy encrypts it proprietarily — cannot be used).
 */
class BusyAuthService
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Find user in Busy by name. Returns identity info or null.
     */
    public function findBusyUser(string $username): ?array
    {
        $username = trim($username);
        if ($username === '') return null;

        $conn = $this->connect();

        $stmt = $conn->query(
            "SELECT Name, SuperUser FROM UserPreferences WHERE Name IS NOT NULL"
        );

        while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
            $name = trim((string) ($row['Name'] ?? ''));
            if ($name !== '' && strcasecmp($name, $username) === 0) {
                return [
                    'name'          => $name,
                    'is_super_user' => (bool) ((int) ($row['SuperUser'] ?? 0)),
                ];
            }
        }

        return null;
    }

    /**
     * List all Busy users (for admin UI).
     */
    public function listBusyUsers(): array
    {
        $conn = $this->connect();

        $stmt = $conn->query(
            "SELECT Name, SuperUser FROM UserPreferences
             WHERE Name IS NOT NULL ORDER BY SuperUser DESC, Name"
        );

        $users = [];
        while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
            $name = trim((string) ($row['Name'] ?? ''));
            if ($name === '') continue;
            $users[] = [
                'name'          => $name,
                'is_super_user' => (bool) ((int) ($row['SuperUser'] ?? 0)),
            ];
        }
        return $users;
    }

    private function connect(): PDO
    {
        $config = $this->getConfig();
        $file = BusyPathHelper::admin($config['folder']);

        $dsn = sprintf(
            "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=%s;Uid=Admin;Pwd=%s;",
            $file, $config['password']
        );

        $conn = new PDO($dsn);
        $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
        $conn->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
        return $conn;
    }

    private function getConfig(): array
    {
        // ✅ Load folder path from DB (single column query)
        $folder = trim((string) ($this->db->fetchColumn(
            "SELECT setting_value FROM dbo.app_settings
             WHERE setting_key = 'busy_access_path'"
        ) ?? ''));
    
        // ✅ Password loaded from encrypted .env — never from DB
        $password = busy_password();
    
        if (!$folder) {
            throw new RuntimeException('Busy folder not configured.', HTTP_UNPROCESSABLE);
        }
    
        return ['folder' => $folder, 'password' => $password];
    }

    public function listBusyWaiters(): array
    {
        $config = $this->getConfig();
        $folder = $config['folder'];
        $dbPassword = $config['password'];
    
        // Find the data file (db1<YEAR>.bds)
        $dataFile = \App\Core\BusyPathHelper::dataAutoDetect($folder);
    
        $dsn = sprintf(
            "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq=%s;Uid=Admin;Pwd=%s;",
            $dataFile, $dbPassword
        );
    
        try {
            $conn = new \PDO($dsn);
            $conn->setAttribute(\PDO::ATTR_ERRMODE, \PDO::ERRMODE_EXCEPTION);
    
            $stmt = $conn->query(
            "SELECT Waiter.Code AS Code, Waiter.Name AS WaiterName
             FROM Master1 as Waiter
             WHERE MasterType = 19
             ORDER BY Waiter.Name"
        );
        $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC);
        
        // Normalize
        return array_map(fn($w) => [
            'Code'       => trim((string) ($w['Code'] ?? '')),
            'WaiterName' => trim((string) ($w['WaiterName'] ?? '')),
        ], $rows);
    
        $waiters = [];
        while ($row = $stmt->fetch(\PDO::FETCH_ASSOC)) {
            $name = trim((string) ($row['WaiterName'] ?? ''));
            if ($name !== '') {
                $waiters[] = ['WaiterName' => $name];
            }
        }
        return $waiters;
        } catch (\PDOException $e) {
            Logger::error('Failed to list Busy waiters: ' . $e->getMessage());
            throw new RuntimeException(
                'Cannot fetch waiter list from Busy: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR
            );
        }
    }
}