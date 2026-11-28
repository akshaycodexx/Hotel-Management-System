-- ═══════════════════════════════════════════════════════════
-- RESTAURANT MANAGEMENT SYSTEM
-- Complete Database Setup (Fresh Start)
-- Version: 2.0
-- Date: 2026-07-31
-- ═══════════════════════════════════════════════════════════

-- ═══ STEP 0: Reset Database ═══
USE master;
GO

IF EXISTS (SELECT 1 FROM sys.databases WHERE name = 'RestaurantMS')
BEGIN
    ALTER DATABASE RestaurantMS SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
    DROP DATABASE RestaurantMS;
    PRINT '✓ Old database dropped';
END
GO

-- ═══ STEP 1: Create Database ═══
CREATE DATABASE RestaurantMS COLLATE SQL_Latin1_General_CP1_CI_AS;
GO

ALTER DATABASE RestaurantMS SET ALLOW_SNAPSHOT_ISOLATION ON;
ALTER DATABASE RestaurantMS SET READ_COMMITTED_SNAPSHOT ON;
ALTER DATABASE RestaurantMS SET RECOVERY SIMPLE;
GO

PRINT '✓ Database created';
GO

USE RestaurantMS;
GO

SET NOCOUNT ON;
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 2: CREATE ALL TABLES
-- ═══════════════════════════════════════════════════════════

-- ═══ TABLE 1: users ═══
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
PRINT '✓ Table 1: users';
GO

-- ═══ TABLE 2: tables ═══
CREATE TABLE dbo.tables (
    id              UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    table_code      NVARCHAR(50)        NULL,
    busy_table_code NVARCHAR(50)        NULL,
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
PRINT '✓ Table 2: tables';
GO

-- ═══ TABLE 3: menu_categories ═══
CREATE TABLE dbo.menu_categories (
    id                      UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    name                    NVARCHAR(100)       NOT NULL,
    display_name            NVARCHAR(100)       NOT NULL,
    icon                    NVARCHAR(10)        NULL,
    sort_order              INT                 NOT NULL DEFAULT 0,
    color                   NVARCHAR(20)        NULL,
    busy_group_code         NVARCHAR(50)        NULL,
    busy_parent_group_code  NVARCHAR(50)        NULL,
    item_count              INT                 NOT NULL DEFAULT 0,
    created_at              DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at              DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_menu_categories PRIMARY KEY (id),
    CONSTRAINT UQ_menu_categories_name UNIQUE (name)
);
PRINT '✓ Table 3: menu_categories';
GO

-- ═══ TABLE 4: menu_items (ENHANCED with all BUSY fields) ═══
CREATE TABLE dbo.menu_items (
    id                          UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    busy_item_id                NVARCHAR(50)        NOT NULL,
    name                        NVARCHAR(200)       NOT NULL,
    busy_print_name             NVARCHAR(200)       NULL,
    busy_alias                  NVARCHAR(100)       NULL,
    category                    NVARCHAR(100)       NOT NULL,
    sub_category                NVARCHAR(100)       NULL,
    busy_item_group_code        NVARCHAR(50)        NULL,
    description                 NVARCHAR(1000)      NULL,
    image_url                   NVARCHAR(500)       NULL,

    -- Pricing
    price                       DECIMAL(12, 2)      NOT NULL DEFAULT 0,
    busy_purchase_rate          DECIMAL(12, 2)      NULL DEFAULT 0,
    busy_mrp                    DECIMAL(12, 2)      NULL DEFAULT 0,
    busy_discount               DECIMAL(10, 2)      NULL DEFAULT 0,

    -- Stock
    stock_quantity              DECIMAL(12, 3)      NULL DEFAULT 0,
    stock_quantity_alt          DECIMAL(12, 3)      NULL DEFAULT 0,
    reorder_level               DECIMAL(12, 3)      NULL DEFAULT 0,
    busy_opening_stock_value    DECIMAL(14, 2)      NULL DEFAULT 0,

    -- Unit
    busy_unit                   NVARCHAR(30)        NULL DEFAULT 'PCS',
    busy_alt_unit               NVARCHAR(30)        NULL,
    busy_conversion_factor      DECIMAL(10, 4)      NULL DEFAULT 1,

    -- Tax & Accounts
    tax_rate                    DECIMAL(5, 4)       NOT NULL DEFAULT 0.05,
    busy_gst_rate               DECIMAL(5, 2)       NULL DEFAULT 0,
    busy_tax_rate_local         DECIMAL(5, 2)       NULL DEFAULT 0,
    busy_tax_rate_central       DECIMAL(5, 2)       NULL DEFAULT 0,
    busy_hsn_code               NVARCHAR(20)        NULL,
    busy_tax_category           NVARCHAR(100)       NULL,
    busy_sales_account          NVARCHAR(100)       NULL,
    busy_purchase_account       NVARCHAR(100)       NULL,

    -- Status
    is_available                BIT                 NOT NULL DEFAULT 1,
    busy_is_service             BIT                 NULL DEFAULT 0,
    is_vegetarian               BIT                 NULL,
    is_vegan                    BIT                 NULL,
    is_gluten_free              BIT                 NULL,

    -- Display
    spice_level                 NVARCHAR(20)        NULL,
    preparation_time            INT                 NULL,
    calories                    INT                 NULL,
    sort_order                  INT                 NOT NULL DEFAULT 0,

    -- Sync
    last_synced_at              DATETIME2           NULL,
    created_at                  DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at                  DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_menu_items PRIMARY KEY (id),
    CONSTRAINT UQ_menu_items_busy_id UNIQUE (busy_item_id),
    CONSTRAINT CK_menu_items_price CHECK (price >= 0),
    CONSTRAINT CK_menu_items_spice CHECK (
        spice_level IS NULL OR
        spice_level IN ('mild', 'medium', 'hot', 'extra_hot')
    )
);
PRINT '✓ Table 4: menu_items (enhanced)';
GO

-- ═══ TABLE 5: dining_sessions ═══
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
    busy_customer_ref       NVARCHAR(100)       NULL,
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
    CONSTRAINT FK_dining_sessions_table FOREIGN KEY (table_id) REFERENCES dbo.tables(id),
    CONSTRAINT FK_dining_sessions_confirmed_by FOREIGN KEY (payment_confirmed_by) REFERENCES dbo.users(id),
    CONSTRAINT FK_dining_sessions_created_by FOREIGN KEY (created_by) REFERENCES dbo.users(id),
    CONSTRAINT CK_dining_sessions_status CHECK (status IN ('Created', 'Active', 'Billed', 'Closed', 'Archived', 'Cancelled')),
    CONSTRAINT CK_dining_sessions_payment_status CHECK (payment_status IN ('Pending', 'Partial', 'Completed', 'Refunded', 'Waived')),
    CONSTRAINT CK_dining_sessions_payment_method CHECK (payment_method IS NULL OR payment_method IN ('Cash', 'Card', 'UPI', 'Online', 'Mixed')),
    CONSTRAINT CK_dining_sessions_busy_sync CHECK (busy_sync_status IN ('pending', 'synced', 'failed', 'not_required'))
);
PRINT '✓ Table 5: dining_sessions';
GO

