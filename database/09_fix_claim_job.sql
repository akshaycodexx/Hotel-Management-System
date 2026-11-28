USE RestaurantMS;
GO

SET NOCOUNT ON;
PRINT 'Fixing sp_ClaimNextBusyJob...';
GO

-- ═══════════════════════════════════════════════════════════
-- FIXED VERSION: Always returns a result set (empty if no jobs)
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER PROCEDURE dbo.sp_ClaimNextBusyJob
    @worker_id NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @job_id UNIQUEIDENTIFIER = NULL;

    -- Use UPDLOCK + READPAST for thread-safe claim
    ;WITH next_job AS (
        SELECT TOP 1 id
        FROM dbo.busy_sync_queue WITH (UPDLOCK, READPAST, ROWLOCK)
        WHERE status = 'pending'
          AND next_attempt_at <= GETUTCDATE()
        ORDER BY priority ASC, created_at ASC
    )
    UPDATE bsq
    SET status = 'processing',
        picked_by = @worker_id,
        picked_at = GETUTCDATE(),
        attempt_count = attempt_count + 1,
        last_attempt_at = GETUTCDATE(),
        updated_at = GETUTCDATE(),
        @job_id = bsq.id
    FROM dbo.busy_sync_queue bsq
    INNER JOIN next_job nj ON nj.id = bsq.id;

    -- Always return the same shape (empty result if no job)
    SELECT
        id,
        operation,
        entity_type,
        entity_id,
        payload,
        status,
        priority,
        attempt_count,
        max_attempts,
        next_attempt_at,
        last_attempt_at,
        busy_reference,
        picked_by,
        picked_at,
        created_at
    FROM dbo.busy_sync_queue
    WHERE id = @job_id;  -- If @job_id is NULL, returns 0 rows
END
GO

PRINT '✓ sp_ClaimNextBusyJob fixed';
GO