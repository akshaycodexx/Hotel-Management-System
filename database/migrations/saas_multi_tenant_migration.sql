-- ============================================================================
-- SAAS MULTI-TENANCY MIGRATION SCRIPT FOR SQL SERVER
-- Adds `tenants` table and `tenant_id` to all restaurant-scoped tables.
-- ============================================================================

USE [RestaurantMS];
GO

-- 1. Create `tenants` table if not exists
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
        [status] [nvarchar](20) NOT NULL DEFAULT 'active', -- 'active', 'suspended', 'trial', 'expired'
        [subscription_plan] [nvarchar](50) NOT NULL DEFAULT 'Basic', -- 'Starter', 'Professional', 'Enterprise'
        [subscription_price] [decimal](10,2) NOT NULL DEFAULT 0.00,
        [subscription_start_date] [date] NOT NULL DEFAULT CAST(GETDATE() AS DATE),
        [subscription_end_date] [date] NOT NULL DEFAULT DATEADD(year, 1, CAST(GETDATE() AS DATE)),
        [max_tables] [int] NOT NULL DEFAULT 25,
        [is_active] [bit] NOT NULL DEFAULT 1,
        [notes] [nvarchar](max) NULL,
        [created_at] [datetime2](7) NOT NULL DEFAULT SYSUTCDATETIME(),
        [updated_at] [datetime2](7) NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX [IX_tenants_slug] ON [dbo].[tenants]([slug]);
    CREATE INDEX [IX_tenants_status] ON [dbo].[tenants]([status]);
END
GO

-- 2. Create Default Primary Tenant for existing data if no tenants exist
IF NOT EXISTS (SELECT 1 FROM [dbo].[tenants])
BEGIN
    INSERT INTO [dbo].[tenants] (
        [id], [name], [slug], [tagline], [owner_name], [owner_phone], [owner_email],
        [address], [city], [status], [subscription_plan], [subscription_price],
        [subscription_start_date], [subscription_end_date], [max_tables], [is_active]
    ) VALUES (
        '11111111-1111-1111-1111-111111111111',
        N'Main Restaurant & Bar',
        'main-restaurant',
        N'Fine Dining & Lounge',
        N'Primary Restaurant Owner',
        '9876543210',
        'owner@restaurant.com',
        N'Head Office / Main Branch',
        N'Delhi',
        'active',
        'Enterprise',
        0.00,
        CAST(GETDATE() AS DATE),
        DATEADD(year, 5, CAST(GETDATE() AS DATE)),
        50,
        1
    );
END
GO

-- 3. Add `tenant_id` column to existing tables if not present
DECLARE @defaultTenantId UNIQUEIDENTIFIER = '11111111-1111-1111-1111-111111111111';

-- Helper table list
-- users, tables, menu_categories, menu_items, dining_sessions, order_rounds, round_items, payment_records, notifications, audit_logs, app_settings

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.users') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[users] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[users] SET [tenant_id] = ''' + CAST(@defaultTenantId AS NVARCHAR(50)) + ''' WHERE [role] <> ''SuperAdmin'';');
    CREATE INDEX [IX_users_tenant_id] ON [dbo].[users]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.tables') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[tables] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[tables] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_tables_tenant_id] ON [dbo].[tables]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.menu_categories') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[menu_categories] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[menu_categories] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_menu_categories_tenant_id] ON [dbo].[menu_categories]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.menu_items') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[menu_items] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[menu_items] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_menu_items_tenant_id] ON [dbo].[menu_items]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.dining_sessions') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[dining_sessions] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[dining_sessions] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_dining_sessions_tenant_id] ON [dbo].[dining_sessions]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.order_rounds') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[order_rounds] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[order_rounds] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_order_rounds_tenant_id] ON [dbo].[order_rounds]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.payment_records') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[payment_records] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[payment_records] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_payment_records_tenant_id] ON [dbo].[payment_records]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.notifications') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[notifications] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[notifications] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_notifications_tenant_id] ON [dbo].[notifications]([tenant_id]);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.audit_logs') AND name = 'tenant_id')
BEGIN
    ALTER TABLE [dbo].[audit_logs] ADD [tenant_id] [uniqueidentifier] NULL;
    EXEC('UPDATE [dbo].[audit_logs] SET [tenant_id] = ''11111111-1111-1111-1111-111111111111'';');
    CREATE INDEX [IX_audit_logs_tenant_id] ON [dbo].[audit_logs]([tenant_id]);
END
GO

-- 3.5. Drop single-tenant category name constraint and add tenant-scoped unique index
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_menu_categories_name')
BEGIN
    ALTER TABLE [dbo].[menu_categories] DROP CONSTRAINT [UQ_menu_categories_name];
END
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_menu_categories_tenant_name')
BEGIN
    CREATE UNIQUE INDEX [UQ_menu_categories_tenant_name] ON [dbo].[menu_categories] ([tenant_id], [name]);
END
GO

-- 4. Create default SuperAdmin user if not exists
-- Username: superadmin
-- Default Password: SuperAdmin@123
IF NOT EXISTS (SELECT 1 FROM [dbo].[users] WHERE [role] = 'SuperAdmin')
BEGIN
    INSERT INTO [dbo].[users] (
        [id], [name], [email], [username], [password_hash], [role], [is_active], [created_at], [updated_at], [tenant_id]
    ) VALUES (
        '00000000-0000-0000-0000-000000000001',
        N'Platform Super Admin',
        'superadmin@saas-rms.com',
        'superadmin',
        '$2y$12$Kk0o7fR73x0lJ3K0nS6B9O1y4.n0Q6wL4X3mB6C7zZ8Q4B1yK4x.e', -- will set proper hash via php script
        'SuperAdmin',
        1,
        SYSUTCDATETIME(),
        SYSUTCDATETIME(),
        NULL
    );
END
GO

