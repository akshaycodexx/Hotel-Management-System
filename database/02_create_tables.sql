-- ═══════════════════════════════════════════════════════════
-- STEP 2: Create All Tables
-- ═══════════════════════════════════════════════════════════

USE RestaurantMS;
GO

SET NOCOUNT ON;
GO

PRINT 'Creating tables...';
GO

-- ─── Drop existing tables (in dependency order) ─────────────
IF OBJECT_ID('dbo.round_items', 'U') IS NOT NULL DROP TABLE dbo.round_items;
IF OBJECT_ID('dbo.order_rounds', 'U') IS NOT NULL DROP TABLE dbo.order_rounds;
IF OBJECT_ID('dbo.payment_records', 'U') IS NOT NULL DROP TABLE dbo.payment_records;
IF OBJECT_ID('dbo.dining_sessions', 'U') IS NOT NULL DROP TABLE dbo.dining_sessions;
IF OBJECT_ID('dbo.notifications', 'U') IS NOT NULL DROP TABLE dbo.notifications;
IF OBJECT_ID('dbo.audit_logs', 'U') IS NOT NULL DROP TABLE dbo.audit_logs;
IF OBJECT_ID('dbo.busy_sync_log', 'U') IS NOT NULL DROP TABLE dbo.busy_sync_log;
IF OBJECT_ID('dbo.menu_items', 'U') IS NOT NULL DROP TABLE dbo.menu_items;
IF OBJECT_ID('dbo.menu_categories', 'U') IS NOT NULL DROP TABLE dbo.menu_categories;
IF OBJECT_ID('dbo.tables', 'U') IS NOT NULL DROP TABLE dbo.tables;
IF OBJECT_ID('dbo.app_settings', 'U') IS NOT NULL DROP TABLE dbo.app_settings;
IF OBJECT_ID('dbo.users', 'U') IS NOT NULL DROP TABLE dbo.users;
GO

-- ═══ TABLE: users ═══
CREATE TABLE dbo.users (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    name            NVARCHAR(100)       NOT NULL,
    email           NVARCHAR(150)       NOT NULL,
    password_hash   NVARCHAR(255)       NOT NULL,
    role            NVARCHAR(30)        NOT NULL,
    is_active       BIT                 NOT NULL DEFAULT 1,
    last_login_at   DATETIME2           NULL,
    created_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_users PRIMARY KEY (id),
    CONSTRAINT UQ_users_email UNIQUE (email),
    CONSTRAINT CK_users_role CHECK (
        role IN ('Admin', 'Accountant', 'Kitchen Staff', 'Waiter')
    )
);
PRINT 'Table 1/12 created: users';
GO

-- ═══ TABLE: tables ═══
CREATE TABLE dbo.tables (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    table_code      NVARCHAR(10)        NOT NULL,
    table_name      NVARCHAR(100)       NOT NULL,
    capacity        INT                 NOT NULL DEFAULT 4,
    status          NVARCHAR(20)        NOT NULL DEFAULT 'Available',
    location        NVARCHAR(100)       NULL,
    qr_code_url     NVARCHAR(500)       NULL,
    is_active       BIT                 NOT NULL DEFAULT 1,
    created_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_tables PRIMARY KEY (id),
    CONSTRAINT UQ_tables_code UNIQUE (table_code),
    CONSTRAINT CK_tables_capacity CHECK (capacity > 0 AND capacity <= 50),
    CONSTRAINT CK_tables_status CHECK (
        status IN ('Available', 'Occupied', 'Reserved', 'Inactive')
    )
);
PRINT 'Table 2/12 created: tables';
GO

-- ═══ TABLE: menu_categories ═══
CREATE TABLE dbo.menu_categories (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    name            NVARCHAR(100)       NOT NULL,
    display_name    NVARCHAR(100)       NOT NULL,
    icon            NVARCHAR(10)        NULL,
    sort_order      INT                 NOT NULL DEFAULT 0,
    color           NVARCHAR(20)        NULL,
    created_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_menu_categories PRIMARY KEY (id),
    CONSTRAINT UQ_menu_categories_name UNIQUE (name)
);
PRINT 'Table 3/12 created: menu_categories';
GO

