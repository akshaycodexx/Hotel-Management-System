-- ═══════════════════════════════════════════════════════════
-- OPTIONAL: Complete Reset (Wipes ALL data)
-- Only run this if you want to start fresh
-- ═══════════════════════════════════════════════════════════

USE master;
GO

IF EXISTS (SELECT 1 FROM sys.databases WHERE name = 'RestaurantMS')
BEGIN
    PRINT 'Dropping existing RestaurantMS database...';
    ALTER DATABASE RestaurantMS SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE RestaurantMS;
    PRINT 'Database dropped.';
END
ELSE
BEGIN
    PRINT 'Database does not exist. Ready to create fresh.';
END
GO