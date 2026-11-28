-- Add BUSY waiter code column
IF NOT EXISTS (
    SELECT 1 FROM sys.columns 
    WHERE object_id = OBJECT_ID('dbo.users') 
      AND name = 'busy_waiter_code'
)
BEGIN
    ALTER TABLE dbo.users
    ADD busy_waiter_code NVARCHAR(50) NULL;
END;
GO -- <--- CRUCIAL: Forces SQL Server to finish and compile the column first

-- Index for fast lookups + uniqueness (allows multiple NULLs)
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes WHERE name = 'UX_users_busy_waiter_code'
)
BEGIN
    CREATE UNIQUE INDEX UX_users_busy_waiter_code
    ON dbo.users (busy_waiter_code)
    WHERE busy_waiter_code IS NOT NULL;
END;
GO