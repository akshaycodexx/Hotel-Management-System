-- Set Busy Access DB path
MERGE INTO dbo.app_settings AS target
USING (VALUES
    ('busy_access_path', 'C:\BusyWin\DATA\COMP0001\db.bds', 'busy_db'),
    ('busy_access_password', 'ILoveMyINDIA', 'busy_db')
) AS source (setting_key, setting_value, setting_group)
ON target.setting_key = source.setting_key
WHEN MATCHED THEN
    UPDATE SET setting_value = source.setting_value, updated_at = GETUTCDATE()
WHEN NOT MATCHED THEN
    INSERT (setting_key, setting_value, setting_group)
    VALUES (source.setting_key, source.setting_value, source.setting_group);

-- Verify
SELECT setting_key, setting_value 
FROM dbo.app_settings 
WHERE setting_key LIKE 'busy_access%';