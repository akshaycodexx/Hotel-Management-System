USE RestaurantMS;
GO

-- Add columns to link to Busy source (idempotent)
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.users') AND name = 'busy_source_name'
)
    ALTER TABLE dbo.users ADD busy_source_name NVARCHAR(200) NULL;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.users') AND name = 'is_role_assigned'
)
    ALTER TABLE dbo.users ADD is_role_assigned BIT NOT NULL DEFAULT 0;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.users') AND name = 'busy_super_user'
)
    ALTER TABLE dbo.users ADD busy_super_user BIT NOT NULL DEFAULT 0;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.users') AND name = 'busy_last_synced_at'
)
    ALTER TABLE dbo.users ADD busy_last_synced_at DATETIME2 NULL;
GO

-- Unique index on busy_source_name (safe — allows multiple NULLs)
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes 
    WHERE name = 'UQ_users_busy_source_name'
)
    CREATE UNIQUE INDEX UQ_users_busy_source_name
    ON dbo.users(busy_source_name)
    WHERE busy_source_name IS NOT NULL;
GO

-- Verify
SELECT COLUMN_NAME, DATA_TYPE, IS_NULLABLE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'users'
  AND COLUMN_NAME IN ('busy_source_name','is_role_assigned','busy_super_user','busy_last_synced_at');