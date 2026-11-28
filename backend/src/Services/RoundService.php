<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;
use RuntimeException;
use App\Services\BusyIntegrationService;
use App\Services\NotificationService;

/**
 * Order round business logic
 */
class RoundService
{
    private Database $db;
    private AuditService $audit;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->audit = new AuditService();
    }

    /**
     * Lock an order round (customer submits their cart)
     */
    public function lockRound(
        string $sessionId,
        array $items,
        ?string $specialInstructions = null
    ): array {
        if (empty($items)) {
            throw new RuntimeException('Cannot submit an empty order.', HTTP_UNPROCESSABLE);
        }

        $session = $this->db->fetchOne(
            "SELECT id, status, table_id, tenant_id FROM dbo.dining_sessions WHERE id = :id",
            ['id' => $sessionId]
        );

        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if (empty($session['tenant_id']) && !empty($session['table_id'])) {
            $session['tenant_id'] = $this->db->fetchColumn(
                "SELECT tenant_id FROM dbo.tables WHERE id = :tid",
                ['tid' => $session['table_id']]
            );
        }

        // If session was Billed (customer requested bill but wants more items) or Created,
        // activate it so sp_LockOrderRound accepts it and the diner can continue ordering.
        if (in_array($session['status'], [SESSION_BILLED, SESSION_CREATED], true)) {
            $this->db->execute(
                "UPDATE dbo.dining_sessions SET status = 'Active', updated_at = GETUTCDATE() WHERE id = :id",
                ['id' => $sessionId]
            );
            $session['status'] = SESSION_ACTIVE;
        }

        if ($session['status'] !== SESSION_ACTIVE) {
            throw new RuntimeException(
                "Cannot add orders to a {$session['status']} session.",
                HTTP_CONFLICT
            );
        }

        $normalizedItems = array_map(function ($item) {
            $qty = max(1, (int) ($item['quantity'] ?? 1));
            $price = (float) ($item['unit_price'] ?? 0);
            return [
                'busy_item_id'   => (string) ($item['busy_item_id'] ?? ''),
                'item_name'      => (string) ($item['item_name'] ?? ''),
                'item_category'  => !empty($item['item_category']) ? (string) $item['item_category'] : 'General',
                'unit_price'     => $price,
                'quantity'       => $qty,
                'line_total'     => (float) ($item['line_total'] ?? ($price * $qty)),
                'item_notes'     => !empty($item['item_notes']) ? (string) $item['item_notes'] : null,
                'is_vegetarian'  => !empty($item['is_vegetarian']) ? 1 : 0,
                'image_url'      => !empty($item['image_url']) ? (string) $item['image_url'] : null,
            ];
        }, $items);

        $tenantId = $session['tenant_id'] ?? Auth::activeTenantId();

        // Validation: ensure item exists, is available, and has sufficient stock
        foreach ($normalizedItems as $item) {
            $bid = $item['busy_item_id'];
            $qty = $item['quantity'];
            $nameLower = strtolower(trim($item['item_name']));

            $menuItem = $this->db->fetchOne(
                "SELECT id, name, is_available, stock_quantity, busy_is_service
                 FROM dbo.menu_items
                 WHERE (busy_item_id = :bid OR CAST(id AS NVARCHAR(50)) = :id OR LOWER(name) = :name)
                   AND (tenant_id = :tid OR tenant_id IS NULL)",
                ['bid' => $bid, 'id' => $bid, 'name' => $nameLower, 'tid' => $tenantId]
            );

            if (!$menuItem) {
                // Auto-seed item so customer ordering never fails on hierarchical dishes or custom menu items
                $newItemId = generate_uuid();
                $this->db->execute(
                    "INSERT INTO dbo.menu_items (
                        id, tenant_id, busy_item_id, name, category, price,
                        is_available, is_vegetarian, busy_is_service, tax_rate, busy_gst_rate,
                        image_url, created_at, updated_at
                    ) VALUES (
                        :id, :tid, :bid, :name, :cat, :price,
                        1, :isveg, 1, 5.0, 5.0,
                        :img, GETUTCDATE(), GETUTCDATE()
                    )",
                    [
                        'id' => $newItemId,
                        'tid' => $tenantId,
                        'bid' => $bid ?: $newItemId,
                        'name' => $item['item_name'],
                        'cat' => $item['item_category'] ?: 'General',
                        'price' => $item['unit_price'],
                        'isveg' => $item['is_vegetarian'],
                        'img' => $item['image_url'] ?: '/images/food/others.jpg',
                    ]
                );
                $menuItem = [
                    'id' => $newItemId,
                    'name' => $item['item_name'],
                    'is_available' => 1,
                    'busy_is_service' => 1,
                    'stock_quantity' => null,
                ];
            }

            if (empty($menuItem['is_available'])) {
                throw new RuntimeException("Item '{$menuItem['name']}' is currently unavailable.", HTTP_BAD_REQUEST);
            }

            if (empty($menuItem['busy_is_service']) && isset($menuItem['stock_quantity'])) {
                if ((float)$menuItem['stock_quantity'] < $qty) {
                    throw new RuntimeException(
                        "Item '{$menuItem['name']}' has only " . (int)$menuItem['stock_quantity'] . " portion(s) remaining in stock.",
                        HTTP_CONFLICT
                    );
                }
            }
        }

        $results = $this->db->callProcedure('dbo.sp_LockOrderRound', [
            'session_id'           => $sessionId,
            'items'                => json_encode($normalizedItems),
            'special_instructions' => $specialInstructions,
        ]);

        if (empty($results) || empty($results[0])) {
            throw new RuntimeException('Failed to lock round.', HTTP_INTERNAL_ERROR);
        }

        $round = $results[0][0];
        $round['items'] = !empty($results[1])
            ? $results[1]
            : $this->fetchRoundItems($round['id']);

        // Stamp tenant_id onto order_rounds from session or active tenant
        $tenantId = $session['tenant_id'] ?? Auth::activeTenantId();
        if ($tenantId && !empty($round['id'])) {
            try {
                $this->db->execute(
                    "UPDATE dbo.order_rounds SET tenant_id = :tid WHERE id = :id",
                    ['tid' => $tenantId, 'id' => $round['id']]
                );
                $round['tenant_id'] = $tenantId;
            } catch (\Throwable $e) {
                Logger::warning('Failed to stamp tenant_id on order_rounds: ' . $e->getMessage());
            }
        }

        // ✅ Decrement stock for non-service items and trigger low-stock/stockout alerts
        try {
            $notifService = new NotificationService();
            foreach ($normalizedItems as $item) {
                $bid = $item['busy_item_id'];
                $qty = (int) $item['quantity'];

                $this->db->execute(
                    "UPDATE dbo.menu_items
                     SET stock_quantity = CASE
                             WHEN (stock_quantity - :q1) < 0 THEN 0
                             ELSE stock_quantity - :q2
                         END,
                         is_available = CASE
                             WHEN (stock_quantity - :q3) <= 0 THEN 0
                             ELSE is_available
                         END,
                         updated_at = GETUTCDATE()
                     WHERE (busy_item_id = :bid OR CAST(id AS NVARCHAR(50)) = :id)
                       AND (tenant_id = :tid OR tenant_id IS NULL)
                       AND ISNULL(busy_is_service, 1) = 0
                       AND stock_quantity IS NOT NULL",
                    ['q1' => $qty, 'q2' => $qty, 'q3' => $qty, 'bid' => $bid, 'id' => $bid, 'tid' => $tenantId]
                );

                $updated = $this->db->fetchOne(
                    "SELECT id, name, stock_quantity, reorder_level, busy_is_service
                     FROM dbo.menu_items
                     WHERE (busy_item_id = :bid OR CAST(id AS NVARCHAR(50)) = :id)
                       AND (tenant_id = :tid OR tenant_id IS NULL)",
                    ['bid' => $bid, 'id' => $bid, 'tid' => $tenantId]
                );

                if ($updated && empty($updated['busy_is_service'])) {
                    $currentStock = (float) $updated['stock_quantity'];
                    $reorder = (float) ($updated['reorder_level'] ?? 5);

                    if ($currentStock <= 0) {
                        $notifService->notifyStockout((string) $updated['id'], (string) $updated['name']);
                    } elseif ($currentStock <= $reorder) {
                        $notifService->notifyLowStock((string) $updated['id'], (string) $updated['name'], $currentStock, $reorder);
                    }
                }
            }
        } catch (\Throwable $e) {
            Logger::warning("Stock deduction/notification warning: " . $e->getMessage());
        }

        // ✅ NEW — Transition table status: Ordering → Occupied (first order only)
        try {
            (new \App\Services\TableStatusService())
                ->onFirstOrderPlaced($session['table_id'], $sessionId);
        } catch (\Throwable $e) {
            Logger::warning('Failed to update table status to Occupied: ' . $e->getMessage());
        }

        // Existing notification
        try {
            $tableInfo = $this->db->fetchOne(
                "SELECT t.table_name
                 FROM dbo.dining_sessions ds
                 JOIN dbo.tables t ON t.id = ds.table_id
                 WHERE ds.id = :sid",
                ['sid' => $sessionId]
            );
            $tableName = $tableInfo['table_name'] ?? 'Table';
            $notifService = new NotificationService();

            // 1. Staff / Accountant notification
            $notifService->notifyRoundSubmitted(
                $sessionId,
                $tableName,
                (int) $round['round_number']
            );

            // 2. Customer Mobile Notification for this order round
            $notifService->createForSession(
                $sessionId,
                'round_submitted',
                'Order Placed! 📝',
                "Round #{$round['round_number']} for {$tableName} placed successfully. Waiting for confirmation."
            );
        } catch (\Throwable $e) {
            Logger::warning('Notify round submitted failed: ' . $e->getMessage());
        }

        try {
            $this->triggerBusySync($round['id']);
        } catch (\Throwable $e) {
            Logger::warning("BUSY sync failed for round {$round['id']}: " . $e->getMessage());
        }

        return $round;
    }

    /**
     * Approve a round (accountant action)
     */
    public function approveRound(string $roundId): array
    {
        $approverId = Auth::id();
        if (!$approverId) {
            throw new RuntimeException('Authentication required.', HTTP_UNAUTHORIZED);
        }
    
        $results = $this->db->callProcedure('dbo.sp_ApproveRound', [
            'round_id'    => $roundId,
            'approved_by' => $approverId,
        ]);
    
        if (empty($results) || empty($results[0])) {
            throw new RuntimeException('Failed to approve round.', HTTP_INTERNAL_ERROR);
        }
    
        $round = $results[0][0];
        $round['items'] = !empty($results[1])
            ? $results[1]
            : $this->fetchRoundItems($round['id']);
    
        // NEW
        try {
            $session = $this->db->fetchOne(
                "SELECT ds.id, ds.table_id, t.table_name
                 FROM dbo.dining_sessions ds
                 JOIN dbo.tables t ON t.id = ds.table_id
                 WHERE ds.id = :sid",
                ['sid' => $round['session_id']]
            );
            if ($session) {
                if (!empty($session['table_id'])) {
                    (new \App\Services\TableStatusService())->onFirstOrderPlaced($session['table_id'], $session['id']);
                }
                (new \App\Services\NotificationService())->notifyRoundApproved(
                    $session['id'],
                    $session['table_name'],
                    (int) $round['round_number']
                );
            }
        } catch (\Throwable $e) {
            Logger::warning('Notify round approved failed: ' . $e->getMessage());
        }
    
        return $round;
    }

    /**
     * Reject a round (accountant action)
     */
    public function rejectRound(
        string $roundId,
        string $rejectionReason,
        string $rejectionCode
    ): array {
        $rejectorId = Auth::id();
        if (!$rejectorId) {
            throw new RuntimeException('Authentication required.', HTTP_UNAUTHORIZED);
        }

        $results = $this->db->callProcedure('dbo.sp_RejectRound', [
            'round_id'         => $roundId,
            'rejected_by'      => $rejectorId,
            'rejection_reason' => $rejectionReason,
            'rejection_code'   => $rejectionCode,
        ]);

        if (empty($results) || empty($results[0])) {
            throw new RuntimeException('Failed to reject round.', HTTP_INTERNAL_ERROR);
        }

        $response = $results[0][0];
        try {
            (new NotificationService())->notifyRoundRejected(
                $response['session_id'],
                (int) $response['round_number'],
                $rejectionReason
            );
        } catch (\Throwable $e) {
            Logger::warning('Notify round rejected failed: ' . $e->getMessage());
        }

        // Attach items to rejection response too (frontend consistency)
        $response['items'] = !empty($results[1])
            ? $results[1]
            : $this->fetchRoundItems($response['id']);

        // ✅ Restore stock for rejected round items
        try {
            $rejectedItems = $response['items'] ?? [];
            foreach ($rejectedItems as $item) {
                $qty = (int) ($item['quantity'] ?? 0);
                $bid = (string) ($item['busy_item_id'] ?? '');
                if ($qty > 0 && !empty($bid)) {
                    $this->db->execute(
                        "UPDATE dbo.menu_items
                         SET stock_quantity = stock_quantity + :qty,
                             is_available = CASE
                                 WHEN (stock_quantity + :qty) > 0 THEN 1
                                 ELSE is_available
                             END,
                             updated_at = GETUTCDATE()
                         WHERE busy_item_id = :bid AND ISNULL(busy_is_service, 0) = 0",
                        ['qty' => $qty, 'bid' => $bid]
                    );
                }
            }
        } catch (\Throwable $e) {
            Logger::warning("Restore stock on round rejection failed: " . $e->getMessage());
        }

        // Non-blocking BUSY removal
        try {
            $this->triggerBusyRemoval($roundId);
        } catch (\Throwable $e) {
            Logger::warning("Failed to trigger BUSY removal for round {$roundId}: " . $e->getMessage());
        }

        return $response;
    }

    /**
     * Update round status (kitchen/waiter action)
     */
    public function updateStatus(string $roundId, string $newStatus): array
    {
        $round = $this->getById($roundId);
        if (!$round) {
            throw new RuntimeException('Round not found.', HTTP_NOT_FOUND);
        }
    
        // Validate status transition
        $this->validateStatusTransition($round['status'], $newStatus);

        // Kitchen staff cannot transition orders to Served
        if ($newStatus === ROUND_SERVED) {
            $user = \App\Core\Auth::user();
            if ($user && ($user['role'] ?? '') === ROLE_KITCHEN) {
                throw new \RuntimeException(
                    'Kitchen staff cannot mark orders as served. Orders must be served by a Waiter upon delivery.',
                    HTTP_FORBIDDEN
                );
            }
        }
    
        // Determine timestamp field to update
        $timestampField = match ($newStatus) {
            ROUND_ACCEPTED  => 'kitchen_accepted_at',
            ROUND_PREPARING => 'prepared_at',
            ROUND_READY     => 'ready_at',
            ROUND_SERVED    => 'served_at',
            default         => null,
        };
    
        $sql = "UPDATE dbo.order_rounds
                SET status = :status, updated_at = GETUTCDATE()";
    
        $params = [
            'status' => $newStatus,
            'id'     => $roundId,
        ];
    
        if ($timestampField) {
            $sql .= ", {$timestampField} = GETUTCDATE()";
        }
    
        $sql .= " WHERE id = :id";
    
        $this->db->execute($sql, $params);
    
        // Audit log
        $this->audit->log(
            EVENT_ROUND_STATUS,
            "Round #{$round['round_number']} status changed to {$newStatus}",
            $round['session_id'],
            $roundId,
            [
                'from_status' => $round['status'],
                'to_status'   => $newStatus,
            ]
        );
    
        // ✅ NEW — When order is Ready, transition table to "Serving"
        if ($newStatus === ROUND_READY) {
            try {
                $session = $this->db->fetchOne(
                    "SELECT table_id FROM dbo.dining_sessions WHERE id = :sid",
                    ['sid' => $round['session_id']]
                );
                if ($session) {
                    (new \App\Services\TableStatusService())
                        ->onOrderReady($session['table_id']);
                }
            } catch (\Throwable $e) {
                Logger::warning('Failed to update table status to Serving: ' . $e->getMessage());
            }
        }
    
        return $this->getById($roundId);
    }

    /**
     * Get rounds visible to a waiter.
     * Returns pending + active kitchen rounds across all sessions.
     */
    public function getWaiterQueue(string $waiterUserId, array $statuses = []): array
    {
        if (empty($statuses)) {
            $statuses = ['pending', 'approved', 'accepted', 'preparing', 'ready'];
        }
    
        $placeholders = [];
        $params = [];
        foreach ($statuses as $i => $s) {
            $key = "st{$i}";
            $placeholders[] = ":{$key}";
            $params[$key] = $s;
        }
        $inClause = implode(',', $placeholders);
    
        $tenantId = Auth::activeTenantId();
        $params['tid'] = $tenantId;
        $params['tid2'] = $tenantId;

        $sql = "SELECT 
                    r.id,
                    r.round_code,
                    r.round_number,
                    r.status,
                    r.session_id,
                    r.round_subtotal,
                    r.special_instructions,
                    r.created_at,
                    r.kitchen_accepted_at,
                    r.prepared_at,
                    r.ready_at,
                    r.served_at,
                    ds.session_code,
                    ds.customer_name,
                    ds.customer_phone,
                    ds.table_id,
                    t.table_name
                FROM dbo.order_rounds r
                INNER JOIN dbo.dining_sessions ds ON ds.id = r.session_id
                LEFT JOIN dbo.tables t ON t.id = ds.table_id
                WHERE r.status IN ({$inClause})
                  AND ds.status = 'active'
                  AND (r.tenant_id = :tid OR ds.tenant_id = :tid2)
                ORDER BY 
                    CASE r.status
                        WHEN 'pending'   THEN 1
                        WHEN 'ready'     THEN 2
                        WHEN 'approved'  THEN 3
                        WHEN 'accepted'  THEN 4
                        WHEN 'preparing' THEN 5
                        ELSE 6
                    END,
                    r.created_at ASC";
    
        $rounds = $this->db->query($sql, $params);
    
        // Attach items to each round
        foreach ($rounds as &$round) {
            $round['items'] = $this->fetchRoundItems($round['id']);
        }
    
        return $rounds;
    }

    public function waiterCanAccess(string $roundId, string $userId, string $userRole): bool
    {
        // Admin bypasses everything
        if ($userRole === ROLE_ADMIN) return true;

        // Open mode — any waiter can act
        $strictMode = defined('WAITER_STRICT_OWNERSHIP') && WAITER_STRICT_OWNERSHIP === true;
        if (!$strictMode) return true;

        // Strict mode — check session ownership
        $row = $this->db->fetchOne(
            "SELECT COUNT(*) AS cnt
             FROM dbo.order_rounds r
             INNER JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             WHERE r.id = :id AND ds.created_by = :user_id",
            ['id' => $roundId, 'user_id' => $userId]
        );

        return (int)($row['cnt'] ?? 0) > 0;
    }

    /**
    * Check if round belongs to a waiter's session
    */
    // public function isAssignedToWaiter(string $roundId, string $waiterUsername): bool
    // {
    //     $sql = "SELECT COUNT(*) AS cnt
    //             FROM dbo.order_rounds r
    //             INNER JOIN dbo.sessions s ON s.id = r.session_id
    //             WHERE r.id = :id AND s.waiter_username = :waiter";

    //     $result = $this->db->query($sql, ['id' => $roundId, 'waiter' => $waiterUsername]);
    //     return (int)($result[0]['cnt'] ?? 0) > 0;
    // }

    /**
     * Get round by ID with items
     */
    public function getById(string $roundId): ?array
    {
        $round = $this->db->fetchOne(
            "SELECT r.*,
                    ub_approved.username AS approved_by_name,
                    ub_rejected.username AS rejected_by_name
             FROM dbo.order_rounds r
             LEFT JOIN dbo.users ub_approved ON ub_approved.id = r.approved_by
             LEFT JOIN dbo.users ub_rejected ON ub_rejected.id = r.rejected_by
             WHERE r.id = :id",
            ['id' => $roundId]
        );

        if (!$round) return null;

        // ✏️ CHANGED: use shared helper
        $round['items'] = $this->fetchRoundItems($roundId);

        return $round;
    }

    /**
     * Get all rounds for a session
     */
    public function getBySession(string $sessionId): array
    {
        $rounds = $this->db->fetchAll(
            "SELECT r.*,
                    ub_approved.username AS approved_by_name,
                    ub_rejected.username AS rejected_by_name
             FROM dbo.order_rounds r
             LEFT JOIN dbo.users ub_approved ON ub_approved.id = r.approved_by
             LEFT JOIN dbo.users ub_rejected ON ub_rejected.id = r.rejected_by
             WHERE r.session_id = :sid
             ORDER BY r.round_number DESC",
            ['sid' => $sessionId]
        );

        if (empty($rounds)) return [];

        // ✏️ CHANGED: use shared helper for consistency
        return $this->attachItemsToRounds($rounds);
    }

    /**
     * Get all pending-approval rounds
     */
    public function getPendingApproval(array $filters = []): array
    {
        $tenantId = Auth::activeTenantId();
        $where = [
            "r.status IN ('Locked', 'Pending Approval')",
            "ds.status IN ('Active', 'Billed')",
            "(r.tenant_id = :tid OR ds.tenant_id = :tid2)"
        ];
        $params = [
            'tid' => $tenantId,
            'tid2' => $tenantId,
        ];

        if (!empty($filters['table_id'])) {
            $where[] = 'ds.table_id = :table_id';
            $params['table_id'] = $filters['table_id'];
        }

        if (!empty($filters['business_date'])) {
            $where[] = 'ds.business_date = :bd';
            $params['bd'] = $filters['business_date'];
        }

        $whereClause = implode(' AND ', $where);

        $rounds = $this->db->fetchAll(
            "SELECT r.*, ds.customer_name, ds.session_code,
                    t.busy_table_code, t.table_name
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE {$whereClause}
             ORDER BY r.locked_at ASC",
            $params
        );

        if (empty($rounds)) return [];

        // ✏️ CHANGED: use shared helper
        return $this->attachItemsToRounds($rounds);
    }

    // ─── Private Helpers ──────────────────────────────────────────────────────

    /**
     * ✏️ NEW: Fetch items for a single round.
     */
    private function fetchRoundItems(string $roundId): array
    {
        return $this->db->fetchAll(
            "SELECT * FROM dbo.round_items
             WHERE round_id = :rid
             ORDER BY created_at",
            ['rid' => $roundId]
        );
    }

    /**
     * ✏️ NEW: Attach items to multiple rounds in ONE query (N+1 safe).
     */
    private function attachItemsToRounds(array $rounds): array
    {
        if (empty($rounds)) return [];

        $roundIds = array_column($rounds, 'id');
        $placeholders = implode(',', array_fill(0, count($roundIds), '?'));

        $allItems = $this->db->fetchAll(
            "SELECT * FROM dbo.round_items
             WHERE round_id IN ({$placeholders})
             ORDER BY created_at",
            $roundIds
        );

        // Group items by round_id
        $itemsByRound = [];
        foreach ($allItems as $item) {
            $itemsByRound[$item['round_id']][] = $item;
        }

        // Attach
        foreach ($rounds as &$round) {
            $round['items'] = $itemsByRound[$round['id']] ?? [];
        }
        unset($round);

        return $rounds;
    }

    /**
     * Validate status transitions
     */
    private function validateStatusTransition(string $currentStatus, string $newStatus): void
    {
        $validTransitions = [
            'Pending Approval' => ['Approved', 'In Kitchen Queue'],
            'In Kitchen Queue' => ['Accepted', 'Kitchen Accepted'],
            'Approved'         => ['Accepted', 'Kitchen Accepted'],
            'Accepted'         => ['Preparing'],
            'Kitchen Accepted' => ['Preparing'],
            'Preparing'        => ['Ready'],
            'Ready'            => ['Served'],
        ];

        $allowed = $validTransitions[$currentStatus] ?? [];

        if (!in_array($newStatus, $allowed, true)) {
            throw new RuntimeException(
                "Invalid status transition from '{$currentStatus}' to '{$newStatus}'. " .
                'Allowed: ' . (empty($allowed) ? 'none' : implode(', ', $allowed)),
                HTTP_CONFLICT
            );
        }
    }

    // ─── BUSY Integration ─────────────────────────────────────────────────────

    /**
     * Trigger BUSY sync for a round (called after locking if auto-sync enabled)
     */
    public function triggerBusySync(string $roundId): void
    {
        if (!config('busy.auto_sync', true)) return;

        try {
            $busy = new BusyIntegrationService();
            if ($busy->isEnabled()) {
                $busy->appendRoundItems($roundId);
            }
        } catch (\Throwable $e) {
            Logger::warning('Async BUSY round sync failed: ' . $e->getMessage());
        }
    }

    /**
     * Trigger BUSY item removal on rejection
     */
    public function triggerBusyRemoval(string $roundId): void
    {
        if (!config('busy.auto_sync', true)) return;

        try {
            $busy = new BusyIntegrationService();
            if ($busy->isEnabled()) {
                $busy->removeRoundItems($roundId);
            }
        } catch (\Throwable $e) {
            Logger::warning('Async BUSY round removal failed: ' . $e->getMessage());
        }
    }
}