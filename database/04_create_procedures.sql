-- ═══════════════════════════════════════════════════════════
-- STEP 4: Create Stored Procedures
-- ═══════════════════════════════════════════════════════════

USE RestaurantMS;
GO

SET NOCOUNT ON;
PRINT 'Creating stored procedures...';
GO

-- ═══ sp_RecalculateSessionTotals ═══
CREATE OR ALTER PROCEDURE dbo.sp_RecalculateSessionTotals
    @session_id UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @subtotal DECIMAL(12,2) = 0;
    DECLARE @tax_rate DECIMAL(5,4) = 0.05;
    DECLARE @tax DECIMAL(12,2) = 0;
    DECLARE @discount DECIMAL(12,2) = 0;
    DECLARE @total DECIMAL(12,2) = 0;

    SELECT @subtotal = ISNULL(SUM(round_subtotal), 0)
    FROM dbo.order_rounds
    WHERE session_id = @session_id
      AND status NOT IN ('Rejected', 'Draft');

    SELECT @tax_rate = TRY_CAST(setting_value AS DECIMAL(5,4))
    FROM dbo.app_settings WHERE setting_key = 'tax_rate';

    SET @tax_rate = ISNULL(@tax_rate, 0.05);
    SET @tax = ROUND(@subtotal * @tax_rate, 2);

    SELECT @discount = ISNULL(discount_amount, 0)
    FROM dbo.dining_sessions WHERE id = @session_id;

    SET @total = @subtotal + @tax - @discount;

    UPDATE dbo.dining_sessions
    SET subtotal = @subtotal,
        tax_amount = @tax,
        grand_total = @total,
        updated_at = GETUTCDATE()
    WHERE id = @session_id;
END
GO
PRINT 'Procedure 1/6: sp_RecalculateSessionTotals';
GO

-- ═══ sp_LookupOrCreateSession ═══
CREATE OR ALTER PROCEDURE dbo.sp_LookupOrCreateSession
    @table_id UNIQUEIDENTIFIER,
    @customer_name NVARCHAR(100),
    @customer_phone NVARCHAR(20),
    @business_date DATE,
    @created_by UNIQUEIDENTIFIER = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @session_id UNIQUEIDENTIFIER;
    DECLARE @session_code NVARCHAR(50);
    DECLARE @table_code NVARCHAR(10);
    DECLARE @seq_num INT;
    DECLARE @log_code NVARCHAR(50);

    -- Look for existing active session
    SELECT TOP 1 @session_id = id
    FROM dbo.dining_sessions
    WHERE table_id = @table_id
      AND customer_phone = @customer_phone
      AND business_date = @business_date
      AND status NOT IN ('Closed', 'Archived', 'Cancelled')
    ORDER BY created_at DESC;

    IF @session_id IS NOT NULL
    BEGIN
        SELECT ds.*, t.table_code, t.table_name, CAST(0 AS BIT) AS is_new
        FROM dbo.dining_sessions ds
        JOIN dbo.tables t ON t.id = ds.table_id
        WHERE ds.id = @session_id;
        RETURN;
    END

    BEGIN TRANSACTION;
    BEGIN TRY
        SET @session_id = NEWID();

        SELECT @table_code = table_code FROM dbo.tables WHERE id = @table_id;

        IF @table_code IS NULL
        BEGIN
            RAISERROR('Table not found.', 16, 1);
            RETURN;
        END

        SELECT @seq_num = ISNULL(MAX(TRY_CAST(RIGHT(session_code, 3) AS INT)), 0) + 1
        FROM dbo.dining_sessions
        WHERE business_date = @business_date AND table_id = @table_id;

        SET @session_code = CONCAT('DS-', FORMAT(@business_date, 'yyyyMMdd'), '-',
            @table_code, '-', RIGHT('00' + CAST(@seq_num AS NVARCHAR), 3));

        INSERT INTO dbo.dining_sessions (
            id, session_code, table_id, customer_name,
            customer_phone, business_date, status, created_by, opened_at
        )
        VALUES (
            @session_id, @session_code, @table_id, @customer_name,
            @customer_phone, @business_date, 'Active', @created_by, GETUTCDATE()
        );

        UPDATE dbo.tables
        SET status = 'Occupied', updated_at = GETUTCDATE()
        WHERE id = @table_id;

        SET @log_code = CONCAT('LOG-', FORMAT(GETUTCDATE(), 'yyyyMMddHHmmss'), '-',
            RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)), '-', ''), 6));

        INSERT INTO dbo.audit_logs (
            log_code, event_type, session_id, performed_by_name, details
        )
        VALUES (
            @log_code, 'SESSION_CREATED', @session_id, @customer_name,
            CONCAT('New session for ', @customer_name, ' at table ', @table_code)
        );

        COMMIT TRANSACTION;

        SELECT ds.*, t.table_code, t.table_name, CAST(1 AS BIT) AS is_new
        FROM dbo.dining_sessions ds
        JOIN dbo.tables t ON t.id = ds.table_id
        WHERE ds.id = @session_id;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
