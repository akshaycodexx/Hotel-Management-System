-- ═══════════════════════════════════════════════════════════
-- STEP 6: Seed Default Data
-- Passwords: All are "admin123" (bcrypt hashed)
-- ═══════════════════════════════════════════════════════════

USE RestaurantMS;
GO

SET NOCOUNT ON;
PRINT 'Seeding default data...';
GO

-- ═══ USERS ═══
IF NOT EXISTS (SELECT 1 FROM dbo.users WHERE email = 'admin@restaurant.com')
BEGIN
    INSERT INTO dbo.users (id, name, email, password_hash, role, is_active) VALUES
    ('A1000000-0000-0000-0000-000000000001', 'Admin User',
     'admin@restaurant.com',
     '$2y$10$cFYFFEn/R7AvadmX8qlWUecQLjF9N.EBYZF6RykYvKQdSfnNEBHQO',
     'Admin', 1),

    ('A2000000-0000-0000-0000-000000000002', 'Ravi Kumar',
     'accountant@restaurant.com',
     '$2y$10$cFYFFEn/R7AvadmX8qlWUecQLjF9N.EBYZF6RykYvKQdSfnNEBHQO',
     'Accountant', 1),

    ('A3000000-0000-0000-0000-000000000003', 'Chef Sharma',
     'kitchen@restaurant.com',
     '$2y$10$cFYFFEn/R7AvadmX8qlWUecQLjF9N.EBYZF6RykYvKQdSfnNEBHQO',
     'Kitchen Staff', 1),

    ('A4000000-0000-0000-0000-000000000004', 'Amit Waiter',
     'waiter@restaurant.com',
     '$2y$10$cFYFFEn/R7AvadmX8qlWUecQLjF9N.EBYZF6RykYvKQdSfnNEBHQO',
     'Waiter', 1);

    PRINT 'Seeded 4 users';
END
GO

-- ═══ TABLES ═══
IF NOT EXISTS (SELECT 1 FROM dbo.tables WHERE table_code = 'T01')
BEGIN
    INSERT INTO dbo.tables (table_code, table_name, capacity, location) VALUES
    ('T01', 'Table 1',  4, 'Indoor'),
    ('T02', 'Table 2',  4, 'Indoor'),
    ('T03', 'Table 3',  2, 'Indoor'),
    ('T04', 'Table 4',  6, 'Indoor'),
    ('T05', 'Table 5',  4, 'Outdoor'),
    ('T06', 'Table 6',  4, 'Outdoor'),
    ('T07', 'Table 7',  8, 'Private Room'),
    ('T08', 'Table 8',  2, 'Bar');

    PRINT 'Seeded 8 tables';
END
GO

-- ═══ APP SETTINGS ═══
IF NOT EXISTS (SELECT 1 FROM dbo.app_settings WHERE setting_key = 'restaurant_name')
BEGIN
    INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group, description) VALUES
    ('restaurant_name',     'Restaurant Name',           'general',  'Display name'),
    ('restaurant_address',  '123 Main Street, City',     'general',  'Physical address'),
    ('restaurant_phone',    '+91 98765 43210',           'general',  'Contact number'),
    ('restaurant_gst',      '22AAAAA0000A1Z5',           'general',  'GST Number'),
    ('tax_rate',            '0.05',                      'billing',  'Default GST rate 5%'),
    ('currency_symbol',     '₹',                         'billing',  'Currency symbol'),
    ('currency_code',       'INR',                       'billing',  'Currency code'),
    ('busy_api_url',        'http://192.168.1.100:8080', 'busy',     'BUSY API base URL'),
    ('busy_company_code',   'RESTAURANT01',              'busy',     'BUSY company code'),
    ('busy_api_key',        '',                          'busy',     'BUSY API key'),
    ('busy_enabled',        'false',                     'busy',     'Enable BUSY integration'),
    ('busy_auto_sync',      'true',                      'busy',     'Auto sync on round lock'),
    ('kitchen_warn_min',    '15',                        'kitchen',  'Warning threshold minutes'),
    ('kitchen_danger_min',  '25',                        'kitchen',  'Danger threshold minutes'),
    ('approval_alert_min',  '5',                         'ops',      'Approval pending alert'),
    ('session_idle_min',    '30',                        'ops',      'Session idle warning');

    PRINT 'Seeded 16 app settings';
