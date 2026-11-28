USE RestaurantMS;
GO

-- Simple role-assignment table (no passwords, no user duplication)
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'user_roles')
CREATE TABLE dbo.user_roles (
    id                UNIQUEIDENTIFIER NOT NULL DEFAULT NEWID() PRIMARY KEY,
    username          NVARCHAR(200)    NOT NULL,        -- matches Busy Name (case-insensitive)
    role              NVARCHAR(50)     NOT NULL,        -- Admin | Accountant | Kitchen Staff | Waiter
    is_active         BIT              NOT NULL DEFAULT 1,
    busy_waiter_name  NVARCHAR(200)    NULL,            -- optional link to Busy waiter
    assigned_by       NVARCHAR(200)    NULL,            -- admin username who assigned
    assigned_at       DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),
    last_login_at     DATETIME2        NULL,
    updated_at        DATETIME2        NOT NULL DEFAULT SYSUTCDATETIME(),

    CONSTRAINT UQ_user_roles_username UNIQUE (username),
    CONSTRAINT CK_user_roles_role
        CHECK (role IN ('Admin', 'Accountant', 'Kitchen Staff', 'Waiter'))
);
GO

-- Index for fast lookups
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_user_roles_username_lower')
CREATE INDEX IX_user_roles_username_lower ON dbo.user_roles(username);
GO

-- Verify
SELECT COLUMN_NAME, DATA_TYPE FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'user_roles' ORDER BY ORDINAL_POSITION;