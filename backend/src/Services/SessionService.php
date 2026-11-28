<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;
use RuntimeException;
use App\Services\BusyIntegrationService;

/**
 * Dining session business logic
 */
class SessionService
{
    private Database $db;
    private AuditService $audit;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->audit = new AuditService();
    }

    /**
     * Look up existing active session or create a new one
     */
    public function lookupOrCreate(
        string $tableId,
        string $customerName,
        string $customerPhone,
        string $businessDate
    ): array {
        // Verify table exists
        $isUuid = preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $tableId);
        $table = null;
        if ($isUuid) {
            $table = $this->db->fetchOne(
                "SELECT id, busy_table_code, table_name, status, is_active, tenant_id, reservation_name, reservation_phone, reservation_time
                 FROM dbo.tables WHERE id = :id",
                ['id' => $tableId]
            );
        } else {
            $table = $this->db->fetchOne(
                "SELECT id, busy_table_code, table_name, status, is_active, tenant_id, reservation_name, reservation_phone, reservation_time
                 FROM dbo.tables WHERE busy_table_code = :code OR LOWER(table_name) = :name",
                ['code' => $tableId, 'name' => strtolower($tableId)]
            );
        }

        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }

        if (!$table['is_active']) {
            throw new RuntimeException('This table is not active.', HTTP_FORBIDDEN);
        }

        $normalizedPhone = normalize_phone($customerPhone);

        // If table is Reserved, check if this customer holds the reservation
        if ($table['status'] === 'Reserved') {
            $regPhone = !empty($table['reservation_phone']) ? normalize_phone((string) $table['reservation_phone']) : null;
            $guest = !empty($table['reservation_name']) ? $table['reservation_name'] : 'a registered guest';

            if (empty($regPhone)) {
                // If reservation was made without a phone number, prevent unauthorized QR auto-claim
                throw new RuntimeException("This table is reserved for {$guest}. Please ask restaurant staff or the front desk to seat and check you in.", HTTP_FORBIDDEN);
            }

            if ($regPhone !== $normalizedPhone) {
                throw new RuntimeException("This table is reserved for {$guest}. If this is your reservation, please verify using your registered 10-digit mobile number.", HTTP_FORBIDDEN);
            }

            // Reserving customer verified: release reservation lock so session and orders proceed
            $this->db->execute(
                "UPDATE dbo.tables
                 SET status = 'Available',
                     reservation_name = NULL,
                     reservation_phone = NULL,
                     reservation_time = NULL,
                     reservation_notes = NULL,
                     reservation_pax = NULL,
                     updated_at = GETUTCDATE()
                 WHERE id = :id",
                ['id' => $table['id']]
            );
            $table['status'] = 'Available';
        }

        // Step 1: Look for existing active session on this exact table for today's business date
        // In real restaurant operations: Table 4 has at most ONE active party.
        // If a companion/friend scans the QR with a different phone or name, they JOIN this table's running session.
        $existing = $this->db->fetchOne(
            "SELECT ds.*, t.busy_table_code, t.table_name
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE ds.table_id = :tid
               AND ds.business_date = :bdate
               AND ds.status NOT IN ('Closed', 'Archived', 'Cancelled')
               AND ds.payment_status != 'Completed'
             ORDER BY ds.opened_at DESC",
            [
                'tid'   => $table['id'],
                'bdate' => $businessDate,
            ]
        );

        if ($existing) {
            $existing['is_new'] = false;
            // If the session was started with a default walk-in phone ("0000000000") and this guest provided a real mobile number,
            // update the session with the real guest phone and name!
            if (($existing['customer_phone'] === '0000000000' || empty($existing['customer_phone'])) && $normalizedPhone !== '0000000000') {
                $this->db->execute(
                    "UPDATE dbo.dining_sessions
                     SET customer_phone = :phone,
                         customer_name = CASE WHEN customer_name IN ('Walk-in', 'Walk-in Guest', '') THEN :name ELSE customer_name END,
                         updated_at = GETUTCDATE()
                     WHERE id = :id",
                    [
                        'phone' => $normalizedPhone,
                        'name'  => $customerName,
                        'id'    => $existing['id'],
                    ]
                );
                $existing['customer_phone'] = $normalizedPhone;
                if (in_array($existing['customer_name'], ['Walk-in', 'Walk-in Guest', ''], true)) {
                    $existing['customer_name'] = $customerName;
                }
            }
            return $this->attachRestaurantDetails($existing);
        }

        // Step 2: Create new session
        try {
            $session = $this->db->transaction(function () use (
                $tableId, $customerName, $normalizedPhone, $businessDate, $table
            ) {
                $sessionId = generate_uuid();
                $tableCode = $table['busy_table_code'];

                // Generate session code
                $seqNum = (int) $this->db->fetchColumn(
                    "SELECT ISNULL(MAX(TRY_CAST(RIGHT(session_code, 3) AS INT)), 0) + 1
                     FROM dbo.dining_sessions
                     WHERE business_date = :bdate AND table_id = :tid",
                    ['bdate' => $businessDate, 'tid' => $tableId]
                );

                $sessionCode = 'DS-' . str_replace('-', '', $businessDate) . '-' .
                               $tableCode . '-' . str_pad((string) $seqNum, 3, '0', STR_PAD_LEFT);

                $tableTenantId = $table['tenant_id'] ?? \App\Core\Auth::activeTenantId();

                // Insert session
                $this->db->execute(
                    "INSERT INTO dbo.dining_sessions (
                        id, session_code, table_id, customer_name,
                        customer_phone, business_date, status, opened_at, tenant_id
                     ) VALUES (
                        :id, :code, :tid, :name,
                        :phone, :bdate, 'Active', GETUTCDATE(), :tenant_id
                     )",
                    [
                        'id'        => $sessionId,
                        'code'      => $sessionCode,
                        'tid'       => $tableId,
                        'name'      => $customerName,
                        'phone'     => $normalizedPhone,
                        'bdate'     => $businessDate,
                        'tenant_id' => $tableTenantId,
                    ]
                );

                // ❌ REMOVED — Direct status update to 'Occupied' is wrong here
                // Session just started, no orders yet → status should be 'Ordering', not 'Occupied'
                // The TableStatusService (called after transaction) handles this correctly.

                // Audit log
                $this->db->execute(
                    "INSERT INTO dbo.audit_logs (log_code, event_type, session_id, performed_by_name, details)
                     VALUES (:log, 'SESSION_CREATED', :sid, :name, :details)",
                    [
                        'log'     => generate_log_code(),
                        'sid'     => $sessionId,
                        'name'    => $customerName,
                        'details' => "New session for {$customerName} at table {$tableCode}",
                    ]
                );

                // Fetch and return the created session
                $session = $this->db->fetchOne(
                    "SELECT ds.*, t.busy_table_code, t.table_name
                     FROM dbo.dining_sessions ds
                     JOIN dbo.tables t ON t.id = ds.table_id
                     WHERE ds.id = :id",
                    ['id' => $sessionId]
                );

                $session['is_new'] = true;
                return $session;
            });

            // ✅ NEW — After transaction commits, update table status to "Ordering"
            // (Customer scanned QR, session started, but no orders placed yet)
            try {
                (new TableStatusService())->onSessionStarted($tableId);
            } catch (\Throwable $e) {
                // Non-blocking — session created successfully, just log the status update failure
                Logger::warning('Failed to update table status to Ordering: ' . $e->getMessage());
            }

            return $this->attachRestaurantDetails($session);

        } catch (\Throwable $e) {
            Logger::error('Session creation failed', [
                'error' => $e->getMessage(),
                'table' => $tableId,
                'phone' => $normalizedPhone,
            ]);

            throw new RuntimeException(
                'Could not start your session: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR
            );
        }
    }

    /**
     * Attach dynamic restaurant settings to session
     */
    private function attachRestaurantDetails(?array $session): ?array
    {
        if (!$session) {
            return null;
        }

        try {
            $tenantId = $session['tenant_id'] ?? \App\Core\Auth::tenantId();
            if ($tenantId) {
                $tenant = $this->db->fetchOne(
                    "SELECT name, address, owner_phone, gst_number FROM dbo.tenants WHERE id = :id",
                    ['id' => $tenantId]
                );
                if ($tenant) {
                    $session['restaurant_name']    = !empty($tenant['name']) ? trim((string)$tenant['name']) : 'Restaurant';
                    $session['restaurant_address'] = !empty($tenant['address']) ? trim((string)$tenant['address']) : '';
                    $session['restaurant_phone']   = !empty($tenant['owner_phone']) ? trim((string)$tenant['owner_phone']) : '';
                    $session['restaurant_gst']     = !empty($tenant['gst_number']) ? trim((string)$tenant['gst_number']) : '';
                    return $session;
                }
            }

            $tId = $session['tenant_id'] ?? null;
            $settingsService = new \App\Services\SettingsService($tId);
            $settings = $settingsService->getMultiple([
                'restaurant_name',
                'restaurant_address',
                'restaurant_phone',
                'restaurant_gst',
            ], $tId);

            $session['restaurant_name']    = !empty($settings['restaurant_name']) ? trim((string)$settings['restaurant_name']) : ($session['tenant_name'] ?? 'Restaurant');
            $session['restaurant_address'] = !empty($settings['restaurant_address']) ? trim((string)$settings['restaurant_address']) : '';
            $session['restaurant_phone']   = !empty($settings['restaurant_phone']) ? trim((string)$settings['restaurant_phone']) : '';
            $session['restaurant_gst']     = !empty($settings['restaurant_gst']) ? trim((string)$settings['restaurant_gst']) : '';
        } catch (\Throwable $e) {
            $session['restaurant_name'] = $session['restaurant_name'] ?? ($session['tenant_name'] ?? 'Restaurant');
        }

        return $session;
    }

    private function ensureCustomerHistoryColumns(): void
    {
        static $ensured = false;
        if ($ensured) return;
        try {
            $this->db->execute("IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.dining_sessions') AND name = 'is_customer_hidden') ALTER TABLE dbo.dining_sessions ADD is_customer_hidden BIT DEFAULT 0;");
            $ensured = true;
        } catch (\Throwable) {}
    }

    /**
     * Look up an active session (without creating)
     */
    public function lookup(
        ?string $tableId,
        string $customerPhone,
        ?string $businessDate = null
    ): ?array {
        $normalizedPhone = normalize_phone($customerPhone);
        $bdate = $businessDate ?: current_business_date();

        // 1. If tableId provided, check active session on that table for today
        if ($tableId) {
            $isUuid = preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $tableId);
            $session = null;
            if ($isUuid) {
                $session = $this->db->fetchOne(
                    "SELECT ds.*, t.busy_table_code, t.table_name
                     FROM dbo.dining_sessions ds
                     JOIN dbo.tables t ON t.id = ds.table_id
                     WHERE ds.table_id = :table_id
                       AND ds.customer_phone = :phone
                       AND ds.business_date = :bdate
                       AND ds.status NOT IN ('Closed', 'Archived', 'Cancelled')
                       AND ds.payment_status != 'Completed'
                     ORDER BY ds.opened_at DESC",
                    ['table_id' => $tableId, 'phone' => $normalizedPhone, 'bdate' => $bdate]
                );
            } else {
                $session = $this->db->fetchOne(
                    "SELECT ds.*, t.busy_table_code, t.table_name
                     FROM dbo.dining_sessions ds
                     JOIN dbo.tables t ON t.id = ds.table_id
                     WHERE (t.busy_table_code = :code OR LOWER(t.table_name) = :name)
                       AND ds.customer_phone = :phone
                       AND ds.business_date = :bdate
                       AND ds.status NOT IN ('Closed', 'Archived', 'Cancelled')
                       AND ds.payment_status != 'Completed'
                     ORDER BY ds.opened_at DESC",
                    ['code' => $tableId, 'name' => strtolower($tableId), 'phone' => $normalizedPhone, 'bdate' => $bdate]
                );
            }

            if ($session) {
                // Resume table condition: Food must be actively processing in the kitchen!
                $roundsCount = (int) $this->db->fetchColumn(
                    "SELECT COUNT(*) FROM dbo.order_rounds
                     WHERE session_id = :sid AND status NOT IN ('Cancelled', 'Rejected')",
                    ['sid' => $session['id']]
                );

                if ($roundsCount > 0) {
                    $session['active_rounds_count'] = $roundsCount;
                    $session['has_processing_food'] = true;
                    return $this->attachRestaurantDetails($session);
                }

                // If customer has 0 rounds ordered, no food is processing -> do not offer Resume
                return null;
            }
        }

        // 2. Otherwise look for any active session with ongoing cooking food for this customer phone
        $session = $this->db->fetchOne(
            "SELECT ds.*, t.busy_table_code, t.table_name
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE ds.customer_phone = :phone
               AND ds.business_date = :bdate
               AND ds.status NOT IN ('Closed', 'Archived', 'Cancelled')
               AND ds.payment_status != 'Completed'
             ORDER BY ds.opened_at DESC",
            ['phone' => $normalizedPhone, 'bdate' => $bdate]
        );

        if ($session) {
            $roundsCount = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.order_rounds
                 WHERE session_id = :sid AND status NOT IN ('Cancelled', 'Rejected')",
                ['sid' => $session['id']]
            );
            if ($roundsCount > 0) {
                $session['active_rounds_count'] = $roundsCount;
                $session['has_processing_food'] = true;
                return $this->attachRestaurantDetails($session);
            }
        }

        return null;
    }

    /**
     * Customer leaves table / finishes dining.
     * Sets session to Closed, records closed_at, and releases table to Available.
     */
    public function leaveTable(string $sessionId): array
    {
        $session = $this->getById($sessionId);
        if (!$session) {
            throw new \RuntimeException('Session not found', HTTP_NOT_FOUND);
        }

        // Mark session as Closed
        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET status = 'Closed',
                 closed_at = ISNULL(closed_at, GETUTCDATE()),
                 updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $sessionId]
        );

        // Cancel any pending unapproved rounds
        try {
            $this->db->execute(
                "UPDATE dbo.order_rounds
                 SET status = 'Cancelled',
                     rejection_reason = 'Customer left table',
                     updated_at = GETUTCDATE()
                 WHERE session_id = :sid AND status IN ('Draft', 'Submitted')",
                ['sid' => $sessionId]
            );
        } catch (\Throwable $e) {}

        // Release physical table
        try {
            (new TableStatusService())->onSessionClosed($session['table_id']);
        } catch (\Throwable $e) {
            $this->db->execute(
                "UPDATE dbo.tables SET status = 'Available', updated_at = GETUTCDATE() WHERE id = :tid",
                ['tid' => $session['table_id']]
            );
        }

        return [
            'success' => true,
            'message' => 'Table released and session closed',
            'session_id' => $sessionId,
        ];
    }

    /**
     * Get customer active session and all past orders
     */
    public function getCustomerOrderHistory(string $phone): array
    {
        $this->ensureCustomerHistoryColumns();
        $normalizedPhone = normalize_phone($phone);

        // 1. Check for current active session
        $activeSession = $this->db->fetchOne(
            "SELECT ds.*, t.busy_table_code, t.table_name
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE ds.customer_phone = :phone
               AND ds.status NOT IN ('Closed', 'Archived', 'Cancelled')
               AND ds.payment_status != 'Completed'
             ORDER BY ds.opened_at DESC",
            ['phone' => $normalizedPhone]
        );

        if ($activeSession) {
            $activeSession = $this->attachRestaurantDetails($activeSession);
            $activeSession['items'] = $this->getSessionItemsSummary((string) $activeSession['id']);
            $activeSession['session_token'] = \App\Core\Auth::generateCustomerSessionToken($activeSession);
        }

        // 2. Fetch past orders that haven't been customer-deleted
        $pastSessions = $this->db->fetchAll(
            "SELECT ds.*, t.busy_table_code, t.table_name
             FROM dbo.dining_sessions ds
             LEFT JOIN dbo.tables t ON t.id = ds.table_id
             WHERE ds.customer_phone = :phone
               AND ISNULL(ds.is_customer_hidden, 0) = 0
             ORDER BY ds.opened_at DESC",
            ['phone' => $normalizedPhone]
        );

        $history = [];
        foreach ($pastSessions as $s) {
            $isActive = $activeSession && ($activeSession['id'] === $s['id']);
            $items = $this->getSessionItemsSummary((string) $s['id']);

            $history[] = [
                'id'             => (string) $s['id'],
                'session_code'   => $s['session_code'],
                'table_name'     => $s['table_name'] ?? ('Table ' . substr((string) $s['table_id'], 0, 8)),
                'table_id'       => (string) $s['table_id'],
                'customer_name'  => $s['customer_name'],
                'customer_phone' => $s['customer_phone'],
                'business_date'  => $s['business_date'],
                'opened_at'      => $s['opened_at'],
                'closed_at'      => $s['closed_at'],
                'status'         => $s['status'],
                'payment_status' => $s['payment_status'],
                'payment_method' => $s['payment_method'],
                'subtotal'       => (float) $s['subtotal'],
                'tax_amount'     => (float) $s['tax_amount'],
                'grand_total'    => (float) $s['grand_total'],
                'is_active'      => $isActive,
                'items_count'    => count($items),
                'items'          => $items,
            ];
        }

        return [
            'phone'          => $normalizedPhone,
            'active_session' => $activeSession,
            'history'        => $history,
        ];
    }

    /**
     * Get itemized dish summary for a session
     */
    private function getSessionItemsSummary(string $sessionId): array
    {
        return $this->db->fetchAll(
            "SELECT ri.item_name AS menu_item_name,
                    SUM(ri.quantity) AS quantity,
                    MAX(ri.unit_price) AS unit_price,
                    SUM(ri.line_total) AS subtotal
             FROM dbo.order_rounds r
             JOIN dbo.round_items ri ON ri.round_id = r.id
             WHERE r.session_id = :sid AND r.status != 'Rejected'
             GROUP BY ri.item_name
             ORDER BY MIN(ri.created_at) ASC",
            ['sid' => $sessionId]
        );
    }

    /**
     * Delete/Hide single order history record for a customer
     */
    public function deleteCustomerOrderHistory(string $sessionId, string $phone): bool
    {
        $this->ensureCustomerHistoryColumns();
        $normalizedPhone = normalize_phone($phone);

        $params = ['phone' => $normalizedPhone];
        if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $sessionId)) {
            $sql = "UPDATE dbo.dining_sessions SET is_customer_hidden = 1, updated_at = GETUTCDATE() WHERE id = :id AND customer_phone = :phone";
            $params['id'] = $sessionId;
        } else {
            $sql = "UPDATE dbo.dining_sessions SET is_customer_hidden = 1, updated_at = GETUTCDATE() WHERE session_code = :code AND customer_phone = :phone";
            $params['code'] = $sessionId;
        }

        $affected = $this->db->execute($sql, $params);
        return $affected > 0;
    }

    /**
     * Clear all completed order history records for a customer
     */
    public function clearCustomerOrderHistory(string $phone): bool
    {
        $this->ensureCustomerHistoryColumns();
        $normalizedPhone = normalize_phone($phone);

        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET is_customer_hidden = 1, updated_at = GETUTCDATE()
             WHERE customer_phone = :phone
               AND (status IN ('Closed', 'Archived', 'Cancelled') OR payment_status = 'Completed')",
            ['phone' => $normalizedPhone]
        );

        return true;
    }

    /**
     * Get session by ID with table info
     */
    public function getById(string $sessionId): ?array
    {
        $session = $this->db->fetchOne(
            "SELECT ds.*, t.busy_table_code, t.table_name, t.capacity,
                    (SELECT COUNT(*) FROM dbo.order_rounds
                     WHERE session_id = ds.id) AS order_rounds_count,
                    (SELECT MAX(created_at) FROM dbo.order_rounds
                     WHERE session_id = ds.id) AS last_activity
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE ds.id = :id",
            ['id' => $sessionId]
        );

        return $this->attachRestaurantDetails($session);
    }

    /**
     * Get all sessions with filters and pagination
     */
    public function getAll(array $filters = [], int $page = 1, int $perPage = 20): array
    {
        $tenantId = \App\Core\Auth::activeTenantId();
        $where = ['ds.tenant_id = :tid'];
        $params = ['tid' => $tenantId];

        if (!empty($filters['status'])) {
            $where[] = 'ds.status = :status';
            $params['status'] = $filters['status'];
        }

        if (!empty($filters['table_id'])) {
            $where[] = 'ds.table_id = :table_id';
            $params['table_id'] = $filters['table_id'];
        }

        if (!empty($filters['business_date'])) {
            $where[] = 'ds.business_date = :business_date';
            $params['business_date'] = $filters['business_date'];
        }

        if (!empty($filters['payment_status'])) {
            $where[] = 'ds.payment_status = :payment_status';
            $params['payment_status'] = $filters['payment_status'];
        }

        if (!empty($filters['search'])) {
            $where[] = '(ds.session_code LIKE :search
                     OR ds.customer_name LIKE :search
                     OR ds.customer_phone LIKE :search
                     OR t.busy_table_code LIKE :search)';
            $params['search'] = '%' . $filters['search'] . '%';
        }

        $whereClause = implode(' AND ', $where);
        $offset = ($page - 1) * $perPage;

        // Count total
        $total = (int) $this->db->fetchColumn(
            "SELECT COUNT(*)
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE {$whereClause}",
            $params
        );

        // Fetch paginated
        $sessions = $this->db->fetchAll(
            "SELECT ds.*, t.busy_table_code, t.table_name,
                    (SELECT COUNT(*) FROM dbo.order_rounds
                     WHERE session_id = ds.id) AS order_rounds_count
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE {$whereClause}
             ORDER BY ds.opened_at DESC
             OFFSET {$offset} ROWS FETCH NEXT {$perPage} ROWS ONLY",
            $params
        );

        return [
            'sessions' => $sessions,
            'total'    => $total,
        ];
    }

    /**
     * Get active sessions (not closed/archived/cancelled)
     */
    public function getActive(): array
    {
        return $this->db->fetchAll(
            "SELECT * FROM dbo.vw_ActiveSessions
             WHERE status NOT IN ('Closed', 'Cancelled')
             ORDER BY opened_at DESC"
        );
    }

    /**
     * Get consolidated bill for a session — computed live from rounds & items.
     *
     * Returns a BillSummary shape:
     *   {
     *     session_id, session_code, table_name, customer_name, opened_at,
     *     rounds_breakdown: [{ round_number, items_count, round_total }],
     *     subtotal, discount_amount, tax_amount, tax_rate,
     *     net_subtotal, grand_total,
     *     payment_status, is_bill_requested, busy_invoice_ref
     *   }
     */
    public function getBill(string $sessionId): array
    {
        $session = $this->getById($sessionId);
        if (!$session) {
            throw new \RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }
    
        // Reuse the round-fetch that already attaches items
        $roundService = new \App\Services\RoundService();
        $allRounds    = $roundService->getBySession($sessionId);
    
        // Bill only Locked/Approved/Kitchen/Ready/Served rounds
        $billableRounds = array_values(array_filter($allRounds, fn($r) =>
            !in_array($r['status'], ['Draft', 'Rejected'], true)
        ));
    
        // Aggregate
        $subtotal        = 0.0;   // gross (before discount, before tax)
        $discountAmount  = 0.0;
        $taxAmount       = 0.0;
        $weightedTaxSum  = 0.0;   // for effective tax rate
        $weightedTaxBase = 0.0;
    
        $roundsBreakdown = [];
        $consolidatedItems = [];

        foreach ($billableRounds as $round) {
            $items       = $round['items'] ?? [];
            $roundTotal  = 0.0;
            $roundItemsFormatted = [];

            foreach ($items as $item) {
                $unitPrice = (float) ($item['unit_price']  ?? 0);
                $qty       = (int)   ($item['quantity']    ?? 0);
                $lineBase  = $unitPrice * $qty;

                // Prefer stored per-line amounts when present; else derive from rates
                $lineDiscount = isset($item['discount_amount'])
                    ? (float) $item['discount_amount']
                    : $lineBase * ((float) ($item['discount_percent'] ?? 0)) / 100.0;

                $lineNet = $lineBase - $lineDiscount;

                $lineTax = isset($item['tax_amount'])
                    ? (float) $item['tax_amount']
                    : $lineNet * ((float) ($item['tax_rate'] ?? 0)) / 100.0;

                $subtotal        += $lineBase;
                $discountAmount  += $lineDiscount;
                $taxAmount       += $lineTax;
                $roundTotal      += ($lineNet + $lineTax);

                // For effective tax rate display
                if ($lineNet > 0) {
                    $weightedTaxSum  += (float) ($item['tax_rate'] ?? 0) * $lineNet;
                    $weightedTaxBase += $lineNet;
                }

                $formattedItem = [
                    'id'            => $item['id'] ?? null,
                    'round_id'      => $round['id'] ?? null,
                    'round_number'  => (int) ($round['round_number'] ?? 1),
                    'busy_item_id'  => $item['busy_item_id'] ?? '',
                    'item_name'     => $item['item_name'] ?? '',
                    'item_category' => $item['item_category'] ?? '',
                    'unit_price'    => round($unitPrice, 2),
                    'quantity'      => $qty,
                    'line_total'    => round($lineNet, 2),
                    'tax_rate'      => (float) ($item['tax_rate'] ?? 0),
                    'tax_amount'    => round($lineTax, 2),
                    'item_notes'    => $item['item_notes'] ?? null,
                ];
                $roundItemsFormatted[] = $formattedItem;

                // Consolidate across rounds
                $cKey = ($item['busy_item_id'] ?: $item['item_name']) . '_' . sprintf('%.2f', $unitPrice);
                if (!isset($consolidatedItems[$cKey])) {
                    $consolidatedItems[$cKey] = [
                        'busy_item_id'  => $item['busy_item_id'] ?? '',
                        'item_name'     => $item['item_name'] ?? '',
                        'item_category' => $item['item_category'] ?? '',
                        'unit_price'    => round($unitPrice, 2),
                        'quantity'      => 0,
                        'line_total'    => 0.0,
                        'tax_amount'    => 0.0,
                    ];
                }
                $consolidatedItems[$cKey]['quantity']   += $qty;
                $consolidatedItems[$cKey]['line_total'] = round($consolidatedItems[$cKey]['line_total'] + $lineNet, 2);
                $consolidatedItems[$cKey]['tax_amount'] = round($consolidatedItems[$cKey]['tax_amount'] + $lineTax, 2);
            }

            $roundsBreakdown[] = [
                'round_id'     => $round['id'] ?? null,
                'round_number' => (int) ($round['round_number'] ?? 0),
                'round_code'   => $round['round_code'] ?? '',
                'items_count'  => count($items),
                'round_total'  => round($roundTotal, 2),
                'status'       => $round['status'] ?? '',
                'items'        => $roundItemsFormatted,
            ];
        }

        // Check if session has discount directly
        if ($discountAmount == 0.0 && !empty($session['discount_amount']) && (float) $session['discount_amount'] > 0) {
            $discountAmount = (float) $session['discount_amount'];
        }

        $netSubtotal = max(0.0, $subtotal - $discountAmount);

        // If line items didn't have per-line tax amount, calculate from tax rate or DB session
        if ($taxAmount == 0.0) {
            if (!empty($session['tax_amount']) && (float) $session['tax_amount'] > 0) {
                $taxAmount = (float) $session['tax_amount'];
            } elseif ($netSubtotal > 0) {
                $defaultTaxRate = (float) ($this->db->fetchColumn(
                    "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'tax_rate'"
                ) ?? 0.05);
                $taxAmount = round($netSubtotal * $defaultTaxRate, 2);
            }
        }

        $packagingCharge = max(0.0, (float) ($session['packaging_charge'] ?? 0));
        $grandTotal = $netSubtotal + $taxAmount + $packagingCharge;
        if (!empty($session['grand_total']) && (float) $session['grand_total'] > 0 && abs($grandTotal - (float) $session['grand_total']) < 0.5) {
            $grandTotal = (float) $session['grand_total'];
        }

        // Effective tax rate (0..1)
        $taxRate = $weightedTaxBase > 0
            ? round($weightedTaxSum / $weightedTaxBase / 100.0, 4)
            : ($netSubtotal > 0 ? round($taxAmount / $netSubtotal, 4) : 0.05);

        // Fetch Restaurant details isolated to this session's tenant
        $sTenantId = $session['tenant_id'] ?? null;
        $settingsService = new \App\Services\SettingsService($sTenantId);
        $settingsMap = $settingsService->getMultiple([
            'restaurant_name',
            'restaurant_address',
            'restaurant_phone',
            'restaurant_gst',
        ], $sTenantId);

        return [
            // Session context
            'session_id'        => $session['id'],
            'session_code'      => $session['session_code']   ?? null,
            'table_name'        => $session['table_name']     ?? null,
            'busy_table_code'   => $session['busy_table_code'] ?? null,
            'customer_name'     => $session['customer_name']  ?? null,
            'customer_phone'    => $session['customer_phone'] ?? null,
            'business_date'     => $session['business_date']  ?? null,
            'opened_at'         => $session['opened_at']      ?? $session['created_at'] ?? null,
            'closed_at'         => $session['closed_at']      ?? null,

            // Restaurant details
            'restaurant_name'    => !empty($settingsMap['restaurant_name']) ? trim((string)$settingsMap['restaurant_name']) : ($session['tenant_name'] ?? 'Restaurant'),
            'restaurant_address' => !empty($settingsMap['restaurant_address']) ? trim((string)$settingsMap['restaurant_address']) : '',
            'restaurant_phone'   => !empty($settingsMap['restaurant_phone']) ? trim((string)$settingsMap['restaurant_phone']) : '',
            'restaurant_gst'     => !empty($settingsMap['restaurant_gst']) ? trim((string)$settingsMap['restaurant_gst']) : '',

            // Items (both consolidated and per-round)
            'items'             => array_values($consolidatedItems),
            'rounds_breakdown'  => $roundsBreakdown,

            // Totals (all numbers, 2-dp rounded)
            'subtotal'          => round($subtotal, 2),
            'discount_amount'   => round($discountAmount, 2),
            'discount_reason'   => $session['discount_reason'] ?? null,
            'tax_amount'        => round($taxAmount, 2),
            'cgst_amount'       => round($taxAmount / 2, 2),
            'sgst_amount'       => round($taxAmount / 2, 2),
            'tax_rate'          => $taxRate,           // decimal, e.g. 0.05 for 5%
            'net_subtotal'      => round($netSubtotal, 2),
            'packaging_charge'  => round($packagingCharge, 2),
            'grand_total'       => round($grandTotal, 2),
            'order_type'        => $session['order_type'] ?? 'Dine-In',
            'token_number'      => $session['token_number'] ?? null,

            // Payment info
            'payment_status'    => $session['payment_status'] ?? 'Pending',
            'payment_method'    => $session['payment_method'] ?? null,
            'payment_reference' => $session['payment_reference'] ?? null,
            'amount_received'   => isset($session['amount_received']) ? (float) $session['amount_received'] : null,
            'is_bill_requested' => in_array($session['status'] ?? '', ['Billed', 'Closed'], true),
            'busy_invoice_ref'  => $session['busy_invoice_ref'] ?? null,
        ];
    }

    /**
     * Request the final bill (customer action)
     */
    public function requestBill(string $sessionId): array
    {
        $session = $this->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if ($session['status'] === SESSION_CLOSED) {
            throw new RuntimeException('Session is already closed.', HTTP_CONFLICT);
        }

        $this->db->callProcedure('dbo.sp_RecalculateSessionTotals', [
            'session_id' => $sessionId,
        ]);

        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET status = 'Billed',
                 billed_at = GETUTCDATE(),
                 updated_at = GETUTCDATE()
             WHERE id = :id AND status = 'Active'",
            ['id' => $sessionId]
        );

        $this->audit->log(
            'BILL_REQUESTED',
            "Customer requested bill for {$session['session_code']}",
            $sessionId
        );

        // ✅ NEW — Update table status to "Billing"
        try {
            (new TableStatusService())->onBillRequested($session['table_id']);
        } catch (\Throwable $e) {
            Logger::warning('Failed to update table status to Billing: ' . $e->getMessage());
        }

        // Existing notification
        try {
            (new NotificationService())->notifyPaymentSubmitted(
                $sessionId,
                $session['table_name'] ?? 'Table',
                'Pending'
            );
        } catch (\Throwable $e) {
            Logger::warning('Notify payment submitted failed: ' . $e->getMessage());
        }

        return $this->getById($sessionId);
    }

    /**
     * Confirm payment and close session
     */
    public function confirmPayment(
        string $sessionId,
        float $amountReceived,
        string $paymentMethod,
        ?string $paymentReference,
        ?string $paymentNotes
    ): array {
        $confirmedBy = Auth::id();
        if (!$confirmedBy) {
            throw new RuntimeException('Authentication required.', HTTP_UNAUTHORIZED);
        }

        if (!is_valid_uuid($confirmedBy)) {
            $userUuid = $this->db->fetchColumn(
                "SELECT TOP 1 id FROM dbo.users WHERE LOWER(username) = LOWER(:u) OR LOWER(name) = LOWER(:u)",
                ['u' => $confirmedBy]
            );
            if ($userUuid && is_valid_uuid((string) $userUuid)) {
                $confirmedBy = (string) $userUuid;
            } else {
                $adminUuid = $this->db->fetchColumn("SELECT TOP 1 id FROM dbo.users WHERE is_active = 1");
                if ($adminUuid) {
                    $confirmedBy = (string) $adminUuid;
                }
            }
        }
    
        $session = $this->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }
    
        if ($session['payment_status'] === PAYMENT_COMPLETED) {
            throw new RuntimeException(
                'Payment already completed for this session.',
                HTTP_CONFLICT
            );
        }
    
        if ($amountReceived < (float) $session['grand_total']) {
            throw new RuntimeException(
                sprintf(
                    'Amount received (%.2f) is less than grand total (%.2f).',
                    $amountReceived,
                    (float) $session['grand_total']
                ),
                HTTP_UNPROCESSABLE
            );
        }
    
        // Call SP to close session + create payment record
        $results = $this->db->callProcedure('dbo.sp_CloseSession', [
            'session_id'        => $sessionId,
            'amount_received'   => $amountReceived,
            'payment_method'    => $paymentMethod,
            'payment_reference' => $paymentReference,
            'payment_notes'     => $paymentNotes,
            'confirmed_by'      => $confirmedBy,
        ]);
    
        $paymentRecord = $this->db->fetchOne(
            "SELECT TOP 1
                pr.*,
                u.username AS confirmed_by_name
             FROM dbo.payment_records pr
             LEFT JOIN dbo.users u ON u.id = pr.confirmed_by
             WHERE pr.session_id = :sid
             ORDER BY pr.confirmed_at DESC",
            ['sid' => $sessionId]
        );
    
        // Use SP result if available, else re-fetch
        $sessionResult = $results[0][0] ?? $this->getById($sessionId);
    
        // Cancel any unserved rounds for this closed session
        try {
            $this->db->execute(
                "UPDATE dbo.order_rounds
                 SET status = 'Cancelled',
                     rejection_reason = 'Payment confirmed and session closed',
                     updated_at = GETUTCDATE()
                 WHERE session_id = :sid
                   AND status NOT IN ('Served', 'Cancelled', 'Rejected')",
                ['sid' => $sessionId]
            );
        } catch (\Throwable $e) {}

        // ✅ NEW — Payment confirmed → free the table
        try {
            (new TableStatusService())->onSessionClosed($session['table_id']);
        } catch (\Throwable $e) {
            Logger::warning('Failed to update table status after payment: ' . $e->getMessage());
        }
    
        // ─── BUSY invoice generation (non-blocking) ───
        try {
            $busy = new BusyIntegrationService();
            if ($busy->isEnabled()) {
                $busy->finalizeInvoice($sessionId);
            }
        } catch (\Throwable $e) {
            Logger::warning('BUSY invoice generation failed: ' . $e->getMessage());
        }
    
        // ─── BUSY sales order export queue (non-blocking) ───
        try {
            $busyEnabled = $this->db->fetchColumn(
                "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'busy_enabled'"
            );
    
            if ($busyEnabled === 'true') {
                $exportData = $this->getSessionForBusyExport($sessionId);
                if ($exportData) {
                    $jobId = generate_uuid();
                    $this->db->execute(
                        "INSERT INTO dbo.busy_sync_queue (
                            id, operation, entity_type, entity_id,
                            payload, priority, status
                         ) VALUES (
                            :id, 'create_sales_order', 'session', :eid,
                            :payload, 2, 'pending'
                         )",
                        [
                            'id'      => $jobId,
                            'eid'     => $sessionId,
                            'payload' => json_encode($exportData),
                        ]
                    );
                    Logger::info('BUSY sales order export queued', [
                        'session_id' => $sessionId,
                        'job_id'     => $jobId,
                    ]);
                }
            }
        } catch (\Throwable $e) {
            Logger::warning('BUSY export queue failed: ' . $e->getMessage());
        }
    
        try {
            (new NotificationService())->notifyPaymentConfirmed($sessionId);
        } catch (\Throwable $e) {
            Logger::warning('Notify payment confirmed failed: ' . $e->getMessage());
        }
    
        return [
            'session'        => $sessionResult,
            'payment_record' => $paymentRecord,
        ];
    }

    /**
     * Cancel a session
     */
    public function cancel(string $sessionId, string $reason): array
    {
        $session = $this->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if (in_array($session['status'], [SESSION_CLOSED, SESSION_ARCHIVED, SESSION_CANCELLED])) {
            throw new RuntimeException(
                "Cannot cancel a {$session['status']} session.",
                HTTP_CONFLICT
            );
        }

        $this->db->transaction(function () use ($sessionId, $session, $reason) {
            $this->db->execute(
                "UPDATE dbo.dining_sessions
                 SET status = 'Cancelled', updated_at = GETUTCDATE()
                 WHERE id = :id",
                ['id' => $sessionId]
            );

            // Reject any unserved kitchen order rounds so kitchen stops preparing
            $this->db->execute(
                "UPDATE dbo.order_rounds
                 SET status = 'Rejected', updated_at = GETUTCDATE()
                 WHERE session_id = :sid AND status NOT IN ('Served', 'Rejected')",
                ['sid' => $sessionId]
            );

            // Restore tracked inventory stock for items in cancelled rounds
            $roundItems = $this->db->fetchAll(
                "SELECT ri.busy_item_id, ri.quantity
                 FROM dbo.round_items ri
                 JOIN dbo.order_rounds r ON r.id = ri.round_id
                 WHERE r.session_id = :sid AND r.status <> 'Served'",
                ['sid' => $sessionId]
            );

            foreach ($roundItems as $ri) {
                $qty = (int) ($ri['quantity'] ?? 0);
                $bid = (string) ($ri['busy_item_id'] ?? '');
                if ($qty > 0 && !empty($bid)) {
                    $this->db->execute(
                        "UPDATE dbo.menu_items
                         SET stock_quantity = stock_quantity + :qty,
                             is_available = CASE WHEN (stock_quantity + :qty) > 0 THEN 1 ELSE is_available END,
                             updated_at = GETUTCDATE()
                         WHERE (busy_item_id = :bid OR CAST(id AS NVARCHAR(50)) = :bid) AND ISNULL(busy_is_service, 0) = 0",
                        ['qty' => $qty, 'bid' => $bid]
                    );
                }
            }

            $this->audit->log(
                EVENT_SESSION_CANCELLED,
                "Session cancelled. Reason: {$reason}",
                $sessionId
            );
        });

        // ✅ NEW — After transaction commits, free the table via service
        try {
            (new TableStatusService())->onSessionClosed($session['table_id']);
        } catch (\Throwable $e) {
            Logger::warning('Failed to update table status to Available: ' . $e->getMessage());
        }

        return $this->getById($sessionId);
    }

    /**
     * Archive a closed session
     */
    public function archive(string $sessionId): array
    {
        $session = $this->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if ($session['status'] !== SESSION_CLOSED) {
            throw new RuntimeException(
                'Only closed sessions can be archived.',
                HTTP_CONFLICT
            );
        }

        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET status = 'Archived',
                 archived_at = GETUTCDATE(),
                 updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $sessionId]
        );

        $this->audit->log('SESSION_ARCHIVED', "Session archived", $sessionId);

        // ✅ NEW — Ensure table is Available (safety net — should already be after close)
        try {
            (new TableStatusService())->onSessionClosed($session['table_id']);
        } catch (\Throwable $e) {
            Logger::warning('Failed to update table status on archive: ' . $e->getMessage());
        }

        return $this->getById($sessionId);
    }

        /**
     * Trigger BUSY sync for this session (called after creation if auto-sync enabled)
     */
    public function triggerBusySync(string $sessionId): void
    {
        if (!config('busy.auto_sync', true)) return;

        try {
            $busy = new BusyIntegrationService();
            if ($busy->isEnabled()) {
                $busy->createDraftSalesOrder($sessionId);
            }
        } catch (\Throwable $e) {
            Logger::warning('Async BUSY session sync failed: ' . $e->getMessage());
        }
    }

        /**
     * Get session data formatted for BUSY sales order export
     */
    public function getSessionForBusyExport(string $sessionId): ?array
    {
        $session = $this->getById($sessionId);
        if (!$session) return null;

        // Get all served rounds with items
        $items = $this->db->fetchAll(
            "SELECT ri.busy_item_id, ri.item_name, ri.item_category,
                    ri.unit_price, ri.quantity, ri.line_total,
                    mi.busy_unit AS unit, mi.busy_tax_category AS tax_category,
                    mi.busy_gst_rate AS gst_rate
             FROM dbo.round_items ri
             JOIN dbo.order_rounds r ON r.id = ri.round_id
             LEFT JOIN dbo.menu_items mi ON mi.busy_item_id = ri.busy_item_id
             WHERE r.session_id = :sid
               AND r.status NOT IN ('Rejected', 'Draft')
             ORDER BY r.round_number, ri.created_at",
            ['sid' => $sessionId]
        );

        // Get tax rate
        $taxRate = (float) ($this->db->fetchColumn(
            "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'tax_rate'"
        ) ?? 0.05);

        return [
            'session_code'    => $session['session_code'],
            'customer_name'   => $session['customer_name'],
            'customer_phone'  => $session['customer_phone'],
            'busy_table_code' => $session['busy_table_code'] ?? '',
            'table_name'      => $session['table_name'] ?? '',
            'business_date'   => $session['business_date'],
            'subtotal'        => (float) $session['subtotal'],
            'tax_amount'      => (float) $session['tax_amount'],
            'tax_rate'        => $taxRate,
            'discount_amount' => (float) $session['discount_amount'],
            'grand_total'     => (float) $session['grand_total'],
            'payment_method'  => $session['payment_method'],
            'payment_reference' => $session['payment_reference'],
            'items'           => $items,
        ];
    }
}