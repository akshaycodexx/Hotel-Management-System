USE RestaurantMS;
GO

PRINT 'Resetting BUSY configuration...';

-- Delete old BUSY settings (they may have xml_only type)
DELETE FROM dbo.app_settings WHERE setting_group = 'busy_db';
DELETE FROM dbo.app_settings WHERE setting_key LIKE 'busy_%';

-- Insert fresh defaults
INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group, description) VALUES
    ('busy_db_type',       'msaccess',                                    'busy_db', 'Database type: sqlserver or msaccess'),
    ('busy_db_server',     'localhost',                                   'busy_db', 'SQL Server address'),
    ('busy_db_port',       '',                                            'busy_db', 'SQL Server port'),
    ('busy_db_instance',   '',                                            'busy_db', 'SQL Server instance name'),
    ('busy_db_name',       '',                                            'busy_db', 'SQL Server database name'),
    ('busy_db_user',       'sa',                                          'busy_db', 'SQL Server username'),
    ('busy_db_password',   '',                                            'busy_db', 'SQL Server password'),
    ('busy_db_trust_cert', 'true',                                        'busy_db', 'Trust server certificate'),
    ('busy_access_path',   'C:\BusyWin\DATA\COMP0001\ODBC.accdb',        'busy_db', 'MS Access file path'),
    ('busy_access_password','',                                           'busy_db', 'MS Access password'),
    ('busy_company_code',  'COMP0001',                                    'busy_db', 'BUSY company code'),
    ('busy_xml_input_dir', 'C:\BUSY_Imports',                             'busy_db', 'XML import folder');

-- Clear old failed jobs to start fresh
DELETE FROM dbo.busy_sync_queue WHERE status IN ('failed', 'processing');

PRINT '✓ BUSY config reset complete';
PRINT '';
PRINT 'Now go to Admin → BUSY Integration and configure your settings.';
GO