-- ═══ TABLE 6: order_rounds ═══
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
    CONSTRAINT FK_order_rounds_session FOREIGN KEY (session_id) REFERENCES dbo.dining_sessions(id),
    CONSTRAINT FK_order_rounds_rejected_by FOREIGN KEY (rejected_by) REFERENCES dbo.users(id),
    CONSTRAINT FK_order_rounds_approved_by FOREIGN KEY (approved_by) REFERENCES dbo.users(id),
    CONSTRAINT CK_order_rounds_status CHECK (status IN ('Draft', 'Locked', 'Pending Approval', 'Approved', 'Rejected', 'In Kitchen Queue', 'Accepted', 'Preparing', 'Ready', 'Served')),
    CONSTRAINT CK_order_rounds_busy_sync CHECK (busy_sync_status IN ('pending', 'synced', 'failed', 'not_required'))
);
PRINT '✓ Table 6: order_rounds';
GO

-- ═══ TABLE 7: round_items ═══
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
    CONSTRAINT FK_round_items_round FOREIGN KEY (round_id) REFERENCES dbo.order_rounds(id) ON DELETE CASCADE,
    CONSTRAINT CK_round_items_qty CHECK (quantity > 0),
    CONSTRAINT CK_round_items_price CHECK (unit_price >= 0)
);
PRINT '✓ Table 7: round_items';
GO

-- ═══ TABLE 8: payment_records ═══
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
    CONSTRAINT FK_payment_records_session FOREIGN KEY (session_id) REFERENCES dbo.dining_sessions(id),
    CONSTRAINT FK_payment_records_confirmed_by FOREIGN KEY (confirmed_by) REFERENCES dbo.users(id),
    CONSTRAINT CK_payment_records_amount CHECK (amount_received >= 0),
    CONSTRAINT CK_payment_records_method CHECK (payment_method IN ('Cash', 'Card', 'UPI', 'Online', 'Mixed')),
    CONSTRAINT CK_payment_records_status CHECK (status IN ('Pending', 'Partial', 'Completed', 'Refunded', 'Waived'))
);
PRINT '✓ Table 8: payment_records';
GO

-- ═══ TABLE 9: busy_sync_log ═══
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
        entity_type IN ('session', 'round', 'payment', 'menu', 'stock', 'customer', 'config', 'menu_sync')
    ),
    CONSTRAINT CK_busy_sync_log_status CHECK (status IN ('success', 'failed', 'retrying'))
);
PRINT '✓ Table 9: busy_sync_log';
GO

-- ═══ TABLE 10: audit_logs ═══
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
PRINT '✓ Table 10: audit_logs';
GO

-- ═══ TABLE 11: notifications ═══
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
    CONSTRAINT CK_notifications_type CHECK (type IN ('success', 'error', 'warning', 'info'))
);
PRINT '✓ Table 11: notifications';
GO

-- ═══ TABLE 12: app_settings ═══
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
PRINT '✓ Table 12: app_settings';
GO

-- ═══ TABLE 13: busy_sync_queue ═══
CREATE TABLE dbo.busy_sync_queue (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    operation           NVARCHAR(50)        NOT NULL,
    entity_type         NVARCHAR(30)        NOT NULL,
    entity_id           NVARCHAR(50)        NOT NULL,
    payload             NVARCHAR(MAX)       NULL,
    status              NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    priority            INT                 NOT NULL DEFAULT 5,
    attempt_count       INT                 NOT NULL DEFAULT 0,
    max_attempts        INT                 NOT NULL DEFAULT 5,
    next_attempt_at     DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    last_attempt_at     DATETIME2           NULL,
    busy_reference      NVARCHAR(200)       NULL,
    response_data       NVARCHAR(MAX)       NULL,
    error_message       NVARCHAR(2000)      NULL,
    picked_by           NVARCHAR(100)       NULL,
    picked_at           DATETIME2           NULL,
    completed_at        DATETIME2           NULL,
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_sync_queue PRIMARY KEY (id),
    CONSTRAINT CK_bsq_operation CHECK (
        operation IN (
            'create_sales_order', 'append_items', 'remove_items',
            'finalize_invoice', 'sync_menu', 'sync_stock',
            'create_customer', 'update_customer',
            'fetch_stock_update', 'fetch_customer_data',
            'test_connection'
        )
    ),
    CONSTRAINT CK_bsq_entity_type CHECK (
        entity_type IN ('session', 'round', 'payment', 'menu', 'stock', 'customer', 'config')
    ),
    CONSTRAINT CK_bsq_status CHECK (
        status IN ('pending', 'processing', 'completed', 'failed', 'cancelled', 'requires_manual_review')
    ),
    CONSTRAINT CK_bsq_priority CHECK (priority BETWEEN 1 AND 10)
);
PRINT '✓ Table 13: busy_sync_queue';
GO

-- ═══ TABLE 14: busy_inbound_queue ═══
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
PRINT '✓ Table 14: busy_inbound_queue';
GO

-- ═══ TABLE 15: busy_customers ═══
CREATE TABLE dbo.busy_customers (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    customer_phone      NVARCHAR(20)        NOT NULL,
    customer_name       NVARCHAR(100)       NOT NULL,
    busy_ledger_code    NVARCHAR(100)       NULL,
    busy_ledger_group   NVARCHAR(100)       NOT NULL DEFAULT 'Sundry Debtors',
    total_orders        INT                 NOT NULL DEFAULT 0,
    total_amount        DECIMAL(14,2)       NOT NULL DEFAULT 0,
    last_order_date     DATE                NULL,
    sync_status         NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    sync_error          NVARCHAR(500)       NULL,
    synced_at           DATETIME2           NULL,
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    updated_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_customers PRIMARY KEY (id),
    CONSTRAINT UQ_busy_customers_phone UNIQUE (customer_phone),
    CONSTRAINT CK_bc_sync_status CHECK (sync_status IN ('pending', 'synced', 'failed', 'not_required'))
);
PRINT '✓ Table 15: busy_customers';
GO

