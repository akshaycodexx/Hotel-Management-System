select * from dbo.tables;
go


/*
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.tables') AND name = 'busy_table_code'
)
BEGIN
    ALTER TABLE dbo.tables
        ADD busy_table_code NVARCHAR(50) NULL;
END;
GO

-- Prevent duplicate imports of the same BUSY table
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_tables_busy_code')
BEGIN
    CREATE UNIQUE INDEX UX_tables_busy_code
        ON dbo.tables(table_code)
        WHERE table_code IS NOT NULL;
END;
GO
*/