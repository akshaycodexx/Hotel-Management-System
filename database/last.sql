USE RestaurantMS;
GO

-- Clear ALL XML file records
DELETE FROM dbo.busy_xml_files;

-- Clear menu data for fresh sync
DELETE FROM dbo.menu_items;
DELETE FROM dbo.menu_categories;

PRINT '✓ Cleaned. Ready for fresh sync.';
GO