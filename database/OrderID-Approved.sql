ALTER VIEW dbo.vw_KitchenQueue AS
SELECT
    ornd.id                     AS round_id,
    ornd.round_code,
    ornd.session_id,
    ornd.round_number,
    ornd.status,
    ornd.special_instructions,
    ornd.locked_at,
    ornd.approved_at,
    ornd.kitchen_accepted_at,
    ornd.prepared_at,
    ornd.ready_at,
    ornd.round_subtotal,
    ds.customer_name,
    ds.session_code,
    t.id                        AS table_id,
    t.table_code,
    t.table_name,
    -- Priority: waiting >= 15 min since approval
    CASE
        WHEN DATEDIFF(MINUTE, ornd.approved_at, GETUTCDATE()) >= 15
        THEN 1
        ELSE 0
    END                         AS is_priority,
    DATEDIFF(MINUTE, ornd.approved_at, GETUTCDATE())
                                AS time_since_approval
FROM order_rounds ornd
JOIN dining_sessions ds  ON ds.id  = ornd.session_id
JOIN [tables] t          ON t.id   = ds.table_id
WHERE ornd.status IN (
    'Approved',
    'Accepted',
    'Preparing',
    'Ready',
    'Served'
)
AND ds.business_date = CONVERT(DATE, GETUTCDATE());
GO