PRINT 'Procedure 2/6: sp_LookupOrCreateSession';
GO

-- ═══ sp_LockOrderRound ═══
CREATE OR ALTER PROCEDURE dbo.sp_LockOrderRound
    @session_id UNIQUEIDENTIFIER,
    @items NVARCHAR(MAX),
    @special_instructions NVARCHAR(500) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @round_id UNIQUEIDENTIFIER = NEWID();
        DECLARE @round_number INT;
        DECLARE @round_code NVARCHAR(50);
        DECLARE @session_code NVARCHAR(50);
        DECLARE @round_subtotal DECIMAL(12,2) = 0;
        DECLARE @log_code NVARCHAR(50);

        SELECT @session_code = session_code
        FROM dbo.dining_sessions WHERE id = @session_id;

        IF @session_code IS NULL
        BEGIN
            RAISERROR('Session not found.', 16, 1);
            RETURN;
        END

        SELECT @round_number = ISNULL(MAX(round_number), 0) + 1
        FROM dbo.order_rounds WHERE session_id = @session_id;

        SET @round_code = CONCAT('RND-', RIGHT(REPLACE(@session_code, 'DS-', ''), 12),
            '-', RIGHT('00' + CAST(@round_number AS NVARCHAR), 3));

        INSERT INTO dbo.order_rounds (
            id, round_code, session_id, round_number,
            status, special_instructions, locked_at
        )
        VALUES (
            @round_id, @round_code, @session_id, @round_number,
            'Pending Approval', @special_instructions, GETUTCDATE()
        );

        INSERT INTO dbo.round_items (
            id, round_id, busy_item_id, item_name, item_category,
            unit_price, quantity, line_total, item_notes, is_vegetarian, image_url
        )
        SELECT
            NEWID(), @round_id,
            JSON_VALUE(item.value, '$.busy_item_id'),
            JSON_VALUE(item.value, '$.item_name'),
            JSON_VALUE(item.value, '$.item_category'),
            TRY_CAST(JSON_VALUE(item.value, '$.unit_price') AS DECIMAL(10,2)),
            TRY_CAST(JSON_VALUE(item.value, '$.quantity') AS INT),
            TRY_CAST(JSON_VALUE(item.value, '$.unit_price') AS DECIMAL(10,2)) *
            TRY_CAST(JSON_VALUE(item.value, '$.quantity') AS INT),
            JSON_VALUE(item.value, '$.item_notes'),
            TRY_CAST(JSON_VALUE(item.value, '$.is_vegetarian') AS BIT),
            JSON_VALUE(item.value, '$.image_url')
        FROM OPENJSON(@items) AS item;

        SELECT @round_subtotal = ISNULL(SUM(line_total), 0)
        FROM dbo.round_items WHERE round_id = @round_id;

        UPDATE dbo.order_rounds
        SET round_subtotal = @round_subtotal, updated_at = GETUTCDATE()
        WHERE id = @round_id;

        EXEC dbo.sp_RecalculateSessionTotals @session_id;

        INSERT INTO dbo.notifications (
            type, title, message, target_role, related_entity, related_id
        )
        VALUES (
            'warning', 'New Order Round Pending Review',
            CONCAT('Round ', @round_number, ' requires approval'),
            'Accountant', 'round', CAST(@round_id AS NVARCHAR(50))
        );

        SET @log_code = CONCAT('LOG-', FORMAT(GETUTCDATE(), 'yyyyMMddHHmmss'), '-',
            RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)), '-', ''), 6));

        INSERT INTO dbo.audit_logs (
            log_code, event_type, session_id, round_id, details
        )
        VALUES (
            @log_code, 'ROUND_LOCKED', @session_id, @round_id,
            CONCAT('Round ', @round_number, ' locked. Total: ', @round_subtotal)
        );

        COMMIT TRANSACTION;

        SELECT * FROM dbo.order_rounds WHERE id = @round_id;
        SELECT * FROM dbo.round_items WHERE round_id = @round_id;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