-- ═══ TABLE: menu_items ═══
CREATE TABLE dbo.menu_items (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    busy_item_id        NVARCHAR(50)        NOT NULL,
    name                NVARCHAR(200)       NOT NULL,
    category            NVARCHAR(100)       NOT NULL,
    sub_category        NVARCHAR(100)       NULL,
    price               DECIMAL(10, 2)      NOT NULL,
    description         NVARCHAR(1000)      NULL,
    image_url           NVARCHAR(500)       NULL,
    is_available        BIT                 NOT NULL DEFAULT 1,
    is_vegetarian       BIT                 NULL,
    is_vegan            BIT                 NULL,
    is_gluten_free      BIT                 NULL,
    spice_level         NVARCHAR(20)        NULL,
    preparation_time    INT                 NULL,
    calories            INT                 NULL,
    tax_rate            DECIMAL(5, 4)       NOT NULL DEFAULT 0.05,
    sort_order          INT                 NOT NULL DEFAULT 0,
    last_synced_at      DATETIME2           NULL,
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_menu_items PRIMARY KEY (id),
    CONSTRAINT UQ_menu_items_busy_id UNIQUE (busy_item_id),
    CONSTRAINT CK_menu_items_price CHECK (price >= 0),
    CONSTRAINT CK_menu_items_spice CHECK (
        spice_level IS NULL OR
        spice_level IN ('mild', 'medium', 'hot', 'extra_hot')
    )
);
PRINT 'Table 4/12 created: menu_items';
GO

-- ═══ TABLE: dining_sessions ═══
CREATE TABLE dbo.dining_sessions (
    id                      UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    session_code            NVARCHAR(50)        NOT NULL,
    table_id                UNIQUEIDENTIFIER    NOT NULL,
    customer_name           NVARCHAR(100)       NOT NULL,
    customer_phone          NVARCHAR(20)        NOT NULL,
    business_date           DATE                NOT NULL,
    status                  NVARCHAR(20)        NOT NULL DEFAULT 'Created',
    busy_sales_order_ref    NVARCHAR(100)       NULL,
    busy_invoice_ref        NVARCHAR(100)       NULL,
    busy_sync_status        NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    busy_sync_error         NVARCHAR(500)       NULL,
    busy_synced_at          DATETIME2           NULL,
    subtotal                DECIMAL(12, 2)      NOT NULL DEFAULT 0,
    tax_amount              DECIMAL(12, 2)      NOT NULL DEFAULT 0,
    discount_amount         DECIMAL(12, 2)      NOT NULL DEFAULT 0,
    discount_reason         NVARCHAR(200)       NULL,
    grand_total             DECIMAL(12, 2)      NOT NULL DEFAULT 0,
    payment_status          NVARCHAR(20)        NOT NULL DEFAULT 'Pending',
    payment_method          NVARCHAR(20)        NULL,
    payment_reference       NVARCHAR(200)       NULL,
    payment_notes           NVARCHAR(500)       NULL,
    payment_confirmed_at    DATETIME2           NULL,
    payment_confirmed_by    UNIQUEIDENTIFIER    NULL,
    opened_at               DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    billed_at               DATETIME2           NULL,
    closed_at               DATETIME2           NULL,
    archived_at             DATETIME2           NULL,
    created_by              UNIQUEIDENTIFIER    NULL,
    created_at              DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at              DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_dining_sessions PRIMARY KEY (id),
    CONSTRAINT UQ_dining_sessions_code UNIQUE (session_code),
    CONSTRAINT FK_dining_sessions_table FOREIGN KEY (table_id)
        REFERENCES dbo.tables(id),
    CONSTRAINT FK_dining_sessions_confirmed_by FOREIGN KEY (payment_confirmed_by)
        REFERENCES dbo.users(id),
    CONSTRAINT FK_dining_sessions_created_by FOREIGN KEY (created_by)
        REFERENCES dbo.users(id),
    CONSTRAINT CK_dining_sessions_status CHECK (
        status IN ('Created', 'Active', 'Billed', 'Closed', 'Archived', 'Cancelled')
    ),
    CONSTRAINT CK_dining_sessions_payment_status CHECK (
        payment_status IN ('Pending', 'Partial', 'Completed', 'Refunded', 'Waived')
    ),
    CONSTRAINT CK_dining_sessions_payment_method CHECK (
        payment_method IS NULL OR
        payment_method IN ('Cash', 'Card', 'UPI', 'Online', 'Mixed')
    ),
    CONSTRAINT CK_dining_sessions_busy_sync CHECK (
        busy_sync_status IN ('pending', 'synced', 'failed', 'not_required')
    )
);
PRINT 'Table 5/12 created: dining_sessions';
GO

