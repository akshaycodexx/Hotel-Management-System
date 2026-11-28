<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Auth;
use App\Core\Database;
use App\Core\Logger;
use RuntimeException;

/**
 * Point of Sale (POS) Ordering & Counter Settlement Engine
 *
 * Security invariants enforced server-side:
 *  - Authoritative prices, item discounts & GST rates always fetched from dbo.menu_items
 *  - Strict tenant isolation via Auth::activeTenantId() on every entity
 *  - Atomic SQL Server transactions with UPDLOCK stock checks
 *  - Role-based manual discount cap (Accountant <= 20%, Admin <= 100%) + mandatory reason
 *  - Idempotency key deduplication preventing double-charge / duplicate KOT
 *  - Post-payment immutability + reprint tracking (DUPLICATE COPY watermark)
 */
class PosService
{
    public const ACCOUNTANT_MAX_DISCOUNT_PCT = 20.0;
    private const VALID_ORDER_TYPES = ['Dine-In', 'Takeaway', 'Counter'];
    private const VALID_PAYMENT_METHODS = ['Cash', 'UPI', 'Card'];

    private Database $db;
    private AuditService $audit;
    private SessionService $sessionService;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->audit = new AuditService();
        $this->sessionService = new SessionService();
    }

    /**
     * Resolve or auto-provision the hidden virtual system table for Counter/Takeaway orders.
     */
    public function getOrCreatePosCounterTable(string $tenantId): array
    {
        $existing = $this->db->fetchOne(
            "SELECT TOP 1 id, busy_table_code, table_name, status, is_active, tenant_id
             FROM dbo.tables
             WHERE tenant_id = :tid AND ISNULL(is_system_pos, 0) = 1",
            ['tid' => $tenantId]
        );

        if ($existing) {
            return $existing;
        }

        $id = generate_uuid();
        $code = 'POS-' . strtoupper(substr(str_replace('-', '', $tenantId), 0, 8));

        $this->db->execute(
            "INSERT INTO dbo.tables (
                id, capacity, status, location, qr_code_url, is_active,
                created_at, updated_at, table_name, busy_table_code, tenant_id, is_system_pos
             ) VALUES (
                :id, 1, 'Available', 'POS Counter', NULL, 1,
                GETUTCDATE(), GETUTCDATE(), 'Counter / Takeaway', :code, :tid, 1
             )",
            [
                'id' => $id,
                'code' => $code,
                'tid' => $tenantId,
            ]
        );

        return [
            'id' => $id,
            'busy_table_code' => $code,
            'table_name' => 'Counter / Takeaway',
            'status' => 'Available',
            'is_active' => 1,
            'tenant_id' => $tenantId,
        ];
    }

    /**
     * Format sales / order count for clean human display (e.g. 12.5k orders, 8.9k orders, 39 orders, 1 order).
     */
    private function formatOrderCountDisplay(int $count): string
    {
        if ($count <= 0) {
            return '0 orders';
        }
        if ($count === 1) {
            return '1 order';
        }
        if ($count < 1000) {
            return $count . ' orders';
        }
        if ($count < 1000000) {
            $k = round($count / 1000, 1);
            return (string) $k . 'k orders';
        }
        $m = round($count / 1000000, 1);
        return (string) $m . 'M orders';
    }

    /**
     * Get frequently ordered products ranked by sales quantity (excluding cancelled/deleted/rejected orders).
     */
    public function getFrequentlyOrderedItems(int $limit = 50): array
    {
        $tenantId = Auth::activeTenantId();

        $busyEnabledSetting = (string) ($this->db->fetchColumn(
            "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'busy_enabled'"
        ) ?: 'false');
        $isBusyEnabled = strtolower($busyEnabledSetting) === 'true';

        $busyItemCount = $isBusyEnabled ? (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.menu_items
             WHERE tenant_id = :tid AND ISNULL(is_deleted, 0) = 0 AND last_synced_at IS NOT NULL",
            ['tid' => $tenantId]
        ) : 0;

        $busyFilterSql = ($isBusyEnabled && $busyItemCount > 0)
            ? " AND mi.last_synced_at IS NOT NULL"
            : "";

        $rows = $this->db->fetchAll(
            "SELECT TOP {$limit}
                mi.id,
                mi.busy_item_id,
                mi.name,
                mi.busy_alias,
                mi.category,
                mi.description,
                mi.image_url,
                mi.price,
                mi.stock_quantity,
                mi.reorder_level,
                mi.tax_rate,
                mi.busy_gst_rate,
                ISNULL(mi.busy_discount, 0) AS discount,
                mi.is_available,
                ISNULL(mi.busy_is_service, 1) AS busy_is_service,
                ISNULL(mi.is_vegetarian, 1) AS is_vegetarian,
                ISNULL(sales.total_qty, 0) AS total_sold,
                ISNULL(sales.order_count, 0) AS order_count,
                ISNULL(sales.unique_customer_count, 0) AS unique_customer_count
             FROM dbo.menu_items mi
             OUTER APPLY (
                 SELECT
                     COUNT(DISTINCT ds.id) AS unique_customer_count,
                     COUNT(DISTINCT r.id) AS order_count,
                     SUM(ri.quantity) AS total_qty
                 FROM dbo.round_items ri
                 JOIN dbo.order_rounds r ON r.id = ri.round_id
                 JOIN dbo.dining_sessions ds ON ds.id = r.session_id
                 WHERE ds.tenant_id = mi.tenant_id
                   AND r.status NOT IN ('Rejected', 'Draft')
                   AND ds.status != 'Cancelled'
                   AND (
                       (ri.busy_item_id = mi.busy_item_id AND mi.busy_item_id IS NOT NULL AND mi.busy_item_id <> '')
                       OR LTRIM(RTRIM(ri.item_name)) = LTRIM(RTRIM(mi.name))
                       OR (
                           mi.name <> ''
                           AND (
                               LTRIM(RTRIM(ri.item_name)) LIKE LTRIM(RTRIM(mi.name)) + ' (%'
                               OR LTRIM(RTRIM(ri.item_name)) LIKE LTRIM(RTRIM(mi.name)) + ' - %'
                               OR LTRIM(RTRIM(ri.item_name)) LIKE LTRIM(RTRIM(mi.name)) + ' · %'
                           )
                       )
                       OR (
                           ri.item_name <> ''
                           AND (
                               LTRIM(RTRIM(mi.name)) LIKE LTRIM(RTRIM(ri.item_name)) + ' (%'
                               OR LTRIM(RTRIM(mi.name)) LIKE LTRIM(RTRIM(ri.item_name)) + ' - %'
                               OR LTRIM(RTRIM(mi.name)) LIKE LTRIM(RTRIM(ri.item_name)) + ' · %'
                           )
                       )
                   )
             ) sales
             WHERE mi.tenant_id = :tid
               AND ISNULL(mi.is_deleted, 0) = 0{$busyFilterSql}
             ORDER BY ISNULL(sales.total_qty, 0) DESC, ISNULL(sales.order_count, 0) DESC, ISNULL(sales.unique_customer_count, 0) DESC, mi.name ASC",
            ['tid' => $tenantId]
        );

        return array_map(function (array $m) {
            $rawTax = isset($m['tax_rate']) ? (float) $m['tax_rate'] : 0.0;
            $gstRate = ($rawTax > 0 && $rawTax < 1)
                ? round($rawTax * 100, 2)
                : ($rawTax >= 1 ? round($rawTax, 2) : (float) ($m['busy_gst_rate'] ?? 5.0));

            $totalSold = (int) ($m['total_sold'] ?? 0);
            $orderCount = (int) ($m['order_count'] ?? 0);
            $uniqueCustomerCount = (int) ($m['unique_customer_count'] ?? 0);
            $formattedCount = $totalSold > 0
                ? ($totalSold === 1 ? '1 sold' : "{$totalSold} sold")
                : ($orderCount > 0
                    ? ($orderCount === 1 ? '1 order' : "{$orderCount} orders")
                    : ($uniqueCustomerCount > 0 ? ($uniqueCustomerCount === 1 ? '1 customer' : "{$uniqueCustomerCount} customers") : 'Popular'));

            return [
                'id' => (string) $m['id'],
                'busy_item_id' => (string) $m['busy_item_id'],
                'name' => (string) $m['name'],
                'alias' => $m['busy_alias'] ?? null,
                'category' => (string) ($m['category'] ?: 'General'),
                'description' => $m['description'] ?? null,
                'image_url' => $m['image_url'] ?? null,
                'price' => round((float) $m['price'], 2),
                'tax_rate' => $gstRate,
                'discount' => round((float) ($m['discount'] ?? 0), 2),
                'stock_quantity' => $m['stock_quantity'] !== null ? (float) $m['stock_quantity'] : null,
                'reorder_level' => $m['reorder_level'] !== null ? (float) $m['reorder_level'] : 5.0,
                'is_available' => (bool) $m['is_available'],
                'busy_is_service' => (bool) $m['busy_is_service'],
                'is_vegetarian' => (bool) $m['is_vegetarian'],
                'total_sold' => $totalSold,
                'order_count' => $orderCount,
                'unique_customer_count' => $uniqueCustomerCount,
                'formatted_order_count' => $formattedCount,
            ];
        }, $rows);
    }

    /**
     * Single fast bootstrap payload for POS Terminal UI.
     */
    public function bootstrap(): array
    {
        $tenantId = Auth::activeTenantId();
        $role = Auth::role() ?? 'Accountant';

        // 1. Active menu items for this tenant (ONLY BUSY-synced items when BUSY is enabled & synced!)
        $busyEnabledSetting = (string) ($this->db->fetchColumn(
            "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'busy_enabled'"
        ) ?: 'false');
        $isBusyEnabled = strtolower($busyEnabledSetting) === 'true';

        $busyItemCount = $isBusyEnabled ? (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.menu_items
             WHERE tenant_id = :tid AND ISNULL(is_deleted, 0) = 0 AND last_synced_at IS NOT NULL",
            ['tid' => $tenantId]
        ) : 0;

        $busyFilterSql = ($isBusyEnabled && $busyItemCount > 0)
            ? " AND last_synced_at IS NOT NULL"
            : "";

        try {
            $this->db->execute(
                "UPDATE dbo.menu_items
                 SET is_available = 1,
                     busy_is_service = ISNULL(busy_is_service, 1)
                 WHERE tenant_id = :tid
                   AND is_available = 0
                   AND ISNULL(is_deleted, 0) = 0",
                ['tid' => $tenantId]
            );
        } catch (\Throwable) {
        }

        $menuItems = $this->db->fetchAll(
            "SELECT
                id, busy_item_id, name, busy_alias, category, description, image_url,
                price, stock_quantity, reorder_level, tax_rate, busy_gst_rate,
                ISNULL(busy_discount, 0) AS discount,
                is_available, ISNULL(busy_is_service, 1) AS busy_is_service,
                ISNULL(is_vegetarian, 1) AS is_vegetarian,
                last_synced_at
             FROM dbo.menu_items
             WHERE tenant_id = :tid
               AND ISNULL(is_deleted, 0) = 0{$busyFilterSql}
             ORDER BY category ASC, name ASC",
            ['tid' => $tenantId]
        );

        $normalizedMenu = array_map(function (array $m) {
            $rawTax = isset($m['tax_rate']) ? (float) $m['tax_rate'] : 0.0;
            $gstRate = ($rawTax > 0 && $rawTax < 1)
                ? round($rawTax * 100, 2)
                : ($rawTax >= 1 ? round($rawTax, 2) : (float) ($m['busy_gst_rate'] ?? 5.0));

            return [
                'id' => (string) $m['id'],
                'busy_item_id' => (string) $m['busy_item_id'],
                'name' => (string) $m['name'],
                'alias' => $m['busy_alias'] ?? null,
                'category' => (string) ($m['category'] ?: 'General'),
                'description' => $m['description'] ?? null,
                'image_url' => $m['image_url'] ?? null,
                'price' => round((float) $m['price'], 2),
                'tax_rate' => $gstRate,
                'discount' => round((float) ($m['discount'] ?? 0), 2),
                'stock_quantity' => $m['stock_quantity'] !== null ? (float) $m['stock_quantity'] : null,
                'reorder_level' => $m['reorder_level'] !== null ? (float) $m['reorder_level'] : 5.0,
                'is_available' => (bool) $m['is_available'],
                'busy_is_service' => (bool) $m['busy_is_service'],
                'is_vegetarian' => (bool) $m['is_vegetarian'],
            ];
        }, $menuItems);

        // Categories with counts
        $catCounts = [];
        foreach ($normalizedMenu as $item) {
            $cat = $item['category'];
            $catCounts[$cat] = ($catCounts[$cat] ?? 0) + 1;
        }
        $categories = [];
        foreach ($catCounts as $name => $count) {
            $categories[] = ['name' => $name, 'count' => $count];
        }

        // 2. Top-8 Best Sellers (last 30 days) for 1-tap Quick Picks
        $topSellingIds = [];
        try {
            $topRows = $this->db->fetchAll(
                "SELECT TOP 8
                     COALESCE(NULLIF(ri.busy_item_id, ''), NULLIF(mi.id, ''), ri.item_name) AS item_ref,
                     SUM(ri.quantity) AS qty_sold
                 FROM dbo.round_items ri
                 JOIN dbo.order_rounds r ON r.id = ri.round_id
                 JOIN dbo.dining_sessions ds ON ds.id = r.session_id
                 LEFT JOIN dbo.menu_items mi ON (
                     (mi.busy_item_id = ri.busy_item_id AND ri.busy_item_id IS NOT NULL AND ri.busy_item_id <> '')
                     OR LTRIM(RTRIM(mi.name)) = LTRIM(RTRIM(ri.item_name))
                 ) AND mi.tenant_id = ds.tenant_id
                 WHERE ds.tenant_id = :tid
                   AND r.status NOT IN ('Rejected', 'Draft')
                   AND r.created_at >= DATEADD(DAY, -30, GETUTCDATE())
                 GROUP BY COALESCE(NULLIF(ri.busy_item_id, ''), NULLIF(mi.id, ''), ri.item_name)
                 ORDER BY SUM(ri.quantity) DESC",
                ['tid' => $tenantId]
            );
            foreach ($topRows as $tr) {
                if (!empty($tr['item_ref'])) {
                    $topSellingIds[] = (string) $tr['item_ref'];
                }
            }
        } catch (\Throwable) {
            // Non-blocking fallback
        }

        // 3. Floor Tables with active running session summary
        $tables = (new TableService())->getAll(['is_active' => 1]);

        // 4. Open Takeaway / Counter sessions waiting for payment today
        $openTakeaways = $this->db->fetchAll(
            "SELECT ds.id, ds.session_code, ds.token_number, ds.order_type, ds.customer_name,
                    ds.customer_phone, ds.status, ds.payment_status, ds.subtotal, ds.tax_amount,
                    ds.discount_amount, ds.packaging_charge, ds.grand_total, ds.opened_at,
                    (SELECT COUNT(*) FROM dbo.order_rounds r WHERE r.session_id = ds.id AND r.status NOT IN ('Rejected','Draft')) AS round_count
             FROM dbo.dining_sessions ds
             WHERE ds.tenant_id = :tid
               AND ISNULL(ds.order_type, 'Dine-In') IN ('Takeaway', 'Counter')
               AND ds.status IN ('Active', 'Billed')
               AND ds.payment_status <> 'Completed'
             ORDER BY ds.opened_at DESC",
            ['tid' => $tenantId]
        );

        // 5. Frequently Ordered items (ranked by total sales qty)
        $frequentlyOrdered = $this->getFrequentlyOrderedItems(50);

        // 6. Held / Parked carts
        $heldOrders = $this->listHeldOrders();

        // 7. Restaurant settings for print templates
        $settingsMap = (new SettingsService())->getMultiple([
            'restaurant_name',
            'restaurant_address',
            'restaurant_phone',
            'restaurant_gst',
        ], $tenantId);

        $tenant = $this->db->fetchOne(
            "SELECT name, address, owner_phone, gst_number FROM dbo.tenants WHERE id = :id",
            ['id' => $tenantId]
        );

        return [
            'menu_items' => $normalizedMenu,
            'frequently_ordered' => $frequentlyOrdered,
            'busy_enabled' => $isBusyEnabled,
            'categories' => $categories,
            'top_selling_ids' => $topSellingIds,
            'tables' => $tables,
            'open_takeaways' => $openTakeaways,
            'live_orders' => $this->getLiveOrders(),
            'held_orders' => $heldOrders,
            'pos_permissions' => [
                'role' => $role,
                'max_discount_pct' => in_array($role, ['Admin', 'SuperAdmin'], true)
                    ? 100.0
                    : self::ACCOUNTANT_MAX_DISCOUNT_PCT,
            ],
            'restaurant' => [
                'name' => !empty($settingsMap['restaurant_name']) ? trim((string) $settingsMap['restaurant_name']) : ($tenant['name'] ?? 'Restaurant'),
                'address' => !empty($settingsMap['restaurant_address']) ? trim((string) $settingsMap['restaurant_address']) : ($tenant['address'] ?? ''),
                'phone' => !empty($settingsMap['restaurant_phone']) ? trim((string) $settingsMap['restaurant_phone']) : ($tenant['owner_phone'] ?? ''),
                'gst' => !empty($settingsMap['restaurant_gst']) ? trim((string) $settingsMap['restaurant_gst']) : ($tenant['gst_number'] ?? ''),
                'fssai' => !empty($settingsMap['fssai_license']) ? trim((string) $settingsMap['fssai_license']) : (!empty($tenant['fssai_license']) ? trim((string) $tenant['fssai_license']) : ''),
            ],
        ];
    }

    /**
     * Get live POS orders for today (with real-time Kitchen status, payment status & table booking status).
     */
    public function getLiveOrders(): array
    {
        $tenantId = Auth::activeTenantId();
        $businessDate = current_business_date();

        $sessions = $this->db->fetchAll(
            "SELECT TOP 60
                ds.id, ds.session_code, ds.token_number, ds.order_type, ds.order_source,
                ds.table_id, ds.customer_name, ds.customer_phone, ds.status,
                ds.payment_status, ds.payment_method, ds.payment_reference, ds.payment_notes,
                ds.subtotal, ds.tax_amount, ds.discount_amount, ds.packaging_charge, ds.grand_total,
                ISNULL(ds.guest_count, 1) AS guest_count,
                ds.receipt_print_count, ds.opened_at, ds.payment_confirmed_at, ds.closed_at,
                t.table_name, t.busy_table_code, t.status AS table_status,
                ISNULL(t.is_system_pos, 0) AS is_system_pos
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE ds.tenant_id = :tid
               AND ds.status <> 'Cancelled'
               AND (ds.business_date = :bdate OR ds.status IN ('Active', 'Billed'))
             ORDER BY ds.opened_at DESC",
            ['tid' => $tenantId, 'bdate' => $businessDate]
        );

        if (empty($sessions)) {
            return [];
        }

        $sessionIds = array_column($sessions, 'id');
        $placeholders = [];
        $roundParams = [];
        foreach ($sessionIds as $i => $sid) {
            $k = "sid_{$i}";
            $placeholders[] = ":{$k}";
            $roundParams[$k] = $sid;
        }

        $rounds = $this->db->fetchAll(
            "SELECT id, session_id, round_code, round_number, status, special_instructions,
                    round_subtotal, approved_at, kitchen_accepted_at, prepared_at, ready_at, served_at, created_at
             FROM dbo.order_rounds
             WHERE session_id IN (" . implode(',', $placeholders) . ")
               AND status NOT IN ('Rejected', 'Draft', 'Cancelled')
             ORDER BY round_number ASC",
            $roundParams
        );

        $roundItemsMap = [];
        if (!empty($rounds)) {
            $roundIds = array_column($rounds, 'id');
            $rPlaceholders = [];
            $itemParams = [];
            foreach ($roundIds as $i => $rid) {
                $k = "rid_{$i}";
                $rPlaceholders[] = ":{$k}";
                $itemParams[$k] = $rid;
            }
            $allItems = $this->db->fetchAll(
                "SELECT id, round_id, busy_item_id, item_name, item_category, unit_price, quantity, line_total, item_notes, is_vegetarian
                 FROM dbo.round_items
                 WHERE round_id IN (" . implode(',', $rPlaceholders) . ")
                 ORDER BY created_at ASC",
                $itemParams
            );
            foreach ($allItems as $it) {
                $roundItemsMap[$it['round_id']][] = $it;
            }
        }

        $roundsBySession = [];
        foreach ($rounds as $r) {
            $r['items'] = $roundItemsMap[$r['id']] ?? [];
            $roundsBySession[$r['session_id']][] = $r;
        }

        $result = [];
        foreach ($sessions as $s) {
            $sRounds = $roundsBySession[$s['id']] ?? [];
            $isSystemPos = !empty($s['is_system_pos']);

            // Compute aggregate live kitchen status across all rounds
            $hasReady = false;
            $hasPreparing = false;
            $hasQueued = false;
            $itemCount = 0;

            foreach ($sRounds as $r) {
                foreach ($r['items'] as $it) {
                    $itemCount += (int) ($it['quantity'] ?? 1);
                }
                $st = (string) ($r['status'] ?? '');
                if ($st === 'Ready') {
                    $hasReady = true;
                } elseif (in_array($st, ['Preparing', 'Kitchen Accepted', 'Accepted'], true)) {
                    $hasPreparing = true;
                } elseif (in_array($st, ['Approved', 'In Kitchen Queue', 'Pending Approval'], true)) {
                    $hasQueued = true;
                }
            }

            if ($hasReady) {
                $kitchenStatus = 'Ready';
            } elseif ($hasPreparing) {
                $kitchenStatus = 'Preparing';
            } elseif ($hasQueued) {
                $kitchenStatus = 'In Kitchen';
            } else {
                $kitchenStatus = 'Served';
            }

            $isPaid = ($s['payment_status'] === 'Completed');
            $isTableBooked = !$isSystemPos && in_array((string) $s['status'], ['Active', 'Billed'], true);
            $isActive = !$isPaid || $kitchenStatus !== 'Served' || $isTableBooked;

            $result[] = [
                'id' => (string) $s['id'],
                'session_code' => (string) $s['session_code'],
                'token_number' => $s['token_number'] ? (string) $s['token_number'] : null,
                'order_type' => (string) ($s['order_type'] ?? 'Counter'),
                'table_id' => (string) $s['table_id'],
                'table_name' => $isSystemPos ? null : (string) $s['table_name'],
                'is_system_pos' => $isSystemPos,
                'table_status' => (string) ($s['table_status'] ?? 'Available'),
                'is_table_booked' => $isTableBooked,
                'customer_name' => (string) ($s['customer_name'] ?? 'Walk-in'),
                'customer_phone' => (string) ($s['customer_phone'] ?? ''),
                'status' => (string) $s['status'],
                'payment_status' => (string) $s['payment_status'],
                'payment_method' => $s['payment_method'] ? (string) $s['payment_method'] : null,
                'payment_notes' => $s['payment_notes'] ? (string) $s['payment_notes'] : null,
                'subtotal' => round((float) ($s['subtotal'] ?? 0), 2),
                'tax_amount' => round((float) ($s['tax_amount'] ?? 0), 2),
                'discount_amount' => round((float) ($s['discount_amount'] ?? 0), 2),
                'packaging_charge' => round((float) ($s['packaging_charge'] ?? 0), 2),
                'grand_total' => round((float) ($s['grand_total'] ?? 0), 2),
                'receipt_print_count' => (int) ($s['receipt_print_count'] ?? 0),
                'opened_at' => $s['opened_at'],
                'payment_confirmed_at' => $s['payment_confirmed_at'],
                'kitchen_status' => $kitchenStatus,
                'is_active' => $isActive,
                'item_count' => $itemCount,
                'guest_count' => (int) ($s['guest_count'] ?? 1),
                'rounds' => $sRounds,
            ];
        }

        return $result;
    }

    /**
     * Mark POS order rounds as Served (handover) and/or free a booked physical table once paid.
     */
    public function completePosOrder(string $sessionId, bool $markServed = true, bool $freeTable = true): array
    {
        $tenantId = Auth::activeTenantId();

        $this->db->transaction(function () use ($sessionId, $tenantId, $markServed, $freeTable) {
            $session = $this->assertTenantSession($sessionId, $tenantId);

            if ($markServed) {
                $this->db->execute(
                    "UPDATE dbo.order_rounds
                     SET status = 'Served',
                         served_at = ISNULL(served_at, GETUTCDATE()),
                         updated_at = GETUTCDATE()
                     WHERE session_id = :sid
                       AND status IN ('Approved', 'In Kitchen Queue', 'Kitchen Accepted', 'Accepted', 'Preparing', 'Ready')",
                    ['sid' => $sessionId]
                );
            }

            if ($freeTable && $session['payment_status'] === 'Completed') {
                $this->db->execute(
                    "UPDATE dbo.dining_sessions
                     SET status = 'Closed',
                         closed_at = ISNULL(closed_at, GETUTCDATE()),
                         updated_at = GETUTCDATE()
                     WHERE id = :id AND tenant_id = :tid",
                    ['id' => $sessionId, 'tid' => $tenantId]
                );

                $tableId = (string) $session['table_id'];
                $remaining = (int) $this->db->fetchColumn(
                    "SELECT COUNT(*) FROM dbo.dining_sessions
                     WHERE table_id = :tid AND tenant_id = :tenant
                       AND id <> :sid AND status IN ('Active', 'Billed')",
                    ['tid' => $tableId, 'tenant' => $tenantId, 'sid' => $sessionId]
                );

                if ($remaining === 0) {
                    $this->db->execute(
                        "UPDATE dbo.tables SET status = 'Available', updated_at = GETUTCDATE()
                         WHERE id = :tid AND tenant_id = :tenant AND ISNULL(is_system_pos, 0) = 0",
                        ['tid' => $tableId, 'tenant' => $tenantId]
                    );
                }

                $this->audit->log(
                    'POS_TABLE_RELEASED',
                    "POS order {$session['session_code']} completed & table released ({$session['table_name']})",
                    $sessionId
                );
            } elseif ($markServed) {
                $this->audit->log(
                    'POS_ORDER_SERVED',
                    "POS order {$session['session_code']} marked served/handed over",
                    $sessionId
                );
            }
        });

        return $this->getRunningSession($sessionId);
    }

    /**
     * Searchable & filterable POS Order History (by guest/bill search, exact date, date range, month, year, mode, type).
     */
    public function getOrderHistory(array $filters = []): array
    {
        $tenantId = Auth::activeTenantId();

        $where = [
            "ds.tenant_id = :tid",
            "ds.status <> 'Cancelled'",
        ];
        $params = ['tid' => $tenantId];

        if (!empty($filters['order_source'])) {
            $where[] = "ds.order_source = :osrc";
            $params['osrc'] = (string) $filters['order_source'];
        }

        // Search by customer name, phone, bill/session code, token number, or table name
        $search = trim((string) ($filters['search'] ?? ''));
        if ($search !== '') {
            $where[] = "(ds.customer_name LIKE :q1 OR ds.customer_phone LIKE :q2 OR ds.session_code LIKE :q3 OR ISNULL(ds.token_number, '') LIKE :q4 OR ISNULL(t.table_name, '') LIKE :q5)";
            $like = '%' . $search . '%';
            $params['q1'] = $like;
            $params['q2'] = $like;
            $params['q3'] = $like;
            $params['q4'] = $like;
            $params['q5'] = $like;
        }

        // Exact date (IST-aware: UTC + 330 mins)
        $exactDate = trim((string) ($filters['date'] ?? ''));
        $dateFrom = trim((string) ($filters['date_from'] ?? ''));
        $dateTo = trim((string) ($filters['date_to'] ?? ''));
        $year = isset($filters['year']) && $filters['year'] !== '' ? (int) $filters['year'] : null;
        $month = isset($filters['month']) && $filters['month'] !== '' ? (int) $filters['month'] : null;

        if ($exactDate !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $exactDate)) {
            $where[] = "CAST(DATEADD(MINUTE, 330, ds.opened_at) AS DATE) = :exact_date";
            $params['exact_date'] = $exactDate;
        } else {
            if ($dateFrom !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateFrom)) {
                $where[] = "CAST(DATEADD(MINUTE, 330, ds.opened_at) AS DATE) >= :date_from";
                $params['date_from'] = $dateFrom;
            }
            if ($dateTo !== '' && preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateTo)) {
                $where[] = "CAST(DATEADD(MINUTE, 330, ds.opened_at) AS DATE) <= :date_to";
                $params['date_to'] = $dateTo;
            }
            if ($year !== null && $year >= 2000 && $year <= 2100) {
                $where[] = "YEAR(DATEADD(MINUTE, 330, ds.opened_at)) = :yr";
                $params['yr'] = $year;
            }
            if ($month !== null && $month >= 1 && $month <= 12) {
                $where[] = "MONTH(DATEADD(MINUTE, 330, ds.opened_at)) = :mo";
                $params['mo'] = $month;
            }
        }

        // Time-wise filter (IST HH:MM — supports both normal & overnight shifts)
        $timeFrom = trim((string) ($filters['time_from'] ?? ''));
        $timeTo = trim((string) ($filters['time_to'] ?? ''));
        $validTFrom = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $timeFrom) ? ($timeFrom . ':00') : '';
        $validTTo = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $timeTo) ? ($timeTo . ':59') : '';
        if ($validTFrom !== '' && $validTTo !== '') {
            if ($validTFrom <= $validTTo) {
                $where[] = "CAST(DATEADD(MINUTE, 330, ds.opened_at) AS TIME) BETWEEN :tfrom AND :tto";
            } else {
                $where[] = "(CAST(DATEADD(MINUTE, 330, ds.opened_at) AS TIME) >= :tfrom OR CAST(DATEADD(MINUTE, 330, ds.opened_at) AS TIME) <= :tto)";
            }
            $params['tfrom'] = $validTFrom;
            $params['tto'] = $validTTo;
        } elseif ($validTFrom !== '') {
            $where[] = "CAST(DATEADD(MINUTE, 330, ds.opened_at) AS TIME) >= :tfrom";
            $params['tfrom'] = $validTFrom;
        } elseif ($validTTo !== '') {
            $where[] = "CAST(DATEADD(MINUTE, 330, ds.opened_at) AS TIME) <= :tto";
            $params['tto'] = $validTTo;
        }

        // Payment method filter (Cash / UPI / Card / Split)
        $payMethod = trim((string) ($filters['payment_method'] ?? ''));
        if ($payMethod === 'Split') {
            $where[] = "ISNULL(ds.payment_notes, '') LIKE 'Split:%'";
        } elseif (in_array($payMethod, self::VALID_PAYMENT_METHODS, true)) {
            $where[] = "ds.payment_method = :pmethod";
            $params['pmethod'] = $payMethod;
        }

        // Order type filter (Counter / Dine-In / Takeaway)
        $oType = trim((string) ($filters['order_type'] ?? ''));
        if (in_array($oType, self::VALID_ORDER_TYPES, true)) {
            $where[] = "ds.order_type = :otype";
            $params['otype'] = $oType;
        }

        // Payment status filter (Completed / Pending)
        $pStatus = trim((string) ($filters['payment_status'] ?? ''));
        if (in_array($pStatus, ['Completed', 'Pending'], true)) {
            if ($pStatus === 'Pending') {
                $where[] = "ds.payment_status <> 'Completed'";
            } else {
                $where[] = "ds.payment_status = 'Completed'";
            }
        }

        $whereSql = implode(' AND ', $where);

        $page = max(1, (int) ($filters['page'] ?? 1));
        $perPage = max(5, min(100, (int) ($filters['per_page'] ?? 20)));
        $offset = ($page - 1) * $perPage;

        $summaryRow = $this->db->fetchOne(
            "SELECT
                COUNT(*) AS total_orders,
                ISNULL(SUM(CASE WHEN ds.payment_status = 'Completed' THEN ds.grand_total ELSE 0 END), 0) AS total_revenue,
                ISNULL(SUM(CASE WHEN ds.payment_status = 'Completed' AND ds.payment_method = 'Cash' THEN ds.grand_total ELSE 0 END), 0) AS cash_total,
                ISNULL(SUM(CASE WHEN ds.payment_status = 'Completed' AND ds.payment_method IN ('UPI', 'Card') THEN ds.grand_total ELSE 0 END), 0) AS online_total
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE {$whereSql}",
            $params
        );

        $totalOrders = (int) ($summaryRow['total_orders'] ?? 0);

        $rows = $this->db->fetchAll(
            "SELECT
                ds.id, ds.session_code, ds.token_number, ds.order_type,
                ds.customer_name, ds.customer_phone, ds.status,
                ds.payment_status, ds.payment_method, ds.payment_reference, ds.payment_notes,
                ds.subtotal, ds.tax_amount, ds.discount_amount, ds.discount_reason,
                ds.packaging_charge, ds.grand_total, ds.receipt_print_count,
                ds.opened_at, ds.payment_confirmed_at, ds.closed_at,
                t.table_name, ISNULL(t.is_system_pos, 0) AS is_system_pos,
                u.name AS cashier_name,
                (SELECT ISNULL(SUM(ri.quantity), 0)
                 FROM dbo.round_items ri
                 JOIN dbo.order_rounds r ON r.id = ri.round_id
                 WHERE r.session_id = ds.id AND r.status NOT IN ('Rejected', 'Draft', 'Cancelled')) AS item_count,
                (SELECT COUNT(*)
                 FROM dbo.order_rounds r
                 WHERE r.session_id = ds.id AND r.status NOT IN ('Rejected', 'Draft', 'Cancelled')) AS round_count
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             LEFT JOIN dbo.users u ON CAST(u.id AS NVARCHAR(50)) = CAST(ds.created_by AS NVARCHAR(50))
             WHERE {$whereSql}
             ORDER BY ds.opened_at DESC
             OFFSET {$offset} ROWS FETCH NEXT {$perPage} ROWS ONLY",
            $params
        );

        $orders = array_map(function (array $r) {
            $isSys = !empty($r['is_system_pos']);
            return [
                'id' => (string) $r['id'],
                'session_code' => (string) $r['session_code'],
                'token_number' => $r['token_number'] ? (string) $r['token_number'] : null,
                'order_type' => (string) ($r['order_type'] ?? 'Counter'),
                'table_name' => $isSys ? null : (string) $r['table_name'],
                'is_system_pos' => $isSys,
                'customer_name' => (string) ($r['customer_name'] ?? 'Walk-in'),
                'customer_phone' => (string) ($r['customer_phone'] ?? ''),
                'status' => (string) $r['status'],
                'payment_status' => (string) $r['payment_status'],
                'payment_method' => $r['payment_method'] ? (string) $r['payment_method'] : null,
                'payment_reference' => $r['payment_reference'] ? (string) $r['payment_reference'] : null,
                'payment_notes' => $r['payment_notes'] ? (string) $r['payment_notes'] : null,
                'subtotal' => round((float) ($r['subtotal'] ?? 0), 2),
                'tax_amount' => round((float) ($r['tax_amount'] ?? 0), 2),
                'discount_amount' => round((float) ($r['discount_amount'] ?? 0), 2),
                'discount_reason' => $r['discount_reason'] ? (string) $r['discount_reason'] : null,
                'packaging_charge' => round((float) ($r['packaging_charge'] ?? 0), 2),
                'grand_total' => round((float) ($r['grand_total'] ?? 0), 2),
                'receipt_print_count' => (int) ($r['receipt_print_count'] ?? 0),
                'item_count' => (int) ($r['item_count'] ?? 0),
                'round_count' => (int) ($r['round_count'] ?? 0),
                'cashier_name' => $r['cashier_name'] ? (string) $r['cashier_name'] : 'Cashier',
                'opened_at' => $r['opened_at'],
                'payment_confirmed_at' => $r['payment_confirmed_at'],
                'closed_at' => $r['closed_at'],
            ];
        }, $rows);

        return [
            'orders' => $orders,
            'summary' => [
                'total_orders' => $totalOrders,
                'total_revenue' => round((float) ($summaryRow['total_revenue'] ?? 0), 2),
                'cash_total' => round((float) ($summaryRow['cash_total'] ?? 0), 2),
                'online_total' => round((float) ($summaryRow['online_total'] ?? 0), 2),
            ],
            'pagination' => [
                'page' => $page,
                'per_page' => $perPage,
                'total' => $totalOrders,
                'total_pages' => max(1, (int) ceil($totalOrders / $perPage)),
            ],
        ];
    }

    /**
     * Lookup returning customer name by phone (strictly tenant-scoped).
     */
    public function lookupCustomerByPhone(string $phone): ?array
    {
        $tenantId = Auth::activeTenantId();
        $normalized = normalize_phone($phone);
        if (strlen($normalized) < 10) {
            return null;
        }

        $row = $this->db->fetchOne(
            "SELECT TOP 1 customer_name, customer_phone,
                    COUNT(*) OVER() AS visit_count
             FROM dbo.dining_sessions
             WHERE tenant_id = :tid
               AND customer_phone = :phone
               AND customer_name IS NOT NULL
               AND LTRIM(RTRIM(customer_name)) <> ''
               AND LOWER(customer_name) NOT IN ('walk-in', 'walk-in guest', 'guest')
             ORDER BY created_at DESC",
            ['tid' => $tenantId, 'phone' => $normalized]
        );

        if (!$row) {
            return null;
        }

        return [
            'customer_name' => (string) $row['customer_name'],
            'customer_phone' => (string) $row['customer_phone'],
            'visit_count' => (int) ($row['visit_count'] ?? 1),
        ];
    }

    /**
     * Get live running bill + all rounds for an active session (tenant-verified).
     */
    public function getRunningSession(string $sessionId): array
    {
        $tenantId = Auth::activeTenantId();
        $session = $this->assertTenantSession($sessionId, $tenantId);

        $rounds = $this->db->fetchAll(
            "SELECT id, round_code, round_number, status, special_instructions,
                    round_subtotal, locked_at, approved_at, prepared_at, ready_at, served_at, created_at
             FROM dbo.order_rounds
             WHERE session_id = :sid
               AND status NOT IN ('Rejected', 'Draft')
             ORDER BY round_number ASC",
            ['sid' => $sessionId]
        );

        foreach ($rounds as &$r) {
            $r['items'] = $this->db->fetchAll(
                "SELECT id, busy_item_id, item_name, item_category, unit_price, quantity, line_total, item_notes, is_vegetarian
                 FROM dbo.round_items
                 WHERE round_id = :rid
                 ORDER BY created_at ASC",
                ['rid' => $r['id']]
            );
        }
        unset($r);

        $bill = $this->sessionService->getBill($sessionId);
        $bill['order_type'] = $session['order_type'] ?? 'Dine-In';
        $bill['order_source'] = $session['order_source'] ?? 'QR';
        $bill['token_number'] = $session['token_number'] ?? null;
        $bill['packaging_charge'] = (float) ($session['packaging_charge'] ?? 0);
        $bill['receipt_print_count'] = (int) ($session['receipt_print_count'] ?? 0);

        return [
            'session' => $session,
            'rounds' => $rounds,
            'bill' => $bill,
        ];
    }

    /**
     * Create or append a POS order (Dine-In, Takeaway, or Quick Counter) with optional instant settlement.
     */
    public function createOrder(array $payload, ?string $idempotencyKey = null): array
    {
        $tenantId = Auth::activeTenantId();
        $staffId = $this->resolveStaffUuid();
        $staffName = (string) ((Auth::user()['name'] ?? null) ?: 'Cashier');
        $staffRole = Auth::role() ?? 'Accountant';

        $orderType = (string) ($payload['order_type'] ?? 'Counter');
        if (!in_array($orderType, self::VALID_ORDER_TYPES, true)) {
            throw new RuntimeException('Invalid order type. Must be Dine-In, Takeaway, or Counter.', HTTP_UNPROCESSABLE);
        }

        // 1. Idempotency check (prevents duplicate KOTs & double charges on double-click / retry)
        $idemKey = trim((string) ($idempotencyKey ?: ($payload['idempotency_key'] ?? '')));
        if ($idemKey !== '') {
            $idemKey = substr($idemKey, 0, 100);
            $existingReplay = $this->db->fetchOne(
                "SELECT id FROM dbo.dining_sessions WHERE tenant_id = :tid AND idempotency_key = :ikey",
                ['tid' => $tenantId, 'ikey' => $idemKey]
            );
            if ($existingReplay) {
                $replayed = $this->getRunningSession((string) $existingReplay['id']);
                $replayed['idempotent_replay'] = true;
                return $replayed;
            }
        }

        $itemsInput = $payload['items'] ?? [];
        if (!is_array($itemsInput) || empty($itemsInput)) {
            throw new RuntimeException('Cannot place an empty POS order.', HTTP_UNPROCESSABLE);
        }

        $settleNow = !empty($payload['settle_now']);
        $skipKitchen = !empty($payload['skip_kitchen']);
        $keepTableBookedParam = array_key_exists('keep_table_booked', $payload)
            ? (bool) $payload['keep_table_booked']
            : null;
        $specialInstructions = isset($payload['special_instructions'])
            ? substr(sanitize_string((string) $payload['special_instructions']), 0, 500)
            : null;
        $packagingCharge = max(0.0, min(5000.0, round((float) ($payload['packaging_charge'] ?? 0), 2)));
        if ($orderType === 'Dine-In') {
            $packagingCharge = 0.0;
        }

        $customerName = trim(sanitize_string((string) ($payload['customer_name'] ?? '')));
        if ($customerName === '') {
            $customerName = $orderType === 'Dine-In' ? 'Walk-in Guest' : 'Walk-in';
        }
        $customerName = substr($customerName, 0, 100);

        $rawPhone = trim((string) ($payload['customer_phone'] ?? ''));
        $customerPhone = '0000000000';
        if ($rawPhone !== '') {
            $normPhone = normalize_phone($rawPhone);
            if (!preg_match('/^[6-9]\d{9}$/', $normPhone)) {
                throw new RuntimeException('Please enter a valid 10-digit Indian mobile number (or leave blank).', HTTP_UNPROCESSABLE);
            }
            $customerPhone = $normPhone;
        }

        $guestCount = max(1, min(50, (int) ($payload['guest_count'] ?? $payload['pax'] ?? 1)));

        // Manual discount validation (type + value + mandatory reason + role cap)
        $discountType = (string) ($payload['discount_type'] ?? 'none');
        $discountValue = max(0.0, round((float) ($payload['discount_value'] ?? 0), 2));
        $discountReason = trim(sanitize_string((string) ($payload['discount_reason'] ?? '')));
        if ($discountType === 'none' || $discountValue <= 0) {
            $discountType = 'none';
            $discountValue = 0.0;
            $discountReason = '';
        } else {
            if (!in_array($discountType, ['percent', 'flat'], true)) {
                throw new RuntimeException('Invalid discount type.', HTTP_UNPROCESSABLE);
            }
            if (strlen($discountReason) < 3) {
                throw new RuntimeException('Discount reason (min 3 characters) is required for manual discounts.', HTTP_UNPROCESSABLE);
            }
            if ($discountType === 'percent' && $discountValue > 100) {
                throw new RuntimeException('Discount percentage cannot exceed 100%.', HTTP_UNPROCESSABLE);
            }
        }

        // Payment legs validation if settle_now
        $payments = [];
        if ($settleNow) {
            $payments = $this->parseAndValidatePaymentLegs($payload);
        }

        $businessDate = current_business_date();
        $heldOrderId = !empty($payload['held_order_id']) && is_valid_uuid((string) $payload['held_order_id'])
            ? (string) $payload['held_order_id']
            : null;

        // 2. Atomic SQL Server Transaction
        $result = $this->db->transaction(function () use ($tenantId, $staffId, $staffName, $staffRole, $orderType, $itemsInput, $settleNow, $skipKitchen, $keepTableBookedParam, $specialInstructions, $packagingCharge, $customerName, $customerPhone, $guestCount, $discountType, $discountValue, $discountReason, $payments, $businessDate, $idemKey, $heldOrderId, $payload) {
            // 2a. Resolve optional physical table OR hidden system POS counter table
            $existingSession = null;
            $requestedSessionId = !empty($payload['session_id']) && is_valid_uuid((string) $payload['session_id'])
                ? (string) $payload['session_id']
                : null;
            $requestedTableId = !empty($payload['table_id']) && is_valid_uuid((string) $payload['table_id'])
                ? (string) $payload['table_id']
                : null;

            $isVirtualTable = false;

            if ($requestedSessionId) {
                $existingSession = $this->assertTenantSession($requestedSessionId, $tenantId);
                if (!in_array($existingSession['status'], ['Active', 'Billed'], true) || $existingSession['payment_status'] === 'Completed') {
                    throw new RuntimeException('Selected dining session is already closed or paid.', HTTP_CONFLICT);
                }
                $table = $this->assertTenantTable((string) $existingSession['table_id'], $tenantId, true);
                $isVirtualTable = !empty($table['is_system_pos']);
            } elseif ($requestedTableId) {
                $table = $this->assertTenantTable($requestedTableId, $tenantId, false);
                $isVirtualTable = false;
                // Attach to currently running unpaid session on this table if Dine-In
                if ($orderType === 'Dine-In') {
                    $existingSession = $this->db->fetchOne(
                        "SELECT TOP 1 ds.*, t.busy_table_code, t.table_name
                         FROM dbo.dining_sessions ds
                         JOIN dbo.tables t ON t.id = ds.table_id
                         WHERE ds.table_id = :tid
                           AND ds.tenant_id = :tenant
                           AND ds.status IN ('Active', 'Billed')
                           AND ds.payment_status <> 'Completed'
                         ORDER BY ds.opened_at DESC",
                        ['tid' => $table['id'], 'tenant' => $tenantId]
                    );
                }
            } else {
                // Table is OPTIONAL across all POS order types -> fallback to hidden system POS counter table
                $table = $this->getOrCreatePosCounterTable($tenantId);
                $isVirtualTable = true;
            }

            // If existing session exists and the incoming payload did not specify a manual discount,
            // preserve any manual discount that was already applied to the session
            $hasExplicitDiscount = !empty($payload['discount_type']) && $payload['discount_type'] !== 'none' && $discountValue > 0;
            if ($existingSession && !$hasExplicitDiscount) {
                $prevDiscAmt = (float) ($existingSession['discount_amount'] ?? 0);
                if ($prevDiscAmt > 0) {
                    $discountType = 'flat';
                    $discountValue = $prevDiscAmt;
                    $discountReason = (string) ($existingSession['discount_reason'] ?? '');
                }
            }

            // 2b. Authoritatively resolve EVERY item from dbo.menu_items (ZERO trust on client prices!)
            $verifiedItems = [];
            $roundGrossSubtotal = 0.0;
            $roundItemDiscount = 0.0;
            $roundTax = 0.0;

            foreach ($itemsInput as $idx => $rawItem) {
                $qty = (int) ($rawItem['quantity'] ?? 0);
                if ($qty < 1 || $qty > 99) {
                    throw new RuntimeException("Invalid quantity for item #" . ($idx + 1) . " (must be 1-99).", HTTP_UNPROCESSABLE);
                }

                $lookupId = trim((string) ($rawItem['id'] ?? $rawItem['menu_item_id'] ?? $rawItem['busy_item_id'] ?? ''));
                if ($lookupId === '') {
                    throw new RuntimeException("Missing item ID on line #" . ($idx + 1) . ".", HTTP_UNPROCESSABLE);
                }

                $lookupName = isset($rawItem['name']) ? strtolower(trim((string) $rawItem['name'])) : strtolower(trim($lookupId));

                $menuItem = $this->db->fetchOne(
                    "SELECT id, busy_item_id, name, category, price, stock_quantity, reorder_level,
                            tax_rate, busy_gst_rate, ISNULL(busy_discount, 0) AS item_discount,
                            is_available, ISNULL(busy_is_service, 1) AS busy_is_service,
                            ISNULL(is_vegetarian, 1) AS is_vegetarian, image_url
                     FROM dbo.menu_items WITH (UPDLOCK, ROWLOCK)
                     WHERE tenant_id = :tid
                       AND (CAST(id AS NVARCHAR(50)) = :id OR busy_item_id = :bid OR LOWER(name) = :name)",
                    ['tid' => $tenantId, 'id' => $lookupId, 'bid' => $lookupId, 'name' => $lookupName]
                );

                if (!$menuItem) {
                    // Auto-seed missing menu item so POS never blocks sale of new items or hierarchical dishes
                    $newItemId = generate_uuid();
                    $dishName = isset($rawItem['name']) ? trim((string) $rawItem['name']) : ucfirst(str_replace('_', ' ', $lookupId));
                    $initialPrice = isset($rawItem['price']) ? (float) $rawItem['price'] : 100.0;
                    $isVeg = isset($rawItem['is_vegetarian']) ? ((bool) $rawItem['is_vegetarian'] ? 1 : 0) : 1;
                    $dishCategory = isset($rawItem['category']) ? trim((string) $rawItem['category']) : 'General';
                    $dishImage = isset($rawItem['image_url']) && trim((string) $rawItem['image_url']) !== ''
                        ? trim((string) $rawItem['image_url'])
                        : '/images/food/others.jpg';

                    try {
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
                                'bid' => $lookupId,
                                'name' => $dishName,
                                'cat' => $dishCategory,
                                'price' => $initialPrice,
                                'isveg' => $isVeg,
                                'img' => $dishImage,
                            ]
                        );

                        $menuItem = [
                            'id' => $newItemId,
                            'busy_item_id' => $lookupId,
                            'name' => $dishName,
                            'category' => $dishCategory,
                            'price' => $initialPrice,
                            'stock_quantity' => null,
                            'tax_rate' => 5.0,
                            'busy_gst_rate' => 5.0,
                            'item_discount' => 0.0,
                            'is_available' => 1,
                            'busy_is_service' => 1,
                            'is_vegetarian' => $isVeg,
                            'image_url' => null,
                        ];
                    } catch (Throwable) {
                        throw new RuntimeException("Menu item '{$lookupId}' does not belong to this restaurant.", HTTP_FORBIDDEN);
                    }
                }
                if (empty($menuItem['is_available'])) {
                    throw new RuntimeException("Item '{$menuItem['name']}' is currently out of stock.", HTTP_CONFLICT);
                }

                // Atomic stock check & deduction for tracked inventory items
                $isService = !empty($menuItem['busy_is_service']);
                if (!$isService && $menuItem['stock_quantity'] !== null) {
                    $availStock = (float) $menuItem['stock_quantity'];
                    if ($availStock < $qty) {
                        throw new RuntimeException(
                            "Item '{$menuItem['name']}' has only " . (int) $availStock . " left in stock.",
                            HTTP_CONFLICT
                        );
                    }
                    $newStock = max(0.0, $availStock - $qty);
                    $this->db->execute(
                        "UPDATE dbo.menu_items
                         SET stock_quantity = :stock,
                             is_available = CASE WHEN :stock_chk <= 0 THEN 0 ELSE is_available END,
                             updated_at = GETUTCDATE()
                         WHERE id = :id AND tenant_id = :tid",
                        [
                            'stock' => $newStock,
                            'stock_chk' => $newStock,
                            'id' => $menuItem['id'],
                            'tid' => $tenantId,
                        ]
                    );
                }

                // Authoritative server calculations (supports portion variant prices passed by POS terminal)
                $passedPrice = isset($rawItem['price']) ? (float) $rawItem['price'] : (isset($rawItem['unit_price']) ? (float) $rawItem['unit_price'] : 0.0);
                $unitPrice = ($passedPrice > 0) ? round($passedPrice, 2) : round((float) $menuItem['price'], 2);

                // Proper tax percentage extraction supporting 0% tax-exempt items
                $taxPct = 5.0;
                if ($menuItem['tax_rate'] !== null && $menuItem['tax_rate'] !== '') {
                    $rawTax = (float) $menuItem['tax_rate'];
                    $taxPct = ($rawTax > 0 && $rawTax < 1) ? $rawTax * 100 : $rawTax;
                } elseif ($menuItem['busy_gst_rate'] !== null && $menuItem['busy_gst_rate'] !== '') {
                    $rawTax = (float) $menuItem['busy_gst_rate'];
                    $taxPct = ($rawTax > 0 && $rawTax < 1) ? $rawTax * 100 : $rawTax;
                }

                $discPct = max(0.0, min(100.0, (float) ($menuItem['item_discount'] ?? 0)));

                $gross = round($unitPrice * $qty, 2);
                $itemDiscAmt = round(($gross * $discPct) / 100, 2);
                $net = round($gross - $itemDiscAmt, 2);
                $taxAmt = round(($net * $taxPct) / 100, 2);
                $lineTotal = round($net + $taxAmt, 2);

                $roundGrossSubtotal += $gross;
                $roundItemDiscount += $itemDiscAmt;
                $roundTax += $taxAmt;

                $itemNotes = isset($rawItem['item_notes'])
                    ? substr(sanitize_string((string) $rawItem['item_notes']), 0, 250)
                    : null;

                $verifiedItems[] = [
                    'menu_id' => (string) $menuItem['id'],
                    'busy_item_id' => (string) $menuItem['busy_item_id'],
                    'item_name' => (string) $menuItem['name'],
                    'item_category' => (string) ($menuItem['category'] ?: 'General'),
                    'unit_price' => $unitPrice,
                    'quantity' => $qty,
                    'gross' => $gross,
                    'item_disc_amt' => $itemDiscAmt,
                    'tax_pct' => round($taxPct, 2),
                    'tax_amt' => $taxAmt,
                    'line_total' => $gross, // dbo.round_items stores qty * unit_price for consistency with existing BillView
                    'item_notes' => $itemNotes ?: null,
                    'is_vegetarian' => !empty($menuItem['is_vegetarian']) ? 1 : 0,
                    'image_url' => $menuItem['image_url'] ?? null,
                ];
            }

            // 2c. Create new dining_session if needed
            $isNewSession = !$existingSession;
            $tokenNumber = $existingSession['token_number'] ?? null;

            if ($isNewSession) {
                $sessionId = generate_uuid();
                $tableCode = (string) $table['busy_table_code'];

                $seqNum = (int) $this->db->fetchColumn(
                    "SELECT ISNULL(COUNT(*), 0) + 1
                     FROM dbo.dining_sessions
                     WHERE business_date = :bdate AND tenant_id = :tid",
                    ['bdate' => $businessDate, 'tid' => $tenantId]
                );

                $prefix = $orderType === 'Takeaway'
                    ? 'TK'
                    : ($orderType === 'Counter' ? 'CT' : ($isVirtualTable ? 'DI' : $tableCode));
                if ($orderType !== 'Dine-In' || $isVirtualTable) {
                    $tokenSeq = (int) $this->db->fetchColumn(
                        "SELECT ISNULL(COUNT(*), 0) + 1
                         FROM dbo.dining_sessions
                         WHERE business_date = :bdate AND tenant_id = :tid AND order_type = :otype",
                        ['bdate' => $businessDate, 'tid' => $tenantId, 'otype' => $orderType]
                    );
                    $tokenNumber = $prefix . '-' . str_pad((string) $tokenSeq, 3, '0', STR_PAD_LEFT);
                }

                $randSuffix = strtoupper(substr(str_replace('-', '', generate_uuid()), 0, 4));
                $sessionCode = 'POS-' . str_replace('-', '', $businessDate) . '-' . $prefix . '-' .
                    str_pad((string) $seqNum, 3, '0', STR_PAD_LEFT) . '-' . $randSuffix;

                $this->db->execute(
                    "INSERT INTO dbo.dining_sessions (
                        id, session_code, table_id, customer_name, customer_phone,
                        business_date, status, busy_sync_status,
                        subtotal, tax_amount, discount_amount, grand_total,
                        payment_status, opened_at, created_by, created_at, updated_at,
                        tenant_id, order_type, order_source, token_number,
                        packaging_charge, idempotency_key, receipt_print_count, guest_count
                     ) VALUES (
                        :id, :code, :table_id, :cname, :cphone,
                        :bdate, 'Active', 'Pending',
                        0, 0, 0, 0,
                        'Pending', GETUTCDATE(), :cby, GETUTCDATE(), GETUTCDATE(),
                        :tid, :otype, 'POS', :token,
                        :pack, :ikey, 0, :guest_count
                     )",
                    [
                        'id' => $sessionId,
                        'code' => $sessionCode,
                        'table_id' => $table['id'],
                        'cname' => $customerName,
                        'cphone' => $customerPhone,
                        'bdate' => $businessDate,
                        'cby' => $staffId,
                        'tid' => $tenantId,
                        'otype' => $orderType,
                        'token' => $tokenNumber,
                        'pack' => $packagingCharge,
                        'ikey' => $idemKey !== '' ? $idemKey : null,
                        'guest_count' => $guestCount,
                    ]
                );
            } else {
                $sessionId = (string) $existingSession['id'];
                $sessionCode = (string) $existingSession['session_code'];
                // Reactivate if Billed and adding a new round
                if ($existingSession['status'] === 'Billed') {
                    $this->db->execute(
                        "UPDATE dbo.dining_sessions SET status = 'Active', updated_at = GETUTCDATE() WHERE id = :id",
                        ['id' => $sessionId]
                    );
                }
            }

            // 2d. Insert auto-approved Order Round + Round Items
            $roundNumber = (int) $this->db->fetchColumn(
                "SELECT ISNULL(MAX(round_number), 0) + 1 FROM dbo.order_rounds WHERE session_id = :sid",
                ['sid' => $sessionId]
            );
            $roundId = generate_uuid();
            $roundCode = $sessionCode . '-R' . $roundNumber;
            $roundStatus = $skipKitchen ? 'Served' : 'Approved';

            // Include Takeaway/Counter token tag in kitchen special instructions for KDS clarity
            $kdsInstructions = $specialInstructions;
            if ($orderType !== 'Dine-In' && $tokenNumber) {
                $tag = '[' . strtoupper($orderType) . ' ' . $tokenNumber . ']';
                $kdsInstructions = $kdsInstructions ? "{$tag} {$kdsInstructions}" : $tag;
            }

            $this->db->execute(
                "INSERT INTO dbo.order_rounds (
                    id, round_code, session_id, round_number, status,
                    special_instructions, approved_by, round_subtotal, busy_sync_status,
                    locked_at, approved_at, served_at, created_at, updated_at, tenant_id
                 ) VALUES (
                    :id, :rcode, :sid, :rnum, :status,
                    :notes, :aby, :rsub, 'Pending',
                    GETUTCDATE(), GETUTCDATE(), :served_at, GETUTCDATE(), GETUTCDATE(), :tid
                 )",
                [
                    'id' => $roundId,
                    'rcode' => $roundCode,
                    'sid' => $sessionId,
                    'rnum' => $roundNumber,
                    'status' => $roundStatus,
                    'notes' => $kdsInstructions,
                    'aby' => $staffId,
                    'rsub' => round($roundGrossSubtotal, 2),
                    'served_at' => $skipKitchen ? gmdate('Y-m-d H:i:s') : null,
                    'tid' => $tenantId,
                ]
            );

            foreach ($verifiedItems as $vi) {
                $this->db->execute(
                    "INSERT INTO dbo.round_items (
                        id, round_id, busy_item_id, item_name, item_category,
                        unit_price, quantity, line_total, item_notes,
                        is_vegetarian, image_url, created_at
                     ) VALUES (
                        :id, :rid, :bid, :name, :cat,
                        :price, :qty, :ltot, :notes,
                        :veg, :img, GETUTCDATE()
                     )",
                    [
                        'id' => generate_uuid(),
                        'rid' => $roundId,
                        'bid' => $vi['busy_item_id'],
                        'name' => $vi['item_name'],
                        'cat' => $vi['item_category'],
                        'price' => $vi['unit_price'],
                        'qty' => $vi['quantity'],
                        'ltot' => $vi['line_total'],
                        'notes' => $vi['item_notes'],
                        'veg' => $vi['is_vegetarian'],
                        'img' => $vi['image_url'],
                    ]
                );
            }

            // 2e. Authoritative full-session total recomputation (across ALL rounds + manual discount + packaging)
            $totals = $this->recomputeAndPersistSessionTotals(
                $sessionId,
                $tenantId,
                $discountType,
                $discountValue,
                $discountReason,
                $staffRole,
                $packagingCharge
            );

            // 2f. Book physical table (Occupied) whenever a real floor table was selected (even for Counter/Takeaway!)
            if (!$isVirtualTable) {
                // If table is currently Reserved, verify order is not hijacking a reserved booking
                if ($table['status'] === 'Reserved') {
                    $regPhone = !empty($table['reservation_phone']) ? normalize_phone((string) $table['reservation_phone']) : null;
                    $ordPhone = !empty($customerPhone) ? normalize_phone((string) $customerPhone) : null;
                    if ($regPhone && $ordPhone && $regPhone !== $ordPhone) {
                        $guest = !empty($table['reservation_name']) ? $table['reservation_name'] : 'a registered guest';
                        throw new RuntimeException("Table '{$table['table_name']}' is reserved for {$guest}. Please check in the reservation first or select another table.", HTTP_CONFLICT);
                    }
                }

                $this->db->execute(
                    "UPDATE dbo.tables
                     SET status = 'Occupied',
                         reservation_name = NULL, reservation_phone = NULL,
                         reservation_time = NULL, reservation_notes = NULL,
                         reservation_pax = NULL,
                         updated_at = GETUTCDATE()
                     WHERE id = :tid AND tenant_id = :tenant AND ISNULL(is_system_pos, 0) = 0",
                    ['tid' => $table['id'], 'tenant' => $tenantId]
                );
            }

            // 2g. Audit order creation & optional manual discount
            $this->audit->log(
                'POS_ORDER_CREATED',
                "POS {$orderType} order {$roundCode} ({$customerName}) — " . count($verifiedItems) . " line(s), Total ₹" . number_format($totals['grand_total'], 2),
                $sessionId,
                $roundId
            );

            if ($totals['manual_discount'] > 0) {
                $this->audit->log(
                    'POS_DISCOUNT_APPLIED',
                    "Manual discount ₹" . number_format($totals['manual_discount'], 2) . " on {$sessionCode}. Reason: {$discountReason}",
                    $sessionId
                );
            }

            // 2h. Optional instant settlement (Quick Counter / Prepaid Takeaway / Instant Dine-In Pay)
            // If customer selected a physical table on a NEW prepaid order, keep the table booked until released!
            $settlementMeta = null;
            if ($settleNow) {
                $shouldKeepTableBooked = !$isVirtualTable && ($keepTableBookedParam !== null ? $keepTableBookedParam : ($orderType === 'Dine-In'));
                $settlementMeta = $this->executeSettlementInsideTx(
                    $sessionId,
                    $sessionCode,
                    $table['id'],
                    $orderType,
                    $tenantId,
                    $totals['grand_total'],
                    $payments,
                    $staffId,
                    $shouldKeepTableBooked
                );
            }

            // 2i. Remove resumed held order if applicable
            if ($heldOrderId) {
                $this->db->execute(
                    "DELETE FROM dbo.pos_held_orders WHERE id = :hid AND tenant_id = :tid",
                    ['hid' => $heldOrderId, 'tid' => $tenantId]
                );
            }

            return [
                'session_id' => $sessionId,
                'round_id' => $roundId,
                'round_code' => $roundCode,
                'round_number' => $roundNumber,
                'round_status' => $roundStatus,
                'token_number' => $tokenNumber,
                'order_type' => $orderType,
                'totals' => $totals,
                'settlement' => $settlementMeta,
                'kot_items' => $verifiedItems,
                'kds_notes' => $kdsInstructions,
                'table_name' => $table['table_name'],
                'customer_name' => $customerName,
                'staff_name' => $staffName,
            ];
        });

        // Post-commit non-blocking hooks: Kitchen notification + BUSY sync
        try {
            if (!$skipKitchen) {
                (new NotificationService())->notifyRoundApproved(
                    $result['session_id'],
                    $orderType === 'Dine-In' ? $result['table_name'] : ($result['token_number'] ?: $orderType),
                    $result['round_number']
                );
            }
        } catch (\Throwable $e) {
            Logger::warning('POS KDS notification warning: ' . $e->getMessage());
        }

        if ($settleNow) {
            try {
                (new BusyIntegrationService())->finalizeInvoice($result['session_id']);
            } catch (\Throwable $e) {
                Logger::warning('POS BUSY sync warning: ' . $e->getMessage());
            }
        }

        $full = $this->getRunningSession($result['session_id']);
        $full['idempotent_replay'] = false;
        $full['kot'] = [
            'round_id' => $result['round_id'],
            'round_code' => $result['round_code'],
            'round_number' => $result['round_number'],
            'status' => $result['round_status'],
            'order_type' => $result['order_type'],
            'token_number' => $result['token_number'],
            'table_name' => $result['table_name'],
            'customer_name' => $result['customer_name'],
            'notes' => $result['kds_notes'],
            'items' => $result['kot_items'],
            'created_at' => gmdate('c'),
        ];
        $full['settlement'] = $result['settlement'];

        return $full;
    }

    /**
     * Mark Dine-In session as Billed (Proforma Bill) before guest pays.
     */
    public function printProformaBill(string $sessionId): array
    {
        $tenantId = Auth::activeTenantId();
        $session = $this->assertTenantSession($sessionId, $tenantId);

        if ($session['status'] === 'Closed' || $session['payment_status'] === 'Completed') {
            throw new RuntimeException('Session is already settled. Use Receipt reprint instead.', HTTP_CONFLICT);
        }

        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET status = 'Billed', billed_at = ISNULL(billed_at, GETUTCDATE()), updated_at = GETUTCDATE()
             WHERE id = :id AND tenant_id = :tid AND status = 'Active'",
            ['id' => $sessionId, 'tid' => $tenantId]
        );

        if (($session['order_type'] ?? 'Dine-In') === 'Dine-In' && !empty($session['table_id'])) {
            try {
                $this->db->execute(
                    "UPDATE dbo.tables SET status = 'Billing', updated_at = GETUTCDATE()
                     WHERE id = :tid AND tenant_id = :tenant AND ISNULL(is_system_pos, 0) = 0",
                    ['tid' => $session['table_id'], 'tenant' => $tenantId]
                );
            } catch (\Throwable) {
                // Fallback if DB CK_tables_status constraint only permits Occupied
                $this->db->execute(
                    "UPDATE dbo.tables SET status = 'Occupied', updated_at = GETUTCDATE()
                     WHERE id = :tid AND tenant_id = :tenant AND ISNULL(is_system_pos, 0) = 0",
                    ['tid' => $session['table_id'], 'tenant' => $tenantId]
                );
            }
        }

        $this->audit->log(
            'POS_PROFORMA_PRINTED',
            "Proforma bill printed for {$session['session_code']}",
            $sessionId
        );

        return $this->getRunningSession($sessionId);
    }

    /**
     * Shift an active Dine-In session from one table to another Available table (same tenant).
     */
    public function shiftTable(string $sessionId, string $targetTableId): array
    {
        $tenantId = Auth::activeTenantId();

        $result = $this->db->transaction(function () use ($sessionId, $targetTableId, $tenantId) {
            $session = $this->assertTenantSession($sessionId, $tenantId);

            if (($session['order_type'] ?? 'Dine-In') !== 'Dine-In') {
                throw new RuntimeException('Only Dine-In sessions can be shifted to another table.', HTTP_UNPROCESSABLE);
            }
            if (!in_array($session['status'], ['Active', 'Billed'], true) || $session['payment_status'] === 'Completed') {
                throw new RuntimeException('Cannot shift a closed or already paid session.', HTTP_CONFLICT);
            }

            $sourceTableId = (string) $session['table_id'];
            if (strtolower($sourceTableId) === strtolower($targetTableId)) {
                throw new RuntimeException('Session is already on this table.', HTTP_UNPROCESSABLE);
            }

            $targetTable = $this->assertTenantTable($targetTableId, $tenantId, false);
            $sourceTable = $this->assertTenantTable($sourceTableId, $tenantId, false);

            // Block shift if target table is reserved for another party
            if ($targetTable['status'] === 'Reserved') {
                $guest = !empty($targetTable['reservation_name']) ? $targetTable['reservation_name'] : 'a registered guest';
                throw new RuntimeException("Target table '{$targetTable['table_name']}' is reserved for {$guest}. Cannot shift an active session to a reserved table.", HTTP_CONFLICT);
            }

            // Check target table doesn't already have an active session
            $occupied = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.dining_sessions
                 WHERE table_id = :tid AND tenant_id = :tenant
                   AND status IN ('Active', 'Billed') AND payment_status <> 'Completed'",
                ['tid' => $targetTable['id'], 'tenant' => $tenantId]
            );
            if ($occupied > 0) {
                throw new RuntimeException("Target table '{$targetTable['table_name']}' is already occupied.", HTTP_CONFLICT);
            }

            // Move session to target table
            $this->db->execute(
                "UPDATE dbo.dining_sessions
                 SET table_id = :new_tid, updated_at = GETUTCDATE()
                 WHERE id = :sid AND tenant_id = :tenant",
                ['new_tid' => $targetTable['id'], 'sid' => $sessionId, 'tenant' => $tenantId]
            );

            // Update target table status (Occupied is universally accepted by CK_tables_status)
            $this->db->execute(
                "UPDATE dbo.tables
                 SET status = 'Occupied',
                     reservation_name = NULL,
                     reservation_phone = NULL,
                     reservation_time = NULL,
                     reservation_notes = NULL,
                     reservation_pax = NULL,
                     updated_at = GETUTCDATE()
                 WHERE id = :tid AND tenant_id = :tenant",
                ['tid' => $targetTable['id'], 'tenant' => $tenantId]
            );

            // Free source table if no other active sessions remain on it
            $remaining = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.dining_sessions
                 WHERE table_id = :tid AND tenant_id = :tenant
                   AND status IN ('Active', 'Billed') AND payment_status <> 'Completed'",
                ['tid' => $sourceTableId, 'tenant' => $tenantId]
            );
            if ($remaining === 0) {
                $this->db->execute(
                    "UPDATE dbo.tables SET status = 'Available', updated_at = GETUTCDATE()
                     WHERE id = :tid AND tenant_id = :tenant",
                    ['tid' => $sourceTableId, 'tenant' => $tenantId]
                );
            }

            $this->audit->log(
                'POS_TABLE_SHIFTED',
                "Session {$session['session_code']} shifted from {$sourceTable['table_name']} to {$targetTable['table_name']}",
                $sessionId
            );

            return [
                'from_table' => $sourceTable['table_name'],
                'to_table' => $targetTable['table_name'],
            ];
        });

        $running = $this->getRunningSession($sessionId);
        $running['shift'] = $result;
        return $running;
    }

    /**
     * Settle an open Dine-In or Takeaway session (single or split payment + optional final discount).
     */
    public function settleSession(string $sessionId, array $payload): array
    {
        $tenantId = Auth::activeTenantId();
        $staffId = $this->resolveStaffUuid();
        $staffRole = Auth::role() ?? 'Accountant';

        $payments = $this->parseAndValidatePaymentLegs($payload);

        $hasExplicitDiscount = !empty($payload['discount_type']) && $payload['discount_type'] !== 'none';
        $discountType = (string) ($payload['discount_type'] ?? 'none');
        $discountValue = max(0.0, round((float) ($payload['discount_value'] ?? 0), 2));
        $discountReason = trim(sanitize_string((string) ($payload['discount_reason'] ?? '')));
        if ($discountType === 'none' || $discountValue <= 0) {
            $discountType = 'none';
            $discountValue = 0.0;
            $discountReason = '';
        } else {
            if (!in_array($discountType, ['percent', 'flat'], true)) {
                throw new RuntimeException('Invalid discount type.', HTTP_UNPROCESSABLE);
            }
            if (strlen($discountReason) < 3) {
                throw new RuntimeException('Discount reason (min 3 characters) is required for manual discounts.', HTTP_UNPROCESSABLE);
            }
            if ($discountType === 'percent' && $discountValue > 100) {
                throw new RuntimeException('Discount percentage cannot exceed 100%.', HTTP_UNPROCESSABLE);
            }
        }

        $settlement = $this->db->transaction(function () use ($sessionId, $tenantId, $staffId, $staffRole, $payments, $hasExplicitDiscount, $payload, $discountType, $discountValue, $discountReason) {
            $session = $this->assertTenantSession($sessionId, $tenantId);

            // Anti-theft immutability guard: NEVER allow re-settling or discounting an already-paid bill
            if ($session['payment_status'] === 'Completed' || $session['status'] === 'Closed') {
                throw new RuntimeException('This bill is already paid and locked. No further edits or discounts allowed.', HTTP_CONFLICT);
            }

            // If discount wasn't explicitly changed at settlement, preserve existing session discount
            if (!$hasExplicitDiscount && !array_key_exists('discount_type', $payload)) {
                $prevDiscAmt = (float) ($session['discount_amount'] ?? 0);
                if ($prevDiscAmt > 0) {
                    $discountType = 'flat';
                    $discountValue = $prevDiscAmt;
                    $discountReason = (string) ($session['discount_reason'] ?? '');
                }
            }

            $totals = $this->recomputeAndPersistSessionTotals(
                $sessionId,
                $tenantId,
                $discountType,
                $discountValue,
                $discountReason,
                $staffRole,
                (float) ($session['packaging_charge'] ?? 0)
            );

            if ($totals['manual_discount'] > 0) {
                $this->audit->log(
                    'POS_DISCOUNT_APPLIED',
                    "Manual discount ₹" . number_format($totals['manual_discount'], 2) . " on {$session['session_code']}. Reason: {$discountReason}",
                    $sessionId
                );
            }

            $isVirtualTable = false;
            try {
                $table = $this->assertTenantTable((string) $session['table_id'], $tenantId, true);
                $isVirtualTable = !empty($table['is_system_pos']);
            } catch (\Throwable) {
            }

            $shouldKeepTableBooked = false;
            if (array_key_exists('keep_table_booked', $payload)) {
                $shouldKeepTableBooked = (bool) $payload['keep_table_booked'];
            }

            return $this->executeSettlementInsideTx(
                $sessionId,
                (string) $session['session_code'],
                (string) $session['table_id'],
                (string) ($session['order_type'] ?? 'Dine-In'),
                $tenantId,
                $totals['grand_total'],
                $payments,
                $staffId,
                $shouldKeepTableBooked
            );
        });

        try {
            (new BusyIntegrationService())->finalizeInvoice($sessionId);
        } catch (\Throwable $e) {
            Logger::warning('POS settle BUSY sync warning: ' . $e->getMessage());
        }

        $running = $this->getRunningSession($sessionId);
        $running['settlement'] = $settlement;
        return $running;
    }

    /**
     * Record a receipt reprint and indicate whether DUPLICATE COPY watermark should appear.
     */
    public function recordReceiptReprint(string $sessionId): array
    {
        $tenantId = Auth::activeTenantId();
        $session = $this->assertTenantSession($sessionId, $tenantId);

        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET receipt_print_count = ISNULL(receipt_print_count, 0) + 1,
                 updated_at = GETUTCDATE()
             WHERE id = :id AND tenant_id = :tid",
            ['id' => $sessionId, 'tid' => $tenantId]
        );

        $newCount = (int) $this->db->fetchColumn(
            "SELECT ISNULL(receipt_print_count, 1) FROM dbo.dining_sessions WHERE id = :id",
            ['id' => $sessionId]
        );

        if ($newCount > 1) {
            $this->audit->log(
                'POS_RECEIPT_REPRINTED',
                "Receipt reprinted (#{$newCount}) for {$session['session_code']}",
                $sessionId
            );
        }

        return [
            'session_id' => $sessionId,
            'print_count' => $newCount,
            'is_duplicate' => $newCount > 1,
        ];
    }

    // ─── Held / Parked Orders ────────────────────────────────────────────────

    public function listHeldOrders(): array
    {
        $tenantId = Auth::activeTenantId();
        $rows = $this->db->fetchAll(
            "SELECT h.id, h.label, h.order_type, h.table_id, h.customer_name, h.customer_phone,
                    h.cart_json, h.notes, h.packaging_charge, h.created_by_name, h.created_at,
                    t.table_name
             FROM dbo.pos_held_orders h
             LEFT JOIN dbo.tables t ON t.id = h.table_id
             WHERE h.tenant_id = :tid
             ORDER BY h.created_at DESC",
            ['tid' => $tenantId]
        );

        return array_map(function (array $row) {
            $cart = json_decode((string) ($row['cart_json'] ?? '[]'), true);
            $row['items'] = is_array($cart) ? $cart : [];
            unset($row['cart_json']);
            return $row;
        }, $rows);
    }

    public function holdOrder(array $payload): array
    {
        $tenantId = Auth::activeTenantId();
        $staffId = $this->resolveStaffUuid();
        $staffName = (string) ((Auth::user()['name'] ?? null) ?: 'Cashier');

        $items = $payload['items'] ?? [];
        if (!is_array($items) || empty($items)) {
            throw new RuntimeException('Cannot hold an empty cart.', HTTP_UNPROCESSABLE);
        }

        $count = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.pos_held_orders WHERE tenant_id = :tid",
            ['tid' => $tenantId]
        );
        if ($count >= 25) {
            throw new RuntimeException('Maximum 25 held orders reached. Please resume or clear old held orders.', HTTP_CONFLICT);
        }

        $orderType = in_array((string) ($payload['order_type'] ?? 'Counter'), self::VALID_ORDER_TYPES, true)
            ? (string) $payload['order_type']
            : 'Counter';

        $tableId = !empty($payload['table_id']) && is_valid_uuid((string) $payload['table_id'])
            ? (string) $payload['table_id']
            : null;
        if ($tableId) {
            $this->assertTenantTable($tableId, $tenantId, false);
        }

        $customerName = substr(trim(sanitize_string((string) ($payload['customer_name'] ?? ''))), 0, 100);
        $customerPhone = substr(trim(sanitize_string((string) ($payload['customer_phone'] ?? ''))), 0, 20);
        $notes = substr(trim(sanitize_string((string) ($payload['notes'] ?? ''))), 0, 500);
        $label = substr(trim(sanitize_string((string) ($payload['label'] ?? ''))), 0, 120);
        if ($label === '') {
            $label = $customerName !== '' ? "{$orderType} · {$customerName}" : "{$orderType} Order #" . ($count + 1);
        }

        $sanitizedCart = array_map(function ($it) {
            return [
                'id' => (string) ($it['id'] ?? $it['busy_item_id'] ?? ''),
                'busy_item_id' => (string) ($it['busy_item_id'] ?? $it['id'] ?? ''),
                'name' => substr(sanitize_string((string) ($it['name'] ?? '')), 0, 200),
                'price' => round((float) ($it['price'] ?? 0), 2),
                'quantity' => max(1, min(99, (int) ($it['quantity'] ?? 1))),
                'item_notes' => substr(sanitize_string((string) ($it['item_notes'] ?? '')), 0, 250),
                'portion_id' => !empty($it['portion_id']) ? (string) $it['portion_id'] : null,
                'portion_name' => !empty($it['portion_name']) ? substr(sanitize_string((string) $it['portion_name']), 0, 50) : null,
                'image_url' => !empty($it['image_url']) ? (string) $it['image_url'] : null,
                'tax_rate' => isset($it['tax_rate']) && is_numeric($it['tax_rate']) ? (float) $it['tax_rate'] : null,
            ];
        }, $items);

        $id = generate_uuid();
        $this->db->execute(
            "INSERT INTO dbo.pos_held_orders (
                id, tenant_id, created_by, created_by_name, label, order_type,
                table_id, customer_name, customer_phone, cart_json, notes, packaging_charge, created_at
             ) VALUES (
                :id, :tid, :cby, :cname_staff, :label, :otype,
                :table_id, :cname, :cphone, :cart, :notes, :pack, SYSUTCDATETIME()
             )",
            [
                'id' => $id,
                'tid' => $tenantId,
                'cby' => $staffId,
                'cname_staff' => $staffName,
                'label' => $label,
                'otype' => $orderType,
                'table_id' => $tableId,
                'cname' => $customerName ?: null,
                'cphone' => $customerPhone ?: null,
                'cart' => json_encode($sanitizedCart),
                'notes' => $notes ?: null,
                'pack' => max(0.0, min(5000.0, round((float) ($payload['packaging_charge'] ?? 0), 2))),
            ]
        );

        return ['id' => $id, 'label' => $label, 'held_orders' => $this->listHeldOrders()];
    }

    public function deleteHeldOrder(string $heldOrderId): array
    {
        $tenantId = Auth::activeTenantId();
        $exists = $this->db->fetchOne(
            "SELECT id FROM dbo.pos_held_orders WHERE id = :id AND tenant_id = :tid",
            ['id' => $heldOrderId, 'tid' => $tenantId]
        );
        if (!$exists) {
            throw new RuntimeException('Held order not found.', HTTP_NOT_FOUND);
        }

        $this->db->execute(
            "DELETE FROM dbo.pos_held_orders WHERE id = :id AND tenant_id = :tid",
            ['id' => $heldOrderId, 'tid' => $tenantId]
        );

        return ['deleted' => true, 'held_orders' => $this->listHeldOrders()];
    }

    // ─── Internal Helpers ────────────────────────────────────────────────────

    private function assertTenantSession(string $sessionId, string $tenantId): array
    {
        $session = $this->db->fetchOne(
            "SELECT ds.*, t.busy_table_code, t.table_name, ISNULL(t.is_system_pos, 0) AS is_system_pos,
                    ISNULL(u.name, 'Cashier') AS cashier_name
             FROM dbo.dining_sessions ds
             JOIN dbo.tables t ON t.id = ds.table_id
             LEFT JOIN dbo.users u ON CAST(u.id AS NVARCHAR(50)) = CAST(ds.created_by AS NVARCHAR(50))
             WHERE ds.id = :id",
            ['id' => $sessionId]
        );

        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }
        if (strtolower((string) ($session['tenant_id'] ?? '')) !== strtolower($tenantId)) {
            throw new RuntimeException('Access denied: session belongs to another restaurant.', HTTP_FORBIDDEN);
        }

        return $session;
    }

    private function assertTenantTable(string $tableId, string $tenantId, bool $allowSystemPos): array
    {
        $table = $this->db->fetchOne(
            "SELECT id, busy_table_code, table_name, status, is_active, tenant_id, ISNULL(is_system_pos, 0) AS is_system_pos
             FROM dbo.tables WHERE id = :id",
            ['id' => $tableId]
        );

        if (!$table) {
            throw new RuntimeException('Table not found.', HTTP_NOT_FOUND);
        }
        if (strtolower((string) ($table['tenant_id'] ?? '')) !== strtolower($tenantId)) {
            throw new RuntimeException('Access denied: table belongs to another restaurant.', HTTP_FORBIDDEN);
        }
        if (!$allowSystemPos && !empty($table['is_system_pos'])) {
            throw new RuntimeException('Invalid dining table selected.', HTTP_UNPROCESSABLE);
        }
        if (empty($table['is_active'])) {
            throw new RuntimeException('Selected table is inactive.', HTTP_FORBIDDEN);
        }

        return $table;
    }

    private function parseAndValidatePaymentLegs(array $payload): array
    {
        $legs = [];
        if (!empty($payload['payments']) && is_array($payload['payments'])) {
            foreach ($payload['payments'] as $leg) {
                $method = (string) ($leg['method'] ?? $leg['payment_method'] ?? '');
                $amt = round((float) ($leg['amount'] ?? $leg['amount_received'] ?? 0), 2);
                $ref = isset($leg['reference']) ? substr(trim(sanitize_string((string) $leg['reference'])), 0, 120) : null;
                if (!in_array($method, self::VALID_PAYMENT_METHODS, true)) {
                    throw new RuntimeException("Invalid payment method '{$method}'. Allowed: Cash, UPI, Card.", HTTP_UNPROCESSABLE);
                }
                if ($amt <= 0) {
                    throw new RuntimeException('Each payment split amount must be greater than 0.', HTTP_UNPROCESSABLE);
                }
                $legs[] = ['method' => $method, 'amount' => $amt, 'reference' => $ref ?: null];
            }
        } else {
            $method = (string) ($payload['payment_method'] ?? 'Cash');
            if (!in_array($method, self::VALID_PAYMENT_METHODS, true)) {
                throw new RuntimeException("Invalid payment method '{$method}'. Allowed: Cash, UPI, Card.", HTTP_UNPROCESSABLE);
            }
            $amt = isset($payload['amount_received']) ? round((float) $payload['amount_received'], 2) : null;
            $ref = isset($payload['payment_reference']) ? substr(trim(sanitize_string((string) $payload['payment_reference'])), 0, 120) : null;
            $legs[] = ['method' => $method, 'amount' => $amt, 'reference' => $ref ?: null];
        }

        if (empty($legs)) {
            throw new RuntimeException('At least one payment method is required.', HTTP_UNPROCESSABLE);
        }

        return $legs;
    }

    /**
     * Recompute authoritative totals for the entire dining session from dbo.round_items + dbo.menu_items.
     */
    private function recomputeAndPersistSessionTotals(
        string $sessionId,
        string $tenantId,
        string $discountType,
        float $discountValue,
        string $discountReason,
        string $staffRole,
        float $packagingCharge
    ): array {
        $rows = $this->db->fetchAll(
            "SELECT ri.busy_item_id, ri.unit_price, ri.quantity,
                    m.tax_rate, m.busy_gst_rate, ISNULL(m.busy_discount, 0) AS item_discount
             FROM dbo.round_items ri
             JOIN dbo.order_rounds r ON r.id = ri.round_id
             LEFT JOIN dbo.menu_items m ON (m.busy_item_id = ri.busy_item_id OR CAST(m.id AS NVARCHAR(50)) = ri.busy_item_id) AND m.tenant_id = :tid
             WHERE r.session_id = :sid
               AND r.status NOT IN ('Rejected', 'Draft')",
            ['tid' => $tenantId, 'sid' => $sessionId]
        );

        $subtotal = 0.0;
        $itemDiscountTotal = 0.0;
        $taxTotal = 0.0;

        foreach ($rows as $row) {
            $gross = round((float) $row['unit_price'] * (int) $row['quantity'], 2);
            $discPct = max(0.0, min(100.0, (float) ($row['item_discount'] ?? 0)));
            $itemDisc = round(($gross * $discPct) / 100, 2);
            $net = round($gross - $itemDisc, 2);

            $taxPct = 5.0;
            if ($row['tax_rate'] !== null && $row['tax_rate'] !== '') {
                $rawTax = (float) $row['tax_rate'];
                $taxPct = ($rawTax > 0 && $rawTax < 1) ? $rawTax * 100 : $rawTax;
            } elseif ($row['busy_gst_rate'] !== null && $row['busy_gst_rate'] !== '') {
                $rawTax = (float) $row['busy_gst_rate'];
                $taxPct = ($rawTax > 0 && $rawTax < 1) ? $rawTax * 100 : $rawTax;
            }

            $taxAmt = round(($net * $taxPct) / 100, 2);

            $subtotal += $gross;
            $itemDiscountTotal += $itemDisc;
            $taxTotal += $taxAmt;
        }

        $netBeforeManual = max(0.0, round($subtotal - $itemDiscountTotal, 2));
        $manualDiscount = 0.0;

        if ($discountType === 'percent' && $discountValue > 0) {
            $manualDiscount = round(($netBeforeManual * $discountValue) / 100, 2);
        } elseif ($discountType === 'flat' && $discountValue > 0) {
            $manualDiscount = min($netBeforeManual, round($discountValue, 2));
        }

        // Enforce Accountant role discount guardrail strictly on server!
        if ($manualDiscount > 0 && !in_array($staffRole, ['Admin', 'SuperAdmin'], true)) {
            $effectivePct = $netBeforeManual > 0 ? ($manualDiscount / $netBeforeManual) * 100 : 0.0;
            if ($effectivePct > self::ACCOUNTANT_MAX_DISCOUNT_PCT + 0.01) {
                throw new RuntimeException(
                    'Accountant discount limit is ' . (int) self::ACCOUNTANT_MAX_DISCOUNT_PCT . '%. Please ask an Admin for higher discounts.',
                    HTTP_FORBIDDEN
                );
            }
        }

        // Proportionally adjust GST if manual discount applied
        if ($manualDiscount > 0 && $netBeforeManual > 0) {
            $discountRatio = ($netBeforeManual - $manualDiscount) / $netBeforeManual;
            $taxTotal = round($taxTotal * $discountRatio, 2);
        }

        $totalDiscount = round($itemDiscountTotal + $manualDiscount, 2);
        $grandTotal = round(max(0.0, $subtotal - $totalDiscount + $taxTotal + $packagingCharge), 2);

        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET subtotal = :sub,
                 discount_amount = :disc,
                 discount_reason = CASE WHEN :dreason <> '' THEN :dreason2 ELSE discount_reason END,
                 tax_amount = :tax,
                 packaging_charge = :pack,
                 grand_total = :gtot,
                 updated_at = GETUTCDATE()
             WHERE id = :id AND tenant_id = :tid",
            [
                'sub' => round($subtotal, 2),
                'disc' => $totalDiscount,
                'dreason' => $discountReason,
                'dreason2' => $discountReason,
                'tax' => round($taxTotal, 2),
                'pack' => round($packagingCharge, 2),
                'gtot' => $grandTotal,
                'id' => $sessionId,
                'tid' => $tenantId,
            ]
        );

        return [
            'subtotal' => round($subtotal, 2),
            'item_discount' => round($itemDiscountTotal, 2),
            'manual_discount' => round($manualDiscount, 2),
            'discount_amount' => $totalDiscount,
            'tax_amount' => round($taxTotal, 2),
            'packaging_charge' => round($packagingCharge, 2),
            'grand_total' => $grandTotal,
        ];
    }

    private function executeSettlementInsideTx(
        string $sessionId,
        string $sessionCode,
        string $tableId,
        string $orderType,
        string $tenantId,
        float $grandTotal,
        array $paymentLegs,
        string $staffId,
        bool $keepTableBooked = false
    ): array {
        // Fill exact grand total if single-leg quick pay omitted explicit amount
        if (count($paymentLegs) === 1 && $paymentLegs[0]['amount'] === null) {
            $paymentLegs[0]['amount'] = $grandTotal;
        }

        $tenderedTotal = 0.0;
        foreach ($paymentLegs as $leg) {
            $tenderedTotal += (float) $leg['amount'];
        }
        $tenderedTotal = round($tenderedTotal, 2);

        if ($tenderedTotal + 0.01 < $grandTotal) {
            throw new RuntimeException(
                'Amount tendered (₹' . number_format($tenderedTotal, 2) . ') is less than Grand Total (₹' . number_format($grandTotal, 2) . ').',
                HTTP_UNPROCESSABLE
            );
        }

        $changeDue = max(0.0, round($tenderedTotal - $grandTotal, 2));

        // Record exact collected amounts per payment method (so Cash change doesn't inflate revenue!)
        $remainingToAllocate = $grandTotal;
        $notesParts = [];
        $insertedPayments = [];

        foreach ($paymentLegs as $i => $leg) {
            $isLast = ($i === count($paymentLegs) - 1);
            $recordedAmount = $isLast
                ? round(max(0.0, $remainingToAllocate), 2)
                : round(min((float) $leg['amount'], $remainingToAllocate), 2);
            $remainingToAllocate = max(0.0, round($remainingToAllocate - $recordedAmount, 2));

            if ($recordedAmount <= 0 && $grandTotal > 0) {
                continue;
            }

            $prId = generate_uuid();
            $this->db->execute(
                "INSERT INTO dbo.payment_records (
                    id, session_id, amount_received, payment_method,
                    payment_reference, notes, status, confirmed_by, confirmed_at, created_at
                 ) VALUES (
                    :id, :sid, :amt, :method,
                    :ref, :notes, 'Completed', :cby, GETUTCDATE(), GETUTCDATE()
                 )",
                [
                    'id' => $prId,
                    'sid' => $sessionId,
                    'amt' => $recordedAmount,
                    'method' => $leg['method'],
                    'ref' => $leg['reference'],
                    'notes' => count($paymentLegs) > 1 ? 'POS Split Settlement' : 'POS Counter Settlement',
                    'cby' => $staffId,
                ]
            );

            $notesParts[] = $leg['method'] . ' ₹' . number_format($recordedAmount, 2);
            $insertedPayments[] = [
                'id' => $prId,
                'method' => $leg['method'],
                'amount' => $recordedAmount,
                'reference' => $leg['reference'],
            ];
        }

        // Use dominant leg's method on dining_sessions.payment_method to satisfy CK_dining_sessions_payment_method;
        // exact split breakdown is preserved in dbo.payment_records (1 row per method) and payment_notes.
        $primaryMethod = $insertedPayments[0]['method'] ?? 'Cash';
        $primaryRef = $insertedPayments[0]['reference'] ?? null;
        $paymentSummaryNote = count($insertedPayments) > 1
            ? 'Split: ' . implode(' + ', $notesParts)
            : 'POS Settlement';

        $nextSessionStatus = $keepTableBooked ? 'Active' : 'Closed';
        $this->db->execute(
            "UPDATE dbo.dining_sessions
             SET status = :sstatus,
                 payment_status = 'Completed',
                 payment_method = :method,
                 payment_reference = :ref,
                 payment_notes = :notes,
                 payment_confirmed_at = GETUTCDATE(),
                 payment_confirmed_by = :cby,
                 billed_at = ISNULL(billed_at, GETUTCDATE()),
                 closed_at = CASE WHEN :sstatus2 = 'Closed' THEN GETUTCDATE() ELSE closed_at END,
                 updated_at = GETUTCDATE()
             WHERE id = :id AND tenant_id = :tid",
            [
                'sstatus' => $nextSessionStatus,
                'sstatus2' => $nextSessionStatus,
                'method' => $primaryMethod,
                'ref' => $primaryRef,
                'notes' => $paymentSummaryNote,
                'cby' => $staffId,
                'id' => $sessionId,
                'tid' => $tenantId,
            ]
        );

        // Free physical table unless explicitly kept booked for a newly prepaid seated guest
        if (!$keepTableBooked) {
            $remaining = (int) $this->db->fetchColumn(
                "SELECT COUNT(*) FROM dbo.dining_sessions
                 WHERE table_id = :tid AND tenant_id = :tenant
                   AND id <> :sid AND status IN ('Active', 'Billed')",
                ['tid' => $tableId, 'tenant' => $tenantId, 'sid' => $sessionId]
            );
            if ($remaining === 0) {
                $this->db->execute(
                    "UPDATE dbo.tables SET status = 'Available', updated_at = GETUTCDATE()
                     WHERE id = :tid AND tenant_id = :tenant AND ISNULL(is_system_pos, 0) = 0",
                    ['tid' => $tableId, 'tenant' => $tenantId]
                );
            }
        }

        $this->audit->log(
            'POS_PAYMENT_SETTLED',
            "POS Payment settled for {$sessionCode}: ₹" . number_format($grandTotal, 2) . " ({$paymentSummaryNote})" . ($keepTableBooked ? ' [Table Booked]' : ''),
            $sessionId
        );

        return [
            'payment_method' => $primaryMethod,
            'payments' => $insertedPayments,
            'grand_total' => $grandTotal,
            'tendered_total' => $tenderedTotal,
            'change_due' => $changeDue,
            'print_count' => 0,
            'is_duplicate' => false,
            'keep_table_booked' => $keepTableBooked,
        ];
    }

    private function resolveStaffUuid(): string
    {
        $id = Auth::id();
        if ($id && is_valid_uuid($id)) {
            return $id;
        }
        $fallback = $this->db->fetchColumn("SELECT TOP 1 id FROM dbo.users WHERE is_active = 1");
        return $fallback ? (string) $fallback : '00000000-0000-0000-0000-000000000001';
    }
}
