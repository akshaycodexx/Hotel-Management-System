<?php
declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Logger;
use App\Services\SettingsService;
use App\Services\NotificationService;
use App\Services\AuditService;

/**
 * Manages table status lifecycle based on session/order events.
 * 
 * Status flow:
 *   Available → Ordering → Occupied → Serving → Billing → Available
 *   (Inactive is a manual admin state — separate flow)
 */
class TableStatusService
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Called when customer starts a session (scans QR).
     * Table becomes "Ordering" (customer browsing menu).
     */
    public function onSessionStarted(string $tableId): void
    {
        $current = $this->getCurrentStatus($tableId);
        // Do not downgrade an already Occupied, Serving, or Billing table
        if (!in_array($current, ['Occupied', 'Serving', 'Billing'], true)) {
            $this->updateStatus($tableId, 'Ordering', 'session_started');
        }
    }

    /**
     * Called when customer places first order (locks a round).
     * Table becomes "Occupied" (customer has committed orders).
     */
    public function onFirstOrderPlaced(string $tableId, string $sessionId): void
    {
        $roundCount = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.order_rounds
             WHERE session_id = :sid AND status NOT IN ('Draft', 'Cancelled', 'Rejected')",
            ['sid' => $sessionId]
        );

        if ($roundCount >= 1) {
            $current = $this->getCurrentStatus($tableId);
            if (!in_array($current, ['Occupied', 'Serving', 'Billing', 'Inactive'], true)) {
                $this->updateStatus($tableId, 'Occupied', 'order_placed');
            }
        }
    }

    /**
     * Called when kitchen marks any round as "Ready" for serving.
     * Table becomes "Serving" (food is being delivered).
     */
    public function onOrderReady(string $tableId): void
    {
        // Only update if currently Occupied (don't override Billing)
        $current = $this->getCurrentStatus($tableId);
        if ($current === 'Occupied') {
            $this->updateStatus($tableId, 'Serving', 'order_ready');
        }
    }

    /**
     * Called when customer requests the final bill.
     * Table becomes "Billing" (awaiting payment).
     */
    public function onBillRequested(string $tableId): void
    {
        $this->updateStatus($tableId, 'Billing', 'bill_requested');
    }

    /**
     * Called when session closes (payment complete or cancelled).
     * Table returns to "Available" only if no other active/billed sessions remain.
     */
    public function onSessionClosed(string $tableId): void
    {
        $remaining = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.dining_sessions
             WHERE table_id = :tid AND status IN ('Active', 'Billed')",
            ['tid' => $tableId]
        );

        if ($remaining === 0) {
            $this->updateStatus($tableId, 'Available', 'session_closed');
        } else {
            // Check if any remaining session has non-cancelled orders
            $orderCount = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.order_rounds r
                 JOIN dbo.dining_sessions ds ON ds.id = r.session_id
                 WHERE ds.table_id = :tid AND ds.status IN ('Active', 'Billed')
                   AND r.status NOT IN ('Cancelled', 'Rejected')",
                ['tid' => $tableId]
            );
            $newStatus = ($orderCount > 0) ? 'Occupied' : 'Ordering';
            $this->updateStatus($tableId, $newStatus, 'session_closed_remaining_diners');
        }
    }

    /**
     * Check active dining sessions that have no placed orders.
     * - If >= 15 min without order: Trigger Late notification to Admin/Waiter.
     * - If >= 20 min without order: Auto-release table to 'Available', cancel session, and trigger auto-logout.
     *
     * @return array{late_count: int, released_count: int}
     */
    public function checkInactivityAndAutoRelease(): array
    {
        try {
            $settings = (new SettingsService())->getMultiple(['session_idle_min', 'session_timeout_min']);
            $warnMin    = !empty($settings['session_idle_min']) ? max(1, (int) $settings['session_idle_min']) : 15;
            $timeoutMin = !empty($settings['session_timeout_min']) ? max(1, (int) $settings['session_timeout_min']) : 20;

            // Fetch active dining sessions with 0 active/placed rounds
            $idleSessions = $this->db->fetchAll(
                "SELECT ds.id AS session_id, ds.session_code, ds.table_id, ds.customer_name, ds.customer_phone,
                        ds.opened_at, t.table_name, t.busy_table_code, t.status AS table_status,
                        DATEDIFF(MINUTE, ds.opened_at, GETUTCDATE()) AS idle_minutes
                 FROM dbo.dining_sessions ds
                 JOIN dbo.tables t ON t.id = ds.table_id
                 WHERE ds.status = 'Active'
                   AND NOT EXISTS (
                       SELECT 1 FROM dbo.order_rounds r
                       WHERE r.session_id = ds.id
                         AND r.status NOT IN ('Cancelled', 'Rejected')
                   )"
            );

            if (empty($idleSessions)) {
                return ['late_count' => 0, 'released_count' => 0];
            }

            $lateCount = 0;
            $releasedCount = 0;
            $notifService = new NotificationService();

            foreach ($idleSessions as $s) {
                $idleMin     = (int) ($s['idle_minutes'] ?? 0);
                $sessionId   = (string) $s['session_id'];
                $tableId     = (string) $s['table_id'];
                $tableName   = !empty($s['table_name']) ? (string) $s['table_name'] : ('Table ' . ($s['busy_table_code'] ?? ''));
                $custName    = !empty($s['customer_name']) ? (string) $s['customer_name'] : 'Customer';

                // 20+ min threshold: Auto-release table and cancel session
                if ($idleMin >= $timeoutMin) {
                    $this->db->execute(
                        "UPDATE dbo.dining_sessions
                         SET status = 'Cancelled',
                             closed_at = GETUTCDATE(),
                             updated_at = GETUTCDATE()
                         WHERE id = :id AND status = 'Active'",
                        ['id' => $sessionId]
                    );

                    $otherActiveCount = (int) $this->db->fetchColumn(
                        "SELECT COUNT(*) FROM dbo.dining_sessions
                         WHERE table_id = :tid AND id != :sid AND status IN ('Active', 'Billed')",
                        ['tid' => $tableId, 'sid' => $sessionId]
                    );

                    if ($otherActiveCount === 0) {
                        $this->updateStatus($tableId, 'Available', 'inactivity_timeout_' . $timeoutMin . 'm');
                    } else {
                        $this->onSessionClosed($tableId);
                    }

                    // Check if already notified for auto-release
                    $alreadyReleasedNotif = (int) $this->db->fetchColumn(
                        "SELECT COUNT(*) FROM dbo.notifications
                         WHERE related_id = :sid AND title LIKE '%Auto-Released%'",
                        ['sid' => $sessionId]
                    );

                    if ($alreadyReleasedNotif === 0) {
                        $notifService->create(
                            type: 'warning',
                            title: "Table {$tableName} - Auto-Released",
                            message: "Table {$tableName} has been automatically marked Available and {$custName}'s session closed due to {$timeoutMin} minutes of inactivity without an order.",
                            targetRole: null, // Broadcast to Admin and Waiters
                            relatedEntity: 'dining_sessions',
                            relatedId: $sessionId,
                            actionUrl: '/admin/tables'
                        );
                    }

                    try {
                        (new AuditService())->log(
                            'SESSION_AUTO_CANCELLED',
                            "Table {$tableName} auto-released to Available and session {$sessionId} cancelled for {$custName} ({$idleMin}m idle without order)."
                        );
                    } catch (\Throwable) {}

                    $releasedCount++;
                }
                // 15+ min threshold: Late warning alert
                elseif ($idleMin >= $warnMin) {
                    $alreadyWarned = (int) $this->db->fetchColumn(
                        "SELECT COUNT(*) FROM dbo.notifications
                         WHERE related_id = :sid AND title LIKE '%Late%'",
                        ['sid' => $sessionId]
                    );

                    if ($alreadyWarned === 0) {
                        $notifService->create(
                            type: 'warning',
                            title: "Table {$tableName} - Order Assistance Required",
                            message: "Guests at {$tableName} have been seated for {$idleMin} minutes without placing an order. Please send staff to assist.",
                            targetRole: null, // Broadcast to Admin and Waiters
                            relatedEntity: 'dining_sessions',
                            relatedId: $sessionId,
                            actionUrl: '/admin/tables'
                        );
                    }

                    $lateCount++;
                }
            }

            return ['late_count' => $lateCount, 'released_count' => $releasedCount];
        } catch (\Throwable $e) {
            Logger::error('checkInactivityAndAutoRelease failed: ' . $e->getMessage());
            return ['late_count' => 0, 'released_count' => 0];
        }
    }

    /**
     * Recalculate table status by inspecting active sessions/rounds.
     * Useful for reconciliation or when triggers were missed.
     */
    public function recalculate(string $tableId): void
    {
        // Get all active/billed sessions for this table
        $activeSessions = $this->db->fetchAll(
            "SELECT id, status, payment_status
             FROM dbo.dining_sessions
             WHERE table_id = :tid
               AND status IN ('Active', 'Billed')",
            ['tid' => $tableId]
        );

        if (empty($activeSessions)) {
            $curr = $this->getCurrentStatus($tableId);
            if (!in_array($curr, ['Inactive', 'Reserved'], true)) {
                $this->updateStatus($tableId, 'Available', 'recalc_no_session');
            }
            return;
        }

        $sessionIds = array_column($activeSessions, 'id');
        $hasBilled = in_array('Billed', array_column($activeSessions, 'status'), true);

        // Aggregate round statistics across ALL active diners at this table
        $placeholders = [];
        $params = [];
        foreach ($sessionIds as $idx => $sid) {
            $placeholders[] = ":s{$idx}";
            $params["s{$idx}"] = $sid;
        }
        $inSessions = implode(',', $placeholders);

        $roundStats = $this->db->fetchOne(
            "SELECT
                COUNT(*) AS total_rounds,
                SUM(CASE WHEN status IN ('Ready', 'Prepared') THEN 1 ELSE 0 END) AS ready_count,
                SUM(CASE WHEN status NOT IN ('Draft','Cancelled','Rejected','Served') THEN 1 ELSE 0 END) AS active_count
             FROM dbo.order_rounds
             WHERE session_id IN ({$inSessions})",
            $params
        );

        $totalRounds  = (int) ($roundStats['total_rounds'] ?? 0);
        $readyCount   = (int) ($roundStats['ready_count'] ?? 0);
        $activeCount  = (int) ($roundStats['active_count'] ?? 0);

        if ($hasBilled && $activeCount === 0 && $readyCount === 0) {
            $this->updateStatus($tableId, 'Billing', 'recalc_billed');
        } elseif ($readyCount > 0) {
            $this->updateStatus($tableId, 'Serving', 'recalc_ready');
        } elseif ($activeCount > 0 || $totalRounds > 0) {
            $this->updateStatus($tableId, 'Occupied', 'recalc_orders_exist');
        } else {
            $this->updateStatus($tableId, 'Ordering', 'recalc_no_orders');
        }
    }

    // ═══════════════════════════════════════════════════════
    // PRIVATE HELPERS
    // ═══════════════════════════════════════════════════════

    /**
     * Update table status if it's not Inactive (which is a manual state).
     */
    private function updateStatus(string $tableId, string $newStatus, string $reason): void
    {
        // Safe mapping to match DB constraint CK_tables_status ('Available', 'Occupied', 'Reserved', 'Inactive')
        $dbStatusMap = [
            'Ordering'  => 'Occupied',
            'Serving'   => 'Occupied',
            'Billing'   => 'Occupied',
            'Occupied'  => 'Occupied',
            'Available' => 'Available',
            'Reserved'  => 'Reserved',
            'Inactive'  => 'Inactive',
        ];
        $safeDbStatus = $dbStatusMap[$newStatus] ?? 'Occupied';

        $current = $this->getCurrentStatus($tableId);

        // Never override Inactive — admin controls that manually
        if ($current === 'Inactive') {
            Logger::info("Table {$tableId} is Inactive — skipping auto-update to {$newStatus}");
            return;
        }

        // No-op if already at that status
        if ($current === $safeDbStatus) return;

        $this->db->execute(
            "UPDATE dbo.tables
             SET status = :status, updated_at = GETUTCDATE()
             WHERE id = :id AND is_active = 1",
            ['status' => $safeDbStatus, 'id' => $tableId]
        );

        Logger::info("Table {$tableId} status: {$current} → {$safeDbStatus} ({$reason})");
    }

    private function getCurrentStatus(string $tableId): string
    {
        return (string) ($this->db->fetchColumn(
            "SELECT status FROM dbo.tables WHERE id = :id",
            ['id' => $tableId]
        ) ?? 'Available');
    }
}