<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Logger;

/**
 * Service for creating and managing notifications
 */
class NotificationService
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->ensureSchema();
    }

    private function ensureSchema(): void
    {
        static $checked = false;
        if ($checked) return;
        $checked = true;
        try {
            $this->db->execute("
                IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = 'target_session_id' AND object_id = OBJECT_ID('dbo.notifications'))
                    ALTER TABLE dbo.notifications ADD target_session_id UNIQUEIDENTIFIER NULL;
            ");
        } catch (\Throwable) {}
    }

    /**
     * Map arbitrary domain event types to DB-constrained notification types:
     * 'info', 'warning', 'error', 'success'.
     */
    private function normalizeType(string $type): string
    {
        return match (strtolower(trim($type))) {
            'error', 'danger', 'fail', 'failed'                                                    => 'error',
            'warning', 'alert', 'round_rejected', 'rejected'                                       => 'warning',
            'success', 'round_approved', 'approved', 'order_ready', 'ready', 'served', 'payment_received', 'completed' => 'success',
            default                                                                                => 'info',
        };
    }

    /**
     * Create a notification
     */
    public function create(
        string $type,
        string $title,
        string $message,
        ?string $targetRole = null,
        ?string $targetUserId = null,
        ?string $relatedEntity = null,
        ?string $relatedId = null,
        ?string $actionUrl = null,
        ?string $actionLabel = null
    ): void {
        try {
            $dbType = $this->normalizeType($type);
            $this->db->execute(
                "INSERT INTO dbo.notifications (
                    type, title, message, target_role, target_user_id,
                    related_entity, related_id, action_url, action_label
                ) VALUES (
                    :type, :title, :message, :target_role, :target_user_id,
                    :related_entity, :related_id, :action_url, :action_label
                )",
                [
                    'type'           => $dbType,
                    'title'          => $title,
                    'message'        => $message,
                    'target_role'    => $targetRole,
                    'target_user_id' => $targetUserId,
                    'related_entity' => $relatedEntity,
                    'related_id'     => $relatedId,
                    'action_url'     => $actionUrl,
                    'action_label'   => $actionLabel,
                ]
            );
        } catch (\Throwable $e) {
            Logger::error('Notification creation failed', [
                'title' => $title,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /**
     * Get unread notifications for a role
     */
    public function getUnread(?string $role = null): array
    {
        $where = ['is_read = 0'];
        $params = [];

        if ($role) {
            $where[] = 'target_role = :role';
            $params['role'] = $role;
        } else {
            // For Admin: staff-relevant notifications only (avoid raw session-only customer toasts)
            $where[] = '(target_session_id IS NULL OR target_role IS NOT NULL)';
        }

        $whereClause = implode(' AND ', $where);

        return $this->db->fetchAll(
            "SELECT TOP 100 * FROM dbo.notifications
             WHERE {$whereClause}
             ORDER BY created_at DESC",
            $params
        );
    }

    /**
     * Mark a notification as read
     */
    public function markAsRead(string $notificationId): bool
    {
        $affected = $this->db->execute(
            "UPDATE dbo.notifications
             SET is_read = 1, read_at = GETUTCDATE()
             WHERE id = :id AND is_read = 0",
            ['id' => $notificationId]
        );
        return $affected > 0;
    }

    /**
     * Mark all as read for a role
     */
    public function markAllAsRead(?string $role = null): int
    {
        $where = ['is_read = 0'];
        $params = [];
    
        if ($role) {
            $where[] = 'target_role = :role';
            $params['role'] = $role;
        }
    
        $whereClause = implode(' AND ', $where);
    
        return $this->db->execute(
            "UPDATE dbo.notifications
             SET is_read = 1, read_at = GETUTCDATE()
             WHERE {$whereClause}",
            $params
        );
    }

    /**
     * Delete old notifications (housekeeping)
     */
    public function pruneOld(int $daysOld = 30): int
    {
        return $this->db->execute(
            "DELETE FROM dbo.notifications
             WHERE created_at < DATEADD(DAY, -:days, GETUTCDATE())
               AND is_read = 1",
            ['days' => $daysOld]
        );
    }

    // ═══════════════════════════════════════════════════════
    // CUSTOMER-SIDE (session-scoped) NOTIFICATIONS
    // ═══════════════════════════════════════════════════════

    /**
     * Create a session-scoped notification (customer flow).
     */
    public function createForSession(
        string $sessionId,
        string $type,
        string $title,
        string $message,
        ?string $actionUrl = null
    ): void {
        try {
            $dbType = $this->normalizeType($type);
            $this->db->execute(
                "INSERT INTO dbo.notifications (
                    type, title, message, target_session_id,
                    related_entity, related_id, action_url
                ) VALUES (
                    :type, :title, :message, :sid,
                    'session', :sid2, :action_url
                )",
                [
                    'type'       => $dbType,
                    'title'      => $title,
                    'message'    => $message,
                    'sid'        => $sessionId,
                    'sid2'       => $sessionId,
                    'action_url' => $actionUrl,
                ]
            );
        } catch (\Throwable $e) {
            Logger::error('Session notification failed', [
                'session_id' => $sessionId,
                'title'      => $title,
                'error'      => $e->getMessage(),
            ]);
        }
    }

    /**
     * Fetch notifications for a customer's dining session.
     */
    public function getForSession(string $sessionId, int $limit = 30): array
    {
        try {
            return $this->db->fetchAll(
                "SELECT TOP {$limit}
                    id, type, title, message, action_url, action_label,
                    is_read, read_at, created_at
                 FROM dbo.notifications
                 WHERE (target_session_id = :sid OR (related_entity = 'session' AND related_id = :sid2))
                 ORDER BY is_read ASC, created_at DESC",
                ['sid' => $sessionId, 'sid2' => $sessionId]
            );
        } catch (\Throwable $e) {
            return [];
        }
    }

    public function countUnreadForSession(string $sessionId): int
    {
        try {
            return (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.notifications
                 WHERE (target_session_id = :sid OR (related_entity = 'session' AND related_id = :sid2)) AND is_read = 0",
                ['sid' => $sessionId, 'sid2' => $sessionId]
            );
        } catch (\Throwable $e) {
            return 0;
        }
    }

    public function markAllReadForSession(string $sessionId): void
    {
        try {
            $this->db->execute(
                "UPDATE dbo.notifications
                    SET is_read = 1, read_at = GETUTCDATE()
                  WHERE (target_session_id = :sid OR (related_entity = 'session' AND related_id = :sid2)) AND is_read = 0",
                ['sid' => $sessionId, 'sid2' => $sessionId]
            );
        } catch (\Throwable $e) {
            // Ignore
        }
    }

    // ═══════════════════════════════════════════════════════
    // AUTO-NOTIFY HELPERS — Call these from business services
    // ═══════════════════════════════════════════════════════

    /** Round submitted by customer → notify Waiter to accept/reject */
    public function notifyRoundSubmitted(
        string $sessionId,
        string $tableName,
        int $roundNum
    ): void {
        // Notify Waiter on floor
        $this->create(
            type: 'round_submitted',
            title: 'New Order Pending',
            message: "Round #{$roundNum} from {$tableName} needs approval",
            targetRole: 'Waiter',
            relatedEntity: 'session',
            relatedId: $sessionId,
            actionUrl: '/waiter/dashboard',
            actionLabel: 'Review'
        );
    }

    private function getTableNameForSession(string $sessionId): string
    {
        try {
            $table = $this->db->fetchOne(
                "SELECT t.table_name FROM dbo.dining_sessions ds JOIN dbo.tables t ON t.id = ds.table_id WHERE ds.id = :sid",
                ['sid' => $sessionId]
            );
            return $table['table_name'] ?? 'Table';
        } catch (\Throwable) {
            return 'Table';
        }
    }

    /** Round approved → notify Customer + Kitchen + Admin */
    public function notifyRoundApproved(
        string $sessionId,
        string $tableName,
        int $roundNum
    ): void {
        // Customer notification for this specific order round
        $this->createForSession(
            $sessionId,
            'round_approved',
            'Order Approved ✓',
            "Round #{$roundNum} for {$tableName} has been approved and sent to the kitchen."
        );

        // Kitchen notification
        $this->create(
            type: 'kitchen_new_order',
            title: 'New Order to Prepare',
            message: "Round #{$roundNum} for {$tableName}",
            targetRole: 'Kitchen Staff',
            relatedEntity: 'session',
            relatedId: $sessionId,
            actionUrl: '/kitchen/display',
            actionLabel: 'Open'
        );

        // Admin notification
        $this->create(
            type: 'round_approved',
            title: 'Order Approved ✓',
            message: "Round #{$roundNum} for {$tableName} approved and sent to kitchen",
            targetRole: 'Admin',
            relatedEntity: 'session',
            relatedId: $sessionId,
            actionUrl: '/admin/sessions',
            actionLabel: 'View'
        );
    }

    /** Round rejected → notify Customer + Admin */
    public function notifyRoundRejected(
        string $sessionId,
        int $roundNum,
        string $reason
    ): void {
        $tableName = $this->getTableNameForSession($sessionId);
        $this->createForSession(
            $sessionId,
            'round_rejected',
            'Order Rejected',
            "Round #{$roundNum} for {$tableName} was rejected: {$reason}"
        );

        // Admin notification
        $this->create(
            type: 'round_rejected',
            title: 'Order Rejected ⚠️',
            message: "Round #{$roundNum} for {$tableName} rejected: {$reason}",
            targetRole: 'Admin',
            relatedEntity: 'session',
            relatedId: $sessionId,
            actionUrl: '/admin/sessions',
            actionLabel: 'View'
        );
    }

    /** Order marked ready → notify Customer & Waiter */
    public function notifyOrderReady(string $sessionId, int $roundNum): void
    {
        $tableName = $this->getTableNameForSession($sessionId);

        // 1. Customer notification on mobile
        $this->createForSession(
            $sessionId,
            'order_ready',
            '🎉 Your Order is Ready!',
            "Round #{$roundNum} for {$tableName} is freshly prepared and ready to serve."
        );

        // 2. Waiter / Staff notification so waiter can serve
        $this->create(
            type: 'order_ready',
            title: 'Order Ready for Pickup 🔔',
            message: "Round #{$roundNum} for {$tableName} is ready for delivery",
            targetRole: 'Waiter',
            relatedEntity: 'session',
            relatedId: $sessionId,
            actionUrl: '/waiter/dashboard',
            actionLabel: 'View'
        );
    }

    /** Customer submitted payment → notify Accountant */
    public function notifyPaymentSubmitted(
        string $sessionId,
        string $tableName,
        string $method
    ): void {
        $this->create(
            type: 'payment_submitted',
            title: 'Payment Awaiting Verification',
            message: "{$tableName} paid via {$method}",
            targetRole: 'Accountant',
            relatedEntity: 'session',
            relatedId: $sessionId,
            actionUrl: '/accountant/payment',
            actionLabel: 'Verify'
        );
    }

    /** Accountant confirmed payment → notify Customer */
    public function notifyPaymentConfirmed(string $sessionId): void
    {
        $tableName = $this->getTableNameForSession($sessionId);
        $this->createForSession(
            $sessionId,
            'payment_confirmed',
            '✓ Payment Received',
            "Thank you! Payment for {$tableName} has been confirmed."
        );
    }

    /** Customer: their order preparation has started */
    public function notifyOrderPreparing(string $sessionId, int $roundNum): void
    {
        $tableName = $this->getTableNameForSession($sessionId);
        $this->createForSession(
            $sessionId,
            'order_preparing',
            '👨‍🍳 Preparing Your Order',
            "Round #{$roundNum} for {$tableName} is being cooked in the kitchen."
        );
    }

    /** Customer: their order has been served */
    public function notifyOrderServed(string $sessionId, int $roundNum): void
    {
        $tableName = $this->getTableNameForSession($sessionId);
        $this->createForSession(
            $sessionId,
            'order_served',
            '🍽️ Enjoy Your Meal',
            "Round #{$roundNum} for {$tableName} has been served."
        );
    }

    /** Admin: item has completely run out of stock */
    public function notifyStockout(string $itemId, string $itemName): void
    {
        $this->create(
            'error',
            '⚠️ Stockout Alert: Refill Needed',
            "Item '{$itemName}' is completely out of stock (0 remaining). Please refill in BUSY.",
            'Admin',
            null,
            'menu_item',
            $itemId,
            '/admin/menu',
            'View Menu'
        );
    }

    /** Admin: item is low on stock (below or at reorder level) */
    public function notifyLowStock(string $itemId, string $itemName, float $stock, float $reorder): void
    {
        $this->create(
            'warning',
            '⚡ Low Stock Warning',
            "Item '{$itemName}' is running low with {$stock} remaining (reorder level: {$reorder}). Refill recommended.",
            'Admin',
            null,
            'menu_item',
            $itemId,
            '/admin/menu',
            'View Menu'
        );
    }
}