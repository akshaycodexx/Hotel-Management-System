USE RestaurantMS;

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'busy_discount' AND object_id = OBJECT_ID('dbo.menu_items')
)
    ALTER TABLE dbo.menu_items ADD busy_discount DECIMAL(10, 2) NULL DEFAULT 0;

-- Clean for fresh sync
DELETE FROM dbo.menu_items;
DELETE FROM dbo.menu_categories;

PRINT '✓ Discount column added and data cleaned';