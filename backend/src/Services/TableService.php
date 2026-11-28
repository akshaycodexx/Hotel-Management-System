<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Logger;
use RuntimeException;

class TableService
{
    private Database $db;
    private AuditService $audit;
    private BusyTableService $busy;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->audit = new AuditService();
        $this->busy = new BusyTableService();
        $this->ensureSchema();
    }

    private function ensureSchema(): void
    {
        static $checked = false;
        if ($checked) return;
        $checked = true;
        try {
            $this->db->execute("
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'reservation_name' AND object_id = OBJECT_ID('dbo.tables'))
                    ALTER TABLE dbo.tables ADD reservation_name NVARCHAR(100) NULL;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'reservation_phone' AND object_id = OBJECT_ID('dbo.tables'))
                    ALTER TABLE dbo.tables ADD reservation_phone NVARCHAR(20) NULL;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'reservation_time' AND object_id = OBJECT_ID('dbo.tables'))
                    ALTER TABLE dbo.tables ADD reservation_time NVARCHAR(50) NULL;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'reservation_notes' AND object_id = OBJECT_ID('dbo.tables'))
                    ALTER TABLE dbo.tables ADD reservation_notes NVARCHAR(255) NULL;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'reservation_pax' AND object_id = OBJECT_ID('dbo.tables'))
                    ALTER TABLE dbo.tables ADD reservation_pax INT NULL;
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'guest_count' AND object_id = OBJECT_ID('dbo.dining_sessions'))
                    ALTER TABLE dbo.dining_sessions ADD guest_count INT NOT NULL DEFAULT 1;
            ");
        } catch (\Throwable $e) {
            Logger::warning('TableService ensureSchema error: ' . $e->getMessage());
        }
    }

    /**
     * Get all tables with filters
     */
    public function getAll(array $filters = []): array
    {
        // Auto-check 15m/20m inactivity and auto-release before returning table list
        try {
            (new TableStatusService())->checkInactivityAndAutoRelease();
        } catch (\Throwable $e) {
            Logger::warning('Inactivity check in TableService::getAll: ' . $e->getMessage());
        }

        $tenantId = \App\Core\Auth::activeTenantId();
        $where  = ['t.tenant_id = :tid', 'ISNULL(t.is_system_pos, 0) = 0'];
        $params = ['tid' => $tenantId];

        if (!empty($filters['status'])) {
            $where[]          = 't.status = :status';
            $params['status'] = $filters['status'];
        }
        if (!empty($filters['location'])) {
            $where[]            = 't.location = :location';
            $params['location'] = $filters['location'];
        }
        if (isset($filters['is_active'])) {
            $where[]          = 't.is_active = :active';
            $params['active'] = (int) $filters['is_active'];
        }

        $whereClause = implode(' AND ', $where);

        $tables = $this->db->fetchAll(
            "SELECT t.*
             FROM dbo.tables t
             WHERE {$whereClause}
             ORDER BY TRY_CAST(t.busy_table_code AS INT), t.busy_table_code",
            $params
        );

        // Fetch all active/billed sessions across all tables for multi-diner grouping (tenant-scoped)
        $activeSessions = $this->db->fetchAll(
            "SELECT ds.id, ds.session_code, ds.table_id, ds.customer_name, ds.customer_phone, ds.opened_at,
                    ds.status, ds.payment_status, ds.order_source, ds.token_number, ds.subtotal, ds.grand_total,
                    ISNULL(ds.guest_count, 1) AS guest_count,
                    (SELECT COUNT(*) FROM dbo.order_rounds r
                     WHERE r.session_id = ds.id AND r.status NOT IN ('Cancelled', 'Rejected')) AS round_count
             FROM dbo.dining_sessions ds
             WHERE ds.status IN ('Active', 'Billed') AND ds.tenant_id = :tid
             ORDER BY ds.opened_at ASC",
            ['tid' => $tenantId]
        );

        $sessionsByTable = [];
        foreach ($activeSessions as $s) {
            $sessionsByTable[$s['table_id']][] = $s;
        }

        return array_map(function ($table) use ($sessionsByTable) {
            $tableSessions = $sessionsByTable[$table['id']] ?? [];
            return $this->enrichTableWithActiveDiners($table, $tableSessions);
        }, $tables);
    }

    /**
     * Get table by ID
     */
    public function getById(string $tableId): ?array
    {
        // Auto-check inactivity
        try {
            (new TableStatusService())->checkInactivityAndAutoRelease();
        } catch (\Throwable) {}

        $table = $this->db->fetchOne(
            "SELECT t.*, tn.name AS tenant_name, tn.slug AS tenant_slug, tn.currency_symbol, tn.address AS restaurant_address
             FROM dbo.tables t
             LEFT JOIN dbo.tenants tn ON tn.id = t.tenant_id
             WHERE t.id = :id",
            ['id' => $tableId]
        );

        if (!$table) {
            return null;
        }

        $activeDiners = $this->db->fetchAll(
            "SELECT ds.id, ds.session_code, ds.table_id, ds.customer_name, ds.customer_phone, ds.opened_at, ds.status, ds.payment_status, ds.subtotal, ds.grand_total,
                    ISNULL(ds.guest_count, 1) AS guest_count,
                    (SELECT COUNT(*) FROM dbo.order_rounds r
                     WHERE r.session_id = ds.id AND r.status NOT IN ('Cancelled', 'Rejected')) AS round_count
             FROM dbo.dining_sessions ds
             WHERE ds.table_id = :tid AND ds.status IN ('Active', 'Billed')
             ORDER BY ds.opened_at ASC",
            ['tid' => $tableId]
        );

        $table = $this->enrichTableWithActiveDiners($table, $activeDiners);
        return $this->attachRestaurantDetails($table);
    }

    /**
     * Helper to attach all active diners and calculate table-level seating metrics
     */
    private function enrichTableWithActiveDiners(array $table, array $activeDiners): array
    {
        $table['active_diners'] = $activeDiners;
        $table['active_diner_count'] = count($activeDiners);
        $table['active_sessions'] = $activeDiners;
        $table['current_session'] = !empty($activeDiners) ? $activeDiners[0] : null;
        $table['consolidated_grand_total'] = !empty($activeDiners) ? (float) array_sum(array_column($activeDiners, 'grand_total')) : 0.0;

        $capacity = max(1, (int) ($table['capacity'] ?? 4));
        $occupiedSeats = (int) array_sum(array_map(fn($d) => max(1, (int) ($d['guest_count'] ?? 1)), $activeDiners));
        $freeSeats = max(0, $capacity - $occupiedSeats);
        $isFull = ($occupiedSeats >= $capacity);
        $isPartial = ($occupiedSeats > 0 && $occupiedSeats < $capacity);

        // Check if all active diners are paid
        $allPaid = !empty($activeDiners) && !in_array(false, array_map(fn($d) => ($d['payment_status'] ?? '') === 'Completed', $activeDiners), true);

        $table['capacity'] = $capacity;
        $table['occupied_seats'] = $occupiedSeats;
        $table['free_seats'] = $freeSeats;
        $table['is_full'] = $isFull;
        $table['is_partial'] = $isPartial;
        $table['is_paid_booked'] = $allPaid;
        $table['reservation_pax'] = isset($table['reservation_pax']) && $table['reservation_pax'] !== null ? (int) $table['reservation_pax'] : null;

        if (!empty($activeDiners)) {
            $names = array_values(array_unique(array_filter(array_column($activeDiners, 'customer_name'))));
            $table['seated_customer_name'] = implode(', ', $names);
            $table['current_session_id']   = $activeDiners[0]['id'];
            $table['table_total_amount']   = array_sum(array_column($activeDiners, 'grand_total'));

            // Earliest seated diner time
            $table['active_session_opened_at'] = $activeDiners[0]['opened_at'];
            $table['active_round_count'] = (int) array_sum(array_column($activeDiners, 'round_count'));

            // Dynamic runtime synchronization:
            // If active diners exist, table status should accurately reflect ordering vs occupied/serving/billing
            if ($table['active_round_count'] > 0) {
                if (in_array($table['status'], ['Available', 'Ordering'], true)) {
                    $table['status'] = 'Occupied';
                }
            } else {
                // Diners seated but 0 orders placed yet
                if (in_array($table['status'], ['Available', 'Occupied'], true)) {
                    $table['status'] = 'Ordering';
                }
            }
        } else {
            $table['seated_customer_name'] = null;
            $table['current_session_id'] = null;
            $table['active_session_opened_at'] = null;
            $table['table_total_amount'] = 0;
            $table['active_round_count'] = 0;

            // If no active diners and table is not Inactive or Reserved, ensure status is Available
            if (!in_array($table['status'], ['Available', 'Reserved', 'Inactive'], true)) {
                $table['status'] = 'Available';
            }
        }

        return $this->enrichTableInactivityStatus($table);
    }

    /**
     * Helper to compute idle minutes and attach 'Late - No Order' status if >= 15 min with no order.
     */
    private function enrichTableInactivityStatus(array $table): array
    {
        $hasActiveSession = !empty($table['current_session_id']) && !empty($table['active_session_opened_at']);
        $roundCount = (int) ($table['active_round_count'] ?? 0);

        if (!empty($table['active_session_opened_at'])) {
            $rawOpened = (string) $table['active_session_opened_at'];
            $utcParsed = str_ends_with($rawOpened, 'Z') ? $rawOpened : $rawOpened . ' UTC';
            $ts = strtotime($utcParsed);
            if ($ts !== false) {
                $table['active_session_opened_at'] = gmdate('Y-m-d\TH:i:s\Z', $ts);
            }
        }

        if ($hasActiveSession && $roundCount === 0 && $table['status'] !== 'Available' && $table['status'] !== 'Inactive') {
            $idleMin = isset($table['active_session_idle_minutes'])
                ? max(0, (int) $table['active_session_idle_minutes'])
                : 0;

            if ($idleMin === 0 && !empty($table['active_session_opened_at'])) {
                $openedAtStr = (string) $table['active_session_opened_at'];
                $utcStr = str_ends_with($openedAtStr, 'Z') ? $openedAtStr : $openedAtStr . ' UTC';
                $openedAt = strtotime($utcStr);
                $idleMin = max(0, (int) floor((time() - $openedAt) / 60));
            }

            $table['idle_minutes'] = $idleMin;

            if ($idleMin >= 15) {
                $table['is_late_no_order'] = true;
                $table['status'] = 'Late - No Order';
            } else {
                $table['is_late_no_order'] = false;
            }
        } else {
            $table['is_late_no_order'] = false;
            $table['idle_minutes'] = 0;
        }

        return $table;
    }

    /**
     * Update a table (table_code is never updatable)
     */
    /**
     * Update a table + sync changes to BUSY software.
     */
    public function update(string $tableId, array $data): array
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        $updates = [];
        $params  = ['id' => $tableId];

        $allowed = ['table_name', 'capacity', 'location', 'qr_code_url', 'status', 'is_active'];

        foreach ($allowed as $field) {
            if (array_key_exists($field, $data)) {
                $updates[]      = "{$field} = :{$field}";
                $params[$field] = $data[$field];
            }
        }

        if (empty($updates)) {
            return $table;
        }

        $updates[] = 'updated_at = GETUTCDATE()';

        $this->db->execute(
            "UPDATE dbo.tables SET " . implode(', ', $updates) . " WHERE id = :id",
            $params
        );

        // ✅ NEW — Sync writable fields to BUSY
        $busyCode = $table['busy_table_code'] ?? null;
        if ($busyCode) {
            $busyFields = array_intersect_key(
                $data,
                array_flip(['table_name', 'capacity', 'location', 'is_active'])
            );

            if (!empty($busyFields)) {
                try {
                    $this->busy->updateBusyTable((string) $busyCode, $busyFields);
                    $this->audit->log(
                        'TABLE_BUSY_SYNCED',
                        "Table {$table['table_name']} synced to BUSY: " . json_encode($busyFields)
                    );
                } catch (\Throwable $e) {
                    // Non-blocking — log but don't fail the update
                    Logger::warning(
                        "Failed to sync table {$tableId} to BUSY: " . $e->getMessage()
                    );
                    $this->audit->log(
                        'TABLE_BUSY_SYNC_FAILED',
                        "BUSY sync failed for {$table['table_name']}: " . $e->getMessage()
                    );
                }
            }
        }

        return $this->getById($tableId);
    }

    /**
     * Soft-delete: deactivate a table so it stops accepting new orders,
     * but keep all historical records (past sessions/rounds) intact.
     */
    /**
     * Deactivate + sync Active=N to BUSY.
     */
    public function deactivate(string $tableId): void
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        $this->db->execute(
            "UPDATE dbo.tables
             SET is_active = 0, status = 'Inactive', updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $tableId]
        );

        $this->audit->log('TABLE_DEACTIVATED', "Table deactivated: {$table['table_name']}");

        // ✅ NEW — Sync to BUSY (non-blocking)
        $busyCode = $table['busy_table_code'] ?? null;
        if ($busyCode) {
            try {
                $this->busy->setBusyTableActive((string) $busyCode, false);
                $this->audit->log(
                    'TABLE_BUSY_SYNCED',
                    "BUSY: {$table['table_name']} set to Not Active"
                );
            } catch (\Throwable $e) {
                Logger::warning(
                    "Failed to deactivate table {$tableId} in BUSY: " . $e->getMessage()
                );
                $this->audit->log(
                    'TABLE_BUSY_SYNC_FAILED',
                    "BUSY deactivate failed for {$table['table_name']}: " . $e->getMessage()
                );
            }
        }
    }

    /**
     * Reactivate a previously deactivated table — brings it back
     * into service as Available.
     */
    /**
     * Reactivate + sync Active=Y to BUSY.
     */
    public function reactivate(string $tableId): array
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        if ((bool) $table['is_active']) {
            throw new RuntimeException('Table is already active.', HTTP_CONFLICT);
        }

        $this->db->execute(
            "UPDATE dbo.tables
             SET is_active = 1, status = 'Available', updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $tableId]
        );

        $this->audit->log('TABLE_REACTIVATED', "Table reactivated: {$table['table_name']}");

        // ✅ NEW — Sync to BUSY (non-blocking)
        $busyCode = $table['busy_table_code'] ?? null;
        if ($busyCode) {
            try {
                $this->busy->setBusyTableActive((string) $busyCode, true);
                $this->audit->log(
                    'TABLE_BUSY_SYNCED',
                    "BUSY: {$table['table_name']} set to Active"
                );
            } catch (\Throwable $e) {
                Logger::warning(
                    "Failed to reactivate table {$tableId} in BUSY: " . $e->getMessage()
                );
                $this->audit->log(
                    'TABLE_BUSY_SYNC_FAILED',
                    "BUSY reactivate failed for {$table['table_name']}: " . $e->getMessage()
                );
            }
        }

        return $this->getById($tableId);
    }

    /**
     * Hard-delete: permanently remove the table row.
     * Blocked if any dining session ever referenced this table,
     * since deleting would orphan historical order/session records.
     */
    public function delete(string $tableId): void
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        $sessionCount = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.dining_sessions WHERE table_id = :id",
            ['id' => $tableId]
        );

        if ($sessionCount > 0) {
            throw new RuntimeException(
                "Cannot permanently delete this table — it has {$sessionCount} historical session(s). Deactivate it instead to preserve records.",
                HTTP_CONFLICT
            );
        }

        $this->db->execute(
            "DELETE FROM dbo.tables WHERE id = :id",
            ['id' => $tableId]
        );

        $this->audit->log('TABLE_DELETED', "Table permanently deleted: {$table['table_name']}");
    }

    /**
     * Get table by code (used for QR scan URL)
     */
    public function getByCode(string $codeOrName, ?string $tenantId = null): ?array
    {
        try {
            (new TableStatusService())->checkInactivityAndAutoRelease();
        } catch (\Throwable) {}

        $tenantId = $tenantId ?? \App\Core\Auth::tenantId();

        $where = ["(t.busy_table_code = :code OR t.table_name = :name)", "t.is_active = 1"];
        $params = [
            'code' => $codeOrName,
            'name' => $codeOrName,
        ];

        if ($tenantId) {
            $where[] = "t.tenant_id = :tid";
            $params['tid'] = $tenantId;
        }

        $whereClause = implode(' AND ', $where);

        $table = $this->db->fetchOne(
            "SELECT t.*, tn.name AS tenant_name, tn.slug AS tenant_slug, tn.currency_symbol, tn.address AS restaurant_address
             FROM dbo.tables t
             LEFT JOIN dbo.tenants tn ON tn.id = t.tenant_id
             WHERE {$whereClause}",
            $params
        );

        if (!$table) {
            return null;
        }

        $activeDiners = $this->db->fetchAll(
            "SELECT ds.id, ds.session_code, ds.table_id, ds.customer_name, ds.customer_phone, ds.opened_at, ds.status, ds.payment_status, ds.subtotal, ds.grand_total,
                    ISNULL(ds.guest_count, 1) AS guest_count,
                    (SELECT COUNT(*) FROM dbo.order_rounds r
                     WHERE r.session_id = ds.id AND r.status NOT IN ('Cancelled', 'Rejected')) AS round_count
             FROM dbo.dining_sessions ds
             WHERE ds.table_id = :tid AND ds.status IN ('Active', 'Billed')
             ORDER BY ds.opened_at ASC",
            ['tid' => $table['id']]
        );

        $table = $this->enrichTableWithActiveDiners($table, $activeDiners);
        return $this->attachRestaurantDetails($table);
    }

    /**
     * Reserve a table for a guest
     */
    public function reserve(string $tableId, array $data): array
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        $tenantId = \App\Core\Auth::activeTenantId();
        if (!empty($table['tenant_id']) && $tenantId && (string) $table['tenant_id'] !== (string) $tenantId) {
            throw new RuntimeException('Unauthorized access to this table.', HTTP_FORBIDDEN);
        }

        if ($table['status'] !== 'Available') {
            throw new RuntimeException("Table '{$table['table_name']}' is currently {$table['status']} and cannot be reserved.", HTTP_CONFLICT);
        }

        // Verify no active/billed dining session is still open on this table
        $activeCount = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.dining_sessions
             WHERE table_id = :tid AND status IN ('Active', 'Billed') AND payment_status <> 'Completed'",
            ['tid' => $tableId]
        );
        if ($activeCount > 0) {
            throw new RuntimeException("Table '{$table['table_name']}' currently has an active dining session and cannot be reserved.", HTTP_CONFLICT);
        }

        $resName  = sanitize_string($data['reservation_name'] ?? '');
        $resPhone = !empty($data['reservation_phone']) ? normalize_phone($data['reservation_phone']) : null;
        $resTime  = sanitize_string($data['reservation_time'] ?? '');
        $resNotes = sanitize_string($data['reservation_notes'] ?? '');
        $resPax   = isset($data['reservation_pax']) && (int) $data['reservation_pax'] > 0 ? (int) $data['reservation_pax'] : ((int) ($table['capacity'] ?? 4));

        if (empty($resName)) {
            throw new RuntimeException('Reservation guest name is required.', HTTP_UNPROCESSABLE);
        }

        $params = [
            'id'     => $tableId,
            'rname'  => $resName,
            'rphone' => $resPhone,
            'rtime'  => $resTime,
            'rnotes' => $resNotes,
            'rpax'   => $resPax,
        ];
        $tenantWhere = '';
        if ($tenantId) {
            $tenantWhere = ' AND (tenant_id = :tenant OR tenant_id IS NULL)';
            $params['tenant'] = $tenantId;
        }

        $this->db->execute(
            "UPDATE dbo.tables
             SET status = 'Reserved',
                 reservation_name = :rname,
                 reservation_phone = :rphone,
                 reservation_time = :rtime,
                 reservation_notes = :rnotes,
                 reservation_pax = :rpax,
                 updated_at = GETUTCDATE()
             WHERE id = :id{$tenantWhere}",
            $params
        );

        $this->audit->log('TABLE_RESERVED', "Table {$table['table_name']} reserved for {$resName} ({$resPax} pax)");
        return $this->getById($tableId) ?? $table;
    }

    /**
     * Cancel reservation and return table to Available
     */
    public function cancelReservation(string $tableId): array
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        $tenantId = \App\Core\Auth::activeTenantId();
        if (!empty($table['tenant_id']) && $tenantId && (string) $table['tenant_id'] !== (string) $tenantId) {
            throw new RuntimeException('Unauthorized access to this table.', HTTP_FORBIDDEN);
        }

        $params = ['id' => $tableId];
        $tenantWhere = '';
        if ($tenantId) {
            $tenantWhere = ' AND (tenant_id = :tenant OR tenant_id IS NULL)';
            $params['tenant'] = $tenantId;
        }

        $this->db->execute(
            "UPDATE dbo.tables
             SET status = 'Available',
                 reservation_name = NULL,
                 reservation_phone = NULL,
                 reservation_time = NULL,
                 reservation_notes = NULL,
                 reservation_pax = NULL,
                 updated_at = GETUTCDATE()
             WHERE id = :id{$tenantWhere}",
            $params
        );

        $this->audit->log('TABLE_RESERVATION_CANCELLED', "Reservation cancelled for table {$table['table_name']}");
        return $this->getById($tableId) ?? $table;
    }

    /**
     * Check-in reserved guest: clear reservation fields and unlock table
     */
    public function checkInReservation(string $tableId): array
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        $tenantId = \App\Core\Auth::activeTenantId();
        if (!empty($table['tenant_id']) && $tenantId && (string) $table['tenant_id'] !== (string) $tenantId) {
            throw new RuntimeException('Unauthorized access to this table.', HTTP_FORBIDDEN);
        }

        $resName = $table['reservation_name'] ?? 'Guest';

        $params = ['id' => $tableId];
        $tenantWhere = '';
        if ($tenantId) {
            $tenantWhere = ' AND (tenant_id = :tenant OR tenant_id IS NULL)';
            $params['tenant'] = $tenantId;
        }

        $this->db->execute(
            "UPDATE dbo.tables
             SET status = 'Available',
                 reservation_name = NULL,
                 reservation_phone = NULL,
                 reservation_time = NULL,
                 reservation_notes = NULL,
                 reservation_pax = NULL,
                 updated_at = GETUTCDATE()
             WHERE id = :id{$tenantWhere}",
            $params
        );

        $this->audit->log('TABLE_RESERVATION_CHECKIN', "Guest {$resName} checked in for table {$table['table_name']}");
        return $this->getById($tableId) ?? $table;
    }

    /**
     * Get a consolidated bill for all active sessions on a table
     */
    public function getConsolidatedTableBill(string $tableId): array
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        $activeSessions = $this->db->fetchAll(
            "SELECT id, session_code, customer_name, customer_phone, subtotal, tax_amount, discount_amount, grand_total, payment_status, status, opened_at
             FROM dbo.dining_sessions
             WHERE table_id = :tid AND status IN ('Active', 'Billed')
             ORDER BY opened_at ASC",
            ['tid' => $tableId]
        );

        if (empty($activeSessions)) {
            return [
                'table'           => $table,
                'diners'          => [],
                'rounds'          => [],
                'items'           => [],
                'subtotal'        => 0.0,
                'tax_amount'      => 0.0,
                'discount_amount' => 0.0,
                'grand_total'     => 0.0,
                'diner_count'     => 0,
            ];
        }

        $sessionIds = array_column($activeSessions, 'id');
        $placeholders = implode(',', array_fill(0, count($sessionIds), '?'));

        $rounds = $this->db->fetchAll(
            "SELECT r.id, r.round_number, r.round_code, r.status, r.round_subtotal AS subtotal,
                    ds.customer_name, ds.session_code, r.created_at
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             WHERE r.session_id IN ({$placeholders})
               AND r.status NOT IN ('Cancelled', 'Rejected')
             ORDER BY r.round_number ASC",
            $sessionIds
        );

        $roundIds = array_column($rounds, 'id');
        $items = [];
        if (!empty($roundIds)) {
            $rPlaceholders = implode(',', array_fill(0, count($roundIds), '?'));
            $items = $this->db->fetchAll(
                "SELECT ri.id, ri.round_id, ri.busy_item_id, ri.item_name, ri.unit_price,
                        ri.quantity, ri.line_total, ri.item_notes, ds.customer_name
                 FROM dbo.round_items ri
                 JOIN dbo.order_rounds r ON r.id = ri.round_id
                 JOIN dbo.dining_sessions ds ON ds.id = r.session_id
                 WHERE ri.round_id IN ({$rPlaceholders})",
                $roundIds
            );
        }

        $totalSubtotal = 0.0;
        $totalTax      = 0.0;
        $totalDiscount = 0.0;
        $totalGrand    = 0.0;

        foreach ($activeSessions as $s) {
            $totalSubtotal += (float) ($s['subtotal'] ?? 0);
            $totalTax      += (float) ($s['tax_amount'] ?? 0);
            $totalDiscount += (float) ($s['discount_amount'] ?? 0);
            $totalGrand    += (float) ($s['grand_total'] ?? 0);
        }

        return [
            'table'           => $table,
            'diners'          => $activeSessions,
            'rounds'          => $rounds,
            'items'           => $items,
            'subtotal'        => round($totalSubtotal, 2),
            'tax_amount'      => round($totalTax, 2),
            'discount_amount' => round($totalDiscount, 2),
            'grand_total'     => round($totalGrand, 2),
            'diner_count'     => count($activeSessions),
        ];
    }

    /**
     * Settle & close the full table bill for all active sessions
     */
    public function settleTableBill(string $tableId, array $data): array
    {
        $table = $this->getById($tableId);
        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        // Strict multi-tenant isolation: never allow one tenant to settle another tenant's table
        $authTenantId = \App\Core\Auth::tenantId();
        if ($authTenantId && !empty($table['tenant_id']) && strtolower((string) $table['tenant_id']) !== strtolower((string) $authTenantId)) {
            throw new RuntimeException('Access denied: table belongs to another restaurant.', HTTP_FORBIDDEN);
        }

        $paymentMethod = trim((string) ($data['payment_method'] ?? 'Cash'));
        $allowedMethods = ['Cash', 'Card', 'UPI', 'Online', 'Mixed'];
        if (!in_array($paymentMethod, $allowedMethods, true)) {
            throw new RuntimeException('Invalid payment method.', HTTP_UNPROCESSABLE);
        }

        $paymentRef    = isset($data['payment_reference']) ? substr(trim((string) $data['payment_reference']), 0, 200) : null;
        $notes         = substr(trim((string) ($data['payment_notes'] ?? 'Consolidated Table Payment')), 0, 500);

        $activeSessions = $this->db->fetchAll(
            "SELECT id, grand_total FROM dbo.dining_sessions
             WHERE table_id = :tid
               AND status IN ('Active', 'Billed')" .
            ($authTenantId ? " AND tenant_id = :tenant_id" : ""),
            $authTenantId ? ['tid' => $tableId, 'tenant_id' => $authTenantId] : ['tid' => $tableId]
        );

        if (empty($activeSessions)) {
            throw new RuntimeException('No active dining sessions to settle on this table.', HTTP_UNPROCESSABLE);
        }

        $confirmedBy = \App\Core\Auth::id();
        if (!$confirmedBy || !is_valid_uuid((string) $confirmedBy)) {
            $userUuid = $this->db->fetchColumn(
                "SELECT TOP 1 id FROM dbo.users WHERE LOWER(username) = 'admin' OR is_active = 1"
            );
            $confirmedBy = $userUuid ? (string) $userUuid : null;
        }
        $closedSessions = [];
        foreach ($activeSessions as $s) {
            $sid = (string) $s['id'];
            $amount = (float) ($s['grand_total'] ?? 0);

            $this->db->execute(
                "UPDATE dbo.dining_sessions
                 SET status = 'Closed',
                     payment_status = 'Completed',
                     payment_method = :pm,
                     payment_reference = :pref,
                     payment_notes = :pnotes,
                     payment_confirmed_at = GETUTCDATE(),
                     payment_confirmed_by = :cby,
                     closed_at = GETUTCDATE(),
                     updated_at = GETUTCDATE()
                 WHERE id = :id",
                [
                    'pm'     => $paymentMethod,
                    'pref'   => $paymentRef,
                    'pnotes' => $notes,
                    'cby'    => $confirmedBy,
                    'id'     => $sid,
                ]
            );

            // Also record in payment_records so daily revenue and ledger are accurate
            $this->db->execute(
                "INSERT INTO dbo.payment_records (
                    id, session_id, amount_received, payment_method,
                    payment_reference, notes, status,
                    confirmed_by, confirmed_at, created_at
                ) VALUES (
                    NEWID(), :sid, :amount, :pm,
                    :pref, :notes, 'Completed',
                    :cby, GETUTCDATE(), GETUTCDATE()
                )",
                [
                    'sid'    => $sid,
                    'amount' => $amount,
                    'pm'     => $paymentMethod,
                    'pref'   => $paymentRef,
                    'notes'  => $notes,
                    'cby'    => $confirmedBy,
                ]
            );

            $closedSessions[] = $sid;
        }

        // Cancel any pending or unapproved rounds for the settled sessions so they do not linger in waiter queue
        if (!empty($closedSessions)) {
            $placeholders = [];
            $roundParams = [];
            foreach ($closedSessions as $i => $csid) {
                $placeholders[] = ":sid{$i}";
                $roundParams["sid{$i}"] = $csid;
            }
            $inList = implode(',', $placeholders);
            $this->db->execute(
                "UPDATE dbo.order_rounds
                 SET status = 'Cancelled',
                     rejection_reason = 'Table bill settled',
                     updated_at = GETUTCDATE()
                 WHERE session_id IN ({$inList})
                   AND status NOT IN ('Served', 'Cancelled', 'Rejected')",
                $roundParams
            );
        }

        // Release Table to Available
        (new TableStatusService())->onSessionClosed($tableId);

        $this->audit->log(
            'TABLE_BILL_SETTLED',
            "Full table bill settled for table {$table['table_name']}. Closed " . count($closedSessions) . " session(s)."
        );

        return [
            'success'               => true,
            'table_id'              => $tableId,
            'closed_sessions_count' => count($closedSessions),
            'table'                 => $this->getById($tableId),
        ];
    }

    /**
     * Attach dynamic restaurant settings to table info
     */
    private function attachRestaurantDetails(?array $table): ?array
    {
        if (!$table) {
            return null;
        }

        try {
            $tTenantId = $table['tenant_id'] ?? null;
            $settingsService = new \App\Services\SettingsService($tTenantId);
            $settings = $settingsService->getMultiple([
                'restaurant_name',
                'restaurant_address',
                'restaurant_phone',
                'restaurant_gst',
            ], $tTenantId);

            $table['restaurant_name']    = !empty($settings['restaurant_name']) ? trim((string)$settings['restaurant_name']) : ($table['tenant_name'] ?? 'Restaurant');
            $table['restaurant_address'] = !empty($settings['restaurant_address']) ? trim((string)$settings['restaurant_address']) : '';
            $table['restaurant_phone']   = !empty($settings['restaurant_phone']) ? trim((string)$settings['restaurant_phone']) : '';
            $table['restaurant_gst']     = !empty($settings['restaurant_gst']) ? trim((string)$settings['restaurant_gst']) : '';
        } catch (\Throwable $e) {
            $table['restaurant_name'] = $table['restaurant_name'] ?? ($table['tenant_name'] ?? 'Restaurant');
        }

        // Security: Mask current_session_id for unauthenticated (public) callers to prevent IDOR / session hijacking
        if (!\App\Core\Auth::user()) {
            $table['current_session_id'] = null;
        }

        return $table;
    }

    /**
     * Returns BUSY tables merged with existing local import status.
     * Used by the "Import" modal to show what's already synced.
     */

    public function listBusyTablesWithStatus(): array
    {
        $svc = new BusyTableService();
        $busyTables = $svc->getAllBusyTables();

        $taken = $this->db->fetchAll(
            "SELECT busy_table_code, table_name, is_active
             FROM dbo.tables"
        );

        $takenMap = [];
        foreach ($taken as $t) {
            $takenMap[$t['busy_table_code']] = $t;
        }

        return array_map(function ($b) use ($takenMap) {
            $existing = $takenMap[$b['busy_code']] ?? null;
            return [
                'busy_code'    => $b['busy_code'],
                'name'         => $b['name'],
                'group'        => $b['group'],
                'capacity'     => $b['capacity'],
                'location'     => $b['location'],
                'is_imported'  => $existing !== null,
                'local_active' => $existing ? (bool) $existing['is_active'] : null,
            ];
        }, $busyTables);
    }

    // /**
    //  * Import selected BUSY tables into dbo.tables.
    //  * - New tables: inserted with a fresh local table_code (T001, T002, …)
    //  * - Already-imported tables: updated (name/capacity/location refreshed)
    //  *
    //  * @param string[] $busyCodes  BUSY codes to import
    //  * @return array{imported:int, updated:int, skipped:int, details:array}
    //  */

    public function importFromBusy(array $busyCodes): array
    {
        if (empty($busyCodes)) {
            throw new RuntimeException('No BUSY tables selected for import.', HTTP_UNPROCESSABLE);
        }
    
        $svc = new BusyTableService();
        $allBusy = $svc->getAllBusyTables();
    
        $busyMap = [];
        foreach ($allBusy as $b) {
            $busyMap[$b['busy_code']] = $b;
        }
    
        $imported = 0;
        $updated  = 0;
        $skipped  = 0;
        $details  = [];
    
        foreach ($busyCodes as $code) {
            $code = trim((string) $code);
            if ($code === '' || !isset($busyMap[$code])) {
                $skipped++;
                $details[] = ['busy_code' => $code, 'status' => 'not_found_in_busy'];
                continue;
            }
    
            $b = $busyMap[$code];
    
            $existing = $this->db->fetchOne(
                "SELECT id FROM dbo.tables WHERE busy_table_code = :bc",
                ['bc' => $code]
            );
    
            if ($existing) {
                $this->db->execute(
                    "UPDATE dbo.tables
                        SET table_name = :name,
                            capacity   = :cap,
                            location   = :loc,
                            updated_at = GETUTCDATE()
                      WHERE id = :id",
                    [
                        'name' => $b['name'],
                        'cap'  => (int) $b['capacity'],
                        'loc'  => $b['location'],
                        'id'   => $existing['id'],
                    ]
                );
                $updated++;
                $details[] = ['busy_code' => $code, 'status' => 'updated'];
            } else {
                $id = generate_uuid();
                $this->db->execute(
                    "INSERT INTO dbo.tables
                        (id, table_code, busy_table_code, table_name,
                         capacity, location, status, is_active)
                     VALUES
                        (:id, :tcode, :bcode, :name,
                         :cap, :loc, 'Available', 1)",
                    [
                        'id'    => $id,
                        'tcode' => $code,
                        'bcode' => $code,
                        'name'  => $b['name'],
                        'cap'   => (int) $b['capacity'],
                        'loc'   => $b['location'],
                    ]
                );
                $imported++;
                $details[] = ['busy_code' => $code, 'status' => 'imported'];
            }
        }
    
        $this->audit->log(
            'TABLES_IMPORTED',
            "Imported {$imported}, updated {$updated} from BUSY"
        );
    
        return compact('imported', 'updated', 'skipped', 'details');
    }
}