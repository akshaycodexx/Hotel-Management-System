USE RestaurantMS;
GO

-- Recreate the column
ALTER TABLE dbo.tables
ADD table_name NVARCHAR(255) NULL;
GO

-- Recreate the index
CREATE INDEX IX_tables_status
ON dbo.tables (table_name);
GO