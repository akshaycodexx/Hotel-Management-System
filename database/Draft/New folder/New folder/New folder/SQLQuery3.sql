-- ─── Step 1: Drop the row containing "T001" is fine, we just drop the column ───
-- First, drop any indexes / constraints referencing table_code

DECLARE @sql NVARCHAR(MAX) = N'';

-- Drop indexes on table_code
SELECT @sql = @sql + 
    'DROP INDEX ' + QUOTENAME(i.name) + ' ON dbo.tables;' + CHAR(13)
FROM sys.indexes i
JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id
JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id
WHERE i.object_id = OBJECT_ID('dbo.tables')
  AND c.name = 'table_code'
  AND i.is_primary_key = 0;

EXEC sp_executesql @sql;

-- Drop any DEFAULT / UNIQUE / CHECK constraint tied to table_code
DECLARE @cnst NVARCHAR(MAX) = N'';
SELECT @cnst = @cnst +
    'ALTER TABLE dbo.tables DROP CONSTRAINT ' + QUOTENAME(dc.name) + ';' + CHAR(13)
FROM sys.default_constraints dc
JOIN sys.columns c ON dc.parent_object_id = c.object_id AND dc.parent_column_id = c.column_id
WHERE dc.parent_object_id = OBJECT_ID('dbo.tables') AND c.name = 'table_code';

EXEC sp_executesql @cnst;

-- ─── Step 2: Drop the column ───
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.tables') AND name = 'table_code'
)
BEGIN
    ALTER TABLE dbo.tables DROP COLUMN table_code;
END;
GO

-- ─── Step 3: Ensure busy_table_code is NOT NULL + unique ───
-- Wipe old rows that have NULL busy_table_code (they were manual creations)
DELETE FROM dbo.tables WHERE busy_table_code IS NULL;

-- Make busy_table_code required
ALTER TABLE dbo.tables ALTER COLUMN busy_table_code NVARCHAR(50) NOT NULL;

-- Drop the old filtered unique index if any
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_tables_busy_code')
    DROP INDEX UX_tables_busy_code ON dbo.tables;

-- Create a plain unique index (no filter needed now)
CREATE UNIQUE INDEX UX_tables_busy_code ON dbo.tables(busy_table_code);
GO