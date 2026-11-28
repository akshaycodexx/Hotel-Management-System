USE RestaurantMS;
GO

SET NOCOUNT ON;
PRINT 'Creating BUSY middleware queue infrastructure...';
GO

-- ═══════════════════════════════════════════════════════════
-- TABLE: busy_sync_queue
-- Message queue between backend and middleware
-- ═══════════════════════════════════════════════════════════
IF OBJECT_ID('dbo.busy_sync_queue', 'U') IS NOT NULL
    DROP TABLE dbo.busy_sync_queue;
GO

CREATE TABLE dbo.busy_sync_queue (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),

    -- What to sync
    operation           NVARCHAR(50)        NOT NULL,
    entity_type         NVARCHAR(30)        NOT NULL,
    entity_id           NVARCHAR(50)        NOT NULL,

    -- Payload to send to BUSY (JSON)
    payload             NVARCHAR(MAX)       NULL,

    -- Processing state
    status              NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    priority            INT                 NOT NULL DEFAULT 5,

    -- Retry tracking
    attempt_count       INT                 NOT NULL DEFAULT 0,
    max_attempts        INT                 NOT NULL DEFAULT 5,
    next_attempt_at     DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    last_attempt_at     DATETIME2           NULL,

    -- Results
    busy_reference      NVARCHAR(200)       NULL,
    response_data       NVARCHAR(MAX)       NULL,
    error_message       NVARCHAR(2000)      NULL,

    -- Middleware tracking
    picked_by           NVARCHAR(100)       NULL,
    picked_at           DATETIME2           NULL,
    completed_at        DATETIME2           NULL,

    -- Metadata
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_sync_queue PRIMARY KEY (id),
    CONSTRAINT CK_bsq_operation CHECK (
        operation IN (
            'create_sales_order',
            'append_items',
            'remove_items',
            'finalize_invoice',
            'sync_menu',
            'fetch_stock_update',
            'fetch_customer_data'
        )
    ),
    CONSTRAINT CK_bsq_entity_type CHECK (
        entity_type IN (
            'session', 'round', 'payment',
            'menu', 'stock', 'customer'
        )
    ),
    CONSTRAINT CK_bsq_status CHECK (
        status IN (
            'pending',
            'processing',
            'completed',
            'failed',
            'cancelled',
            'requires_manual_review'
        )
    ),
    CONSTRAINT CK_bsq_priority CHECK (priority BETWEEN 1 AND 10)
);
GO

-- Indexes for fast middleware queue polling
CREATE NONCLUSTERED INDEX IX_bsq_pending
    ON dbo.busy_sync_queue (status, priority, next_attempt_at)
    INCLUDE (id, operation, entity_type, entity_id, attempt_count)
    WHERE status = 'pending';
GO

CREATE NONCLUSTERED INDEX IX_bsq_entity
    ON dbo.busy_sync_queue (entity_type, entity_id, created_at DESC);
GO

CREATE NONCLUSTERED INDEX IX_bsq_failed
    ON dbo.busy_sync_queue (status, last_attempt_at)
    WHERE status = 'failed';
GO

PRINT '✓ Table busy_sync_queue created';
GO

-- ═══════════════════════════════════════════════════════════
-- TABLE: busy_inbound_queue
-- Messages FROM BUSY TO the system (stock updates, etc)
-- ═══════════════════════════════════════════════════════════
IF OBJECT_ID('dbo.busy_inbound_queue', 'U') IS NOT NULL
    DROP TABLE dbo.busy_inbound_queue;
GO

CREATE TABLE dbo.busy_inbound_queue (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    message_type        NVARCHAR(50)        NOT NULL,
    payload             NVARCHAR(MAX)       NOT NULL,
    source              NVARCHAR(100)       NOT NULL DEFAULT 'busy_middleware',
    processed           BIT                 NOT NULL DEFAULT 0,
    processed_at        DATETIME2           NULL,
    error_message       NVARCHAR(1000)      NULL,
    received_at         DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_inbound_queue PRIMARY KEY (id)
);
GO

CREATE NONCLUSTERED INDEX IX_biq_unprocessed
    ON dbo.busy_inbound_queue (processed, received_at)
    WHERE processed = 0;
GO

PRINT '✓ Table busy_inbound_queue created';
GO

-- ═══════════════════════════════════════════════════════════
-- STORED PROCEDURE: sp_EnqueueBusySyncJob
-- Backend calls this to add a job to the queue
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER PROCEDURE dbo.sp_EnqueueBusySyncJob
    @operation      NVARCHAR(50),
    @entity_type    NVARCHAR(30),
    @entity_id      NVARCHAR(50),
    @payload        NVARCHAR(MAX)  = NULL,
    @priority       INT            = 5,
    @max_attempts   INT            = 5
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @job_id UNIQUEIDENTIFIER = NEWID();

    -- Check if identical pending job already exists
    IF EXISTS (
        SELECT 1 FROM dbo.busy_sync_queue
        WHERE operation = @operation
          AND entity_type = @entity_type
          AND entity_id = @entity_id
          AND status IN ('pending', 'processing')
    )
    BEGIN
        -- Return existing job instead of creating duplicate
        SELECT TOP 1 id AS job_id, 'duplicate' AS action
        FROM dbo.busy_sync_queue
        WHERE operation = @operation
          AND entity_type = @entity_type
          AND entity_id = @entity_id
          AND status IN ('pending', 'processing')
        ORDER BY created_at DESC;
        RETURN;
    END

    INSERT INTO dbo.busy_sync_queue (
        id, operation, entity_type, entity_id,
        payload, priority, max_attempts
    ) VALUES (
        @job_id, @operation, @entity_type, @entity_id,
        @payload, @priority, @max_attempts
    );

    SELECT @job_id AS job_id, 'created' AS action;
