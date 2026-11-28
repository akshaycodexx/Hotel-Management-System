-- ═══════════════════════════════════════════════════════════
-- STEP 5: Create Views
-- ═══════════════════════════════════════════════════════════

USE RestaurantMS;
GO

SET NOCOUNT ON;
PRINT 'Creating views...';
GO

-- ═══ vw_ActiveSessions ═══
CREATE OR ALTER VIEW dbo.vw_ActiveSessions AS
SELECT
    ds.id, ds.session_code, ds.table_id,
    t.table_code, t.table_name, t.capacity,
    ds.customer_name, ds.customer_phone, ds.business_date, ds.status,
    ds.busy_sales_order_ref, ds.busy_invoice_ref, ds.busy_sync_status,
    ds.subtotal, ds.tax_amount, ds.discount_amount, ds.grand_total,
    ds.payment_status, ds.payment_method,
    ds.opened_at, ds.billed_at, ds.closed_at,
    DATEDIFF(MINUTE, ds.opened_at, GETUTCDATE()) AS elapsed_minutes,
    (SELECT COUNT(*) FROM dbo.order_rounds WHERE session_id = ds.id) AS order_rounds_count,
    (SELECT MAX(created_at) FROM dbo.order_rounds WHERE session_id = ds.id) AS last_activity
FROM dbo.dining_sessions ds
JOIN dbo.tables t ON t.id = ds.table_id
WHERE ds.status NOT IN ('Archived');
GO
PRINT 'View 1/4: vw_ActiveSessions';
GO

-- ═══ vw_KitchenQueue ═══
CREATE OR ALTER VIEW dbo.vw_KitchenQueue AS
SELECT
    ornd.id AS round_id, ornd.round_code, ornd.session_id, ornd.round_number,
    ornd.status, ornd.special_instructions,
    ornd.locked_at, ornd.approved_at, ornd.kitchen_accepted_at,
    ornd.prepared_at, ornd.ready_at, ornd.round_subtotal,
    ds.customer_name, ds.session_code,
    t.id AS table_id, t.table_code, t.table_name,
    CASE WHEN DATEDIFF(MINUTE, ornd.approved_at, GETUTCDATE()) >= 15
         THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS is_priority,
    ISNULL(DATEDIFF(MINUTE, ornd.approved_at, GETUTCDATE()), 0) AS time_since_approval
FROM dbo.order_rounds ornd
JOIN dbo.dining_sessions ds ON ds.id = ornd.session_id
JOIN dbo.tables t ON t.id = ds.table_id
WHERE ornd.status IN ('In Kitchen Queue', 'Accepted', 'Preparing', 'Ready', 'Served')
  AND ds.business_date = CAST(GETUTCDATE() AS DATE);
GO
PRINT 'View 2/4: vw_KitchenQueue';
GO

-- ═══ vw_DailySalesSummary ═══
CREATE OR ALTER VIEW dbo.vw_DailySalesSummary AS
SELECT
    ds.business_date,
    COUNT(DISTINCT ds.id) AS total_sessions,
    COUNT(DISTINCT ornd.id) AS total_rounds,
    ISNULL(SUM(ds.subtotal), 0) AS total_subtotal,
    ISNULL(SUM(ds.tax_amount), 0) AS total_tax,
    ISNULL(SUM(ds.discount_amount), 0) AS total_discount,
    ISNULL(SUM(ds.grand_total), 0) AS total_revenue,
    CASE WHEN COUNT(DISTINCT ds.id) > 0
         THEN ISNULL(SUM(ds.grand_total), 0) / COUNT(DISTINCT ds.id)
         ELSE 0 END AS avg_order_value
FROM dbo.dining_sessions ds
LEFT JOIN dbo.order_rounds ornd
    ON ornd.session_id = ds.id AND ornd.status NOT IN ('Rejected', 'Draft')
WHERE ds.status IN ('Closed', 'Archived') AND ds.payment_status = 'Completed'
GROUP BY ds.business_date;
GO
PRINT 'View 3/4: vw_DailySalesSummary';
GO

-- ═══ vw_PendingApprovals ═══
CREATE OR ALTER VIEW dbo.vw_PendingApprovals AS
SELECT
    ornd.id, ornd.round_code, ornd.session_id, ornd.round_number,
    ornd.status, ornd.special_instructions, ornd.round_subtotal, ornd.locked_at,
    ISNULL(DATEDIFF(MINUTE, ornd.locked_at, GETUTCDATE()), 0) AS waiting_minutes,
    ds.customer_name, ds.customer_phone, ds.session_code,
    t.table_code, t.table_name
FROM dbo.order_rounds ornd
JOIN dbo.dining_sessions ds ON ds.id = ornd.session_id
JOIN dbo.tables t ON t.id = ds.table_id
WHERE ornd.status = 'Pending Approval'
  AND ds.business_date = CAST(GETUTCDATE() AS DATE);
GO
PRINT 'View 4/4: vw_PendingApprovals';
GO

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  STEP 5 COMPLETE - All 4 views created';
PRINT '═══════════════════════════════════════════════════';
GO