<?php
define('BASE_PATH', dirname(__DIR__));
require __DIR__ . '/../vendor/autoload.php';
\Dotenv\Dotenv::createImmutable(__DIR__ . '/..')->load();
$db = \App\Core\Database::getInstance();

$sql = "
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'tenant_busy_configs')
BEGIN
    CREATE TABLE dbo.tenant_busy_configs (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        tenant_id UNIQUEIDENTIFIER NOT NULL,
        setting_key NVARCHAR(100) NOT NULL,
        setting_value NVARCHAR(MAX) NULL,
        setting_group NVARCHAR(50) DEFAULT 'busy_db',
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT UQ_tenant_setting UNIQUE (tenant_id, setting_key),
        CONSTRAINT FK_tenant_busy_configs_tenant FOREIGN KEY (tenant_id) REFERENCES dbo.tenants(id) ON DELETE CASCADE
    );
    PRINT 'Created dbo.tenant_busy_configs table';
END
";

$db->execute($sql);
echo "Migration completed successfully.\n";

