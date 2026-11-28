-- ═══════════════════════════════════════════════════════════
-- VERIFICATION: Check that everything was created correctly
-- ═══════════════════════════════════════════════════════════

USE RestaurantMS;
GO

PRINT '═══════════════════════════════════════════════════';
PRINT '  DATABASE SETUP VERIFICATION';
PRINT '═══════════════════════════════════════════════════';
PRINT '';

-- Summary
SELECT
    'Tables'            AS Category,
    COUNT(*)            AS Actual,
    12                  AS Expected,
    CASE WHEN COUNT(*) >= 12 THEN '✓ OK' ELSE '✗ MISSING' END AS Status
FROM sys.tables WHERE schema_id = SCHEMA_ID('dbo')

UNION ALL SELECT 'Non-Clustered Indexes', COUNT(*), 15,
    CASE WHEN COUNT(*) >= 15 THEN '✓ OK' ELSE '✗ MISSING' END
FROM sys.indexes
WHERE type_desc = 'NONCLUSTERED' AND is_primary_key = 0
  AND name IS NOT NULL AND OBJECT_SCHEMA_NAME(object_id) = 'dbo'

UNION ALL SELECT 'Stored Procedures', COUNT(*), 6,
    CASE WHEN COUNT(*) >= 6 THEN '✓ OK' ELSE '✗ MISSING' END
FROM sys.procedures WHERE schema_id = SCHEMA_ID('dbo')

UNION ALL SELECT 'Views', COUNT(*), 4,
    CASE WHEN COUNT(*) >= 4 THEN '✓ OK' ELSE '✗ MISSING' END
FROM sys.views WHERE schema_id = SCHEMA_ID('dbo')

UNION ALL SELECT 'Users (Seeded)', COUNT(*), 4,
    CASE WHEN COUNT(*) >= 4 THEN '✓ OK' ELSE '✗ MISSING' END
FROM dbo.users

UNION ALL SELECT 'Tables (Seeded)', COUNT(*), 8,
    CASE WHEN COUNT(*) >= 8 THEN '✓ OK' ELSE '✗ MISSING' END
FROM dbo.tables

UNION ALL SELECT 'Menu Items (Seeded)', COUNT(*), 15,
    CASE WHEN COUNT(*) >= 15 THEN '✓ OK' ELSE '✗ MISSING' END
FROM dbo.menu_items

UNION ALL SELECT 'App Settings (Seeded)', COUNT(*), 16,
    CASE WHEN COUNT(*) >= 16 THEN '✓ OK' ELSE '✗ MISSING' END
FROM dbo.app_settings;
GO