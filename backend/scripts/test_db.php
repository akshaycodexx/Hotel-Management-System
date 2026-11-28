<?php
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

try {
    $db = App\Core\Database::getInstance();
    $stmt = $db->query('SELECT DB_NAME() AS db, @@VERSION AS ver');
    $result = $stmt->fetch(PDO::FETCH_ASSOC);
    echo "SUCCESS: " . json_encode($result, JSON_PRETTY_PRINT) . PHP_EOL;

    // Check existing tables
    $tablesStmt = $db->query("SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE'");
    $tables = $tablesStmt->fetchAll(PDO::FETCH_COLUMN);
    echo "TABLES FOUND (" . count($tables) . "): " . implode(', ', $tables) . PHP_EOL;
} catch (Exception $e) {
    echo "ERROR: " . $e->getMessage() . PHP_EOL;
}

