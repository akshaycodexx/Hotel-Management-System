<?php
/**
 * Apply idempotent POS Ordering System DB migration on SQL Server.
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

$db = App\Core\Database::getInstance();
$pdo = $db->pdo();

$sqlFile = dirname(BASE_PATH) . '/database/migrations/pos_ordering_migration.sql';
if (!file_exists($sqlFile)) {
    fwrite(STDERR, "Migration file not found: {$sqlFile}\n");
    exit(1);
}

$sql = file_get_contents($sqlFile);
echo "Applying POS Ordering migration...\n";
$batches = preg_split('/^\s*GO\s*$/im', $sql);
foreach ($batches as $batch) {
    $trimmed = trim($batch);
    if ($trimmed !== '') {
        $pdo->exec($trimmed);
    }
}

// Verify columns and table
$checks = [
    "SELECT COUNT(*) FROM sys.columns WHERE name = 'is_system_pos' AND object_id = OBJECT_ID('dbo.tables')" => 'dbo.tables.is_system_pos',
    "SELECT COUNT(*) FROM sys.columns WHERE name = 'order_type' AND object_id = OBJECT_ID('dbo.dining_sessions')" => 'dbo.dining_sessions.order_type',
    "SELECT COUNT(*) FROM sys.columns WHERE name = 'order_source' AND object_id = OBJECT_ID('dbo.dining_sessions')" => 'dbo.dining_sessions.order_source',
    "SELECT COUNT(*) FROM sys.columns WHERE name = 'token_number' AND object_id = OBJECT_ID('dbo.dining_sessions')" => 'dbo.dining_sessions.token_number',
    "SELECT COUNT(*) FROM sys.columns WHERE name = 'packaging_charge' AND object_id = OBJECT_ID('dbo.dining_sessions')" => 'dbo.dining_sessions.packaging_charge',
    "SELECT COUNT(*) FROM sys.columns WHERE name = 'idempotency_key' AND object_id = OBJECT_ID('dbo.dining_sessions')" => 'dbo.dining_sessions.idempotency_key',
    "SELECT COUNT(*) FROM sys.columns WHERE name = 'receipt_print_count' AND object_id = OBJECT_ID('dbo.dining_sessions')" => 'dbo.dining_sessions.receipt_print_count',
    "SELECT CASE WHEN OBJECT_ID('dbo.pos_held_orders', 'U') IS NOT NULL THEN 1 ELSE 0 END" => 'dbo.pos_held_orders table',
];

$failed = 0;
foreach ($checks as $q => $label) {
    $ok = ((int) $db->fetchColumn($q)) > 0;
    echo ($ok ? "  [OK]   " : "  [FAIL] ") . $label . "\n";
    if (!$ok) $failed++;
}

exit($failed > 0 ? 1 : 0);
