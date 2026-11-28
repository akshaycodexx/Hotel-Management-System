-- Convert global UQ_menu_items_busy_id into tenant-scoped unique constraint (tenant_id, busy_item_id)
IF EXISTS (
    SELECT 1 FROM sys.key_constraints
    WHERE name = 'UQ_menu_items_busy_id' AND parent_object_id = OBJECT_ID('dbo.menu_items')
)
BEGIN
    ALTER TABLE dbo.menu_items DROP CONSTRAINT UQ_menu_items_busy_id;
END
GO

IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'UQ_menu_items_busy_id' AND object_id = OBJECT_ID('dbo.menu_items')
)
BEGIN
    DROP INDEX UQ_menu_items_busy_id ON dbo.menu_items;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE name = 'UQ_menu_items_tenant_busy_id' AND object_id = OBJECT_ID('dbo.menu_items')
)
BEGIN
    CREATE UNIQUE INDEX UQ_menu_items_tenant_busy_id
        ON dbo.menu_items (tenant_id, busy_item_id);
END
GO
