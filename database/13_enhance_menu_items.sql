USE RestaurantMS;
GO

PRINT 'Enhancing menu_items schema for full BUSY data...';

-- ═══════════════════════════════════════════════════════════
-- Ensure all BUSY fields exist in menu_items
-- ═══════════════════════════════════════════════════════════

-- Add BUSY-specific columns if they don't exist
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_item_group_code' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_item_group_code NVARCHAR(50) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_hsn_code' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_hsn_code NVARCHAR(20) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_unit' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_unit NVARCHAR(30) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_purchase_rate' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_purchase_rate DECIMAL(12, 2) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_mrp' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_mrp DECIMAL(12, 2) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_alias' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_alias NVARCHAR(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_print_name' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_print_name NVARCHAR(200) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'stock_quantity' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD stock_quantity DECIMAL(12, 3) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_gst_rate' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_gst_rate DECIMAL(5, 2) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_tax_category' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_tax_category NVARCHAR(100) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_is_service' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_is_service BIT NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_opening_stock_value' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD busy_opening_stock_value DECIMAL(14, 2) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'reorder_level' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD reorder_level DECIMAL(12, 3) NULL DEFAULT 0;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'sub_category' AND object_id = OBJECT_ID('dbo.menu_items'))
    ALTER TABLE dbo.menu_items ADD sub_category NVARCHAR(100) NULL;

PRINT '✓ menu_items schema enhanced';
go

-- ═══════════════════════════════════════════════════════════
-- Create index for BUSY item lookups
-- ═══════════════════════════════════════════════════════════
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_menu_items_busy_group')
    CREATE NONCLUSTERED INDEX IX_menu_items_busy_group
        ON dbo.menu_items (busy_item_group_code)
        INCLUDE (id, busy_item_id, name, category, price);

PRINT '✓ Index created';

-- ═══════════════════════════════════════════════════════════
-- Enhance menu_categories to store BUSY group codes
-- ═══════════════════════════════════════════════════════════
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_group_code' AND object_id = OBJECT_ID('dbo.menu_categories'))
    ALTER TABLE dbo.menu_categories ADD busy_group_code NVARCHAR(50) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'busy_parent_group_code' AND object_id = OBJECT_ID('dbo.menu_categories'))
    ALTER TABLE dbo.menu_categories ADD busy_parent_group_code NVARCHAR(50) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'item_count' AND object_id = OBJECT_ID('dbo.menu_categories'))
    ALTER TABLE dbo.menu_categories ADD item_count INT NOT NULL DEFAULT 0;

PRINT '✓ menu_categories enhanced';

-- ═══════════════════════════════════════════════════════════
-- Create view for full menu item details
-- ═══════════════════════════════════════════════════════════
IF OBJECT_ID('dbo.vw_MenuItemsFull', 'V') IS NOT NULL
    DROP VIEW dbo.vw_MenuItemsFull;
GO

CREATE VIEW dbo.vw_MenuItemsFull AS
SELECT
    mi.id,
    mi.busy_item_id,
    mi.name,
    mi.busy_print_name AS print_name,
    mi.busy_alias AS alias,
    mi.category,
    mi.sub_category,
    mi.description,
    mi.price,
    mi.busy_purchase_rate AS purchase_rate,
    mi.busy_mrp AS mrp,
    mi.stock_quantity,
    mi.reorder_level,
    mi.busy_unit AS unit,
    mi.busy_hsn_code AS hsn_code,
    mi.busy_gst_rate AS gst_rate,
    mi.tax_rate,
    mi.busy_tax_category AS tax_category,
    mi.busy_item_group_code AS group_code,
    mi.busy_is_service AS is_service,
    mi.busy_opening_stock_value AS opening_stock_value,
    mi.is_available,
    mi.is_vegetarian,
    mi.is_vegan,
    mi.is_gluten_free,
    mi.spice_level,
    mi.preparation_time,
    mi.calories,
    mi.image_url,
    mi.sort_order,
    mi.last_synced_at,
    mi.created_at,
    mi.updated_at,
    mc.display_name AS category_display,
    mc.icon AS category_icon
FROM dbo.menu_items mi
LEFT JOIN dbo.menu_categories mc ON mc.name = mi.category;
GO

PRINT '✓ View vw_MenuItemsFull created';
go

-- ═══════════════════════════════════════════════════════════
-- Stored procedure to update category item counts
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER PROCEDURE dbo.sp_UpdateCategoryItemCounts
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE mc
    SET item_count = (
        SELECT COUNT(*)
        FROM dbo.menu_items mi
        WHERE mi.category = mc.name
          AND mi.is_available = 1
    ),
    updated_at = GETUTCDATE()
    FROM dbo.menu_categories mc;
END
GO

PRINT '✓ sp_UpdateCategoryItemCounts created';

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  ENHANCED MENU SCHEMA READY';
PRINT '═══════════════════════════════════════════════════';
GO