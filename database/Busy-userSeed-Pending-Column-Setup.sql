USE RestaurantMS;
GO

-- ═══════════════════════════════════════════════════════════════════
-- SECTION 1: Update user_roles — ADD required columns
-- ═══════════════════════════════════════════════════════════════════

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.user_roles') AND name = 'password_hash'
)
BEGIN
    ALTER TABLE dbo.user_roles ADD password_hash NVARCHAR(255) NULL;
    PRINT '✅ Added: dbo.user_roles.password_hash';
END
ELSE
    PRINT '⏭️  Skipped: dbo.user_roles.password_hash already exists';
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('dbo.user_roles') AND name = 'password_set_at'
)
BEGIN
    ALTER TABLE dbo.user_roles ADD password_set_at DATETIME2 NULL;
    PRINT '✅ Added: dbo.user_roles.password_set_at';
END
ELSE
    PRINT '⏭️  Skipped: dbo.user_roles.password_set_at already exists';
GO

-- Ensure unique constraint on username exists
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes 
    WHERE name = 'UQ_user_roles_username' 
      AND object_id = OBJECT_ID('dbo.user_roles')
)
BEGIN
    CREATE UNIQUE INDEX UQ_user_roles_username 
    ON dbo.user_roles(username);
    PRINT '✅ Added: UQ_user_roles_username index';
END
GO

-- ═══════════════════════════════════════════════════════════════════
-- SECTION 2: Migrate any needed data from dbo.users → dbo.user_roles
-- (If dbo.users has role assignments not yet in user_roles, keep them)
-- ═══════════════════════════════════════════════════════════════════

IF OBJECT_ID('dbo.users', 'U') IS NOT NULL
BEGIN
    -- Insert any users from dbo.users into user_roles that don't exist yet
    INSERT INTO dbo.user_roles (
        username, role, is_active, 
        busy_waiter_name, 
        password_hash, password_set_at,
        assigned_by, assigned_at
    )
    SELECT 
        COALESCE(u.busy_source_name, u.name)   AS username,
        u.role,
        u.is_active,
        u.busy_waiter_name,
        u.password_hash,
        u.updated_at,
        'migrated-from-users',
        u.created_at
    FROM dbo.users u
    WHERE u.role IS NOT NULL
      AND u.role <> 'Pending'
      AND NOT EXISTS (
          SELECT 1 FROM dbo.user_roles ur
          WHERE LOWER(ur.username) = LOWER(COALESCE(u.busy_source_name, u.name))
      );

    PRINT '✅ Migrated any active role assignments from dbo.users';
END
GO

-- ═══════════════════════════════════════════════════════════════════
-- SECTION 3: Handle Foreign Key Dependencies BEFORE dropping dbo.users
-- ═══════════════════════════════════════════════════════════════════

-- Check what tables reference dbo.users
PRINT '--- Tables that reference dbo.users ---';
SELECT 
    fk.name AS constraint_name,
    OBJECT_NAME(fk.parent_object_id) AS referencing_table,
    COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS referencing_column
FROM sys.foreign_keys fk
INNER JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id
WHERE fk.referenced_object_id = OBJECT_ID('dbo.users');

-- ⚠️  If the above SELECT returns rows, you MUST decide:
--   Option A: Drop the FK constraints (data may become orphaned)
--   Option B: Keep dbo.users (rename it to dbo.users_legacy)
--   Option C: Update those tables to reference user_roles instead

-- ═══════════════════════════════════════════════════════════════════
-- SECTION 4: Rename dbo.users → dbo.users_legacy (SAFEST APPROACH)
-- Instead of dropping, we rename. Data is preserved. Can be dropped later.
-- ═══════════════════════════════════════════════════════════════════

IF OBJECT_ID('dbo.users', 'U') IS NOT NULL
   AND OBJECT_ID('dbo.users_legacy', 'U') IS NULL
BEGIN
    EXEC sp_rename 'dbo.users', 'users_legacy';
    PRINT '✅ Renamed: dbo.users → dbo.users_legacy (safe to drop later)';
END
ELSE IF OBJECT_ID('dbo.users_legacy', 'U') IS NOT NULL
    PRINT '⏭️  Already renamed: dbo.users_legacy exists';
GO

-- ═══════════════════════════════════════════════════════════════════
-- SECTION 5: Seed the Busy SuperUser (Monoj) as Admin
-- Default password: admin123
-- ═══════════════════════════════════════════════════════════════════

DECLARE @adminUsername NVARCHAR(200) = 'Monoj';
DECLARE @defaultHash   NVARCHAR(255) = '$2y$10$rD7vj5Y7A1mK4apSgIpy8uhjSQ49AZ9hs.Xvjw5sumSYpeXA/DMlq';

MERGE INTO dbo.user_roles AS target
USING (VALUES (@adminUsername, 'Admin')) AS source (username, role)
    ON LOWER(target.username) = LOWER(source.username)
WHEN MATCHED THEN
    UPDATE SET
        role            = source.role,
        is_active       = 1,
        password_hash   = COALESCE(target.password_hash, @defaultHash),
        password_set_at = COALESCE(target.password_set_at, SYSUTCDATETIME()),
        assigned_by     = 'system-seed',
        updated_at      = SYSUTCDATETIME()
WHEN NOT MATCHED THEN
    INSERT (
        username, role, is_active,
        password_hash, password_set_at,
        assigned_by, assigned_at
    ) VALUES (
        source.username, source.role, 1,
        @defaultHash, SYSUTCDATETIME(),
        'system-seed', SYSUTCDATETIME()
    );

PRINT '✅ Seeded: ' + @adminUsername + ' as Admin';
GO

-- ═══════════════════════════════════════════════════════════════════
-- VERIFICATION
-- ═══════════════════════════════════════════════════════════════════

PRINT '';
PRINT '═══════════ FINAL STATE ═══════════';
PRINT '';

-- Show final user_roles schema
PRINT '--- dbo.user_roles columns ---';
SELECT 
    COLUMN_NAME,
    DATA_TYPE,
    CHARACTER_MAXIMUM_LENGTH AS max_len,
    IS_NULLABLE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'user_roles'
ORDER BY ORDINAL_POSITION;

-- Show seeded users
PRINT '';
PRINT '--- Active role assignments ---';
SELECT 
    username,
    role,
    is_active,
    CASE WHEN password_hash IS NOT NULL THEN '✅ Set' ELSE '❌ Not set' END AS password_status,
    assigned_by,
    assigned_at
FROM dbo.user_roles
WHERE is_active = 1
ORDER BY role, username;

PRINT '';
PRINT '═══════════ SUMMARY ═══════════';
PRINT '📋 dbo.users → renamed to dbo.users_legacy (safe)';
PRINT '✅ dbo.user_roles → active table for role management';
PRINT '🔑 Monoj can log in with password: admin123';
PRINT '';
PRINT '🗑️  When you''re confident everything works, drop the legacy table:';
PRINT '     DROP TABLE dbo.users_legacy;';