-- ═══ TABLE: order_rounds ═══
CREATE TABLE dbo.order_rounds (
    id                      UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    round_code              NVARCHAR(50)        NOT NULL,
    session_id              UNIQUEIDENTIFIER    NOT NULL,
    round_number            INT                 NOT NULL,
    status                  NVARCHAR(30)        NOT NULL DEFAULT 'Locked',
    special_instructions    NVARCHAR(500)       NULL,
    rejection_reason        NVARCHAR(500)       NULL,
    rejection_code          NVARCHAR(30)        NULL,
    rejected_by             UNIQUEIDENTIFIER    NULL,
    approved_by             UNIQUEIDENTIFIER    NULL,
    round_subtotal          DECIMAL(12, 2)      NOT NULL DEFAULT 0,
    busy_sync_status        NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    busy_sync_error         NVARCHAR(500)       NULL,
    busy_synced_at          DATETIME2           NULL,
    locked_at               DATETIME2           NULL,
    approved_at             DATETIME2           NULL,
    rejected_at             DATETIME2           NULL,
    kitchen_accepted_at     DATETIME2           NULL,
    prepared_at             DATETIME2           NULL,
    ready_at                DATETIME2           NULL,
    served_at               DATETIME2           NULL,
    created_at              DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at              DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_order_rounds PRIMARY KEY (id),
    CONSTRAINT UQ_order_rounds_code UNIQUE (round_code),
    CONSTRAINT FK_order_rounds_session FOREIGN KEY (session_id)
        REFERENCES dbo.dining_sessions(id),
    CONSTRAINT FK_order_rounds_rejected_by FOREIGN KEY (rejected_by)
        REFERENCES dbo.users(id),
    CONSTRAINT FK_order_rounds_approved_by FOREIGN KEY (approved_by)
        REFERENCES dbo.users(id),
    CONSTRAINT CK_order_rounds_status CHECK (
        status IN (
            'Draft', 'Locked', 'Pending Approval', 'Approved', 'Rejected',
            'In Kitchen Queue', 'Accepted', 'Preparing', 'Ready', 'Served'
        )
    ),
    CONSTRAINT CK_order_rounds_busy_sync CHECK (
        busy_sync_status IN ('pending', 'synced', 'failed', 'not_required')
    )
);
PRINT 'Table 6/12 created: order_rounds';
GO

-- ═══ TABLE: round_items ═══
CREATE TABLE dbo.round_items (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    round_id        UNIQUEIDENTIFIER    NOT NULL,
    busy_item_id    NVARCHAR(50)        NOT NULL,
    item_name       NVARCHAR(200)       NOT NULL,
    item_category   NVARCHAR(100)       NOT NULL,
    unit_price      DECIMAL(10, 2)      NOT NULL,
    quantity        INT                 NOT NULL,
    line_total      DECIMAL(12, 2)      NOT NULL,
    item_notes      NVARCHAR(300)       NULL,
    is_vegetarian   BIT                 NULL,
    image_url       NVARCHAR(500)       NULL,
    created_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_round_items PRIMARY KEY (id),
    CONSTRAINT FK_round_items_round FOREIGN KEY (round_id)
        REFERENCES dbo.order_rounds(id) ON DELETE CASCADE,
    CONSTRAINT CK_round_items_qty CHECK (quantity > 0),
    CONSTRAINT CK_round_items_price CHECK (unit_price >= 0)
);
PRINT 'Table 7/12 created: round_items';
GO

-- ═══ TABLE: payment_records ═══
CREATE TABLE dbo.payment_records (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    session_id          UNIQUEIDENTIFIER    NOT NULL,
    amount_received     DECIMAL(12, 2)      NOT NULL,
    payment_method      NVARCHAR(20)        NOT NULL,
    payment_reference   NVARCHAR(200)       NULL,
    notes               NVARCHAR(500)       NULL,
    status              NVARCHAR(20)        NOT NULL DEFAULT 'Completed',
    confirmed_by        UNIQUEIDENTIFIER    NOT NULL,
    confirmed_at        DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_payment_records PRIMARY KEY (id),
    CONSTRAINT FK_payment_records_session FOREIGN KEY (session_id)
        REFERENCES dbo.dining_sessions(id),
    CONSTRAINT FK_payment_records_confirmed_by FOREIGN KEY (confirmed_by)
        REFERENCES dbo.users(id),
    CONSTRAINT CK_payment_records_amount CHECK (amount_received >= 0),
    CONSTRAINT CK_payment_records_method CHECK (
        payment_method IN ('Cash', 'Card', 'UPI', 'Online', 'Mixed')
    ),
    CONSTRAINT CK_payment_records_status CHECK (
        status IN ('Pending', 'Partial', 'Completed', 'Refunded', 'Waived')
    )
);
PRINT 'Table 8/12 created: payment_records';
GO