PRINT 'Procedure 3/6: sp_LockOrderRound';
GO

-- ═══ sp_ApproveRound ═══
CREATE OR ALTER PROCEDURE dbo.sp_ApproveRound
    @round_id UNIQUEIDENTIFIER,
    @approved_by UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @approver_name NVARCHAR(100);
        DECLARE @session_id UNIQUEIDENTIFIER;
        DECLARE @round_number INT;
        DECLARE @log_code NVARCHAR(50);

        SELECT @session_id = session_id, @round_number = round_number
        FROM dbo.order_rounds WHERE id = @round_id;

        IF @session_id IS NULL
        BEGIN
            RAISERROR('Round not found.', 16, 1);
            RETURN;
        END

        SELECT @approver_name = name FROM dbo.users WHERE id = @approved_by;

        UPDATE dbo.order_rounds
        SET status = 'In Kitchen Queue',
            approved_by = @approved_by,
            approved_at = GETUTCDATE(),
            updated_at = GETUTCDATE()
        WHERE id = @round_id AND status = 'Pending Approval';

        IF @@ROWCOUNT = 0
        BEGIN
            RAISERROR('Round is not in Pending Approval status.', 16, 1);
            RETURN;
        END

        INSERT INTO dbo.notifications (
            type, title, message, target_role, related_entity, related_id
        )
        VALUES (
            'info', 'New Order in Kitchen Queue',
            CONCAT('Round ', @round_number, ' is ready to prepare'),
            'Kitchen Staff', 'round', CAST(@round_id AS NVARCHAR(50))
        );

        SET @log_code = CONCAT('LOG-', FORMAT(GETUTCDATE(), 'yyyyMMddHHmmss'), '-',
            RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)), '-', ''), 6));

        INSERT INTO dbo.audit_logs (
            log_code, event_type, session_id, round_id,
            performed_by, performed_by_name, details
        )
        VALUES (
            @log_code, 'ROUND_APPROVED', @session_id, @round_id,
            @approved_by, @approver_name,
            CONCAT('Round ', @round_number, ' approved by ',
                   ISNULL(@approver_name, 'system'))
        );

        COMMIT TRANSACTION;

        SELECT * FROM dbo.order_rounds WHERE id = @round_id;
        SELECT * FROM dbo.round_items WHERE round_id = @round_id;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
PRINT 'Procedure 4/6: sp_ApproveRound';
GO

