use RestaurantMS;
GO
SELECT
    id,
    username,
    role,
    is_active,
    busy_waiter_name,
    assigned_by,
    assigned_at,
    last_login_at,
    updated_at
FROM dbo.user_roles
ORDER BY updated_at DESC;