-- ═══ TABLE: busy_sync_log ═══
CREATE TABLE dbo.busy_sync_log (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    entity_type     NVARCHAR(30)        NOT NULL,
    entity_id       NVARCHAR(50)        NOT NULL,
    action          NVARCHAR(50)        NOT NULL,
    request_payload NVARCHAR(MAX)       NULL,
    response_data   NVARCHAR(MAX)       NULL,
    status          NVARCHAR(20)        NOT NULL,
    error_message   NVARCHAR(1000)      NULL,
    attempt_count   INT                 NOT NULL DEFAULT 1,
    busy_ref        NVARCHAR(100)       NULL,
    executed_at     DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    created_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_sync_log PRIMARY KEY (id),
    CONSTRAINT CK_busy_sync_log_entity CHECK (
        entity_type IN ('session', 'round', 'payment', 'menu_sync')
    ),
    CONSTRAINT CK_busy_sync_log_status CHECK (
        status IN ('success', 'failed', 'retrying')
    )
);
PRINT 'Table 9/12 created: busy_sync_log';
GO

-- ═══ TABLE: audit_logs ═══
CREATE TABLE dbo.audit_logs (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    log_code            NVARCHAR(50)        NOT NULL,
    event_type          NVARCHAR(60)        NOT NULL,
    session_id          UNIQUEIDENTIFIER    NULL,
    round_id            UNIQUEIDENTIFIER    NULL,
    performed_by        UNIQUEIDENTIFIER    NULL,
    performed_by_name   NVARCHAR(100)       NULL,
    details             NVARCHAR(2000)      NOT NULL,
    ip_address          NVARCHAR(45)        NULL,
    device              NVARCHAR(200)       NULL,
    metadata            NVARCHAR(MAX)       NULL,
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_audit_logs PRIMARY KEY (id),
    CONSTRAINT UQ_audit_logs_code UNIQUE (log_code)
);
PRINT 'Table 10/12 created: audit_logs';
GO

-- ═══ TABLE: notifications ═══
CREATE TABLE dbo.notifications (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    type            NVARCHAR(20)        NOT NULL,
    title           NVARCHAR(200)       NOT NULL,
    message         NVARCHAR(1000)      NOT NULL,
    target_role     NVARCHAR(30)        NULL,
    target_user_id  UNIQUEIDENTIFIER    NULL,
    is_read         BIT                 NOT NULL DEFAULT 0,
    related_entity  NVARCHAR(50)        NULL,
    related_id      NVARCHAR(50)        NULL,
    action_url      NVARCHAR(300)       NULL,
    action_label    NVARCHAR(100)       NULL,
    created_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    read_at         DATETIME2           NULL,

    CONSTRAINT PK_notifications PRIMARY KEY (id),
    CONSTRAINT CK_notifications_type CHECK (
        type IN ('success', 'error', 'warning', 'info')
    )
);
PRINT 'Table 11/12 created: notifications';
GO

-- ═══ TABLE: app_settings ═══
CREATE TABLE dbo.app_settings (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    setting_key     NVARCHAR(100)       NOT NULL,
    setting_value   NVARCHAR(MAX)       NULL,
    setting_group   NVARCHAR(50)        NOT NULL DEFAULT 'general',
    description     NVARCHAR(300)       NULL,
    is_encrypted    BIT                 NOT NULL DEFAULT 0,
    updated_by      UNIQUEIDENTIFIER    NULL,
    updated_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    created_at      DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_app_settings PRIMARY KEY (id),
    CONSTRAINT UQ_app_settings_key UNIQUE (setting_key)
);
PRINT 'Table 12/12 created: app_settings';
GO

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  STEP 2 COMPLETE - All 12 tables created';
PRINT '═══════════════════════════════════════════════════';
GO