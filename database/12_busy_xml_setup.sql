USE RestaurantMS;
GO

PRINT 'Setting up BUSY XML integration...';

-- ═══════════════════════════════════════════════════════════
-- Add XML file tracking table
-- ═══════════════════════════════════════════════════════════
IF OBJECT_ID('dbo.busy_xml_files', 'U') IS NOT NULL
    DROP TABLE dbo.busy_xml_files;
GO

CREATE TABLE dbo.busy_xml_files (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    filename            NVARCHAR(500)       NOT NULL,
    file_path           NVARCHAR(1000)      NOT NULL,
    file_size_bytes     BIGINT              NOT NULL DEFAULT 0,
    file_hash           NVARCHAR(64)        NULL,          -- SHA256 for dedup
    status              NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    items_count         INT                 NOT NULL DEFAULT 0,
    categories_count    INT                 NOT NULL DEFAULT 0,
    accounts_count      INT                 NOT NULL DEFAULT 0,
    error_message       NVARCHAR(1000)      NULL,
    processed_at        DATETIME2           NULL,
    detected_at         DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_xml_files PRIMARY KEY (id),
    CONSTRAINT UQ_busy_xml_files_hash UNIQUE (file_hash),
    CONSTRAINT CK_busy_xml_files_status CHECK (
        status IN ('pending', 'processing', 'completed', 'failed', 'skipped')
    )
);
GO

CREATE NONCLUSTERED INDEX IX_busy_xml_files_status
    ON dbo.busy_xml_files (status, detected_at)
    WHERE status IN ('pending', 'failed');
GO

PRINT '✓ busy_xml_files table created';
GO

-- ═══════════════════════════════════════════════════════════
-- Add BUSY item metadata columns to menu_items
-- ═══════════════════════════════════════════════════════════
IF NOT EXISTS (
    SELECT 1 FROM sys.columns
    WHERE name = 'busy_item_group_code'
      AND object_id = OBJECT_ID('dbo.menu_items')
)
BEGIN
    ALTER TABLE dbo.menu_items
    ADD busy_item_group_code   NVARCHAR(50)    NULL,
        busy_hsn_code          NVARCHAR(20)    NULL,
        busy_unit              NVARCHAR(20)    NULL,
        busy_purchase_rate     DECIMAL(10, 2)  NULL,
        busy_mrp               DECIMAL(10, 2)  NULL,
        busy_alias             NVARCHAR(100)   NULL;
    PRINT '✓ Added BUSY metadata columns to menu_items';
END
GO

-- ═══════════════════════════════════════════════════════════
-- Update settings for XML mode
-- ═══════════════════════════════════════════════════════════
DECLARE @new_settings TABLE (setting_key NVARCHAR(100), setting_value NVARCHAR(MAX), description NVARCHAR(300));

INSERT INTO @new_settings VALUES
    ('busy_xml_watch_enabled',     'true',                'Enable XML file auto-watch'),
    ('busy_xml_watch_interval_ms', '15000',               'Watch interval in milliseconds'),
    ('busy_xml_output_dir',        'C:\BUSY_Imports',     'Folder where BUSY exports XML files'),
    ('busy_xml_processed_dir',     'C:\BUSY_Processed',   'Folder to move processed files'),
    ('busy_xml_auto_process',      'true',                'Auto-process new files'),
    ('busy_xml_delete_processed',  'false',               'Delete files after processing'),
    ('busy_last_sync_at',          '',                    'Last successful sync timestamp'),
    ('busy_last_sync_count',       '0',                   'Number of items in last sync');

MERGE dbo.app_settings AS target
USING @new_settings AS src ON target.setting_key = src.setting_key
WHEN NOT MATCHED THEN
    INSERT (setting_key, setting_value, setting_group, description)
    VALUES (src.setting_key, src.setting_value, 'busy_db', src.description);
GO

PRINT '✓ XML settings added';
PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  BUSY XML SETUP COMPLETE';
PRINT '═══════════════════════════════════════════════════';
GO