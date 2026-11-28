<?php
/**
 * Auth, JWT Revocation & SuperAdmin Impersonation Security Migration Runner
 */
define('BASE_PATH', dirname(__DIR__));
require_once BASE_PATH . '/vendor/autoload.php';

$dotenv = Dotenv\Dotenv::createImmutable(BASE_PATH);
$dotenv->load();

echo "=================================================================\n";
echo "  Auth & Impersonation Security DB Migration Runner\n";
echo "=================================================================\n\n";

try {
    $pdo = App\Core\Database::getInstance()->pdo();

    echo "[1/3] Checking/Adding dbo.users.token_version...\n";
    $pdo->exec("
        IF NOT EXISTS (
            SELECT 1 FROM sys.columns
            WHERE object_id = OBJECT_ID('dbo.users') AND name = 'token_version'
        )
        BEGIN
            ALTER TABLE [dbo].[users]
                ADD [token_version] [int] NOT NULL CONSTRAINT [DF_users_token_version] DEFAULT (1);
        END
    ");
    echo "  -> OK: dbo.users.token_version ready.\n";

    echo "[2/3] Checking/Creating dbo.revoked_tokens...\n";
    $pdo->exec("
        IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'revoked_tokens')
        BEGIN
            CREATE TABLE [dbo].[revoked_tokens] (
                [jti]        [uniqueidentifier] NOT NULL PRIMARY KEY,
                [user_id]    [uniqueidentifier] NULL,
                [reason]     [nvarchar](50)     NOT NULL DEFAULT N'logout',
                [expires_at] [datetime2](7)     NOT NULL,
                [revoked_at] [datetime2](7)     NOT NULL DEFAULT SYSUTCDATETIME()
            );
            CREATE INDEX [IX_revoked_tokens_expires_at] ON [dbo].[revoked_tokens]([expires_at]);
        END
    ");
    echo "  -> OK: dbo.revoked_tokens ready.\n";

    echo "[3/3] Checking/Creating dbo.impersonation_sessions...\n";
    $pdo->exec("
        IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'impersonation_sessions')
        BEGIN
            CREATE TABLE [dbo].[impersonation_sessions] (
                [jti]                 [uniqueidentifier] NOT NULL PRIMARY KEY,
                [superadmin_user_id]  [uniqueidentifier] NOT NULL,
                [superadmin_username] [nvarchar](100)    NOT NULL,
                [target_tenant_id]    [uniqueidentifier] NOT NULL,
                [target_user_id]      [uniqueidentifier] NULL,
                [parent_jti]          [uniqueidentifier] NULL,
                [ip_address]          [nvarchar](64)     NULL,
                [user_agent]          [nvarchar](255)    NULL,
                [started_at]          [datetime2](7)     NOT NULL DEFAULT SYSUTCDATETIME(),
                [expires_at]          [datetime2](7)     NOT NULL,
                [ended_at]            [datetime2](7)     NULL,
                [end_reason]          [nvarchar](50)     NULL
            );
            CREATE INDEX [IX_imp_sessions_superadmin]
                ON [dbo].[impersonation_sessions]([superadmin_user_id], [started_at] DESC);
            CREATE INDEX [IX_imp_sessions_tenant]
                ON [dbo].[impersonation_sessions]([target_tenant_id], [started_at] DESC);
        END
    ");
    echo "  -> OK: dbo.impersonation_sessions ready.\n";

    echo "\n[SUCCESS] Auth & Impersonation Security migration completed.\n";
} catch (Throwable $e) {
    echo "\n[FATAL ERROR] " . $e->getMessage() . "\n";
    exit(1);
}
