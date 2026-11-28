<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Logger;
use RuntimeException;

/**
 * Reads AND writes Table master records in BUSY's stock database.
 * Tables live in MASTER1 under ParentGrp = 1326.
 */
class BusyTableService
{
    private Database $db;

    /** Numeric group code inside BUSY for "Tables" */
    private const TABLES_PARENT_GRP = 1326;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Open ODBC connection to BUSY stock database.
     */
    private function connectToBusy(): \PDO
    {
        // Load only non-sensitive config from DB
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

        if ($basePath === '') {
            throw new RuntimeException('BUSY access path not configured.', HTTP_BAD_REQUEST);
        }
    
        $baseDir = $basePath;
        if (preg_match('/\.(bds|mdb|accdb)$/i', $basePath)) {
            $baseDir = dirname($basePath);
        }
        $baseDir = rtrim($baseDir, '/\\');
    
        $files = @scandir($baseDir);
        if ($files === false) {
            throw new RuntimeException("BUSY data folder not readable: {$baseDir}");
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
     * Fetch all Tables from BUSY.
     */
    public function getAllBusyTables(): array
    {
        $conn = $this->connectToBusy();

        $sql = "SELECT 
                    Tables.Code AS Table_Code,
                    Tables.Name AS Table_Name,
                    TableGroup.Name AS Table_GroupName,
                    TableLocation.Name AS Table_Location,
                    TableCap.Address1 AS Table_Capacity,
                    IIf(TableCap.Address2='Y' OR TableCap.Address2='y','Active', 
                        IIf(TableCap.Address2='N' OR TableCap.Address2='n','Not Active','')) AS Table_Status,
                    IIf(IsNull(TableCap.Address3) OR TableCap.Address3='', '', TableCap.Address3) & 
                    IIf(IsNull(TableCap.Address3) OR TableCap.Address3='' OR IsNull(TableCap.Address4) OR TableCap.Address4='', '', ', ') & 
                    IIf(IsNull(TableCap.Address4) OR TableCap.Address4='', '', TableCap.Address4) AS Table_Description
                FROM (((( MASTER1 AS Tables
                LEFT JOIN MASTER1 AS TableGroup ON Tables.ParentGrp = TableGroup.Code)
                LEFT JOIN MasterSupport AS TableLoc ON Tables.Code = TableLoc.MasterCode)
                LEFT JOIN MASTER1 AS TableLocation ON TableLoc.CM1 = TableLocation.Code)
                LEFT JOIN MasterAddressInfo AS TableCap ON Tables.Code = TableCap.MasterCode)
                WHERE Tables.ParentGrp = " . self::TABLES_PARENT_GRP;

        $stmt = $conn->query($sql);
        $rows = $stmt->fetchAll(\PDO::FETCH_ASSOC);
        $conn = null;

        return array_map(function ($r) {
            $capRaw = trim((string) ($r['Table_Capacity'] ?? ''));
            $capacity = ($capRaw !== '' && is_numeric($capRaw)) ? (int) $capRaw : 4;

            return [
                'busy_code'   => trim((string) ($r['Table_Code'] ?? '')),
                'name'        => trim((string) ($r['Table_Name'] ?? '')),
                'group'       => trim((string) ($r['Table_GroupName'] ?? '')),
                'capacity'    => $capacity,
                'location'    => trim((string) ($r['Table_Location'] ?? '')) ?: null,
                'status'      => trim((string) ($r['Table_Status'] ?? '')),
                'description' => trim((string) ($r['Table_Description'] ?? ''))
            ];
        }, $rows);
    }

    /**
     * ✅ NEW — Update a table in BUSY's master.
     * Updates: Name in MASTER1, Capacity + Status in MasterAddressInfo,
     * Location link in MasterSupport (linked to MASTER1 location record).
     * 
     * @param string      $busyCode   BUSY table code (e.g. "1327")
     * @param array       $fields     Any of: table_name, capacity, location, is_active
     * @return array{updated: array}  Details of what was updated
     */
    public function updateBusyTable(string $busyCode, array $fields): array
    {
        if ($busyCode === '') {
            throw new RuntimeException('BUSY code is required for sync.', HTTP_BAD_REQUEST);
        }

        $conn = $this->connectToBusy();
        $updated = [];

        try {
            // 1️⃣ Verify the table exists in BUSY
            $stmt = $conn->prepare(
                "SELECT Code FROM MASTER1 WHERE Code = ? AND ParentGrp = ?"
            );
            $stmt->execute([$busyCode, self::TABLES_PARENT_GRP]);
            if (!$stmt->fetch()) {
                throw new RuntimeException(
                    "Table with BUSY code {$busyCode} not found in MASTER1.",
                    HTTP_NOT_FOUND
                );
            }

            // 2️⃣ Update table_name in MASTER1
            if (array_key_exists('table_name', $fields) && $fields['table_name'] !== null) {
                $name = trim((string) $fields['table_name']);
                if ($name !== '') {
                    $stmt = $conn->prepare("UPDATE MASTER1 SET Name = ? WHERE Code = ?");
                    $stmt->execute([$name, $busyCode]);
                    $updated['table_name'] = $name;
                }
            }

            // 3️⃣ Handle capacity + is_active (both in MasterAddressInfo)
            $hasCap    = array_key_exists('capacity', $fields);
            $hasActive = array_key_exists('is_active', $fields);

            if ($hasCap || $hasActive) {
                // Check if MasterAddressInfo row exists
                $stmt = $conn->prepare(
                    "SELECT COUNT(*) AS cnt FROM MasterAddressInfo WHERE MasterCode = ?"
                );
                $stmt->execute([$busyCode]);
                $exists = (int) $stmt->fetch(\PDO::FETCH_ASSOC)['cnt'] > 0;

                if ($exists) {
                    // Build dynamic UPDATE
                    $sets = [];
                    $params = [];

                    if ($hasCap) {
                        $sets[] = 'Address1 = ?';
                        $params[] = (string) ((int) $fields['capacity']);
                        $updated['capacity'] = (int) $fields['capacity'];
                    }
                    if ($hasActive) {
                        $sets[] = 'Address2 = ?';
                        $params[] = ((bool) $fields['is_active']) ? 'Y' : 'N';
                        $updated['is_active'] = (bool) $fields['is_active'];
                    }

                    $params[] = $busyCode;
                    $sql = "UPDATE MasterAddressInfo SET " . implode(', ', $sets) . " WHERE MasterCode = ?";
                    $stmt = $conn->prepare($sql);
                    $stmt->execute($params);
                } else {
                    // INSERT new MasterAddressInfo row
                    $capacity  = $hasCap ? (string) ((int) $fields['capacity']) : '4';
                    $active    = $hasActive ? (((bool) $fields['is_active']) ? 'Y' : 'N') : 'Y';

                    $stmt = $conn->prepare(
                        "INSERT INTO MasterAddressInfo (MasterCode, Address1, Address2) VALUES (?, ?, ?)"
                    );
                    $stmt->execute([$busyCode, $capacity, $active]);

                    if ($hasCap) $updated['capacity'] = (int) $fields['capacity'];
                    if ($hasActive) $updated['is_active'] = (bool) $fields['is_active'];
                }
            }

            // 4️⃣ Handle location (MasterSupport.CM1 → MASTER1 location record)
            if (array_key_exists('location', $fields)) {
                $locationName = $fields['location'] !== null
                    ? trim((string) $fields['location'])
                    : '';

                if ($locationName === '') {
                    // Remove location link if empty
                    $stmt = $conn->prepare("DELETE FROM MasterSupport WHERE MasterCode = ?");
                    $stmt->execute([$busyCode]);
                    $updated['location'] = null;
                } else {
                    // Find location record in MASTER1 by name
                    $stmt = $conn->prepare(
                        "SELECT Code FROM MASTER1 WHERE Name = ? AND MasterType = 70"
                    );
                    $stmt->execute([$locationName]);
                    $locRow = $stmt->fetch(\PDO::FETCH_ASSOC);

                    if ($locRow && !empty($locRow['Code'])) {
                        $locCode = (int) $locRow['Code'];

                        // Check if MasterSupport row exists
                        $stmt = $conn->prepare(
                            "SELECT COUNT(*) AS cnt FROM MasterSupport WHERE MasterCode = ?"
                        );
                        $stmt->execute([$busyCode]);
                        $supExists = (int) $stmt->fetch(\PDO::FETCH_ASSOC)['cnt'] > 0;

                        if ($supExists) {
                            $stmt = $conn->prepare(
                                "UPDATE MasterSupport SET CM1 = ? WHERE MasterCode = ?"
                            );
                            $stmt->execute([$locCode, $busyCode]);
                        } else {
                            $stmt = $conn->prepare(
                                "INSERT INTO MasterSupport (MasterCode, CM1) VALUES (?, ?)"
                            );
                            $stmt->execute([$busyCode, $locCode]);
                        }
                        $updated['location'] = $locationName;
                    } else {
                        Logger::warning(
                            "BUSY sync: Location '{$locationName}' not found in MASTER1 " .
                            "(MasterType='L'). Skipping location update for table {$busyCode}."
                        );
                        $updated['location_skipped'] = "Location '{$locationName}' not found in BUSY";
                    }
                }
            }

            Logger::info("BUSY table {$busyCode} synced: " . json_encode($updated));

            return ['updated' => $updated];
        } catch (\Throwable $e) {
            throw new RuntimeException(
                "BUSY sync failed for table {$busyCode}: " . $e->getMessage(),
                HTTP_INTERNAL_ERROR
            );
        } finally {
            $conn = null;
        }
    }

    /**
     * ✅ NEW — Set active status (Y/N) for a table in BUSY.
     * Convenience method used by deactivate/reactivate.
     */
    public function setBusyTableActive(string $busyCode, bool $isActive): void
    {
        $this->updateBusyTable($busyCode, ['is_active' => $isActive]);
    }
}