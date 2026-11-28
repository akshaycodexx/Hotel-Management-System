USE RestaurantMS;
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 1: Check for foreign keys referencing dbo.users
-- ═══════════════════════════════════════════════════════════
PRINT '--- Foreign keys referencing dbo.users ---';
SELECT
    fk.name AS fk_name,
    OBJECT_NAME(fk.parent_object_id) AS referencing_table,
    COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS referencing_column
FROM sys.foreign_keys fk
INNER JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
WHERE fk.referenced_object_id = OBJECT_ID('dbo.users');
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 2: Drop all foreign keys referencing dbo.users
-- ═══════════════════════════════════════════════════════════
DECLARE @sql NVARCHAR(MAX) = '';

SELECT @sql += 'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id))
             + '.' + QUOTENAME(OBJECT_NAME(parent_object_id))
             + ' DROP CONSTRAINT ' + QUOTENAME(name) + '; '
FROM sys.foreign_keys
WHERE referenced_object_id = OBJECT_ID('dbo.users');

IF LEN(@sql) > 0
BEGIN
    EXEC sp_executesql @sql;
    PRINT '✅ Dropped foreign key constraints';
END
ELSE
    PRINT '⏭️  No foreign keys to drop';
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 3: Drop the old dbo.users table
-- ═══════════════════════════════════════════════════════════
IF OBJECT_ID('dbo.users', 'U') IS NOT NULL
BEGIN
    DROP TABLE dbo.users;
    PRINT '✅ Dropped old dbo.users table';
END
ELSE
    PRINT '⏭️  dbo.users does not exist';
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 4: Rename dbo.user_roles → dbo.users
-- ═══════════════════════════════════════════════════════════
IF OBJECT_ID('dbo.user_roles', 'U') IS NOT NULL
BEGIN
    EXEC sp_rename 'dbo.user_roles', 'users';
    PRINT '✅ Renamed dbo.user_roles → dbo.users';
END
ELSE
    PRINT '⚠️  dbo.user_roles not found!';
GO

-- Also rename constraints/indexes that reference old name
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_user_roles_username' AND object_id = OBJECT_ID('dbo.users'))
BEGIN
    EXEC sp_rename 'dbo.users.UQ_user_roles_username', 'UQ_users_username', 'INDEX';
    PRINT '✅ Renamed index';
END
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_user_roles_role' AND parent_object_id = OBJECT_ID('dbo.users'))
BEGIN
    EXEC sp_rename 'CK_user_roles_role', 'CK_users_role', 'OBJECT';
    PRINT '✅ Renamed check constraint';
END
GO

-- ═══════════════════════════════════════════════════════════
-- VERIFY
-- ═══════════════════════════════════════════════════════════
PRINT '';
PRINT '═══ FINAL STATE ═══';

SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
WHERE TABLE_NAME IN ('users', 'user_roles')
ORDER BY TABLE_NAME;

SELECT * FROM dbo.users;

PRINT '✅ Migration complete. dbo.user_roles is now dbo.users.';