<?php
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';
$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

$db = App\Core\Database::getInstance();

$u = $db->fetchOne("
    SELECT u.id, u.username, u.name, u.role, u.tenant_id, t.name as tenant_name, t.slug as tenant_slug 
    FROM dbo.users u 
    LEFT JOIN dbo.tenants t ON u.tenant_id = t.id 
    WHERE u.username = 'bb-admin'
");
echo "USER BB-ADMIN:\n";
print_r($u);

$tenants = $db->fetchAll("SELECT id, name, slug FROM dbo.tenants");
echo "\nALL TENANTS:\n";
print_r($tenants);

$tablesCount = $db->fetchAll("SELECT tenant_id, COUNT(*) as count FROM dbo.tables GROUP BY tenant_id");
echo "\nTABLES BY TENANT:\n";
print_r($tablesCount);
