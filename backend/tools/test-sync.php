<?php
/**
 * DEBUG: Test BDS sync step by step
 * DELETE AFTER USE
 */

require __DIR__ . '/../vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(dirname(__DIR__));
$dotenv->safeLoad();

define('BASE_PATH', dirname(__DIR__));
define('APP_START', microtime(true));

error_reporting(E_ALL);
ini_set('display_errors', '1');

header('Content-Type: text/plain; charset=utf-8');

echo "═══ BDS SYNC DEBUG ═══\n\n";

$db = App\Core\Database::getInstance();

// Get config
$rows = $db->fetchAll("SELECT setting_key, setting_value FROM dbo.app_settings WHERE setting_key LIKE 'busy_%'");
$config = [];
foreach ($rows as $r) $config[$r['setting_key']] = $r['setting_value'];

$basePath = $config['busy_access_path'] ?? '';
$password = $config['busy_access_password'] ?? 'HelloWorld';

// Find directory
$baseDir = $basePath;
if (preg_match('/\.(bds|mdb|accdb)$/i', $basePath)) $baseDir = dirname($basePath);
$baseDir = rtrim($baseDir, '/\\');

echo "Base dir: {$baseDir}\n";

// Find stock DB
$files = scandir($baseDir);
$stockFiles = array_filter($files, fn($f) => preg_match('/^db1\d+\.bds$/i', $f));
rsort($stockFiles);
$stockDb = $baseDir . '\\' . reset($stockFiles);

echo "Stock DB: {$stockDb}\n";

// Connect
$dsn = "odbc:Driver={Microsoft Access Driver (*.mdb, *.accdb)};Dbq={$stockDb};Uid=Admin;Pwd={$password};";

try {
    $conn = new PDO($dsn);
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    echo "✓ Connected to BUSY\n\n";
} catch (PDOException $e) {
    echo "✗ Connection failed: " . $e->getMessage() . "\n";
    exit;
}

// Fetch items
$tableName = 'MASTER1';

$sql = "SELECT
    Items.Name AS ItemName,
    Items.Code AS ItemCode,
    Groups.Name AS GroupName,
    Items.D21 AS SalePrice,
    CM1Table.Name AS MainUnit,
    CM2Table.Name AS AltUnit,
    CM8Table.Name AS TaxCategory
FROM ( ( ( ( {$tableName} AS Items
LEFT JOIN {$tableName} AS Groups ON Items.ParentGrp = Groups.Code )
LEFT JOIN {$tableName} AS CM1Table ON Items.CM1 = CM1Table.Code )
LEFT JOIN {$tableName} AS CM2Table ON Items.CM2 = CM2Table.Code )
LEFT JOIN {$tableName} AS CM8Table ON Items.CM8 = CM8Table.Code )
WHERE Items.MasterType = 6";

try {
    $stmt = $conn->query($sql);
    $items = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo "✓ Fetched " . count($items) . " items\n\n";

    foreach ($items as $i => $item) {
        echo "Item " . ($i + 1) . ": " . ($item['ItemName'] ?? 'NULL') .
             " | Price: " . ($item['SalePrice'] ?? 'NULL') .
             " | Unit: " . ($item['MainUnit'] ?? 'NULL') .
             " | Alt: " . ($item['AltUnit'] ?? 'NULL') .
             " | Group: " . ($item['GroupName'] ?? 'NULL') .
             " | Tax: " . ($item['TaxCategory'] ?? 'NULL') .
             "\n";
    }
} catch (PDOException $e) {
    echo "✗ Query failed: " . $e->getMessage() . "\n";
    exit;
}

echo "\n═══ Now testing INSERT into menu_items ═══\n\n";

// Test inserting first item
if (!empty($items)) {
    $item = $items[0];
    $itemCode = (string) ($item['ItemCode'] ?? $item['ItemName']);

    echo "Testing with: {$item['ItemName']} (code: {$itemCode})\n";

    // Check if exists
    $exists = (int) $db->fetchColumn(
        "SELECT COUNT(*) FROM dbo.menu_items WHERE busy_item_id = :bid",
        ['bid' => $itemCode]
    );

    echo "Exists in DB: " . ($exists ? 'YES' : 'NO') . "\n";

    // Try INSERT with simple query first
    if (!$exists) {
        try {
            $db->execute(
                "INSERT INTO dbo.menu_items (busy_item_id, name, category, price, is_available, last_synced_at)
                 VALUES (:bid, :name, :cat, :price, 1, GETUTCDATE())",
                [
                    'bid'   => $itemCode,
                    'name'  => $item['ItemName'],
                    'cat'   => $item['GroupName'] ?? 'Uncategorized',
                    'price' => (float) ($item['SalePrice'] ?? 0),
                ]
            );
            echo "✓ Simple INSERT worked!\n";

            // Now try UPDATE with more fields
            $db->execute(
                "UPDATE dbo.menu_items SET
                    busy_unit = :unit,
                    busy_alt_unit = :alt_unit,
                    busy_gst_rate = :gst,
                    busy_tax_category = :tax_cat,
                    updated_at = GETUTCDATE()
                 WHERE busy_item_id = :bid2",
                [
                    'unit'    => $item['MainUnit'] ?? 'PCS',
                    'alt_unit' => $item['AltUnit'] ?? null,
                    'gst'     => 0,
                    'tax_cat' => $item['TaxCategory'] ?? null,
                    'bid2'    => $itemCode,
                ]
            );
            echo "✓ UPDATE with extra fields worked!\n";

        } catch (PDOException $e) {
            echo "✗ Failed: " . $e->getMessage() . "\n";
        }
    } else {
        echo "Item already exists — skipping insert test\n";

        // Try update
        try {
            $db->execute(
                "UPDATE dbo.menu_items SET
                    name = :name,
                    category = :cat,
                    price = :price,
                    busy_unit = :unit,
                    updated_at = GETUTCDATE()
                 WHERE busy_item_id = :bid",
                [
                    'name'  => $item['ItemName'],
                    'cat'   => $item['GroupName'] ?? 'Uncategorized',
                    'price' => (float) ($item['SalePrice'] ?? 0),
                    'unit'  => $item['MainUnit'] ?? 'PCS',
                    'bid'   => $itemCode,
                ]
            );
            echo "✓ UPDATE worked!\n";
        } catch (PDOException $e) {
            echo "✗ UPDATE failed: " . $e->getMessage() . "\n";
        }
    }
}

echo "\n═══ DEBUG COMPLETE ═══\n";
echo "DELETE THIS FILE: backend/public/test-sync.php\n";