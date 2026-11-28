<?php
/**
 * BUSY BDS Database Connection Test
 * Called by the middleware to test BDS connection
 *
 * Uses the EXACT same connection method as your working PHP code:
 * Driver={Microsoft Access Driver (*.mdb, *.accdb)}
 */

require __DIR__ . '/../vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(dirname(__DIR__));
$dotenv->safeLoad();

if (!defined('BASE_PATH')) {
    define('BASE_PATH', dirname(__DIR__));
}
if (!defined('APP_START')) {
    define('APP_START', microtime(true));
}

header('Content-Type: application/json; charset=utf-8');

// Get parameters from GET or POST
$basePath = $_GET['path'] ?? $_POST['path'] ?? '';
$password = $_GET['password'] ?? $_POST['password'] ?? 'HelloWorld';
$secret = $_GET['secret'] ?? $_POST['secret'] ?? '';

// Verify secret (prevent unauthorized access)
$expectedSecret = $_ENV['BUSY_WEBHOOK_SECRET'] ?? '';
if (!empty($expectedSecret) && !empty($secret) && !hash_equals($expectedSecret, (string)$secret)) {
    echo json_encode(['success' => false, 'error' => 'Unauthorized']);
    exit;
}

if (empty($basePath)) {
    echo json_encode(['success' => false, 'error' => 'Path is required']);
    exit;
}

$result = [
    'success' => false,
    'admin_connected' => false,
    'stock_connected' => false,
    'admin_db' => '',
    'stock_db' => '',
    'table_count' => 0,
    'admin_tables' => [],
    'stock_tables' => [],
    'sample_data' => [],
    'error' => '',
];

try {
    // Determine file paths
    $baseDir = $basePath;

    // If user provided a file path, get the directory
    if (preg_match('/\.(bds|mdb|accdb)$/i', $basePath)) {
        $baseDir = dirname($basePath);
    }

    $baseDir = rtrim($baseDir, '/\\');

    // Find db.bds (admin/config database)
    $adminDb = $baseDir . '\\db.bds';
    if (!file_exists($adminDb)) {
        throw new Exception("Admin database not found: {$adminDb}");
    }
    $result['admin_db'] = $adminDb;

    // Find db1XXXX.bds (stock/master data — current financial year)
    $stockDb = null;
    $files = @scandir($baseDir);
    if ($files === false) {
        throw new Exception("Cannot read directory: {$baseDir}");
    }

    $stockFiles = array_filter($files, function ($f) {
        return preg_match('/^db1\d+\.bds$/i', $f);
    });

    if (!empty($stockFiles)) {
        // Sort descending to get the most recent
        rsort($stockFiles);
        $stockDb = $baseDir . '\\' . reset($stockFiles);
        $result['stock_db'] = $stockDb;
    }

    // ═══ Candidate Passwords ═══
    $passwordsToTry = array_unique(array_filter([
        $password,
        'ILoveMyINDIA',
        'HelloWorld',
    ]));
    try {
        $decrypted = busy_password();
        if ($decrypted) array_unshift($passwordsToTry, $decrypted);
    } catch (\Throwable $e) {}

    // ═══ Connect to Admin Database ═══
    $connAdmin = null;
    $adminError = '';
    foreach ($passwordsToTry as $pwd) {
        $dsnAdmin = "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq={$adminDb};Uid=Admin;Pwd={$pwd};";
        try {
            $connAdmin = new PDO($dsnAdmin);
            $connAdmin->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
            $result['admin_connected'] = true;
            $password = $pwd;
            break;
        } catch (PDOException $e) {
            $adminError = $e->getMessage();
        }
    }

    if (!$connAdmin) {
        $result['error'] = 'Admin DB: ' . $adminError;
    } else {
        // Get table list
        $tables = [];
        try {
            // Try to get tables via ODBC metadata
            $stmt = $connAdmin->query("SELECT Name FROM MSysObjects WHERE Type=1 AND Flags=0 AND Name NOT LIKE 'MSys%' ORDER BY Name");
            while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
                $tables[] = $row['Name'];
            }
        } catch (Exception $e) {
            // MSysObjects might not be accessible
        }

        $result['admin_tables'] = array_slice($tables, 0, 20);
        $result['table_count'] += count($tables);

        $connAdmin = null; // Close
    }

    // ═══ Connect to Stock Database ═══
    if ($stockDb && file_exists($stockDb)) {
        $connStock = null;
        $stockError = '';
        foreach ($passwordsToTry as $pwd) {
            $dsnStock = "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq={$stockDb};Uid=Admin;Pwd={$pwd};";
            try {
                $connStock = new PDO($dsnStock);
                $connStock->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
                $result['stock_connected'] = true;
                break;
            } catch (PDOException $e) {
                $stockError = $e->getMessage();
            }
        }

        if (!$connStock) {
            $result['error'] .= ($result['error'] ? ' | ' : '') . 'Stock DB: ' . $stockError;
        } else {
            try {
                // Get table list
                $tables = [];
                try {
                    $stmt = $connStock->query("SELECT Name FROM MSysObjects WHERE Type=1 AND Flags=0 AND Name NOT LIKE 'MSys%' ORDER BY Name");
                    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
                        $tables[] = $row['Name'];
                    }
                } catch (Exception $e) {
                    // Try known BUSY table names
                    $knownTables = ['Master', 'MASTER1', 'ItemGrp', 'ACMaster', 'Voucher'];
                    foreach ($knownTables as $tbl) {
                        try {
                            $connStock->query("SELECT TOP 1 * FROM [{$tbl}]");
                            $tables[] = $tbl;
                        } catch (Exception $e2) {
                            // Table doesn't exist
                        }
                    }
                }

                $result['stock_tables'] = array_slice($tables, 0, 30);
                $result['table_count'] += count($tables);

                // Try to fetch sample data from Master table
                $masterTableName = null;
                foreach (['MASTER1', 'Master', 'Master1', 'ITEMS', 'ItemMaster'] as $tryTable) {
                    try {
                        $stmt = $connStock->query("SELECT TOP 3 * FROM [{$tryTable}]");
                        $sampleRows = $stmt->fetchAll(PDO::FETCH_ASSOC);
                        if (!empty($sampleRows)) {
                            $masterTableName = $tryTable;
                            $result['sample_data'] = [
                                'table_name' => $tryTable,
                                'column_count' => count(array_keys($sampleRows[0])),
                                'columns' => array_keys($sampleRows[0]),
                                'row_count_sample' => count($sampleRows),
                            ];
                            break;
                        }
                    } catch (Exception $e) {
                        continue;
                    }
                }

                if ($masterTableName) {
                    $result['master_table'] = $masterTableName;
                }

                $connStock = null; // Close
            } catch (PDOException $e) {
                if (!empty($result['error'])) $result['error'] .= ' | ';
                $result['error'] .= 'Stock DB: ' . $e->getMessage();
            }
        }
    }

    $result['success'] = $result['admin_connected'] || $result['stock_connected'];

    if ($result['success']) {
        $result['message'] = sprintf(
            'Connected! Admin: %s, Stock: %s, Tables: %d',
            $result['admin_connected'] ? '✓' : '✗',
            $result['stock_connected'] ? '✓' : '✗',
            $result['table_count']
        );
    }

} catch (Exception $e) {
    $result['error'] = $e->getMessage();
}

echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
