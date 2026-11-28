<?php
/**
 * SaaS Multi-Tenant Migration Runner & Verifier
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

echo "=========================================================\n";
echo "   SaaS Multi-Tenancy Database Migration Runner\n";
echo "=========================================================\n\n";

try {
    $db = App\Core\Database::getInstance();
    $pdo = $db->pdo();

    // 1. Create tenants table
    echo "[1/5] Checking/Creating `tenants` table...\n";
    $pdo->exec("
        IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'tenants')
        BEGIN
            CREATE TABLE [dbo].[tenants](
                [id] [uniqueidentifier] NOT NULL PRIMARY KEY DEFAULT NEWID(),
                [name] [nvarchar](150) NOT NULL,
                [slug] [nvarchar](80) NOT NULL UNIQUE,
                [tagline] [nvarchar](200) NULL,
                [owner_name] [nvarchar](100) NOT NULL,
                [owner_phone] [nvarchar](20) NOT NULL,
                [owner_email] [nvarchar](120) NULL,
                [address] [nvarchar](255) NULL,
                [city] [nvarchar](100) NULL,
                [state] [nvarchar](100) NULL,
                [gst_number] [nvarchar](50) NULL,
                [fssai_license] [nvarchar](50) NULL,
                [currency] [nvarchar](10) NOT NULL DEFAULT 'INR',
                [currency_symbol] [nvarchar](10) NOT NULL DEFAULT N'₹',
                [status] [nvarchar](20) NOT NULL DEFAULT 'active',
                [subscription_plan] [nvarchar](50) NOT NULL DEFAULT 'Basic',
                [subscription_price] [decimal](10,2) NOT NULL DEFAULT 0.00,
                [subscription_start_date] [date] NOT NULL DEFAULT CAST(GETDATE() AS DATE),
                [subscription_end_date] [date] NOT NULL DEFAULT DATEADD(year, 1, CAST(GETDATE() AS DATE)),
                [max_tables] [int] NOT NULL DEFAULT 25,
                [tax_rate] [decimal](5,2) NOT NULL DEFAULT 5.00,
                [is_active] [bit] NOT NULL DEFAULT 1,
                [notes] [nvarchar](max) NULL,
                [created_at] [datetime2](7) NOT NULL DEFAULT SYSUTCDATETIME(),
                [updated_at] [datetime2](7) NOT NULL DEFAULT SYSUTCDATETIME()
            );
            CREATE INDEX [IX_tenants_slug] ON [dbo].[tenants]([slug]);
            CREATE INDEX [IX_tenants_status] ON [dbo].[tenants]([status]);
        END
    ");
    echo "  -> OK: `tenants` table ready.\n";

    // 2. Check/Insert Default Primary Tenant
    echo "[2/5] Checking Default Primary Tenant...\n";
    $checkTenant = $pdo->query("SELECT COUNT(*) FROM [dbo].[tenants]");
    if ((int)$checkTenant->fetchColumn() === 0) {
        $stmt = $pdo->prepare("
            INSERT INTO [dbo].[tenants] (
                [id], [name], [slug], [tagline], [owner_name], [owner_phone], [owner_email],
                [address], [city], [status], [subscription_plan], [subscription_price],
                [subscription_start_date], [subscription_end_date], [max_tables], [is_active]
            ) VALUES (
                '11111111-1111-1111-1111-111111111111',
                ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'Enterprise', 0.00,
                CAST(GETDATE() AS DATE), DATEADD(year, 5, CAST(GETDATE() AS DATE)), 50, 1
            )
        ");
        $stmt->execute([
            'Main Restaurant & Bar',
            'main-restaurant',
            'Fine Dining & Bar',
            'General Manager',
            '9876543210',
            'owner@restaurant.com',
            'Connaught Place',
            'New Delhi'
        ]);
        echo "  -> Inserted default tenant 'main-restaurant' (ID: 11111111-1111-1111-1111-111111111111).\n";
    } else {
        echo "  -> Tenants already exist, skipping default insert.\n";
    }

    // 3. Add `tenant_id` to existing tables
    echo "[3/5] Adding `tenant_id` column to existing operational tables...\n";
    $tablesToAlter = [
        'users',
        'tables',
        'menu_categories',
        'menu_items',
        'dining_sessions',
        'order_rounds',
        'payment_records',
        'notifications',
        'audit_logs'
    ];

    $defaultTenantId = '11111111-1111-1111-1111-111111111111';

    foreach ($tablesToAlter as $tableName) {
        $colCheck = $pdo->query("SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.{$tableName}') AND name = 'tenant_id'");
        if (!$colCheck->fetch()) {
            echo "  -> Adding `tenant_id` to `{$tableName}`...\n";
            $pdo->exec("ALTER TABLE [dbo].[{$tableName}] ADD [tenant_id] [uniqueidentifier] NULL;");
            $pdo->exec("UPDATE [dbo].[{$tableName}] SET [tenant_id] = '{$defaultTenantId}' WHERE [tenant_id] IS NULL;");
            $pdo->exec("CREATE INDEX [IX_{$tableName}_tenant_id] ON [dbo].[{$tableName}]([tenant_id]);");
            echo "     OK: `{$tableName}` migrated.\n";
        } else {
            // Ensure any NULL tenant_id has defaultTenantId (except superadmin)
            if ($tableName === 'users') {
                $pdo->exec("UPDATE [dbo].[users] SET [tenant_id] = '{$defaultTenantId}' WHERE [tenant_id] IS NULL AND [role] <> 'SuperAdmin';");
            } else {
                $pdo->exec("UPDATE [dbo].[{$tableName}] SET [tenant_id] = '{$defaultTenantId}' WHERE [tenant_id] IS NULL;");
            }
            echo "  -> `{$tableName}` already has `tenant_id`.\n";
        }
    }

    // 3.5. Update role constraint to allow SuperAdmin
    echo "[3.5/5] Updating `CK_users_role` constraint to allow 'SuperAdmin' and 'Pending'...\n";
    $pdo->exec("
        IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_users_role')
        BEGIN
            ALTER TABLE [dbo].[users] DROP CONSTRAINT [CK_users_role];
        END
        ALTER TABLE [dbo].[users] ADD CONSTRAINT [CK_users_role] CHECK ([role] IN ('Waiter', 'Kitchen Staff', 'Accountant', 'Admin', 'SuperAdmin', 'Pending'));
    ");
    echo "  -> OK: `CK_users_role` constraint updated.\n";

    // 4. Create or update SuperAdmin user
    echo "[4/5] Checking/Creating SuperAdmin user...\n";
    $checkSuperAdmin = $pdo->query("SELECT id, username FROM [dbo].[users] WHERE [role] = 'SuperAdmin'");
    $superAdminUser = $checkSuperAdmin->fetch(PDO::FETCH_ASSOC);

    $superAdminPassword = $_ENV['SUPERADMIN_INIT_PASSWORD'] ?? null;

    if (!$superAdminUser) {
        if (!$superAdminPassword || strlen($superAdminPassword) < 10) {
            $superAdminPassword = bin2hex(random_bytes(8)) . 'A1!';
            echo "  -> Generated random one-time SuperAdmin password (store securely!): {$superAdminPassword}\n";
        }
        $passwordHash = password_hash($superAdminPassword, PASSWORD_BCRYPT, ['cost' => 12]);
        $stmt = $pdo->prepare("
            INSERT INTO [dbo].[users] (
                [id], [name], [email], [username], [password_hash], [role], [is_active], [created_at], [updated_at], [tenant_id]
            ) VALUES (
                '00000000-0000-0000-0000-000000000001',
                'Platform Super Admin',
                'superadmin@saas-rms.com',
                'superadmin',
                ?,
                'SuperAdmin',
                1,
                SYSUTCDATETIME(),
                SYSUTCDATETIME(),
                NULL
            )
        ");
        $stmt->execute([$passwordHash]);
        echo "  -> Created new SuperAdmin (Username: superadmin)\n";
    } else {
        // NEVER overwrite an existing SuperAdmin password on migration re-run!
        $pdo->exec("UPDATE [dbo].[users] SET [tenant_id] = NULL, [is_active] = 1 WHERE [role] = 'SuperAdmin'");
        echo "  -> Existing SuperAdmin preserved (password untouched).\n";
    }

    // 5. Verification summary
    echo "[5/5] Verifying database state...\n";
    $tenantCount = $pdo->query("SELECT COUNT(*) FROM tenants")->fetchColumn();
    $tenants = $pdo->query("SELECT id, name, slug, status, subscription_plan FROM tenants")->fetchAll(PDO::FETCH_ASSOC);
    $usersWithRole = $pdo->query("SELECT role, COUNT(*) as cnt FROM users GROUP BY role")->fetchAll(PDO::FETCH_ASSOC);

    echo "\n------------------- MIGRATION SUCCESS -------------------\n";
    echo "Total Tenants: {$tenantCount}\n";
    echo "Tenants in DB:\n";
    foreach ($tenants as $t) {
        echo "  - [{$t['slug']}] {$t['name']} | Status: {$t['status']} | Plan: {$t['subscription_plan']}\n";
    }
    echo "User roles breakdown:\n";
    foreach ($usersWithRole as $u) {
        echo "  - {$u['role']}: {$u['cnt']} user(s)\n";
    }
    echo "---------------------------------------------------------\n";

} catch (Exception $e) {
    echo "\n[FATAL ERROR]: " . $e->getMessage() . "\n";
    exit(1);
}
