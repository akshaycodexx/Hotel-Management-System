USE [RestaurantMS];
GO

-- 1. busy_discount
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_discount' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD busy_discount DECIMAL(10, 2) NULL DEFAULT 0;
    PRINT '✓ Added busy_discount';
END
GO

-- 2. busy_alt_unit
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_alt_unit' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD busy_alt_unit NVARCHAR(30) NULL;
    PRINT '✓ Added busy_alt_unit';
END
GO

-- 3. busy_conversion_factor
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_conversion_factor' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD busy_conversion_factor DECIMAL(10, 4) NULL DEFAULT 1;
    PRINT '✓ Added busy_conversion_factor';
END
GO

-- 4. stock_quantity_alt
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'stock_quantity_alt' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD stock_quantity_alt DECIMAL(12, 3) NULL DEFAULT 0;
    PRINT '✓ Added stock_quantity_alt';
END
GO

-- 5. busy_sales_account
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_sales_account' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD busy_sales_account NVARCHAR(100) NULL;
    PRINT '✓ Added busy_sales_account';
END
GO

-- 6. busy_purchase_account
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_purchase_account' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD busy_purchase_account NVARCHAR(100) NULL;
    PRINT '✓ Added busy_purchase_account';
END
GO

-- 7. busy_tax_rate_local
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_tax_rate_local' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD busy_tax_rate_local DECIMAL(5, 2) NULL DEFAULT 0;
    PRINT '✓ Added busy_tax_rate_local';
END
GO

-- 8. busy_tax_rate_central
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_tax_rate_central' AND object_id = OBJECT_ID('dbo.menu_items'))
BEGIN
    ALTER TABLE dbo.menu_items ADD busy_tax_rate_central DECIMAL(5, 2) NULL DEFAULT 0;
    PRINT '✓ Added busy_tax_rate_central';
END
GO

-- 9. busy_table_code in dbo.tables
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_table_code' AND object_id = OBJECT_ID('dbo.tables'))
BEGIN
    ALTER TABLE dbo.tables ADD busy_table_code NVARCHAR(50) NULL;
    PRINT '✓ Added busy_table_code';
END
GO

PRINT 'All columns verified successfully!';
GO

