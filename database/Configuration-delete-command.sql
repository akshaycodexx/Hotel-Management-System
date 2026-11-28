USE RestaurantMS;
GO

-- Clear existing busy config
DELETE FROM dbo.app_settings WHERE setting_key LIKE 'busy_%';
PRINT '✅ Cleared all Busy configuration';

-- Verify clean state
SELECT * FROM dbo.app_settings WHERE setting_key LIKE 'busy_%';
-- Should return 0 rows
GO