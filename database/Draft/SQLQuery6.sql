USE RestaurantMS;
GO

-- ═══════════════════════════════════════════════════════════════════════════
-- sp_ApproveRound — Accountant approves a locked/pending round
-- ═══════════════════════════════════════════════════════════════════════════

IF OBJECT_ID('dbo.sp_ApproveRound', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_ApproveRound;
GO

CREATE PROCEDURE dbo.sp_ApproveRound
    @round_id    UNIQUEIDENTIFIER,
    @approved_by UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @now         DATETIME2 = SYSUTCDATETIME();
    DECLARE @current_status NVARCHAR(50);
    DECLARE @session_id  UNIQUEIDENTIFIER;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- Validate round exists and get its current status
        SELECT @current_status = status,
               @session_id     = session_id
        FROM dbo.order_rounds WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @round_id;

        IF @current_status IS NULL
        BEGIN
            RAISERROR('Order round not found.', 16, 1);
            ROLLBACK TRANSACTION;
            RETURN;
        END;

        -- Only allow approval from Locked or Pending Approval status
        IF @current_status NOT IN ('Locked', 'Pending Approval')
        BEGIN
            RAISERROR(
                'Cannot approve round with status %s. Only Locked or Pending Approval rounds can be approved.',
                16, 1, @current_status
            );
            ROLLBACK TRANSACTION;
            RETURN;
        END;

        -- Update round → Approved
        UPDATE dbo.order_rounds
        SET status      = 'Approved',
            approved_by = @approved_by,
            approved_at = @now,
            updated_at  = @now
        WHERE id = @round_id;

        COMMIT TRANSACTION;

        -- Return the updated round
        SELECT
            id, round_code, session_id, round_number, status,
            special_instructions, round_subtotal,
            busy_sync_status,
            locked_at, approved_at, approved_by,
            created_at, updated_at
        FROM dbo.order_rounds
        WHERE id = @round_id;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        DECLARE @err_msg NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @err_sev INT = ERROR_SEVERITY();
        DECLARE @err_st  INT = ERROR_STATE();
        RAISERROR(@err_msg, @err_sev, @err_st);
    END CATCH
END
GO

-- ═══════════════════════════════════════════════════════════════════════════
-- sp_RejectRound — Accountant rejects a locked/pending round
-- ═══════════════════════════════════════════════════════════════════════════

IF OBJECT_ID('dbo.sp_RejectRound', 'P') IS NOT NULL
    DROP PROCEDURE dbo.sp_RejectRound;
GO

CREATE PROCEDURE dbo.sp_RejectRound
    @round_id         UNIQUEIDENTIFIER,
    @rejected_by      UNIQUEIDENTIFIER,
    @rejection_reason NVARCHAR(500),
    @rejection_code   NVARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @now            DATETIME2 = SYSUTCDATETIME();
    DECLARE @current_status NVARCHAR(50);

    BEGIN TRY
        BEGIN TRANSACTION;

        -- Validate round exists
        SELECT @current_status = status
        FROM dbo.order_rounds WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @round_id;

        IF @current_status IS NULL
        BEGIN
            RAISERROR('Order round not found.', 16, 1);
            ROLLBACK TRANSACTION;
            RETURN;
        END;

        -- Only allow rejection from Locked or Pending Approval status
        IF @current_status NOT IN ('Locked', 'Pending Approval')
        BEGIN
            RAISERROR(
                'Cannot reject round with status %s. Only Locked or Pending Approval rounds can be rejected.',
                16, 1, @current_status
            );
            ROLLBACK TRANSACTION;
            RETURN;
        END;

        -- Validate inputs
        IF @rejection_reason IS NULL OR LEN(LTRIM(RTRIM(@rejection_reason))) < 5
        BEGIN
            RAISERROR('Rejection reason must be at least 5 characters.', 16, 1);
            ROLLBACK TRANSACTION;
            RETURN;
        END;

        IF @rejection_code IS NULL OR LEN(LTRIM(RTRIM(@rejection_code))) = 0
        BEGIN
            RAISERROR('Rejection code is required.', 16, 1);
            ROLLBACK TRANSACTION;
            RETURN;
        END;

        -- Update round → Rejected
        UPDATE dbo.order_rounds
        SET status           = 'Rejected',
            rejection_reason = @rejection_reason,
            rejection_code   = @rejection_code,
            rejected_by      = @rejected_by,
            rejected_at      = @now,
            updated_at       = @now
        WHERE id = @round_id;

        COMMIT TRANSACTION;

        -- Return the updated round
        SELECT
            id, round_code, session_id, round_number, status,
            special_instructions, round_subtotal,
            rejection_reason, rejection_code,
            rejected_by, rejected_at,
            busy_sync_status,
            locked_at, created_at, updated_at
        FROM dbo.order_rounds
        WHERE id = @round_id;
    END TRY
    BEGIN CATCH
        IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        DECLARE @err_msg NVARCHAR(4000) = ERROR_MESSAGE();
        DECLARE @err_sev INT = ERROR_SEVERITY();
        DECLARE @err_st  INT = ERROR_STATE();
        RAISERROR(@err_msg, @err_sev, @err_st);
    END CATCH
END
GO

-- ═══════════════════════════════════════════════════════════════════════════
-- Verify both procedures now exist
-- ═══════════════════════════════════════════════════════════════════════════
SELECT name, create_date, modify_date
FROM sys.procedures
WHERE name IN ('sp_ApproveRound', 'sp_RejectRound', 'sp_LockOrderRound')
ORDER BY name;
GO