USE RestaurantMS;
GO

SET NOCOUNT ON;
PRINT 'Adding BUSY customer ledger tracking...';
GO

-- ═══════════════════════════════════════════════════════════
-- Add customer ledger reference to sessions
-- ═══════════════════════════════════════════════════════════
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'busy_customer_ref'
      AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    ALTER TABLE dbo.dining_sessions
    ADD busy_customer_ref NVARCHAR(100) NULL;
    PRINT '✓ Added busy_customer_ref column';
END
GO

-- ═══════════════════════════════════════════════════════════
-- New table: Track BUSY customer ledger mappings
-- ═══════════════════════════════════════════════════════════
IF OBJECT_ID('dbo.busy_customers', 'U') IS NOT NULL
    DROP TABLE dbo.busy_customers;
GO

CREATE TABLE dbo.busy_customers (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    customer_phone      NVARCHAR(20)        NOT NULL,
    customer_name       NVARCHAR(100)       NOT NULL,
    busy_ledger_code    NVARCHAR(100)       NULL,
    busy_ledger_group   NVARCHAR(100)       NOT NULL DEFAULT 'Sundry Debtors',
    total_orders        INT                 NOT NULL DEFAULT 0,
    total_amount        DECIMAL(14,2)       NOT NULL DEFAULT 0,
    last_order_date     DATE                NULL,
    sync_status         NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    sync_error          NVARCHAR(500)       NULL,
    synced_at           DATETIME2           NULL,
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_customers PRIMARY KEY (id),
    CONSTRAINT UQ_busy_customers_phone UNIQUE (customer_phone),
    CONSTRAINT CK_bc_sync_status CHECK (
        sync_status IN ('pending', 'synced', 'failed', 'not_required')
    )
);
GO

CREATE NONCLUSTERED INDEX IX_busy_customers_pending
    ON dbo.busy_customers (sync_status)
    WHERE sync_status = 'pending';
GO

PRINT '✓ Table busy_customers created';
GO

-- ═══════════════════════════════════════════════════════════
-- Add stock quantity tracking to menu_items
-- ═══════════════════════════════════════════════════════════
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'stock_quantity'
      AND object_id = OBJECT_ID('dbo.menu_items')
)
BEGIN
    ALTER TABLE dbo.menu_items
    ADD stock_quantity DECIMAL(12,3) NULL DEFAULT 0,
        reorder_level DECIMAL(12,3) NULL,
        unit_of_measurement NVARCHAR(20) NULL DEFAULT 'PCS';
    PRINT '✓ Added stock tracking columns to menu_items';
END
GO

-- ═══════════════════════════════════════════════════════════
-- New procedure: Enqueue customer creation
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER PROCEDURE dbo.sp_EnqueueCustomerSync
    @customer_phone NVARCHAR(20),
    @customer_name  NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    -- Upsert customer
    IF EXISTS (SELECT 1 FROM dbo.busy_customers WHERE customer_phone = @customer_phone)
    BEGIN
        UPDATE dbo.busy_customers
        SET customer_name = @customer_name,
            total_orders = total_orders + 1,
            last_order_date = CAST(GETUTCDATE() AS DATE),
            updated_at = GETUTCDATE()
        WHERE customer_phone = @customer_phone;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.busy_customers (
            customer_phone, customer_name, sync_status,
            total_orders, last_order_date
        )
        VALUES (
            @customer_phone, @customer_name, 'pending',
            1, CAST(GETUTCDATE() AS DATE)
        );

        -- Enqueue sync job for new customer
        DECLARE @payload NVARCHAR(MAX) = (
            SELECT
                @customer_phone AS phone,
                @customer_name AS name,
                'Sundry Debtors' AS ledger_group
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER
        );

        EXEC dbo.sp_EnqueueBusySyncJob
            @operation = 'create_customer',
            @entity_type = 'customer',
            @entity_id = @customer_phone,
            @payload = @payload,
            @priority = 2;
    END
END
GO
PRINT '✓ Procedure sp_EnqueueCustomerSync created';
GO

-- ═══════════════════════════════════════════════════════════
-- Update queue constraint to allow new operations
-- ═══════════════════════════════════════════════════════════
ALTER TABLE dbo.busy_sync_queue
DROP CONSTRAINT CK_bsq_operation;
GO

ALTER TABLE dbo.busy_sync_queue
ADD CONSTRAINT CK_bsq_operation CHECK (
    operation IN (
        'create_sales_order',
        'append_items',
        'remove_items',
        'finalize_invoice',
        'sync_menu',
        'sync_stock',
        'create_customer',
        'update_customer',
        'fetch_stock_update',
        'fetch_customer_data',
        'test_connection'
    )
);
GO

ALTER TABLE dbo.busy_sync_queue
DROP CONSTRAINT CK_bsq_entity_type;
GO

ALTER TABLE dbo.busy_sync_queue
ADD CONSTRAINT CK_bsq_entity_type CHECK (
    entity_type IN (
        'session', 'round', 'payment',
        'menu', 'stock', 'customer', 'config'
    )
);
GO

PRINT '✓ Queue constraints updated';
GO

-- ═══════════════════════════════════════════════════════════
-- Seed BUSY connection settings
-- ═══════════════════════════════════════════════════════════
DECLARE @busy_settings TABLE (
    setting_key NVARCHAR(100),
    setting_value NVARCHAR(MAX),
    description NVARCHAR(300)
);

INSERT INTO @busy_settings VALUES
    ('busy_db_type',       'sqlserver',                  'Database type: sqlserver or msaccess'),
    ('busy_db_server',     'localhost\SQLEXPRESS',       'SQL Server instance (SQL Server mode)'),
    ('busy_db_name',       'BusyMain',                   'Database name (SQL Server mode)'),
    ('busy_db_user',       'sa',                         'DB username (SQL Server mode)'),
    ('busy_db_password',   '',                           'DB password (SQL Server mode)'),
    ('busy_db_trust_cert', 'true',                       'Trust server certificate'),
    ('busy_access_path',   'C:\BUSY\Data\Company.mdb',   'Access DB file path (MS Access mode)'),
    ('busy_access_password', '',                         'Access DB password (if any)'),
    ('busy_company_code',  '001',                        'BUSY company code'),
    ('busy_xml_input_dir', 'C:\BUSY\ImportFolder',       'BUSY XML import folder'),
    ('busy_connection_tested', 'false',                  'Last connection test status'),
    ('busy_last_tested_at', '',                          'Last connection test timestamp');

-- Insert only settings that don't exist yet
INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group, description)
SELECT
    s.setting_key,
    s.setting_value,
    'busy_db',
    s.description
FROM @busy_settings s
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.app_settings
    WHERE setting_key = s.setting_key
);
GO

PRINT '✓ BUSY settings seeded';
GO

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  BUSY MULTI-DB SUPPORT READY';
PRINT '═══════════════════════════════════════════════════';
GO