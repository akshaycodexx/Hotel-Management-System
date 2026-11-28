USE RestaurantMS;
GO

-- Add alt unit and conversion factor columns
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_alt_unit' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_alt_unit NVARCHAR(30) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_conversion_factor' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_conversion_factor DECIMAL(10, 4) NULL DEFAULT 1;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'stock_quantity_alt' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD stock_quantity_alt DECIMAL(12, 3) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_sales_account' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_sales_account NVARCHAR(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_purchase_account' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_purchase_account NVARCHAR(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_tax_rate_local' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_tax_rate_local DECIMAL(5, 2) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_tax_rate_central' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_tax_rate_central DECIMAL(5, 2) NULL DEFAULT 0;

-- Clean and resync
DELETE FROM dbo.busy_xml_files;
DELETE FROM dbo.menu_items;
DELETE FROM dbo.menu_categories;

PRINT '✓ Schema updated and data cleared for fresh sync';
GO