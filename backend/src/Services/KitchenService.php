<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

/**
 * Kitchen operations business logic
 */
class KitchenService
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Get kitchen queue with all active rounds
     */
    public function getQueue(array $filters = []): array
    {
        $tenantId = \App\Core\Auth::activeTenantId();
        $where = [];
        $params = [
            'tid' => $tenantId,
            'tid2' => $tenantId,
        ];

        // Multi-tenant partition filter
        $where[] = '(ornd.tenant_id = :tid OR ds.tenant_id = :tid2)';

        // Default status filter — all active kitchen statuses
        if (!empty($filters['status_filter'])) {
            $statuses = is_array($filters['status_filter'])
                ? $filters['status_filter']
                : explode(',', $filters['status_filter']);

            $placeholders = [];
            foreach ($statuses as $i => $status) {
                $key = "status_{$i}";
                $placeholders[] = ":{$key}";
                $params[$key] = trim($status);
            }
            $where[] = 'ornd.status IN (' . implode(',', $placeholders) . ')';
        } else {
            $where[] = "ornd.status IN ('Approved', 'In Kitchen Queue', 'Kitchen Accepted', 'Accepted', 'Preparing', 'Ready', 'Served')";
        }

        // Active kitchen queue items: active/billed dining sessions OR today's POS orders (including prepaid KOTs!)
        $businessDate = current_business_date();
        $params['kds_bdate'] = $businessDate;
        $where[] = "(ds.status IN ('Active', 'Billed') OR (ISNULL(ds.order_source, 'QR') = 'POS' AND ds.business_date = :kds_bdate))";

        if (!empty($filters['table_id'])) {
            $where[] = 't.id = :table_id';
            $params['table_id'] = $filters['table_id'];
        }

        $whereClause = implode(' AND ', $where);

        $rounds = $this->db->fetchAll(
            "SELECT 
                ornd.id AS round_id, ornd.round_code, ornd.session_id, ornd.round_number,
                ornd.status, ornd.special_instructions,
                ornd.locked_at, ornd.approved_at, ornd.kitchen_accepted_at,
                ornd.prepared_at, ornd.ready_at, ornd.served_at,
                ornd.created_at, ornd.updated_at, ornd.round_subtotal,
                ds.customer_name, ds.session_code, ds.order_type, ds.order_source,
                ds.token_number, ds.payment_status,
                t.id AS table_id, t.table_code, t.busy_table_code, t.table_name,
                ISNULL(t.is_system_pos, 0) AS is_system_pos,
                CASE WHEN ornd.status != 'Served' AND DATEDIFF(MINUTE, COALESCE(ornd.approved_at, ornd.locked_at), GETUTCDATE()) >= 15
                     THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS is_priority,
                ISNULL(DATEDIFF(MINUTE, COALESCE(ornd.approved_at, ornd.locked_at), GETUTCDATE()), 0) AS time_since_approval
             FROM dbo.order_rounds ornd
             JOIN dbo.dining_sessions ds ON ds.id = ornd.session_id
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE {$whereClause}
             ORDER BY
                CASE ornd.status
                    WHEN 'Ready'            THEN 1
                    WHEN 'Preparing'        THEN 2
                    WHEN 'Kitchen Accepted' THEN 3
                    WHEN 'Accepted'         THEN 3
                    WHEN 'In Kitchen Queue' THEN 4
                    WHEN 'Approved'         THEN 4
                    WHEN 'Pending Approval' THEN 5
                    ELSE 6
                END,
                CASE WHEN ornd.status = 'Served' THEN COALESCE(ornd.served_at, ornd.updated_at, ornd.created_at, ornd.approved_at) END DESC,
                CASE WHEN ornd.status = 'Served' THEN ornd.round_number END DESC,
                COALESCE(ornd.approved_at, ornd.locked_at) ASC",
            $params
        );

        // Attach items and format for frontend
        $result = [];
        foreach ($rounds as $round) {
            $items = $this->db->fetchAll(
                "SELECT * FROM dbo.round_items WHERE round_id = :rid",
                ['rid' => $round['round_id']]
            );

            $isSystemPos = !empty($round['is_system_pos']);
            $orderType = (string) ($round['order_type'] ?? 'Dine-In');
            $tokenNumber = !empty($round['token_number']) ? (string) $round['token_number'] : null;
            $displayTableName = $isSystemPos
                ? ($tokenNumber ? "{$orderType} · {$tokenNumber}" : $orderType)
                : ($tokenNumber ? "{$round['table_name']} · {$tokenNumber}" : (string) $round['table_name']);

            $displayTableCode = $isSystemPos
                ? ($tokenNumber ?: 'POS')
                : ($round['busy_table_code'] ?: $round['table_code']);

            $result[] = [
                'round' => array_merge(
                    array_omit($round, [
                        'table_id',
                        'busy_table_code',
                        'table_name',
                        'is_system_pos',
                        'customer_name',
                        'session_code',
                        'order_type',
                        'order_source',
                        'token_number',
                        'payment_status',
                        'is_priority',
                        'time_since_approval',
                    ]),
                    [
                        'id' => $round['round_id'],
                        'items' => $items,
                    ]
                ),
                'table' => [
                    'id' => $round['table_id'],
                    'busy_table_code' => $displayTableCode,
                    'table_name' => $displayTableName,
                    'status' => 'Occupied',
                    'capacity' => 0,
                    'is_active' => true,
                ],
                'customer_name' => $round['customer_name'],
                'session_code' => $round['session_code'],
                'order_type' => $orderType,
                'order_source' => $round['order_source'] ?? 'QR',
                'token_number' => $tokenNumber,
                'payment_status' => $round['payment_status'] ?? 'Pending',
                'time_since_approval' => (int) ($round['time_since_approval'] ?? 0),
                'is_priority' => (bool) $round['is_priority'],
            ];
        }

        return $result;
    }

    /**
     * Get kitchen stats for current business date
     */
    public function getStats(): array
    {
        $tenantId = \App\Core\Auth::activeTenantId();
        $businessDate = current_business_date();

        $counts = $this->db->fetchOne(
            "SELECT
                SUM(CASE WHEN r.status IN ('Approved', 'In Kitchen Queue') AND (ds.status IN ('Active', 'Billed') OR ISNULL(ds.order_source, 'QR') = 'POS') THEN 1 ELSE 0 END) AS total_in_queue,
                SUM(CASE WHEN r.status IN ('Kitchen Accepted', 'Accepted', 'Preparing') AND (ds.status IN ('Active', 'Billed') OR ISNULL(ds.order_source, 'QR') = 'POS') THEN 1 ELSE 0 END) AS total_preparing,
                SUM(CASE WHEN r.status = 'Ready' AND (ds.status IN ('Active', 'Billed') OR ISNULL(ds.order_source, 'QR') = 'POS') THEN 1 ELSE 0 END) AS total_ready,
                SUM(CASE WHEN r.status = 'Served' THEN 1 ELSE 0 END) AS total_served_today
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             WHERE ds.business_date = :bd
               AND (r.tenant_id = :tid OR ds.tenant_id = :tid2)",
            ['bd' => $businessDate, 'tid' => $tenantId, 'tid2' => $tenantId]
        );

        // Average preparation time (Preparing → Ready)
        $avgPrepTime = (float) $this->db->fetchColumn(
            "SELECT ISNULL(AVG(CAST(
                DATEDIFF(SECOND, prepared_at, ready_at) AS FLOAT) / 60.0), 0)
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             WHERE ds.business_date = :bd
               AND prepared_at IS NOT NULL
               AND ready_at IS NOT NULL",
            ['bd' => $businessDate]
        );

        // Oldest active order (minutes)
        $oldestMinutes = (int) $this->db->fetchColumn(
            "SELECT ISNULL(MAX(DATEDIFF(MINUTE, COALESCE(approved_at, locked_at), GETUTCDATE())), 0)
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             WHERE ds.business_date = :bd
               AND r.status IN ('Approved', 'In Kitchen Queue', 'Kitchen Accepted', 'Accepted', 'Preparing', 'Ready')",
            ['bd' => $businessDate]
        );

        return [
            'total_in_queue' => (int) ($counts['total_in_queue'] ?? 0),
            'total_preparing' => (int) ($counts['total_preparing'] ?? 0),
            'total_ready' => (int) ($counts['total_ready'] ?? 0),
            'total_served_today' => (int) ($counts['total_served_today'] ?? 0),
            'avg_preparation_time_minutes' => round($avgPrepTime, 1),
            'oldest_order_minutes' => $oldestMinutes,
        ];
    }

    /**
     * Get kitchen history (served rounds)
     */
    public function getHistory(array $filters = [], int $limit = 100): array
    {
        $where = ["r.status = 'Served'"];
        $params = [];

        if (!empty($filters['business_date'])) {
            $where[] = 'ds.business_date = :bd';
            $params['bd'] = $filters['business_date'];
        } else {
            $where[] = 'ds.business_date = CAST(GETUTCDATE() AS DATE)';
        }

        if (!empty($filters['table_id'])) {
            $where[] = 'ds.table_id = :table_id';
            $params['table_id'] = $filters['table_id'];
        }

        $whereClause = implode(' AND ', $where);

        return $this->db->fetchAll(
            "SELECT TOP {$limit}
                r.id AS round_id, r.round_code, r.round_number,
                r.status, r.round_subtotal,
                r.approved_at, r.ready_at, r.served_at,
                ds.customer_name, ds.session_code,
                t.busy_table_code, t.table_name
             FROM dbo.order_rounds r
             JOIN dbo.dining_sessions ds ON ds.id = r.session_id
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE {$whereClause}
             ORDER BY r.served_at DESC",
            $params
        );
    }
}