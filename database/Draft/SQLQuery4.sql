USE RestaurantMS;
GO

ALTER TABLE dbo.tables
ADD table_name VARCHAR(50);
GO

CREATE NONCLUSTERED INDEX IX_tables_status
ON dbo.tables (status);
GO