-- ═══ TABLE 16: busy_xml_files ═══
CREATE TABLE dbo.busy_xml_files (
    id                  UNIQUEIDENTIFIER    NOT NULL DEFAULT NEWSEQUENTIALID(),
    filename            NVARCHAR(500)       NOT NULL,
    file_path           NVARCHAR(1000)      NOT NULL,
    file_size_bytes     BIGINT              NOT NULL DEFAULT 0,
    file_hash           NVARCHAR(64)        NULL,
    status              NVARCHAR(20)        NOT NULL DEFAULT 'pending',
    items_count         INT                 NOT NULL DEFAULT 0,
    categories_count    INT                 NOT NULL DEFAULT 0,
    accounts_count      INT                 NOT NULL DEFAULT 0,
    error_message       NVARCHAR(1000)      NULL,
    processed_at        DATETIME2           NULL,
    detected_at         DATETIME2           NOT NULL DEFAULT GETUTCDATE(),
    created_at          DATETIME2           NOT NULL DEFAULT GETUTCDATE(),

    CONSTRAINT PK_busy_xml_files PRIMARY KEY (id),
    CONSTRAINT UQ_busy_xml_files_hash UNIQUE (file_hash),
    CONSTRAINT CK_busy_xml_files_status CHECK (status IN ('pending', 'processing', 'completed', 'failed', 'skipped'))
);
PRINT '✓ Table 16: busy_xml_files';
GO

PRINT '';
PRINT '═══ All 16 tables created ═══';
PRINT '';
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 3: CREATE INDEXES
-- ═══════════════════════════════════════════════════════════

PRINT 'Creating indexes...';
GO

CREATE NONCLUSTERED INDEX IX_dining_sessions_lookup ON dbo.dining_sessions (table_id, customer_phone, business_date) INCLUDE (id, session_code, status, payment_status);
CREATE NONCLUSTERED INDEX IX_dining_sessions_status ON dbo.dining_sessions (status) INCLUDE (id, table_id, customer_name, grand_total, opened_at);
CREATE NONCLUSTERED INDEX IX_dining_sessions_date ON dbo.dining_sessions (business_date) INCLUDE (id, status, grand_total, payment_status);
CREATE NONCLUSTERED INDEX IX_dining_sessions_payment ON dbo.dining_sessions (payment_status, business_date) INCLUDE (id, table_id, customer_name, grand_total) WHERE payment_status IN ('Pending', 'Partial');
GO

CREATE NONCLUSTERED INDEX IX_order_rounds_session ON dbo.order_rounds (session_id, round_number) INCLUDE (id, status, round_subtotal, locked_at);
CREATE NONCLUSTERED INDEX IX_order_rounds_status ON dbo.order_rounds (status, locked_at) INCLUDE (id, session_id, round_number, approved_at);
CREATE NONCLUSTERED INDEX IX_order_rounds_kitchen ON dbo.order_rounds (status, approved_at) INCLUDE (id, session_id, round_number, round_subtotal) WHERE status IN ('In Kitchen Queue', 'Accepted', 'Preparing', 'Ready');
CREATE NONCLUSTERED INDEX IX_order_rounds_pending ON dbo.order_rounds (status, locked_at) INCLUDE (id, session_id, round_number, round_subtotal) WHERE status = 'Pending Approval';
GO

CREATE NONCLUSTERED INDEX IX_round_items_round ON dbo.round_items (round_id) INCLUDE (id, busy_item_id, item_name, quantity, line_total);
GO

CREATE NONCLUSTERED INDEX IX_menu_items_available ON dbo.menu_items (category, sort_order) INCLUDE (id, busy_item_id, name, price, is_vegetarian, image_url) WHERE is_available = 1;
CREATE NONCLUSTERED INDEX IX_menu_items_busy_group ON dbo.menu_items (busy_item_group_code) INCLUDE (id, busy_item_id, name, category, price);
GO

CREATE NONCLUSTERED INDEX IX_busy_sync_retry ON dbo.busy_sync_log (status, entity_type, executed_at) INCLUDE (id, entity_id, action, attempt_count) WHERE status IN ('failed', 'retrying');
GO

CREATE NONCLUSTERED INDEX IX_audit_logs_event ON dbo.audit_logs (event_type, created_at DESC) INCLUDE (id, session_id, performed_by_name);
CREATE NONCLUSTERED INDEX IX_audit_logs_session ON dbo.audit_logs (session_id, created_at DESC) INCLUDE (id, event_type, performed_by_name);
GO

CREATE NONCLUSTERED INDEX IX_notifications_unread ON dbo.notifications (target_role, created_at DESC) INCLUDE (id, type, title, message, related_id) WHERE is_read = 0;
GO

CREATE NONCLUSTERED INDEX IX_tables_status ON dbo.tables (status) INCLUDE (id, table_code, table_name, capacity, location) WHERE is_active = 1;
GO

CREATE NONCLUSTERED INDEX IX_bsq_pending ON dbo.busy_sync_queue (status, priority, next_attempt_at) INCLUDE (id, operation, entity_type, entity_id, attempt_count) WHERE status = 'pending';
CREATE NONCLUSTERED INDEX IX_bsq_entity ON dbo.busy_sync_queue (entity_type, entity_id, created_at DESC);
GO

CREATE NONCLUSTERED INDEX IX_biq_unprocessed ON dbo.busy_inbound_queue (processed, received_at) WHERE processed = 0;
GO

CREATE NONCLUSTERED INDEX IX_busy_customers_pending ON dbo.busy_customers (sync_status) WHERE sync_status = 'pending';
GO

CREATE NONCLUSTERED INDEX IX_busy_xml_files_status ON dbo.busy_xml_files (status, detected_at) WHERE status IN ('pending', 'failed');
GO

PRINT '✓ All indexes created';
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 4: CREATE STORED PROCEDURES (same as before — keeping all 6 + BUSY procedures)
-- ═══════════════════════════════════════════════════════════

PRINT 'Creating stored procedures...';
GO

-- sp_RecalculateSessionTotals
CREATE OR ALTER PROCEDURE dbo.sp_RecalculateSessionTotals @session_id UNIQUEIDENTIFIER
AS BEGIN
    SET NOCOUNT ON;
    DECLARE @subtotal DECIMAL(12,2)=0, @tax_rate DECIMAL(5,4)=0.05, @tax DECIMAL(12,2)=0, @discount DECIMAL(12,2)=0, @total DECIMAL(12,2)=0;
    SELECT @subtotal = ISNULL(SUM(round_subtotal),0) FROM dbo.order_rounds WHERE session_id=@session_id AND status NOT IN ('Rejected','Draft');
    SELECT @tax_rate = TRY_CAST(setting_value AS DECIMAL(5,4)) FROM dbo.app_settings WHERE setting_key='tax_rate';
    SET @tax_rate = ISNULL(@tax_rate,0.05); SET @tax = ROUND(@subtotal*@tax_rate,2);
    SELECT @discount = ISNULL(discount_amount,0) FROM dbo.dining_sessions WHERE id=@session_id;
    SET @total = @subtotal+@tax-@discount;
    UPDATE dbo.dining_sessions SET subtotal=@subtotal, tax_amount=@tax, grand_total=@total, updated_at=GETUTCDATE() WHERE id=@session_id;
