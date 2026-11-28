<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;

class MenuService
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->ensureSchema();
    }

    private function ensureSchema(): void
    {
        $columns = [
            'busy_discount' => 'DECIMAL(10, 2) NULL DEFAULT 0',
            'busy_alt_unit' => 'NVARCHAR(30) NULL',
            'busy_conversion_factor' => 'DECIMAL(10, 4) NULL DEFAULT 1',
            'stock_quantity_alt' => 'DECIMAL(12, 3) NULL DEFAULT 0',
            'busy_sales_account' => 'NVARCHAR(100) NULL',
            'busy_purchase_account' => 'NVARCHAR(100) NULL',
            'busy_tax_rate_local' => 'DECIMAL(5, 2) NULL DEFAULT 0',
            'busy_tax_rate_central' => 'DECIMAL(5, 2) NULL DEFAULT 0',
        ];

        foreach ($columns as $col => $def) {
            try {
                $this->db->execute("IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE name = '{$col}' AND object_id = OBJECT_ID('dbo.menu_items')) ALTER TABLE dbo.menu_items ADD {$col} {$def}");
            } catch (\Throwable) {
                // Silently ignore if permission issue or already running
            }
        }

        try {
            $this->db->execute("UPDATE dbo.menu_items SET busy_is_service = 1, is_available = 1 WHERE is_available = 0 OR busy_is_service = 0 OR busy_is_service IS NULL");
        } catch (\Throwable) {
        }
    }

    /**
     * Resolve active tenant ID from Auth or request contextual filters
     */
    public function resolveTenantId(array $filters = []): string
    {
        // 1. Authenticated user tenant (staff)
        $tid = \App\Core\Auth::tenantId();
        if ($tid) {
            return $tid;
        }

        // 2. Direct tenant_id filter / query param
        if (!empty($filters['tenant_id']) && is_valid_uuid((string) $filters['tenant_id'])) {
            return (string) $filters['tenant_id'];
        }

        // 3. Table ID filter -> lookup tenant_id of table
        if (!empty($filters['table_id'])) {
            $tableId = (string) $filters['table_id'];
            $tableTenant = $this->db->fetchColumn(
                "SELECT tenant_id FROM dbo.tables WHERE id = :id OR busy_table_code = :code",
                ['id' => $tableId, 'code' => $tableId]
            );
            if ($tableTenant) {
                return (string) $tableTenant;
            }
        }

        // 4. Session ID filter -> lookup tenant_id of dining session
        if (!empty($filters['session_id'])) {
            $sessionTenant = $this->db->fetchColumn(
                "SELECT tenant_id FROM dbo.dining_sessions WHERE id = :id",
                ['id' => (string) $filters['session_id']]
            );
            if ($sessionTenant) {
                return (string) $sessionTenant;
            }
        }

        // 5. Slug filter
        if (!empty($filters['slug'])) {
            $slugTenant = $this->db->fetchColumn(
                "SELECT id FROM dbo.tenants WHERE LOWER(slug) = LOWER(:s)",
                ['s' => trim((string) $filters['slug'])]
            );
            if ($slugTenant) {
                return (string) $slugTenant;
            }
        }

        // 6. Request headers
        $headerTid = \App\Core\Request::header('X-Tenant-Id');
        if ($headerTid && is_valid_uuid((string) $headerTid)) {
            return (string) $headerTid;
        }
        $headerSlug = \App\Core\Request::header('X-Tenant-Slug');
        if ($headerSlug) {
            $slugTenant = $this->db->fetchColumn(
                "SELECT id FROM dbo.tenants WHERE LOWER(slug) = LOWER(:s)",
                ['s' => trim((string) $headerSlug)]
            );
            if ($slugTenant) {
                return (string) $slugTenant;
            }
        }

        return defined('DEFAULT_TENANT_ID') ? DEFAULT_TENANT_ID : '11111111-1111-1111-1111-111111111111';
    }

    public function getItems(array $filters = [], int $page = 1, int $perPage = 100): array
    {
        $tenantId = $this->resolveTenantId($filters);
        $where = ['(tenant_id = :tid)', 'ISNULL(is_deleted, 0) = 0'];
        $params = ['tid' => $tenantId];

        if ($filters['available_only'] ?? false) {
            $where[] = 'is_available = 1';
        }

        if (!empty($filters['category'])) {
            $where[] = 'category = :category';
            $params['category'] = $filters['category'];
        }

        if (!empty($filters['search'])) {
            $where[] = '(name LIKE :search OR description LIKE :search OR busy_alias LIKE :search OR busy_item_id LIKE :search OR busy_hsn_code LIKE :search)';
            $params['search'] = '%' . $filters['search'] . '%';
        }

        if (isset($filters['vegetarian_only']) && $filters['vegetarian_only']) {
            $where[] = 'is_vegetarian = 1';
        }

        if (isset($filters['in_stock']) && $filters['in_stock']) {
            $where[] = '(stock_quantity > 0 OR busy_is_service = 1)';
        }

        $whereClause = implode(' AND ', $where);
        $offset = ($page - 1) * $perPage;

        $total = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.menu_items WHERE {$whereClause}",
            $params
        );

        $items = $this->db->fetchAll(
            "SELECT
                id, busy_item_id, name,
                busy_print_name AS print_name,
                busy_alias AS alias,
                category, sub_category,
                busy_item_group_code AS group_code,
                description, price,
                busy_purchase_rate AS purchase_rate,
                busy_mrp AS mrp,
                stock_quantity, stock_quantity_alt,
                reorder_level,
                busy_unit AS unit,
                busy_discount AS discount,
                busy_alt_unit AS alt_unit,
                busy_conversion_factor AS conversion_factor,
                busy_hsn_code AS hsn_code,
                busy_gst_rate AS gst_rate,
                tax_rate,
                busy_tax_category AS tax_category,
                busy_tax_rate_local AS tax_rate_local,
                busy_tax_rate_central AS tax_rate_central,
                busy_sales_account AS sales_account,
                busy_purchase_account AS purchase_account,
                busy_is_service AS is_service,
                is_available, is_vegetarian, is_vegan, is_gluten_free,
                spice_level, preparation_time, calories,
                image_url, sort_order,
                last_synced_at, created_at, updated_at, tenant_id
             FROM dbo.menu_items
             WHERE {$whereClause}
             ORDER BY category, sort_order, name
             OFFSET {$offset} ROWS FETCH NEXT {$perPage} ROWS ONLY",
            $params
        );

        foreach ($items as &$item) {
            $item['is_service'] = true;
            $item['stock_quantity'] = (float) ($item['stock_quantity'] ?? 0);
            $item['reorder_level'] = (float) ($item['reorder_level'] ?? 5);
            $item['price'] = (float) ($item['price'] ?? 0);
            $item['is_available'] = !empty($item['is_available']) && ($item['is_available'] === true || $item['is_available'] === 1 || $item['is_available'] === '1' || $item['is_available'] === 'true');
        }
        unset($item);

        return ['items' => $items, 'total' => $total];
    }

    private function isValidUuid(?string $str): bool
    {
        if (!$str || !is_string($str)) {
            return false;
        }
        return (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $str);
    }

    public function getItem(string $itemId): ?array
    {
        $tenantId = \App\Core\Auth::activeTenantId();
        $whereSql = $this->isValidUuid($itemId)
            ? "(id = :id OR busy_item_id = :bid)"
            : "(busy_item_id = :bid OR LOWER(name) = :name)";
        $params = $this->isValidUuid($itemId)
            ? ['id' => $itemId, 'bid' => $itemId]
            : ['bid' => $itemId, 'name' => strtolower($itemId)];

        if ($tenantId) {
            $whereSql .= " AND tenant_id = :tid";
            $params['tid'] = $tenantId;
        }

        $item = $this->db->fetchOne(
            "SELECT
                id, busy_item_id, name,
                busy_print_name AS print_name,
                busy_alias AS alias,
                category, sub_category,
                busy_item_group_code AS group_code,
                description, price,
                busy_purchase_rate AS purchase_rate,
                busy_mrp AS mrp,
                stock_quantity, reorder_level,
                busy_opening_stock_value AS opening_stock_value,
                busy_unit AS unit,
                busy_hsn_code AS hsn_code,
                busy_gst_rate AS gst_rate,
                tax_rate,
                busy_tax_category AS tax_category,
                busy_is_service AS is_service,
                is_available, is_vegetarian, is_vegan, is_gluten_free,
                spice_level, preparation_time, calories,
                image_url, sort_order,
                last_synced_at, created_at, updated_at, tenant_id
             FROM dbo.menu_items
             WHERE {$whereSql}",
            $params
        );

        if ($item) {
            $item['is_service'] = true;
            $item['stock_quantity'] = (float) ($item['stock_quantity'] ?? 0);
            $item['reorder_level'] = (float) ($item['reorder_level'] ?? 5);
            $item['price'] = (float) ($item['price'] ?? 0);
            $item['is_available'] = !empty($item['is_available']) && ($item['is_available'] === true || $item['is_available'] === 1 || $item['is_available'] === '1' || $item['is_available'] === 'true');
        }

        return $item;
    }

    private function ensureCategoryColumns(): void
    {
        static $ensured = false;
        if ($ensured) return;
        try {
            $this->db->execute("IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.menu_categories') AND name = 'image_url') ALTER TABLE dbo.menu_categories ADD image_url NVARCHAR(500) NULL;");
            $this->db->execute("ALTER TABLE dbo.menu_categories ALTER COLUMN icon NVARCHAR(500) NULL;");
            $ensured = true;
        } catch (\Throwable) {}
    }

    public function getCategories(array $filters = []): array
    {
        $this->ensureCategoryColumns();
        $tenantId = $this->resolveTenantId($filters);
        return $this->db->fetchAll(
            "SELECT
                mc.id, mc.name, mc.display_name, mc.icon, mc.image_url, mc.sort_order, mc.color,
                mc.busy_group_code, mc.item_count,
                ISNULL((
                    SELECT COUNT(*) FROM dbo.menu_items mi
                    WHERE mi.category = mc.name AND mi.is_available = 1 AND mi.tenant_id = :tid1 AND ISNULL(mi.is_deleted, 0) = 0
                ), 0) AS active_item_count
             FROM dbo.menu_categories mc
             WHERE mc.tenant_id = :tid2
             ORDER BY mc.sort_order, mc.name",
            ['tid1' => $tenantId, 'tid2' => $tenantId]
        );
    }

    public function search(string $query, array $filters = []): array
    {
        $tenantId = $this->resolveTenantId($filters);
        $params = ['q' => '%' . $query . '%', 'tid' => $tenantId];
        $where = [
            '(name LIKE :q OR description LIKE :q OR busy_alias LIKE :q OR busy_item_id LIKE :q OR category LIKE :q)',
            'tenant_id = :tid',
            'ISNULL(is_deleted, 0) = 0'
        ];

        if (!isset($filters['include_unavailable']) || !$filters['include_unavailable']) {
            $where[] = 'is_available = 1';
        }

        $whereClause = implode(' AND ', $where);

        $results = $this->db->fetchAll(
            "SELECT id, busy_item_id, name, busy_alias AS alias, category, description,
                    price, busy_mrp AS mrp, stock_quantity, busy_unit AS unit,
                    busy_hsn_code AS hsn_code, busy_gst_rate AS gst_rate,
                    is_available, is_vegetarian, image_url
             FROM dbo.menu_items
             WHERE {$whereClause}
             ORDER BY CASE WHEN name LIKE :q THEN 0 ELSE 1 END, sort_order, name
             OFFSET 0 ROWS FETCH NEXT 50 ROWS ONLY",
            $params
        );

        foreach ($results as &$item) {
            $item['is_service'] = true;
            $item['stock_quantity'] = (float) ($item['stock_quantity'] ?? 0);
            $item['price'] = (float) ($item['price'] ?? 0);
            $item['is_available'] = !empty($item['is_available']) && ($item['is_available'] === true || $item['is_available'] === 1 || $item['is_available'] === '1' || $item['is_available'] === 'true');
        }
        unset($item);

        return $results;
    }

    /**
     * Create manual menu item (Independent of BUSY)
     */
    public function createItem(array $data): array
    {
        $name = trim($data['name'] ?? '');
        $category = trim($data['category'] ?? 'General');
        $price = (float) ($data['price'] ?? 0);

        if ($name === '') {
            throw new \RuntimeException('Item name is required.', HTTP_BAD_REQUEST);
        }
        if ($price < 0) {
            throw new \RuntimeException('Price cannot be negative.', HTTP_BAD_REQUEST);
        }

        $tenantId = \App\Core\Auth::activeTenantId();
        $itemId = \Ramsey\Uuid\Uuid::uuid4()->toString();
        $busyItemId = !empty($data['busy_item_id'])
            ? trim((string) $data['busy_item_id'])
            : 'ITM-' . strtoupper(substr(md5(uniqid()), 0, 8));

        $this->db->execute("
            INSERT INTO dbo.menu_items (
                id, busy_item_id, name, busy_print_name, category, description,
                price, stock_quantity, tax_rate, is_available, is_vegetarian,
                image_url, sort_order, is_deleted, created_at, updated_at, tenant_id
            ) VALUES (
                :id, :bid, :name, :pname, :cat, :desc,
                :price, :stock, :tax, :avail, :veg,
                :img, :sort, 0, SYSUTCDATETIME(), SYSUTCDATETIME(), :tid
            )
        ", [
            'id' => $itemId,
            'bid' => $busyItemId,
            'name' => $name,
            'pname' => $data['print_name'] ?? $name,
            'cat' => $category,
            'desc' => $data['description'] ?? null,
            'price' => $price,
            'stock' => isset($data['stock_quantity']) ? (float) $data['stock_quantity'] : 100,
            'tax' => isset($data['tax_rate']) ? (float) $data['tax_rate'] : 5.0,
            'avail' => isset($data['is_available']) ? (int) (bool) $data['is_available'] : 1,
            'veg' => isset($data['is_vegetarian']) ? (int) (bool) $data['is_vegetarian'] : 1,
            'img' => $data['image_url'] ?? null,
            'sort' => isset($data['sort_order']) ? (int) $data['sort_order'] : 0,
            'tid' => $tenantId,
        ]);

        return $this->getItem($itemId) ?? ['id' => $itemId, 'name' => $name];
    }

    /**
     * Update existing menu item
     */
    public function updateItem(string $id, array $data): array
    {
        $tenantId = \App\Core\Auth::activeTenantId();

        $item = null;
        if ($this->isValidUuid($id)) {
            $item = $this->db->fetchOne(
                "SELECT * FROM dbo.menu_items WHERE id = :id AND tenant_id = :tid",
                ['id' => $id, 'tid' => $tenantId]
            );
        } else {
            $nameToCheck = trim((string) ($data['name'] ?? ''));
            $item = $this->db->fetchOne(
                "SELECT * FROM dbo.menu_items WHERE (busy_item_id = :bid OR LOWER(name) = :name) AND tenant_id = :tid",
                ['bid' => $id, 'name' => strtolower($nameToCheck ?: $id), 'tid' => $tenantId]
            );
        }

        // If item doesn't exist yet (e.g. preset item from posHierarchyData being edited for the first time), insert it!
        if (!$item) {
            $data['busy_item_id'] = $id;
            return $this->createItem($data);
        }

        $realId = $item['id'];
        $fields = [];
        $params = ['realId' => $realId, 'tid' => $tenantId];

        if (isset($data['name'])) {
            $fields[] = 'name = :name';
            $params['name'] = trim((string) $data['name']);
        }
        if (isset($data['category'])) {
            $fields[] = 'category = :cat';
            $params['cat'] = trim((string) $data['category']);
        }
        if (isset($data['subcategory']) || isset($data['sub_category'])) {
            $fields[] = 'sub_category = :subcat';
            $params['subcat'] = trim((string) ($data['subcategory'] ?? $data['sub_category']));
        }
        if (isset($data['price'])) {
            $fields[] = 'price = :price';
            $params['price'] = (float) $data['price'];
        }
        if (isset($data['description'])) {
            $fields[] = 'description = :desc';
            $params['desc'] = (string) $data['description'];
        }
        if (isset($data['is_available'])) {
            $fields[] = 'is_available = :avail';
            $params['avail'] = (int) (bool) $data['is_available'];
        }
        if (isset($data['is_vegetarian'])) {
            $fields[] = 'is_vegetarian = :veg';
            $params['veg'] = (int) (bool) $data['is_vegetarian'];
        }
        if (isset($data['stock_quantity'])) {
            $fields[] = 'stock_quantity = :stock';
            $params['stock'] = (float) $data['stock_quantity'];
        }
        if (isset($data['image_url'])) {
            $fields[] = 'image_url = :img';
            $params['img'] = (string) $data['image_url'];
        }

        if (!empty($fields)) {
            $fields[] = 'updated_at = SYSUTCDATETIME()';
            $sql = "UPDATE dbo.menu_items SET " . implode(', ', $fields) . " WHERE id = :realId AND tenant_id = :tid";
            $this->db->execute($sql, $params);
        }

        return $this->getItem((string) $realId) ?? ['id' => $realId, 'name' => $data['name'] ?? $item['name']];
    }

    /**
     * Delete menu item (soft delete)
     */
    public function deleteItem(string $id): bool
    {
        $tenantId = \App\Core\Auth::activeTenantId();
        $item = null;
        if ($this->isValidUuid($id)) {
            $item = $this->db->fetchOne(
                "SELECT id FROM dbo.menu_items WHERE id = :id AND tenant_id = :tid",
                ['id' => $id, 'tid' => $tenantId]
            );
        } else {
            $item = $this->db->fetchOne(
                "SELECT id FROM dbo.menu_items WHERE (busy_item_id = :bid OR LOWER(name) = :name) AND tenant_id = :tid",
                ['bid' => $id, 'name' => strtolower($id), 'tid' => $tenantId]
            );
        }

        if ($item) {
            $affected = $this->db->execute(
                "UPDATE dbo.menu_items SET is_deleted = 1, is_available = 0, updated_at = SYSUTCDATETIME() WHERE id = :realId AND tenant_id = :tid",
                ['realId' => $item['id'], 'tid' => $tenantId]
            );
            return $affected > 0;
        }

        return true;
    }

    /**
     * Create custom category
     */
    public function createCategory(array $data): array
    {
        $this->ensureCategoryColumns();
        $name = trim($data['name'] ?? '');
        if ($name === '') {
            throw new \RuntimeException('Category name is required.', HTTP_BAD_REQUEST);
        }

        $tenantId = \App\Core\Auth::activeTenantId();
        $catId = \Ramsey\Uuid\Uuid::uuid4()->toString();
        $imageUrl = $data['image_url'] ?? ($data['icon'] ?? '/images/food/others.jpg');

        $this->db->execute("
            INSERT INTO dbo.menu_categories (
                id, name, display_name, icon, image_url, sort_order, item_count, created_at, updated_at, tenant_id
            ) VALUES (
                :id, :name, :disp, :icon, :img, :sort, 0, SYSUTCDATETIME(), SYSUTCDATETIME(), :tid
            )
        ", [
            'id' => $catId,
            'name' => $name,
            'disp' => $data['display_name'] ?? $name,
            'icon' => $imageUrl,
            'img' => $imageUrl,
            'sort' => isset($data['sort_order']) ? (int) $data['sort_order'] : 0,
            'tid' => $tenantId,
        ]);

        return [
            'id' => $catId,
            'name' => $name,
            'display_name' => $data['display_name'] ?? $name,
            'image_url' => $imageUrl,
            'icon' => $imageUrl,
        ];
    }

    /**
     * Update custom category
     */
    public function updateCategory(string $id, array $data): array
    {
        $this->ensureCategoryColumns();
        $tenantId = \App\Core\Auth::activeTenantId();

        $cat = null;
        if ($this->isValidUuid($id)) {
            $cat = $this->db->fetchOne(
                "SELECT * FROM dbo.menu_categories WHERE id = :id AND tenant_id = :tid",
                ['id' => $id, 'tid' => $tenantId]
            );
        } else {
            $cat = $this->db->fetchOne(
                "SELECT * FROM dbo.menu_categories WHERE LOWER(name) = :name_check AND tenant_id = :tid",
                ['name_check' => strtolower($id), 'tid' => $tenantId]
            );
        }

        $oldName = $cat ? $cat['name'] : $id;
        $newName = trim($data['name'] ?? $oldName);
        if ($newName === '') {
            throw new \RuntimeException('Category name is required.', HTTP_BAD_REQUEST);
        }

        $displayName = $data['display_name'] ?? $newName;
        $imageUrl = $data['image_url'] ?? ($data['icon'] ?? ($cat['image_url'] ?? $cat['icon'] ?? '/images/food/others.jpg'));
        $sortOrder = isset($data['sort_order']) ? (int) $data['sort_order'] : (int) ($cat['sort_order'] ?? 0);

        if ($cat) {
            $this->db->execute("
                UPDATE dbo.menu_categories
                SET name = :name,
                    display_name = :disp,
                    icon = :icon,
                    image_url = :img,
                    sort_order = :sort,
                    updated_at = SYSUTCDATETIME()
                WHERE id = :id AND tenant_id = :tid
            ", [
                'name' => $newName,
                'disp' => $displayName,
                'icon' => $imageUrl,
                'img' => $imageUrl,
                'sort' => $sortOrder,
                'id' => $cat['id'],
                'tid' => $tenantId,
            ]);
        } else {
            // Category was from preset/defaults, insert it into tenant's db so it is persisted
            $newId = \Ramsey\Uuid\Uuid::uuid4()->toString();
            $this->db->execute("
                INSERT INTO dbo.menu_categories (
                    id, name, display_name, icon, image_url, sort_order, item_count, created_at, updated_at, tenant_id
                ) VALUES (
                    :id, :name, :disp, :icon, :img, :sort, 0, SYSUTCDATETIME(), SYSUTCDATETIME(), :tid
                )
            ", [
                'id' => $newId,
                'name' => $newName,
                'disp' => $displayName,
                'icon' => $imageUrl,
                'img' => $imageUrl,
                'sort' => $sortOrder,
                'tid' => $tenantId,
            ]);
        }

        // If category name changed, update items
        if ($oldName !== $newName) {
            $this->db->execute("
                UPDATE dbo.menu_items
                SET category = :newName, updated_at = SYSUTCDATETIME()
                WHERE category = :oldName AND tenant_id = :tid
            ", [
                'newName' => $newName,
                'oldName' => $oldName,
                'tid' => $tenantId,
            ]);
        }

        return [
            'id' => $cat ? (string) $cat['id'] : $id,
            'name' => $newName,
            'display_name' => $displayName,
            'image_url' => $imageUrl,
            'icon' => $imageUrl,
            'sort_order' => $sortOrder,
        ];
    }

    /**
     * Delete custom category
     */
    public function deleteCategory(string $id): bool
    {
        $tenantId = \App\Core\Auth::activeTenantId();

        $cat = null;
        if ($this->isValidUuid($id)) {
            $cat = $this->db->fetchOne(
                "SELECT * FROM dbo.menu_categories WHERE id = :id AND tenant_id = :tid",
                ['id' => $id, 'tid' => $tenantId]
            );
        } else {
            $cat = $this->db->fetchOne(
                "SELECT * FROM dbo.menu_categories WHERE LOWER(name) = :name_check AND tenant_id = :tid",
                ['name_check' => strtolower($id), 'tid' => $tenantId]
            );
        }

        if ($cat) {
            $catName = $cat['name'];
            $this->db->execute(
                "DELETE FROM dbo.menu_categories WHERE id = :id AND tenant_id = :tid",
                ['id' => $cat['id'], 'tid' => $tenantId]
            );
            // Reassign menu items from deleted category to 'Others'
            $this->db->execute(
                "UPDATE dbo.menu_items SET category = 'Others', updated_at = SYSUTCDATETIME() WHERE category = :catName AND tenant_id = :tid",
                ['catName' => $catName, 'tid' => $tenantId]
            );
        }

        return true;
    }

    public function updateAvailability(array $updates): int
    {
        $count = 0;
        $this->db->transaction(function () use ($updates, &$count) {
            foreach ($updates as $update) {
                if (!isset($update['busy_item_id'], $update['is_available']))
                    continue;
                $affected = $this->db->execute(
                    "UPDATE dbo.menu_items SET is_available = ?, updated_at = GETUTCDATE() WHERE busy_item_id = ?",
                    [(int) $update['is_available'], $update['busy_item_id']]
                );
                if ($affected > 0)
                    $count++;
            }
        });
        return $count;
    }

    public function getSyncStatus(): array
    {
        $lastSynced = $this->db->fetchColumn(
            "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'busy_last_sync_at'"
        );

        $lastCount = $this->db->fetchColumn(
            "SELECT setting_value FROM dbo.app_settings WHERE setting_key = 'busy_last_sync_count'"
        );

        $itemCount = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.menu_items"
        );

        $availableCount = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.menu_items WHERE is_available = 1"
        );

        return [
            'last_synced_at' => $lastSynced ?: null,
            'sync_status' => $lastSynced ? 'synced' : 'idle',
            'item_count' => $itemCount,
            'synced_count' => (int) ($lastCount ?: 0),
            'available_count' => $availableCount,
            'out_of_stock' => $itemCount - $availableCount,
        ];
    }
}