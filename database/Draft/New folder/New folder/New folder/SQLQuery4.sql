SELECT column_name, is_nullable, data_type
FROM information_schema.columns
WHERE table_name = 'tables';

/*
-- 1. Drop the unique constraint tied to the column
ALTER TABLE dbo.tables DROP CONSTRAINT UQ_tables_code;
GO
-- 2. Now drop the column successfully
ALTER TABLE dbo.tables DROP COLUMN table_code;
GO
*/