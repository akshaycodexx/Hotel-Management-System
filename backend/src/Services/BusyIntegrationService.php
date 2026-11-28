<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Logger;
use RuntimeException;

/**
 * BUSY Integration Service (Middleware Pattern)
 *
 * This service NO LONGER calls BUSY API directly.
 * Instead, it enqueues jobs in busy_sync_queue table.
 * A separate middleware program processes these jobs.
 */
class BusyIntegrationService
{
    private Database $db;
    private bool $enabled;

    // Priority levels
    private const PRIORITY_HIGH   = 1;
    private const PRIORITY_NORMAL = 5;
    private const PRIORITY_LOW    = 9;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->enabled = filter_var(env('BUSY_ENABLED', false), FILTER_VALIDATE_BOOLEAN);
    }

    /**
     * Check if BUSY integration is enabled
     */
    public function isEnabled(): bool
    {
        return $this->enabled;
    }

    /**
     * Queue a job to create a draft sales order for a session
     */
    public function createDraftSalesOrder(string $sessionId): ?string
    {
        if (!$this->isEnabled()) {
            $this->markSessionSyncSkipped($sessionId);
            return null;
        }

        $session = $this->db->fetchOne(
            "SELECT ds.*, t.busy_table_code, t.table_name
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE ds.id = :id",
            ['id' => $sessionId]
        );

        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if (!empty($session['busy_sales_order_ref'])) {
            return $session['busy_sales_order_ref'];
        }

        $payload = [
            'reference'     => $session['session_code'],
            'customer_name' => $session['customer_name'],
            'phone'         => $session['customer_phone'],
            'busy_table_code'    => $session['busy_table_code'],
            'business_date' => $session['business_date'],
            'status'        => 'draft',
        ];

        $result = $this->enqueue(
            'create_sales_order',
            'session',
            $sessionId,
            $payload,
            self::PRIORITY_HIGH
        );

        // Mark session as pending sync
        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET busy_sync_status = 'pending', updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $sessionId]
        );

        Logger::info('Queued BUSY sales order creation', [
            'session_id' => $sessionId,
            'job_id'     => $result['job_id'] ?? null,
        ]);

        return null; // Will be populated later by middleware
    }

    /**
     * Queue a job to append round items to BUSY sales order
     */
    public function appendRoundItems(string $roundId): bool
    {
        if (!$this->isEnabled()) {
            $this->markRoundSyncSkipped($roundId);
            return false;
        }

        $round = $this->db->fetchOne(
            "SELECT r.*, ds.busy_sales_order_ref, ds.session_code
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             WHERE r.id = :id",
            ['id' => $roundId]
        );

        if (!$round) {
            throw new RuntimeException('Round not found.', HTTP_NOT_FOUND);
        }

        $items = $this->db->fetchAll(
            "SELECT * FROM dbo.round_items WHERE round_id = :rid",
            ['rid' => $roundId]
        );

        $payload = [
            'session_id'      => $round['session_id'],
            'round_code'      => $round['round_code'],
            'round_number'    => (int) $round['round_number'],
            'busy_so_ref'     => $round['busy_sales_order_ref'],
            'items'           => array_map(fn($i) => [
                'item_code' => $i['busy_item_id'],
                'item_name' => $i['item_name'],
                'quantity'  => (int) $i['quantity'],
                'rate'      => (float) $i['unit_price'],
                'amount'    => (float) $i['line_total'],
                'notes'     => $i['item_notes'],
            ], $items),
            'special_instructions' => $round['special_instructions'],
        ];

        $result = $this->enqueue(
            'append_items',
            'round',
            $roundId,
            $payload,
            self::PRIORITY_NORMAL
        );

        // Mark round as pending sync
        $this->db->execute(
            "UPDATE dbo.order_rounds
             SET busy_sync_status = 'pending', updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $roundId]
        );

        Logger::info('Queued BUSY round append', [
            'round_id' => $roundId,
            'job_id'   => $result['job_id'] ?? null,
        ]);

        return true;
    }

    /**
     * Queue a job to remove items from BUSY (when round rejected)
     */
    public function removeRoundItems(string $roundId): bool
    {
        if (!$this->isEnabled()) return false;

        $round = $this->db->fetchOne(
            "SELECT r.*, ds.busy_sales_order_ref
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             WHERE r.id = :id",
            ['id' => $roundId]
        );

        if (!$round || empty($round['busy_sales_order_ref'])) {
            return false;
        }

        $this->enqueue(
            'remove_items',
            'round',
            $roundId,
            [
                'busy_so_ref' => $round['busy_sales_order_ref'],
                'round_code'  => $round['round_code'],
                'reason'      => 'Round rejected',
            ],
            self::PRIORITY_NORMAL
        );

        return true;
    }

    /**
     * Queue a job to finalize invoice on payment
     */
    public function finalizeInvoice(string $sessionId): ?string
    {
        if (!$this->isEnabled()) return null;

        $session = $this->db->fetchOne(
            "SELECT * FROM dbo.dining_sessions WHERE id = :id",
            ['id' => $sessionId]
        );

        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if (!empty($session['busy_invoice_ref'])) {
            return $session['busy_invoice_ref'];
        }

        $payload = [
            'session_code'    => $session['session_code'],
            'busy_so_ref'     => $session['busy_sales_order_ref'],
            'subtotal'        => (float) $session['subtotal'],
            'tax_amount'      => (float) $session['tax_amount'],
            'discount_amount' => (float) $session['discount_amount'],
            'grand_total'     => (float) $session['grand_total'],
            'payment_method'  => $session['payment_method'],
            'payment_ref'     => $session['payment_reference'],
            'business_date'   => $session['business_date'],
            'customer_name'   => $session['customer_name'],
            'customer_phone'  => $session['customer_phone'],
        ];

        $this->enqueue(
            'finalize_invoice',
            'payment',
            $sessionId,
            $payload,
            self::PRIORITY_HIGH
        );

        return null; // Populated later by middleware
    }

    /**
     * Queue a menu sync job
     */
    public function syncMenu(): array
    {
        if (!$this->isEnabled()) {
            throw new RuntimeException('BUSY integration is disabled.', HTTP_SERVICE_UNAVAILABLE);
        }

        $result = $this->enqueue(
            'sync_menu',
            'menu',
            'ALL',
            ['triggered_at' => date('c')],
            self::PRIORITY_HIGH
        );

        return [
            'queued'  => true,
            'job_id'  => $result['job_id'] ?? null,
            'message' => 'Menu sync job queued. Middleware will process shortly.',
        ];
    }

    /**
     * Health check - queue stats
     */
    public function healthCheck(): array
    {
        $stats = $this->db->fetchOne("SELECT * FROM dbo.vw_BusyQueueStats");

        return [
            'enabled'         => $this->enabled,
            'middleware_mode' => true,
            'queue_stats'     => [
                'pending'    => (int) ($stats['pending']    ?? 0),
                'processing' => (int) ($stats['processing'] ?? 0),
                'completed'  => (int) ($stats['completed']  ?? 0),
                'failed'     => (int) ($stats['failed']     ?? 0),
                'ready_now'  => (int) ($stats['ready_now']  ?? 0),
            ],
            'last_completed' => $stats['last_completed'] ?? null,
            'oldest_pending' => $stats['oldest_pending'] ?? null,
        ];
    }

    /**
     * Retry failed jobs manually
     */
    public function retryFailed(): array
    {
        $count = $this->db->execute(
            "UPDATE dbo.busy_sync_queue
             SET status = 'pending',
                 attempt_count = 0,
                 next_attempt_at = GETUTCDATE(),
                 error_message = NULL,
                 updated_at = GETUTCDATE()
             WHERE status = 'failed'"
        );

        return [
            'requeued_count' => $count,
            'message'        => "Reset {$count} failed jobs for retry",
        ];
    }

    /**
     * Get sync log (from queue table)
     */
    public function getSyncLog(array $filters = [], int $page = 1, int $perPage = 20): array
    {
        $where = ['1=1'];
        $params = [];

        if (!empty($filters['entity_type'])) {
            $where[] = 'entity_type = :et';
            $params['et'] = $filters['entity_type'];
        }

        if (!empty($filters['status'])) {
            $where[] = 'status = :status';
            $params['status'] = $filters['status'];
        }

        if (!empty($filters['operation'])) {
            $where[] = 'operation = :op';
            $params['op'] = $filters['operation'];
        }

        $whereClause = implode(' AND ', $where);
        $offset = ($page - 1) * $perPage;

        $total = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.busy_sync_queue WHERE {$whereClause}",
            $params
        );

        $logs = $this->db->fetchAll(
            "SELECT id, operation, entity_type, entity_id,
                    status, attempt_count, busy_reference,
                    error_message, created_at, completed_at,
                    last_attempt_at, picked_by
             FROM dbo.busy_sync_queue
             WHERE {$whereClause}
             ORDER BY created_at DESC
             OFFSET {$offset} ROWS FETCH NEXT {$perPage} ROWS ONLY",
            $params
        );

        return ['logs' => $logs, 'total' => $total];
    }

    // ═══════════════════════════════════════════════════════
    // PRIVATE HELPERS
    // ═══════════════════════════════════════════════════════

    /**
     * Add job to the queue
     */
    private function enqueue(
        string $operation,
        string $entityType,
        string $entityId,
        array $payload,
        int $priority = self::PRIORITY_NORMAL
    ): array {
        try {
            $result = $this->db->callProcedure('dbo.sp_EnqueueBusySyncJob', [
                'operation'    => $operation,
                'entity_type'  => $entityType,
                'entity_id'    => $entityId,
                'payload'      => json_encode($payload),
                'priority'     => $priority,
            ]);

            return $result[0][0] ?? ['job_id' => null, 'action' => 'unknown'];
        } catch (\Throwable $e) {
            Logger::error('Failed to enqueue BUSY job', [
                'operation' => $operation,
                'entity_id' => $entityId,
                'error'     => $e->getMessage(),
            ]);
            return ['job_id' => null, 'action' => 'error'];
        }
    }

    private function markSessionSyncSkipped(string $sessionId): void
    {
        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET busy_sync_status = 'not_required', updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $sessionId]
        );
    }

    private function markRoundSyncSkipped(string $roundId): void
    {
        $this->db->execute(
            "UPDATE dbo.order_rounds
             SET busy_sync_status = 'not_required', updated_at = GETUTCDATE()
             WHERE id = :id",
            ['id' => $roundId]
        );
    }
}