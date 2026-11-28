USE RestaurantMS;

-- Add BDS password setting if missing
IF NOT EXISTS (SELECT 1 FROM dbo.app_settings WHERE setting_key = 'busy_access_password')
    INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group, description)
    VALUES ('busy_access_password', 'HelloWorld', 'busy_db', 'BUSY BDS database password');

-- Add BDS file path if missing
IF NOT EXISTS (SELECT 1 FROM dbo.app_settings WHERE setting_key = 'busy_access_path')
    INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group, description)
    VALUES ('busy_access_path', 'C:\BusyWin\DATA\COMP0001\db.bds', 'busy_db', 'BUSY BDS file path');

PRINT '✓ BDS settings added';