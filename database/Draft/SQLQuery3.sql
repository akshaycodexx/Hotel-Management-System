USE RestaurantMS;
GO

SELECT r.id, r.status, r.approved_at, ds.business_date, CONVERT(DATE, GETUTCDATE()) AS today_utc
FROM dbo.order_rounds r
JOIN dbo.dining_sessions ds ON ds.id = r.session_id
WHERE r.status IN ('Approved','Accepted','Preparing','Ready','Served');
GO

SELECT * FROM dbo.vw_KitchenQueue;
GO
/*
SELECT * FROM dbo.vw_KitchenQueue;
EXEC sp_helptext 'dbo.vw_KitchenQueue';
SELECT OBJECT_DEFINITION(OBJECT_ID('dbo.vw_KitchenQueue')) AS full_definition;
SELECT * FROM dbo.vw_KitchenQueue;
*/
