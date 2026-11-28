USE RestaurantMS;
GO

-- Update BUSY config to use XML file mode
UPDATE dbo.app_settings
SET setting_value = 'xml_files',
    updated_at = GETUTCDATE()
WHERE setting_key = 'busy_db_type';

-- Set the XML watch folder
UPDATE dbo.app_settings
SET setting_value = 'C:\BUSY_Imports',
    updated_at = GETUTCDATE()
WHERE setting_key = 'busy_xml_output_dir';

-- Ensure processed dir exists
IF NOT EXISTS (SELECT 1 FROM dbo.app_settings WHERE setting_key = 'busy_xml_processed_dir')
    INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group)
    VALUES ('busy_xml_processed_dir', 'C:\BUSY_Processed', 'busy_db');
ELSE
    UPDATE dbo.app_settings
    SET setting_value = 'C:\BUSY_Processed'
    WHERE setting_key = 'busy_xml_processed_dir';

-- Enable auto-watch
IF NOT EXISTS (SELECT 1 FROM dbo.app_settings WHERE setting_key = 'busy_xml_watch_enabled')
    INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group)
    VALUES ('busy_xml_watch_enabled', 'true', 'busy_db');
ELSE
    UPDATE dbo.app_settings
    SET setting_value = 'true'
    WHERE setting_key = 'busy_xml_watch_enabled';

-- Set watch interval
IF NOT EXISTS (SELECT 1 FROM dbo.app_settings WHERE setting_key = 'busy_xml_watch_interval_ms')
    INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group)
    VALUES ('busy_xml_watch_interval_ms', '10000', 'busy_db');

-- Clear pending test jobs
UPDATE dbo.busy_sync_queue
SET status = 'cancelled'
WHERE operation = 'test_connection' AND status = 'pending';

PRINT '✓ BUSY config updated to XML file mode';

-- Verify
SELECT setting_key, setting_value
FROM dbo.app_settings
WHERE setting_key LIKE 'busy_%'
ORDER BY setting_key;