END
GO

-- sp_LookupOrCreateSession
CREATE OR ALTER PROCEDURE dbo.sp_LookupOrCreateSession @table_id UNIQUEIDENTIFIER, @customer_name NVARCHAR(100), @customer_phone NVARCHAR(20), @business_date DATE, @created_by UNIQUEIDENTIFIER=NULL
AS BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    DECLARE @session_id UNIQUEIDENTIFIER, @session_code NVARCHAR(50), @table_code NVARCHAR(10), @seq_num INT, @log_code NVARCHAR(50);
    SELECT TOP 1 @session_id=id FROM dbo.dining_sessions WHERE table_id=@table_id AND customer_phone=@customer_phone AND business_date=@business_date AND status NOT IN ('Closed','Archived','Cancelled') ORDER BY created_at DESC;
    IF @session_id IS NOT NULL BEGIN SELECT ds.*,t.table_code,t.table_name,CAST(0 AS BIT) AS is_new FROM dbo.dining_sessions ds JOIN dbo.tables t ON t.id=ds.table_id WHERE ds.id=@session_id; RETURN; END
    BEGIN TRANSACTION; BEGIN TRY
        SET @session_id=NEWID(); SELECT @table_code=table_code FROM dbo.tables WHERE id=@table_id;
        IF @table_code IS NULL BEGIN RAISERROR('Table not found.',16,1); RETURN; END
        SELECT @seq_num=ISNULL(MAX(TRY_CAST(RIGHT(session_code,3) AS INT)),0)+1 FROM dbo.dining_sessions WHERE business_date=@business_date AND table_id=@table_id;
        SET @session_code=CONCAT('DS-',FORMAT(@business_date,'yyyyMMdd'),'-',@table_code,'-',RIGHT('00'+CAST(@seq_num AS NVARCHAR),3));
        INSERT INTO dbo.dining_sessions (id,session_code,table_id,customer_name,customer_phone,business_date,status,created_by,opened_at) VALUES (@session_id,@session_code,@table_id,@customer_name,@customer_phone,@business_date,'Active',@created_by,GETUTCDATE());
        UPDATE dbo.tables SET status='Occupied',updated_at=GETUTCDATE() WHERE id=@table_id;
        SET @log_code=CONCAT('LOG-',FORMAT(GETUTCDATE(),'yyyyMMddHHmmss'),'-',RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)),'-',''),6));
        INSERT INTO dbo.audit_logs (log_code,event_type,session_id,performed_by_name,details) VALUES (@log_code,'SESSION_CREATED',@session_id,@customer_name,CONCAT('New session for ',@customer_name,' at table ',@table_code));
        COMMIT TRANSACTION;
        SELECT ds.*,t.table_code,t.table_name,CAST(1 AS BIT) AS is_new FROM dbo.dining_sessions ds JOIN dbo.tables t ON t.id=ds.table_id WHERE ds.id=@session_id;
    END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK TRANSACTION; THROW; END CATCH
END
GO

-- sp_LockOrderRound
CREATE OR ALTER PROCEDURE dbo.sp_LockOrderRound @session_id UNIQUEIDENTIFIER, @items NVARCHAR(MAX), @special_instructions NVARCHAR(500)=NULL
AS BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION; BEGIN TRY
        DECLARE @round_id UNIQUEIDENTIFIER=NEWID(), @round_number INT, @round_code NVARCHAR(50), @session_code NVARCHAR(50), @round_subtotal DECIMAL(12,2)=0, @log_code NVARCHAR(50);
        SELECT @session_code=session_code FROM dbo.dining_sessions WHERE id=@session_id;
        IF @session_code IS NULL BEGIN RAISERROR('Session not found.',16,1); RETURN; END
        SELECT @round_number=ISNULL(MAX(round_number),0)+1 FROM dbo.order_rounds WHERE session_id=@session_id;
        SET @round_code=CONCAT('RND-',RIGHT(REPLACE(@session_code,'DS-',''),12),'-',RIGHT('00'+CAST(@round_number AS NVARCHAR),3));
        INSERT INTO dbo.order_rounds (id,round_code,session_id,round_number,status,special_instructions,locked_at) VALUES (@round_id,@round_code,@session_id,@round_number,'Pending Approval',@special_instructions,GETUTCDATE());
        INSERT INTO dbo.round_items (id,round_id,busy_item_id,item_name,item_category,unit_price,quantity,line_total,item_notes,is_vegetarian,image_url)
        SELECT NEWID(),@round_id,JSON_VALUE(item.value,'$.busy_item_id'),JSON_VALUE(item.value,'$.item_name'),JSON_VALUE(item.value,'$.item_category'),TRY_CAST(JSON_VALUE(item.value,'$.unit_price') AS DECIMAL(10,2)),TRY_CAST(JSON_VALUE(item.value,'$.quantity') AS INT),TRY_CAST(JSON_VALUE(item.value,'$.unit_price') AS DECIMAL(10,2))*TRY_CAST(JSON_VALUE(item.value,'$.quantity') AS INT),JSON_VALUE(item.value,'$.item_notes'),TRY_CAST(JSON_VALUE(item.value,'$.is_vegetarian') AS BIT),JSON_VALUE(item.value,'$.image_url') FROM OPENJSON(@items) AS item;
        SELECT @round_subtotal=ISNULL(SUM(line_total),0) FROM dbo.round_items WHERE round_id=@round_id;
        UPDATE dbo.order_rounds SET round_subtotal=@round_subtotal,updated_at=GETUTCDATE() WHERE id=@round_id;
        EXEC dbo.sp_RecalculateSessionTotals @session_id;
        INSERT INTO dbo.notifications (type,title,message,target_role,related_entity,related_id) VALUES ('warning','New Order Round Pending Review',CONCAT('Round ',@round_number,' requires approval'),'Accountant','round',CAST(@round_id AS NVARCHAR(50)));
        SET @log_code=CONCAT('LOG-',FORMAT(GETUTCDATE(),'yyyyMMddHHmmss'),'-',RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)),'-',''),6));
        INSERT INTO dbo.audit_logs (log_code,event_type,session_id,round_id,details) VALUES (@log_code,'ROUND_LOCKED',@session_id,@round_id,CONCAT('Round ',@round_number,' locked. Total: ',@round_subtotal));
        COMMIT TRANSACTION;
        SELECT * FROM dbo.order_rounds WHERE id=@round_id;
        SELECT * FROM dbo.round_items WHERE round_id=@round_id;
    END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK TRANSACTION; THROW; END CATCH
