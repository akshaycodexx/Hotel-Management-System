ALTER TABLE dbo.users
ADD busy_waiter_name NVARCHAR(200) NULL;
GO

-- Enforce uniqueness only among rows that actually have a waiter linked
-- (NULLs are excluded automatically by a filtered index, so Admin/Accountant/
-- Kitchen Staff users with no busy_waiter_name never collide)
CREATE UNIQUE INDEX UX_users_busy_waiter_name
ON dbo.users (busy_waiter_name)
WHERE busy_waiter_name IS NOT NULL;
GO