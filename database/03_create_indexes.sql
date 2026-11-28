-- ═══════════════════════════════════════════════════════════
-- STEP 3: Create Performance Indexes
-- ═══════════════════════════════════════════════════════════

USE RestaurantMS;
GO

SET NOCOUNT ON;
PRINT 'Creating indexes...';
GO

-- ═══ dining_sessions indexes ═══
CREATE NONCLUSTERED INDEX IX_dining_sessions_lookup
    ON dbo.dining_sessions (table_id, customer_phone, business_date)
    INCLUDE (id, session_code, status, payment_status);
PRINT 'Index 1/15: IX_dining_sessions_lookup';
GO

CREATE NONCLUSTERED INDEX IX_dining_sessions_status
    ON dbo.dining_sessions (status)
    INCLUDE (id, table_id, customer_name, grand_total, opened_at);
PRINT 'Index 2/15: IX_dining_sessions_status';
GO

CREATE NONCLUSTERED INDEX IX_dining_sessions_date
    ON dbo.dining_sessions (business_date)
    INCLUDE (id, status, grand_total, payment_status);
PRINT 'Index 3/15: IX_dining_sessions_date';
GO

CREATE NONCLUSTERED INDEX IX_dining_sessions_payment
    ON dbo.dining_sessions (payment_status, business_date)
    INCLUDE (id, table_id, customer_name, grand_total)
    WHERE payment_status IN ('Pending', 'Partial');
PRINT 'Index 4/15: IX_dining_sessions_payment (filtered)';
GO

-- ═══ order_rounds indexes ═══
CREATE NONCLUSTERED INDEX IX_order_rounds_session
    ON dbo.order_rounds (session_id, round_number)
    INCLUDE (id, status, round_subtotal, locked_at);
PRINT 'Index 5/15: IX_order_rounds_session';
GO

CREATE NONCLUSTERED INDEX IX_order_rounds_status
    ON dbo.order_rounds (status, locked_at)
    INCLUDE (id, session_id, round_number, approved_at);
PRINT 'Index 6/15: IX_order_rounds_status';
GO

CREATE NONCLUSTERED INDEX IX_order_rounds_kitchen
    ON dbo.order_rounds (status, approved_at)
    INCLUDE (id, session_id, round_number, round_subtotal)
    WHERE status IN ('In Kitchen Queue', 'Accepted', 'Preparing', 'Ready');
PRINT 'Index 7/15: IX_order_rounds_kitchen (filtered)';
GO

CREATE NONCLUSTERED INDEX IX_order_rounds_pending
    ON dbo.order_rounds (status, locked_at)
    INCLUDE (id, session_id, round_number, round_subtotal)
    WHERE status = 'Pending Approval';
PRINT 'Index 8/15: IX_order_rounds_pending (filtered)';
GO

-- ═══ round_items indexes ═══
CREATE NONCLUSTERED INDEX IX_round_items_round
    ON dbo.round_items (round_id)
    INCLUDE (id, busy_item_id, item_name, quantity, line_total);
PRINT 'Index 9/15: IX_round_items_round';
GO

-- ═══ menu_items indexes ═══
CREATE NONCLUSTERED INDEX IX_menu_items_available
    ON dbo.menu_items (category, sort_order)
    INCLUDE (id, busy_item_id, name, price, is_vegetarian, image_url)
    WHERE is_available = 1;
PRINT 'Index 10/15: IX_menu_items_available (filtered)';
GO

-- ═══ busy_sync_log indexes ═══
CREATE NONCLUSTERED INDEX IX_busy_sync_retry
    ON dbo.busy_sync_log (status, entity_type, executed_at)
    INCLUDE (id, entity_id, action, attempt_count)
    WHERE status IN ('failed', 'retrying');
PRINT 'Index 11/15: IX_busy_sync_retry (filtered)';
GO

-- ═══ audit_logs indexes ═══
CREATE NONCLUSTERED INDEX IX_audit_logs_event
    ON dbo.audit_logs (event_type, created_at DESC)
    INCLUDE (id, session_id, performed_by_name);
PRINT 'Index 12/15: IX_audit_logs_event';
GO

CREATE NONCLUSTERED INDEX IX_audit_logs_session
    ON dbo.audit_logs (session_id, created_at DESC)
    INCLUDE (id, event_type, performed_by_name);
PRINT 'Index 13/15: IX_audit_logs_session';
GO

-- ═══ notifications indexes ═══
CREATE NONCLUSTERED INDEX IX_notifications_unread
    ON dbo.notifications (target_role, created_at DESC)
    INCLUDE (id, type, title, message, related_id)
    WHERE is_read = 0;
PRINT 'Index 14/15: IX_notifications_unread (filtered)';
GO

-- ═══ tables indexes ═══
CREATE NONCLUSTERED INDEX IX_tables_status
    ON dbo.tables (status)
    INCLUDE (id, table_code, table_name, capacity, location)
    WHERE is_active = 1;
PRINT 'Index 15/15: IX_tables_status (filtered)';
GO

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  STEP 3 COMPLETE - All 15 indexes created';
PRINT '═══════════════════════════════════════════════════';
GO