END
GO

-- sp_ApproveRound
CREATE OR ALTER PROCEDURE dbo.sp_ApproveRound @round_id UNIQUEIDENTIFIER, @approved_by UNIQUEIDENTIFIER
AS BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION; BEGIN TRY
        DECLARE @approver_name NVARCHAR(100), @session_id UNIQUEIDENTIFIER, @round_number INT, @log_code NVARCHAR(50);
        SELECT @session_id=session_id,@round_number=round_number FROM dbo.order_rounds WHERE id=@round_id;
        IF @session_id IS NULL BEGIN RAISERROR('Round not found.',16,1); RETURN; END
        SELECT @approver_name=name FROM dbo.users WHERE id=@approved_by;
        UPDATE dbo.order_rounds SET status='In Kitchen Queue',approved_by=@approved_by,approved_at=GETUTCDATE(),updated_at=GETUTCDATE() WHERE id=@round_id AND status='Pending Approval';
        IF @@ROWCOUNT=0 BEGIN RAISERROR('Round is not in Pending Approval status.',16,1); RETURN; END
        INSERT INTO dbo.notifications (type,title,message,target_role,related_entity,related_id) VALUES ('info','New Order in Kitchen Queue',CONCAT('Round ',@round_number,' is ready to prepare'),'Kitchen Staff','round',CAST(@round_id AS NVARCHAR(50)));
        SET @log_code=CONCAT('LOG-',FORMAT(GETUTCDATE(),'yyyyMMddHHmmss'),'-',RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)),'-',''),6));
        INSERT INTO dbo.audit_logs (log_code,event_type,session_id,round_id,performed_by,performed_by_name,details) VALUES (@log_code,'ROUND_APPROVED',@session_id,@round_id,@approved_by,@approver_name,CONCAT('Round ',@round_number,' approved by ',ISNULL(@approver_name,'system')));
        COMMIT TRANSACTION;
        SELECT * FROM dbo.order_rounds WHERE id=@round_id;
        SELECT * FROM dbo.round_items WHERE round_id=@round_id;
    END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK TRANSACTION; THROW; END CATCH
END
GO

-- sp_RejectRound
CREATE OR ALTER PROCEDURE dbo.sp_RejectRound @round_id UNIQUEIDENTIFIER, @rejected_by UNIQUEIDENTIFIER, @rejection_reason NVARCHAR(500), @rejection_code NVARCHAR(30)
AS BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION; BEGIN TRY
        DECLARE @rejector_name NVARCHAR(100), @session_id UNIQUEIDENTIFIER, @round_number INT, @log_code NVARCHAR(50);
        SELECT @session_id=session_id,@round_number=round_number FROM dbo.order_rounds WHERE id=@round_id;
        IF @session_id IS NULL BEGIN RAISERROR('Round not found.',16,1); RETURN; END
        SELECT @rejector_name=name FROM dbo.users WHERE id=@rejected_by;
        UPDATE dbo.order_rounds SET status='Rejected',rejected_by=@rejected_by,rejection_reason=@rejection_reason,rejection_code=@rejection_code,rejected_at=GETUTCDATE(),updated_at=GETUTCDATE() WHERE id=@round_id AND status='Pending Approval';
        IF @@ROWCOUNT=0 BEGIN RAISERROR('Round is not in Pending Approval status.',16,1); RETURN; END
        EXEC dbo.sp_RecalculateSessionTotals @session_id;
        INSERT INTO dbo.notifications (type,title,message,related_entity,related_id) VALUES ('error','Order Round Rejected',CONCAT('Round ',@round_number,' was rejected: ',@rejection_reason),'round',CAST(@round_id AS NVARCHAR(50)));
        SET @log_code=CONCAT('LOG-',FORMAT(GETUTCDATE(),'yyyyMMddHHmmss'),'-',RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)),'-',''),6));
        INSERT INTO dbo.audit_logs (log_code,event_type,session_id,round_id,performed_by,performed_by_name,details) VALUES (@log_code,'ROUND_REJECTED',@session_id,@round_id,@rejected_by,@rejector_name,CONCAT('Round ',@round_number,' rejected. Code: ',@rejection_code,'. Reason: ',@rejection_reason));
        COMMIT TRANSACTION;
        SELECT * FROM dbo.order_rounds WHERE id=@round_id;
    END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK TRANSACTION; THROW; END CATCH
END
GO

-- sp_CloseSession
CREATE OR ALTER PROCEDURE dbo.sp_CloseSession @session_id UNIQUEIDENTIFIER, @amount_received DECIMAL(12,2), @payment_method NVARCHAR(20), @payment_reference NVARCHAR(200)=NULL, @payment_notes NVARCHAR(500)=NULL, @confirmed_by UNIQUEIDENTIFIER
AS BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION; BEGIN TRY
        DECLARE @confirmer_name NVARCHAR(100), @table_id UNIQUEIDENTIFIER, @log_code NVARCHAR(50);
        SELECT @confirmer_name=name FROM dbo.users WHERE id=@confirmed_by;
        SELECT @table_id=table_id FROM dbo.dining_sessions WHERE id=@session_id;
        IF @table_id IS NULL BEGIN RAISERROR('Session not found.',16,1); RETURN; END
        EXEC dbo.sp_RecalculateSessionTotals @session_id;
        UPDATE dbo.dining_sessions SET status='Closed',payment_status='Completed',payment_method=@payment_method,payment_reference=@payment_reference,payment_notes=@payment_notes,payment_confirmed_at=GETUTCDATE(),payment_confirmed_by=@confirmed_by,closed_at=GETUTCDATE(),updated_at=GETUTCDATE() WHERE id=@session_id;
        INSERT INTO dbo.payment_records (session_id,amount_received,payment_method,payment_reference,notes,status,confirmed_by,confirmed_at) VALUES (@session_id,@amount_received,@payment_method,@payment_reference,@payment_notes,'Completed',@confirmed_by,GETUTCDATE());
        UPDATE dbo.tables SET status='Available',updated_at=GETUTCDATE() WHERE id=@table_id;
        SET @log_code=CONCAT('LOG-',FORMAT(GETUTCDATE(),'yyyyMMddHHmmss'),'-',RIGHT(REPLACE(CAST(NEWID() AS NVARCHAR(36)),'-',''),6));
        INSERT INTO dbo.audit_logs (log_code,event_type,session_id,performed_by,performed_by_name,details) VALUES (@log_code,'SESSION_CLOSED',@session_id,@confirmed_by,@confirmer_name,CONCAT('Session closed. Amount: ',@amount_received,' via ',@payment_method));
        COMMIT TRANSACTION;
        SELECT ds.*,t.table_code,t.table_name FROM dbo.dining_sessions ds JOIN dbo.tables t ON t.id=ds.table_id WHERE ds.id=@session_id;
    END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK TRANSACTION; THROW; END CATCH
