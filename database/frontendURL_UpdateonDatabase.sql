USE RestaurantMS;

-- Add frontend_url setting if not exists
IF NOT EXISTS (
    SELECT 1 FROM dbo.app_settings
    WHERE setting_key = 'frontend_url'
)
    INSERT INTO dbo.app_settings (
        setting_key, setting_value, setting_group, description
    )
    VALUES (
        'frontend_url',
        'http://localhost:5173',
        'general',
        'Frontend URL used for QR code generation'
    );
ELSE
    UPDATE dbo.app_settings
    SET setting_value = 'http://localhost:5173'
    WHERE setting_key = 'frontend_url';

PRINT '✓ frontend_url setting ready';