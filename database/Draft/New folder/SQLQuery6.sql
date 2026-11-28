USE RestaurantMS;
GO

-- Ensure busy_access_path is a folder (no filename)
UPDATE dbo.app_settings
SET setting_value = 'C:\BusyWin\DATA\COMP0001',
    updated_at = GETUTCDATE()
WHERE setting_key = 'busy_access_path';

-- Verify
SELECT setting_key, setting_value
FROM dbo.app_settings
WHERE setting_key LIKE 'busy_access%';