END
GO

-- sp_ClaimNextBusyJob
CREATE OR ALTER PROCEDURE dbo.sp_ClaimNextBusyJob @worker_id NVARCHAR(100)
AS BEGIN
    SET NOCOUNT ON;
    DECLARE @job_id UNIQUEIDENTIFIER=NULL;
    ;WITH next_job AS (SELECT TOP 1 id FROM dbo.busy_sync_queue WITH (UPDLOCK,READPAST,ROWLOCK) WHERE status='pending' AND next_attempt_at<=GETUTCDATE() ORDER BY priority ASC,created_at ASC)
    UPDATE bsq SET status='processing',picked_by=@worker_id,picked_at=GETUTCDATE(),attempt_count=attempt_count+1,last_attempt_at=GETUTCDATE(),updated_at=GETUTCDATE(),@job_id=bsq.id FROM dbo.busy_sync_queue bsq INNER JOIN next_job nj ON nj.id=bsq.id;
    SELECT id,operation,entity_type,entity_id,payload,status,priority,attempt_count,max_attempts,next_attempt_at,last_attempt_at,busy_reference,picked_by,picked_at,created_at FROM dbo.busy_sync_queue WHERE id=@job_id;
END
GO

-- sp_CompleteBusyJob
CREATE OR ALTER PROCEDURE dbo.sp_CompleteBusyJob @job_id UNIQUEIDENTIFIER, @busy_reference NVARCHAR(200)=NULL, @response_data NVARCHAR(MAX)=NULL
AS BEGIN
    SET NOCOUNT ON; SET XACT_ABORT ON;
    BEGIN TRANSACTION; BEGIN TRY
        DECLARE @operation NVARCHAR(50), @entity_type NVARCHAR(30), @entity_id NVARCHAR(50);
        SELECT @operation=operation,@entity_type=entity_type,@entity_id=entity_id FROM dbo.busy_sync_queue WHERE id=@job_id;
        UPDATE dbo.busy_sync_queue SET status='completed',busy_reference=@busy_reference,response_data=@response_data,completed_at=GETUTCDATE(),error_message=NULL,updated_at=GETUTCDATE() WHERE id=@job_id;
        IF @operation='create_sales_order' AND @entity_type='session' UPDATE dbo.dining_sessions SET busy_sales_order_ref=@busy_reference,busy_sync_status='synced',busy_sync_error=NULL,busy_synced_at=GETUTCDATE(),updated_at=GETUTCDATE() WHERE id=TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        IF @operation='append_items' AND @entity_type='round' UPDATE dbo.order_rounds SET busy_sync_status='synced',busy_sync_error=NULL,busy_synced_at=GETUTCDATE(),updated_at=GETUTCDATE() WHERE id=TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        IF @operation='finalize_invoice' AND @entity_type='payment' UPDATE dbo.dining_sessions SET busy_invoice_ref=@busy_reference,busy_sync_status='synced',busy_synced_at=GETUTCDATE(),updated_at=GETUTCDATE() WHERE id=TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        BEGIN TRY INSERT INTO dbo.busy_sync_log (entity_type,entity_id,action,response_data,status,busy_ref,attempt_count) SELECT entity_type,entity_id,operation,@response_data,'success',@busy_reference,attempt_count FROM dbo.busy_sync_queue WHERE id=@job_id; END TRY BEGIN CATCH END CATCH
        COMMIT TRANSACTION;
    END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK TRANSACTION; THROW; END CATCH
END
GO

-- sp_FailBusyJob
CREATE OR ALTER PROCEDURE dbo.sp_FailBusyJob @job_id UNIQUEIDENTIFIER, @error_message NVARCHAR(2000)
AS BEGIN
    SET NOCOUNT ON;
    DECLARE @attempt_count INT, @max_attempts INT, @entity_type NVARCHAR(30), @entity_id NVARCHAR(50), @operation NVARCHAR(50);
    SELECT @attempt_count=attempt_count,@max_attempts=max_attempts,@entity_type=entity_type,@entity_id=entity_id,@operation=operation FROM dbo.busy_sync_queue WHERE id=@job_id;
    IF @attempt_count>=@max_attempts BEGIN
        UPDATE dbo.busy_sync_queue SET status='failed',error_message=@error_message,updated_at=GETUTCDATE() WHERE id=@job_id;
        IF @entity_type='session' UPDATE dbo.dining_sessions SET busy_sync_status='failed',busy_sync_error=@error_message,updated_at=GETUTCDATE() WHERE id=TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
        IF @entity_type='round' UPDATE dbo.order_rounds SET busy_sync_status='failed',busy_sync_error=@error_message,updated_at=GETUTCDATE() WHERE id=TRY_CAST(@entity_id AS UNIQUEIDENTIFIER);
    END ELSE BEGIN
        DECLARE @delay INT=POWER(2,@attempt_count)*30; IF @delay>3600 SET @delay=3600;
        UPDATE dbo.busy_sync_queue SET status='pending',error_message=@error_message,next_attempt_at=DATEADD(SECOND,@delay,GETUTCDATE()),picked_by=NULL,picked_at=NULL,updated_at=GETUTCDATE() WHERE id=@job_id;
    END
    BEGIN TRY INSERT INTO dbo.busy_sync_log (entity_type,entity_id,action,status,error_message,attempt_count) VALUES (@entity_type,@entity_id,@operation,'failed',@error_message,@attempt_count); END TRY BEGIN CATCH END CATCH
END
GO

-- sp_EnqueueCustomerSync
CREATE OR ALTER PROCEDURE dbo.sp_EnqueueCustomerSync @customer_phone NVARCHAR(20), @customer_name NVARCHAR(100)
AS BEGIN
    SET NOCOUNT ON;
    IF EXISTS (SELECT 1 FROM dbo.busy_customers WHERE customer_phone=@customer_phone)
        UPDATE dbo.busy_customers SET customer_name=@customer_name,total_orders=total_orders+1,last_order_date=CAST(GETUTCDATE() AS DATE),updated_at=GETUTCDATE() WHERE customer_phone=@customer_phone;
    ELSE BEGIN
        INSERT INTO dbo.busy_customers (customer_phone,customer_name,sync_status,total_orders,last_order_date) VALUES (@customer_phone,@customer_name,'pending',1,CAST(GETUTCDATE() AS DATE));
        DECLARE @payload NVARCHAR(MAX)=(SELECT @customer_phone AS phone,@customer_name AS name,'Sundry Debtors' AS ledger_group FOR JSON PATH,WITHOUT_ARRAY_WRAPPER);
        INSERT INTO dbo.busy_sync_queue (operation,entity_type,entity_id,payload,priority) VALUES ('create_customer','customer',@customer_phone,@payload,2);
    END