END
GO

-- ═══ SAMPLE MENU ITEMS (for testing before BUSY sync) ═══
IF NOT EXISTS (SELECT 1 FROM dbo.menu_items WHERE busy_item_id = 'BUSY-001')
BEGIN
    INSERT INTO dbo.menu_items (
        busy_item_id, name, category, price, description,
        is_available, is_vegetarian, preparation_time, sort_order
    ) VALUES
    -- Starters
    ('BUSY-001', 'Paneer Tikka',       'Starters',    280.00,
     'Grilled cottage cheese with spices',        1, 1, 15, 1),
    ('BUSY-002', 'Chicken Tikka',      'Starters',    320.00,
     'Marinated chicken cooked in tandoor',       1, 0, 20, 2),
    ('BUSY-003', 'Veg Spring Roll',    'Starters',    180.00,
     'Crispy rolls with vegetable filling',       1, 1, 10, 3),

    -- Main Course
    ('BUSY-101', 'Butter Chicken',     'Main Course', 380.00,
     'Creamy tomato-based chicken curry',         1, 0, 25, 1),
    ('BUSY-102', 'Paneer Butter Masala','Main Course',320.00,
     'Cottage cheese in rich tomato gravy',       1, 1, 20, 2),
    ('BUSY-103', 'Dal Makhani',        'Main Course', 240.00,
     'Slow-cooked black lentils',                 1, 1, 20, 3),
    ('BUSY-104', 'Chicken Biryani',    'Main Course', 340.00,
     'Aromatic basmati rice with chicken',        1, 0, 30, 4),

    -- Breads
    ('BUSY-201', 'Butter Naan',        'Breads',       60.00,
     'Soft leavened bread with butter',           1, 1, 8, 1),
    ('BUSY-202', 'Garlic Naan',        'Breads',       70.00,
     'Naan topped with garlic',                   1, 1, 8, 2),
    ('BUSY-203', 'Tandoori Roti',      'Breads',       40.00,
     'Whole wheat flatbread',                     1, 1, 6, 3),

    -- Desserts
    ('BUSY-301', 'Gulab Jamun',        'Desserts',    120.00,
     'Sweet milk dumplings in syrup',             1, 1, 5, 1),
    ('BUSY-302', 'Rasmalai',           'Desserts',    150.00,
     'Cottage cheese in sweetened milk',          1, 1, 5, 2),

    -- Beverages
    ('BUSY-401', 'Fresh Lime Soda',    'Beverages',    80.00,
     'Fresh lime with soda',                      1, 1, 3, 1),
    ('BUSY-402', 'Sweet Lassi',        'Beverages',   100.00,
     'Sweet yogurt drink',                        1, 1, 3, 2),
    ('BUSY-403', 'Masala Chai',        'Beverages',    50.00,
     'Indian spiced tea',                         1, 1, 5, 3);

    PRINT 'Seeded 15 sample menu items';
END
GO

-- ═══ MENU CATEGORIES ═══
IF NOT EXISTS (SELECT 1 FROM dbo.menu_categories WHERE name = 'Starters')
BEGIN
    INSERT INTO dbo.menu_categories (name, display_name, icon, sort_order) VALUES
    ('Starters',    'Starters',     '🥗', 1),
    ('Main Course', 'Main Course',  '🍛', 2),
    ('Breads',      'Breads',       '🫓', 3),
    ('Desserts',    'Desserts',     '🍰', 4),
    ('Beverages',   'Beverages',    '🥤', 5);

    PRINT 'Seeded 5 menu categories';
END
GO

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  STEP 6 COMPLETE - Default data seeded';
PRINT '═══════════════════════════════════════════════════';
PRINT '';
PRINT '  Login credentials for testing:';
PRINT '  ├─ admin@restaurant.com      / admin123 (Admin)';
PRINT '  ├─ accountant@restaurant.com / admin123 (Accountant)';
PRINT '  ├─ kitchen@restaurant.com    / admin123 (Kitchen)';
PRINT '  └─ waiter@restaurant.com     / admin123 (Waiter)';
PRINT '═══════════════════════════════════════════════════';
GO