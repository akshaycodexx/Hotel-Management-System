USE RestaurantMS;
DELETE FROM dbo.busy_xml_files;
DELETE FROM dbo.menu_items;
DELETE FROM dbo.menu_categories;
PRINT '✓ Cleaned';