END
GO

-- sp_UpdateCategoryItemCounts
CREATE OR ALTER PROCEDURE dbo.sp_UpdateCategoryItemCounts
AS BEGIN
    SET NOCOUNT ON;
    UPDATE mc SET item_count=(SELECT COUNT(*) FROM dbo.menu_items mi WHERE mi.category=mc.name AND mi.is_available=1),updated_at=GETUTCDATE() FROM dbo.menu_categories mc;
END
GO

PRINT '✓ All stored procedures created';
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 5: CREATE VIEWS
-- ═══════════════════════════════════════════════════════════

PRINT 'Creating views...';
GO

CREATE OR ALTER VIEW dbo.vw_ActiveSessions AS
SELECT ds.id,ds.session_code,ds.table_id,t.table_code,t.table_name,t.capacity,ds.customer_name,ds.customer_phone,ds.business_date,ds.status,ds.busy_sales_order_ref,ds.busy_invoice_ref,ds.busy_sync_status,ds.subtotal,ds.tax_amount,ds.discount_amount,ds.grand_total,ds.payment_status,ds.payment_method,ds.opened_at,ds.billed_at,ds.closed_at,DATEDIFF(MINUTE,ds.opened_at,GETUTCDATE()) AS elapsed_minutes,(SELECT COUNT(*) FROM dbo.order_rounds WHERE session_id=ds.id) AS order_rounds_count,(SELECT MAX(created_at) FROM dbo.order_rounds WHERE session_id=ds.id) AS last_activity FROM dbo.dining_sessions ds JOIN dbo.tables t ON t.id=ds.table_id WHERE ds.status NOT IN ('Archived');
GO

CREATE OR ALTER VIEW dbo.vw_KitchenQueue AS
SELECT ornd.id AS round_id,ornd.round_code,ornd.session_id,ornd.round_number,ornd.status,ornd.special_instructions,ornd.locked_at,ornd.approved_at,ornd.kitchen_accepted_at,ornd.prepared_at,ornd.ready_at,ornd.round_subtotal,ds.customer_name,ds.session_code,t.id AS table_id,t.table_code,t.table_name,CASE WHEN DATEDIFF(MINUTE,ornd.approved_at,GETUTCDATE())>=15 THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS is_priority,ISNULL(DATEDIFF(MINUTE,ornd.approved_at,GETUTCDATE()),0) AS time_since_approval FROM dbo.order_rounds ornd JOIN dbo.dining_sessions ds ON ds.id=ornd.session_id JOIN dbo.tables t ON t.id=ds.table_id WHERE ornd.status IN ('In Kitchen Queue','Accepted','Preparing','Ready','Served') AND ds.business_date=CAST(GETUTCDATE() AS DATE);
GO

CREATE OR ALTER VIEW dbo.vw_DailySalesSummary AS
SELECT ds.business_date,COUNT(DISTINCT ds.id) AS total_sessions,COUNT(DISTINCT ornd.id) AS total_rounds,ISNULL(SUM(ds.subtotal),0) AS total_subtotal,ISNULL(SUM(ds.tax_amount),0) AS total_tax,ISNULL(SUM(ds.discount_amount),0) AS total_discount,ISNULL(SUM(ds.grand_total),0) AS total_revenue,CASE WHEN COUNT(DISTINCT ds.id)>0 THEN ISNULL(SUM(ds.grand_total),0)/COUNT(DISTINCT ds.id) ELSE 0 END AS avg_order_value FROM dbo.dining_sessions ds LEFT JOIN dbo.order_rounds ornd ON ornd.session_id=ds.id AND ornd.status NOT IN ('Rejected','Draft') WHERE ds.status IN ('Closed','Archived') AND ds.payment_status='Completed' GROUP BY ds.business_date;
GO

CREATE OR ALTER VIEW dbo.vw_PendingApprovals AS
SELECT ornd.id,ornd.round_code,ornd.session_id,ornd.round_number,ornd.status,ornd.special_instructions,ornd.round_subtotal,ornd.locked_at,ISNULL(DATEDIFF(MINUTE,ornd.locked_at,GETUTCDATE()),0) AS waiting_minutes,ds.customer_name,ds.customer_phone,ds.session_code,t.table_code,t.table_name FROM dbo.order_rounds ornd JOIN dbo.dining_sessions ds ON ds.id=ornd.session_id JOIN dbo.tables t ON t.id=ds.table_id WHERE ornd.status='Pending Approval' AND ds.business_date=CAST(GETUTCDATE() AS DATE);
GO

CREATE OR ALTER VIEW dbo.vw_BusyQueueStats AS
SELECT COUNT(*) AS total_jobs,SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending,SUM(CASE WHEN status='processing' THEN 1 ELSE 0 END) AS processing,SUM(CASE WHEN status='completed' THEN 1 ELSE 0 END) AS completed,SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,SUM(CASE WHEN status='requires_manual_review' THEN 1 ELSE 0 END) AS needs_review,SUM(CASE WHEN status='pending' AND next_attempt_at<=GETUTCDATE() THEN 1 ELSE 0 END) AS ready_now,MIN(CASE WHEN status='pending' THEN created_at END) AS oldest_pending,MAX(completed_at) AS last_completed FROM dbo.busy_sync_queue WHERE created_at>=DATEADD(DAY,-7,GETUTCDATE());
GO

CREATE OR ALTER VIEW dbo.vw_MenuItemsFull AS
SELECT mi.id,mi.busy_item_id,mi.name,mi.busy_print_name AS print_name,mi.busy_alias AS alias,mi.category,mi.sub_category,mi.description,mi.price,mi.busy_purchase_rate AS purchase_rate,mi.busy_mrp AS mrp,mi.stock_quantity,mi.reorder_level,mi.busy_unit AS unit,mi.busy_hsn_code AS hsn_code,mi.busy_gst_rate AS gst_rate,mi.tax_rate,mi.busy_tax_category AS tax_category,mi.busy_item_group_code AS group_code,mi.busy_is_service AS is_service,mi.busy_opening_stock_value AS opening_stock_value,mi.is_available,mi.is_vegetarian,mi.is_vegan,mi.is_gluten_free,mi.spice_level,mi.preparation_time,mi.calories,mi.image_url,mi.sort_order,mi.last_synced_at,mi.created_at,mi.updated_at,mc.display_name AS category_display,mc.icon AS category_icon FROM dbo.menu_items mi LEFT JOIN dbo.menu_categories mc ON mc.name=mi.category;
GO

