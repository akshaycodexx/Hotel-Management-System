-- ═══════════════════════════════════════════════════════════
-- STEP 1: Create RestaurantMS Database
-- ═══════════════════════════════════════════════════════════

USE master;
GO

IF NOT EXISTS (SELECT 1 FROM sys.databases WHERE name = 'RestaurantMS')
BEGIN
    CREATE DATABASE RestaurantMS
    COLLATE SQL_Latin1_General_CP1_CI_AS;

    PRINT 'Database RestaurantMS created.';
END
ELSE
BEGIN
    PRINT 'Database RestaurantMS already exists.';
END
GO

-- Enable snapshot isolation for better concurrency
ALTER DATABASE RestaurantMS SET ALLOW_SNAPSHOT_ISOLATION ON;
ALTER DATABASE RestaurantMS SET READ_COMMITTED_SNAPSHOT ON;
GO

-- Set recovery model for development
ALTER DATABASE RestaurantMS SET RECOVERY SIMPLE;
GO

PRINT '═══════════════════════════════════════════════════';
PRINT '  STEP 1 COMPLETE - Database created and configured';
PRINT '═══════════════════════════════════════════════════';
GO