-- ═══ sp_RejectRound ═══
CREATE OR ALTER PROCEDURE dbo.sp_RejectRound
    @round_id UNIQUEIDENTIFIER,
    @rejected_by UNIQUEIDENTIFIER,
    @rejection_reason NVARCHAR(500),
    @rejection_code NVARCHAR(30)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @rejector_name NVARCHAR(100);
        DECLARE @session_id UNIQUEIDENTIFIER;
        DECLARE @round_number INT;
        DECLARE @log_code NVARCHAR(50);

        SELECT @session_id = session_id, @round_number = round_number
        FROM dbo.order_rounds WHERE id = @round_id;

        IF @session_id IS NULL
        BEGIN
            RAISERROR('Round not found.', 16, 1);
            RETURN;
        END

        SELECT @rejector_name = name FROM dbo.users WHERE id = @rejected_by;

        UPDATE dbo.order_rounds
        SET status = 'Rejected',
            rejected_by = @rejected_by,
            rejection_reason = @rejection_reason,
            rejection_code = @rejection_code,
            rejected_at = GETUTCDATE(),
            updated_at = GETUTCDATE()
        WHERE id = @round_id AND status = 'Pending Approval';

        IF @@ROWCOUNT = 0
        BEGIN
            RAISERROR('Round is not in Pending Approval status.', 16, 1);
            RETURN;
        END

        EXEC dbo.sp_RecalculateSessionTotals @session_id;

        INSERT INTO dbo.notifications (
            type, title, message, related_entity, related_id
        )
        VALUES (
            'error', 'Order Round Rejected',
            CONCAT('Round ', @round_number, ' was rejected: ', @rejection_reason),
            'round', CAST(@round_id AS NVARCHAR(50))
        );

        SET @log_code = CONCAT('LOG-', FORMAT(GETUTCDATE(), 'yyyyMMddHHmmss'), '-',
            RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)), '-', ''), 6));

        INSERT INTO dbo.audit_logs (
            log_code, event_type, session_id, round_id,
            performed_by, performed_by_name, details
        )
        VALUES (
            @log_code, 'ROUND_REJECTED', @session_id, @round_id,
            @rejected_by, @rejector_name,
            CONCAT('Round ', @round_number, ' rejected. Code: ',
                   @rejection_code, '. Reason: ', @rejection_reason)
        );

        COMMIT TRANSACTION;

        SELECT * FROM dbo.order_rounds WHERE id = @round_id;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
PRINT 'Procedure 5/6: sp_RejectRound';
GO

-- ═══ sp_CloseSession ═══
CREATE OR ALTER PROCEDURE dbo.sp_CloseSession
    @session_id UNIQUEIDENTIFIER,
    @amount_received DECIMAL(12,2),
    @payment_method NVARCHAR(20),
    @payment_reference NVARCHAR(200) = NULL,
    @payment_notes NVARCHAR(500) = NULL,
    @confirmed_by UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    BEGIN TRANSACTION;
    BEGIN TRY
        DECLARE @confirmer_name NVARCHAR(100);
        DECLARE @table_id UNIQUEIDENTIFIER;
        DECLARE @log_code NVARCHAR(50);

        SELECT @confirmer_name = name FROM dbo.users WHERE id = @confirmed_by;

        SELECT @table_id = table_id
        FROM dbo.dining_sessions WHERE id = @session_id;

        IF @table_id IS NULL
        BEGIN
            RAISERROR('Session not found.', 16, 1);
            RETURN;
        END

        EXEC dbo.sp_RecalculateSessionTotals @session_id;

        UPDATE dbo.dining_sessions
        SET status = 'Closed',
            payment_status = 'Completed',
            payment_method = @payment_method,
            payment_reference = @payment_reference,
            payment_notes = @payment_notes,
            payment_confirmed_at = GETUTCDATE(),
            payment_confirmed_by = @confirmed_by,
            closed_at = GETUTCDATE(),
            updated_at = GETUTCDATE()
        WHERE id = @session_id;

        INSERT INTO dbo.payment_records (
            session_id, amount_received, payment_method,
            payment_reference, notes, status, confirmed_by, confirmed_at
        )
        VALUES (
            @session_id, @amount_received, @payment_method,
            @payment_reference, @payment_notes, 'Completed',
            @confirmed_by, GETUTCDATE()
        );

        UPDATE dbo.tables
        SET status = 'Available', updated_at = GETUTCDATE()
        WHERE id = @table_id;

        SET @log_code = CONCAT('LOG-', FORMAT(GETUTCDATE(), 'yyyyMMddHHmmss'), '-',
            RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)), '-', ''), 6));

        INSERT INTO dbo.audit_logs (
            log_code, event_type, session_id,
            performed_by, performed_by_name, details
        )
        VALUES (
            @log_code, 'SESSION_CLOSED', @session_id,
            @confirmed_by, @confirmer_name,
            CONCAT('Session closed. Amount: ', @amount_received,
                   ' via ', @payment_method)
        );

        COMMIT TRANSACTION;

        SELECT ds.*, t.table_code, t.table_name
        FROM dbo.dining_sessions ds
        JOIN dbo.tables t ON t.id = ds.table_id
        WHERE ds.id = @session_id;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO
PRINT 'Procedure 6/6: sp_CloseSession';
GO

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  STEP 4 COMPLETE - All 6 procedures created';
PRINT '═══════════════════════════════════════════════════';
GO