END
GO
PRINT '✓ Procedure sp_EnqueueBusySyncJob created';
GO

-- ═══════════════════════════════════════════════════════════
-- STORED PROCEDURE: sp_ClaimNextBusyJob
-- Middleware calls this to pick a job (thread-safe)
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER PROCEDURE dbo.sp_ClaimNextBusyJob
    @worker_id      NVARCHAR(100)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @job_id UNIQUEIDENTIFIER;

    -- Use UPDLOCK + READPAST to atomically claim ONE job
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

    IF @job_id IS NOT NULL
    BEGIN
        SELECT * FROM dbo.busy_sync_queue WHERE id = @job_id;
    END
END
GO
PRINT '✓ Procedure sp_ClaimNextBusyJob created';
GO

-- ═══════════════════════════════════════════════════════════
-- STORED PROCEDURE: sp_CompleteBusyJob
-- Middleware calls this after successful processing
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER PROCEDURE dbo.sp_CompleteBusyJob
    @job_id             UNIQUEIDENTIFIER,
    @busy_reference     NVARCHAR(200) = NULL,
    @response_data      NVARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @operation NVARCHAR(50);
        DECLARE @entity_type NVARCHAR(30);
        DECLARE @entity_id NVARCHAR(50);

        SELECT
            @operation = operation,
            @entity_type = entity_type,
            @entity_id = entity_id
        FROM dbo.busy_sync_queue
        WHERE id = @job_id;

        -- Mark job completed
        UPDATE dbo.busy_sync_queue
        SET status = 'completed',
            busy_reference = @busy_reference,
            response_data = @response_data,
            completed_at = GETUTCDATE(),
            error_message = NULL,
            updated_at = GETUTCDATE()
        WHERE id = @job_id;

        -- Update source entity based on operation type
        IF @operation = 'create_sales_order' AND @entity_type = 'session'
        BEGIN
            UPDATE dbo.dining_sessions
            SET busy_sales_order_ref = @busy_reference,
                busy_sync_status = 'synced',
                busy_sync_error = NULL,
                busy_synced_at = GETUTCDATE(),
                updated_at = GETUTCDATE()
            WHERE id = TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        END
        ELSE IF @operation = 'append_items' AND @entity_type = 'round'
        BEGIN
            UPDATE dbo.order_rounds
            SET busy_sync_status = 'synced',
                busy_sync_error = NULL,
                busy_synced_at = GETUTCDATE(),
                updated_at = GETUTCDATE()
            WHERE id = TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        END
        ELSE IF @operation = 'finalize_invoice' AND @entity_type = 'payment'
        BEGIN
            UPDATE dbo.dining_sessions
            SET busy_invoice_ref = @busy_reference,
                busy_sync_status = 'synced',
                busy_synced_at = GETUTCDATE(),
                updated_at = GETUTCDATE()
            WHERE id = TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        END

        -- Log to busy_sync_log for audit
        INSERT INTO dbo.busy_sync_log (
            entity_type, entity_id, action,
            response_data, status, busy_ref, attempt_count
        )
        SELECT
            entity_type, entity_id, operation,
            @response_data, 'success', @busy_reference, attempt_count
        FROM dbo.busy_sync_queue WHERE id = @job_id;

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
PRINT '✓ Procedure sp_CompleteBusyJob created';
GO

-- ═══════════════════════════════════════════════════════════
-- STORED PROCEDURE: sp_FailBusyJob
-- Middleware calls this on failure
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER PROCEDURE dbo.sp_FailBusyJob
    @job_id             UNIQUEIDENTIFIER,
    @error_message      NVARCHAR(2000)
AS
BEGIN
    SET NOCOUNT ON;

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
        -- Max retries reached - mark as permanently failed
        UPDATE dbo.busy_sync_queue
        SET status = 'failed',
            error_message = @error_message,
            updated_at = GETUTCDATE()
        WHERE id = @job_id;

        -- Update source entity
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
        -- Reschedule with exponential backoff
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

    -- Log failure
    INSERT INTO dbo.busy_sync_log (
        entity_type, entity_id, action,
        status, error_message, attempt_count
    )
    VALUES (
        @entity_type, @entity_id, @operation,
        'failed', @error_message, @attempt_count
    );
END
GO
PRINT '✓ Procedure sp_FailBusyJob created';
GO

-- ═══════════════════════════════════════════════════════════
-- VIEW: vw_BusyQueueStats
-- Dashboard for monitoring the queue
-- ═══════════════════════════════════════════════════════════
CREATE OR ALTER VIEW dbo.vw_BusyQueueStats AS
SELECT
    COUNT(*) AS total_jobs,
    SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
    SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) AS processing,
    SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
    SUM(CASE WHEN status = 'requires_manual_review' THEN 1 ELSE 0 END) AS needs_review,
    SUM(CASE WHEN status = 'pending' AND next_attempt_at <= GETUTCDATE()
             THEN 1 ELSE 0 END) AS ready_now,
    MIN(CASE WHEN status = 'pending' THEN created_at END) AS oldest_pending,
    MAX(completed_at) AS last_completed
FROM dbo.busy_sync_queue
WHERE created_at >= DATEADD(DAY, -7, GETUTCDATE());
GO
PRINT '✓ View vw_BusyQueueStats created';
GO

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  BUSY MIDDLEWARE QUEUE READY';
PRINT '═══════════════════════════════════════════════════';
GO