USE RestaurantMS;
GO

BEGIN TRANSACTION;

-- 1. Payment records tied to sessions
DELETE FROM dbo.payment_records;

-- 2. Round items
DELETE FROM dbo.round_items;

-- 3. Notifications tied to rounds or sessions
DELETE FROM dbo.notifications
WHERE related_entity IN ('round', 'session');

-- 4. Audit logs tied to sessions/rounds
DELETE FROM dbo.audit_logs
WHERE session_id IS NOT NULL OR round_id IS NOT NULL;

-- 5. Order rounds
DELETE FROM dbo.order_rounds;

-- 6. Dining sessions
DELETE FROM dbo.dining_sessions;

-- 7. Reset every table's status to Available
UPDATE dbo.tables
SET status = 'Available',
    updated_at = GETUTCDATE();

COMMIT TRANSACTION;