PRINT '✓ All views created';
GO

-- ═══════════════════════════════════════════════════════════
-- STEP 6: SEED ONLY ESSENTIAL DATA (Admin user + default settings)
-- No sample tables, no sample menu items — all via UI
-- ═══════════════════════════════════════════════════════════

PRINT 'Seeding essential data only...';
GO

-- Only 1 admin user for initial login — other users created from UI
INSERT INTO dbo.users (id, name, email, password_hash, role, is_active) VALUES
    ('A1000000-0000-0000-0000-000000000001', 'Administrator',
     'admin@restaurant.com',
     '$2y$12$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi',
     'Admin', 1);
PRINT '✓ Admin user created (admin@restaurant.com / admin123)';
GO

-- Default app settings (all editable from UI)
INSERT INTO dbo.app_settings (setting_key, setting_value, setting_group, description) VALUES
    -- General (editable from Settings → General)
    ('restaurant_name',     '',                 'general',  'Restaurant name'),
    ('restaurant_address',  '',                 'general',  'Physical address'),
    ('restaurant_phone',    '',                 'general',  'Contact number'),
    ('restaurant_gst',      '',                 'general',  'GST Number'),
    ('tax_rate',            '0.05',             'billing',  'Default GST rate'),
    ('currency_symbol',     '₹',               'billing',  'Currency symbol'),
    ('currency_code',       'INR',              'billing',  'Currency code'),

    -- Kitchen
    ('kitchen_warn_min',    '15',               'kitchen',  'Warning threshold minutes'),
    ('kitchen_danger_min',  '25',               'kitchen',  'Danger threshold minutes'),

    -- Operations
    ('approval_alert_min',  '5',                'ops',      'Approval pending alert minutes'),
    ('session_idle_min',    '30',               'ops',      'Session idle warning minutes'),

    -- BUSY Integration (configured from BUSY Integration page)
    ('busy_enabled',                'false',                'busy',     'BUSY integration enabled'),
    ('busy_db_type',                'xml_files',            'busy_db',  'Integration mode: xml_files or sqlserver'),
    ('busy_server_url',             '',                     'busy',     'BUSY server URL (e.g., http://localhost:981)'),
    ('busy_company_code',           '',                     'busy_db',  'BUSY company code'),
    ('busy_db_server',              '',                     'busy_db',  'SQL Server address'),
    ('busy_db_port',                '',                     'busy_db',  'SQL Server port'),
    ('busy_db_instance',            '',                     'busy_db',  'SQL Server instance name'),
    ('busy_db_name',                '',                     'busy_db',  'SQL Server database name'),
    ('busy_db_user',                '',                     'busy_db',  'SQL Server username'),
    ('busy_db_password',            '',                     'busy_db',  'SQL Server password'),
    ('busy_db_trust_cert',          'true',                 'busy_db',  'Trust server certificate'),
    ('busy_xml_output_dir',         'C:\BUSY_Imports',      'busy_db',  'XML watch folder'),
    ('busy_xml_processed_dir',      'C:\BUSY_Processed',    'busy_db',  'Processed files folder'),
    ('busy_xml_watch_enabled',      'true',                 'busy_db',  'Auto-watch enabled'),
    ('busy_xml_watch_interval_ms',  '15000',                'busy_db',  'Watch interval ms'),
    ('busy_last_sync_at',           '',                     'busy_db',  'Last sync timestamp'),
    ('busy_last_sync_count',        '0',                    'busy_db',  'Last sync item count');
PRINT '✓ Default settings seeded (all empty — configure from UI)';
GO

-- ═══════════════════════════════════════════════════════════
-- VERIFICATION
-- ═══════════════════════════════════════════════════════════

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  DATABASE SETUP VERIFICATION';
PRINT '═══════════════════════════════════════════════════';
PRINT '';

SELECT
    'Tables' AS Category, COUNT(*) AS Actual, 16 AS Expected,
    CASE WHEN COUNT(*)>=16 THEN '✓ OK' ELSE '✗ MISSING' END AS Status
FROM sys.tables WHERE schema_id=SCHEMA_ID('dbo')

UNION ALL SELECT 'Indexes', COUNT(*), 20,
    CASE WHEN COUNT(*)>=20 THEN '✓ OK' ELSE '✗ CHECK' END
FROM sys.indexes WHERE type_desc='NONCLUSTERED' AND is_primary_key=0 AND name IS NOT NULL AND OBJECT_SCHEMA_NAME(object_id)='dbo'

UNION ALL SELECT 'Stored Procedures', COUNT(*), 10,
    CASE WHEN COUNT(*)>=10 THEN '✓ OK' ELSE '✗ MISSING' END
FROM sys.procedures WHERE schema_id=SCHEMA_ID('dbo')

UNION ALL SELECT 'Views', COUNT(*), 6,
    CASE WHEN COUNT(*)>=6 THEN '✓ OK' ELSE '✗ MISSING' END
FROM sys.views WHERE schema_id=SCHEMA_ID('dbo')

UNION ALL SELECT 'Admin User', COUNT(*), 1,
    CASE WHEN COUNT(*)>=1 THEN '✓ OK' ELSE '✗ MISSING' END
FROM dbo.users WHERE role='Admin'

UNION ALL SELECT 'App Settings', COUNT(*), 25,
    CASE WHEN COUNT(*)>=25 THEN '✓ OK' ELSE '✗ CHECK' END
FROM dbo.app_settings

UNION ALL SELECT 'Tables (Restaurant)', COUNT(*), 0,
    '✓ OK (empty — create from UI)'
FROM dbo.tables

UNION ALL SELECT 'Menu Items', COUNT(*), 0,
    '✓ OK (empty — sync from BUSY)'
FROM dbo.menu_items;

PRINT '';
PRINT '═══════════════════════════════════════════════════';
PRINT '  SETUP COMPLETE!';
PRINT '';
PRINT '  Initial Login:';
PRINT '    Email:    admin@restaurant.com';
PRINT '    Password: admin123';
PRINT '';
PRINT '  Next Steps:';
PRINT '    1. Login as Admin';
PRINT '    2. Settings → General → Enter restaurant details';
PRINT '    3. Tables → Add restaurant tables';
PRINT '    4. Users → Add staff accounts';
PRINT '    5. BUSY Integration → Configure XML folder OR SQL Server';
PRINT '    6. Menu → Sync from BUSY';
PRINT '═══════════════════════════════════════════════════';
GO