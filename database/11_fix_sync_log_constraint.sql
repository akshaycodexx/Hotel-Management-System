USE RestaurantMS;
GO

PRINT 'Fixing busy_sync_log entity_type constraint...';

-- Drop the old constraint
IF EXISTS (
    SELECT * FROM sys.check_constraints
    WHERE name = 'CK_busy_sync_log_entity'
)
    ALTER TABLE dbo.busy_sync_log DROP CONSTRAINT CK_busy_sync_log_entity;

-- Add updated constraint that allows 'config'
ALTER TABLE dbo.busy_sync_log
ADD CONSTRAINT CK_busy_sync_log_entity CHECK (
    entity_type IN (
        'session', 'round', 'payment',
        'menu', 'stock', 'customer',
        'config', 'menu_sync'
    )
);

PRINT '✓ Constraint updated';

go

-- Also fix sp_FailBusyJob to handle test_connection gracefully
CREATE OR ALTER PROCEDURE dbo.sp_FailBusyJob
    @job_id             UNIQUEIDENTIFIER,
    @error_message      NVARCHAR(2000)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @attempt_count INT;
    DECLARE @max_attempts INT;
    DECLARE @entity_type NVARCHAR(30);
    DECLARE @entity_id NVARCHAR(50);
    DECLARE @operation NVARCHAR(50);

    SELECT
        @attempt_count = attempt_count,
        @max_attempts = max_attempts,
        @entity_type = entity_type,
        @entity_id = entity_id,
        @operation = operation
    FROM dbo.busy_sync_queue
    WHERE id = @job_id;

    IF @attempt_count >= @max_attempts
    BEGIN
        UPDATE dbo.busy_sync_queue
        SET status = 'failed',
            error_message = @error_message,
            updated_at = GETUTCDATE()
        WHERE id = @job_id;

        IF @entity_type = 'session'
        BEGIN
            UPDATE dbo.dining_sessions
            SET busy_sync_status = 'failed',
                busy_sync_error = @error_message,
                updated_at = GETUTCDATE()
            WHERE id = TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        END
        ELSE IF @entity_type = 'round'
        BEGIN
            UPDATE dbo.order_rounds
            SET busy_sync_status = 'failed',
                busy_sync_error = @error_message,
                updated_at = GETUTCDATE()
            WHERE id = TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        END
    END
    ELSE
    BEGIN
        DECLARE @delay_seconds INT = POWER(2, @attempt_count) * 30;
        IF @delay_seconds > 3600 SET @delay_seconds = 3600;

        UPDATE dbo.busy_sync_queue
        SET status = 'pending',
            error_message = @error_message,
            next_attempt_at = DATEADD(SECOND, @delay_seconds, GETUTCDATE()),
            picked_by = NULL,
            picked_at = NULL,
            updated_at = GETUTCDATE()
        WHERE id = @job_id;
    END

    -- Log failure — safely handle 'config' entity type
    BEGIN TRY
        INSERT INTO dbo.busy_sync_log (
            entity_type, entity_id, action,
            status, error_message, attempt_count
        )
        VALUES (
            @entity_type, @entity_id, @operation,
            'failed', @error_message, @attempt_count
        );
    END TRY
    BEGIN CATCH
        -- Ignore log failures — don't cascade
        PRINT 'Warning: Could not log to busy_sync_log: ' + ERROR_MESSAGE();
    END CATCH
END
GO

PRINT '✓ sp_FailBusyJob updated to be resilient';
GO