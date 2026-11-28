-- ============================================================================
-- AUTH, JWT REVOCATION & SUPERADMIN IMPERSONATION SECURITY MIGRATION (MSSQL)
-- Adds:
--   1. dbo.users.token_version (instant global session invalidation)
--   2. dbo.revoked_tokens (server-side JTI revocation for logout & exit)
--   3. dbo.impersonation_sessions (full audit & session ledger)
-- ============================================================================

USE [RestaurantMS];
GO

-- 1. Add token_version to dbo.users
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.users') AND name = 'token_version'
)
BEGIN
    ALTER TABLE [dbo].[users]
        ADD [token_version] [int] NOT NULL CONSTRAINT [DF_users_token_version] DEFAULT (1);
END
GO

-- 2. Create dbo.revoked_tokens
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
GO

-- 3. Create dbo.impersonation_sessions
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
GO
