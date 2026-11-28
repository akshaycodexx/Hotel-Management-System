-- ============================================================================
-- POS Ordering System Migration (Idempotent — SQL Server)
-- Adds POS order types, virtual counter table flag, idempotency protection,
-- reprint counter, and server-side held/parked carts.
-- ============================================================================

-- 1. Hidden virtual POS Counter table marker on dbo.tables
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'is_system_pos' AND object_id = OBJECT_ID('dbo.tables')
)
BEGIN
    ALTER TABLE dbo.tables
        ADD is_system_pos BIT NOT NULL CONSTRAINT DF_tables_is_system_pos DEFAULT 0;
END;

-- 2. POS metadata columns on dbo.dining_sessions
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'order_type' AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    ALTER TABLE dbo.dining_sessions
        ADD order_type NVARCHAR(20) NOT NULL CONSTRAINT DF_dining_sessions_order_type DEFAULT 'Dine-In';
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'order_source' AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    ALTER TABLE dbo.dining_sessions
        ADD order_source NVARCHAR(20) NOT NULL CONSTRAINT DF_dining_sessions_order_source DEFAULT 'QR';
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'token_number' AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    ALTER TABLE dbo.dining_sessions
        ADD token_number NVARCHAR(30) NULL;
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'packaging_charge' AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    ALTER TABLE dbo.dining_sessions
        ADD packaging_charge DECIMAL(10, 2) NOT NULL CONSTRAINT DF_dining_sessions_packaging DEFAULT 0;
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'idempotency_key' AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    ALTER TABLE dbo.dining_sessions
        ADD idempotency_key NVARCHAR(100) NULL;
END;

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'receipt_print_count' AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    ALTER TABLE dbo.dining_sessions
        ADD receipt_print_count INT NOT NULL CONSTRAINT DF_dining_sessions_print_count DEFAULT 0;
END;
GO

-- Filtered unique index for idempotency keys per tenant
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'UX_dining_sessions_tenant_idempotency'
      AND object_id = OBJECT_ID('dbo.dining_sessions')
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_dining_sessions_tenant_idempotency
        ON dbo.dining_sessions (tenant_id, idempotency_key)
        WHERE idempotency_key IS NOT NULL;
END;
GO

-- 3. Server-side Held / Parked POS Orders table
IF OBJECT_ID('dbo.pos_held_orders', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.pos_held_orders (
        id              UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
        tenant_id       UNIQUEIDENTIFIER NOT NULL,
        created_by      UNIQUEIDENTIFIER NULL,
        created_by_name NVARCHAR(120)    NULL,
        label           NVARCHAR(120)    NULL,
        order_type      NVARCHAR(20)     NOT NULL DEFAULT 'Counter',
        table_id        UNIQUEIDENTIFIER NULL,
        customer_name   NVARCHAR(100)    NULL,
        customer_phone  NVARCHAR(20)     NULL,
        cart_json       NVARCHAR(MAX)    NOT NULL,
        notes           NVARCHAR(500)    NULL,
        packaging_charge DECIMAL(10, 2)  NOT NULL DEFAULT 0,
        created_at      DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME()
    );

    CREATE INDEX IX_pos_held_orders_tenant_created
        ON dbo.pos_held_orders (tenant_id, created_at DESC);
END;
