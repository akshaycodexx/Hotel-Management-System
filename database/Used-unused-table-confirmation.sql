-- Replace 'table_name_here' with the table you want to check
SELECT COUNT(*) AS row_count FROM dbo.app_settings;

-- Then search your PHP codebase for references:
-- (run this in your project folder via terminal, not SQL)
-- grep -r "table_name_here" backend/src/