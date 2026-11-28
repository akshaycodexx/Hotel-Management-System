<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;
use Ramsey\Uuid\Uuid;
use RuntimeException;
use PDO;

class TenantService
{
    private Database $db;
    private AuditService $audit;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->audit = new AuditService();
    }

    /**
     * Get platform-wide overview statistics for SuperAdmin dashboard
     * @param string $period 'monthly' | 'yearly'
     * @param int|string|null $year Specific year (e.g. 2026), 'all' for all years, or null for current year
     */
    public function getDashboardStats(string $period = 'monthly', int|string|null $year = null): array
    {
        $period = strtolower(trim($period)) === 'yearly' ? 'yearly' : 'monthly';
        $currentYear = (int) date('Y');
        $isAllYears = (is_string($year) && strtolower(trim($year)) === 'all');
        $selectedYear = $isAllYears
            ? 'all'
            : ((is_numeric($year) && (int) $year >= 2000 && (int) $year <= 2100) ? (int) $year : $currentYear);

        $totalTenants = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.tenants");
        $activeTenants = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.tenants WHERE status = 'active' AND is_active = 1");
        $suspendedTenants = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.tenants WHERE status = 'suspended' OR status = 'expired' OR is_active = 0");
        $expiringSoon = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.tenants 
             WHERE status = 'active' AND is_active = 1
               AND subscription_end_date >= CAST(GETDATE() AS DATE)
               AND subscription_end_date <= DATEADD(day, 30, CAST(GETDATE() AS DATE))"
        );

        $totalTables = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.tables WHERE is_active = 1");
        $totalSessions = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.dining_sessions");
        $totalRevenue = (float) ($this->db->fetchColumn("SELECT COALESCE(SUM(amount_received), 0) FROM dbo.payment_records WHERE status = 'Completed'") ?? 0);
        $totalSubscriptionMRR = (float) ($this->db->fetchColumn("SELECT COALESCE(SUM(subscription_price), 0) FROM dbo.tenants WHERE status = 'active' AND is_active = 1") ?? 0);

        // Recent 5 onboarded restaurants
        $recentTenants = $this->db->fetchAll("
            SELECT TOP 5 id, name, slug, owner_name, owner_phone, city, status, subscription_plan, subscription_price, subscription_end_date, created_at
            FROM dbo.tenants
            ORDER BY created_at DESC
        ");

        // Plan distribution
        $planDistribution = $this->db->fetchAll("
            SELECT subscription_plan, COUNT(*) as count 
            FROM dbo.tenants 
            GROUP BY subscription_plan
        ");

        // Dynamic available years: all years present in DB + dynamic rolling range around current year
        $yearRows = $this->db->fetchAll("
            SELECT DISTINCT yr FROM (
                SELECT YEAR(COALESCE(subscription_start_date, CAST(created_at AS DATE))) AS yr FROM dbo.tenants
                UNION
                SELECT YEAR(created_at) AS yr FROM dbo.payment_records WHERE status = 'Completed'
            ) y
            WHERE yr IS NOT NULL
        ");
        $dbYears = array_map(fn($r) => (int) $r['yr'], $yearRows);
        $minRangeYear = !empty($dbYears) ? min(min($dbYears), $currentYear - 4) : ($currentYear - 4);
        $maxRangeYear = !empty($dbYears) ? max(max($dbYears), $currentYear + 1) : ($currentYear + 1);
        $availableYears = [];
        for ($y = $maxRangeYear; $y >= $minRangeYear; $y--) {
            $availableYears[] = $y;
        }

        // Revenue time-series (Monthly or Yearly)
        $revenueSeries = [];
        if ($period === 'monthly') {
            if ($isAllYears) {
                $subRows = $this->db->fetchAll(
                    "SELECT MONTH(COALESCE(subscription_start_date, CAST(created_at AS DATE))) AS m,
                            COALESCE(SUM(subscription_price), 0) AS sub_rev,
                            COUNT(*) AS tenant_cnt
                     FROM dbo.tenants
                     GROUP BY MONTH(COALESCE(subscription_start_date, CAST(created_at AS DATE)))"
                );
                $ordRows = $this->db->fetchAll(
                    "SELECT MONTH(created_at) AS m,
                            COALESCE(SUM(amount_received), 0) AS ord_rev
                     FROM dbo.payment_records
                     WHERE status = 'Completed'
                     GROUP BY MONTH(created_at)"
                );
            } else {
                $subRows = $this->db->fetchAll(
                    "SELECT MONTH(COALESCE(subscription_start_date, CAST(created_at AS DATE))) AS m,
                            COALESCE(SUM(subscription_price), 0) AS sub_rev,
                            COUNT(*) AS tenant_cnt
                     FROM dbo.tenants
                     WHERE YEAR(COALESCE(subscription_start_date, CAST(created_at AS DATE))) = :yr
                     GROUP BY MONTH(COALESCE(subscription_start_date, CAST(created_at AS DATE)))",
                    ['yr' => $selectedYear]
                );
                $ordRows = $this->db->fetchAll(
                    "SELECT MONTH(created_at) AS m,
                            COALESCE(SUM(amount_received), 0) AS ord_rev
                     FROM dbo.payment_records
                     WHERE status = 'Completed' AND YEAR(created_at) = :yr
                     GROUP BY MONTH(created_at)",
                    ['yr' => $selectedYear]
                );
            }

            $subMap = [];
            foreach ($subRows as $r) {
                $subMap[(int) $r['m']] = [
                    'rev' => (float) $r['sub_rev'],
                    'cnt' => (int) $r['tenant_cnt'],
                ];
            }
            $ordMap = [];
            foreach ($ordRows as $r) {
                $ordMap[(int) $r['m']] = (float) $r['ord_rev'];
            }

            $monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            for ($m = 1; $m <= 12; $m++) {
                $subRev = $subMap[$m]['rev'] ?? 0.0;
                $ordRev = $ordMap[$m] ?? 0.0;
                $revenueSeries[] = [
                    'label' => $monthLabels[$m - 1],
                    'month' => $m,
                    'year' => $isAllYears ? 0 : (int) $selectedYear,
                    'subscription_revenue' => round($subRev, 2),
                    'order_revenue' => round($ordRev, 2),
                    'total_revenue' => round($subRev + $ordRev, 2),
                    'new_tenants' => $subMap[$m]['cnt'] ?? 0,
                ];
            }
        } else {
            $subRows = $this->db->fetchAll(
                "SELECT YEAR(COALESCE(subscription_start_date, CAST(created_at AS DATE))) AS y,
                        COALESCE(SUM(subscription_price), 0) AS sub_rev,
                        COUNT(*) AS tenant_cnt
                 FROM dbo.tenants
                 GROUP BY YEAR(COALESCE(subscription_start_date, CAST(created_at AS DATE)))"
            );
            $ordRows = $this->db->fetchAll(
                "SELECT YEAR(created_at) AS y,
                        COALESCE(SUM(amount_received), 0) AS ord_rev
                 FROM dbo.payment_records
                 WHERE status = 'Completed'
                 GROUP BY YEAR(created_at)"
            );

            $subMap = [];
            $yearsFound = [$currentYear];
            foreach ($subRows as $r) {
                $y = (int) $r['y'];
                $yearsFound[] = $y;
                $subMap[$y] = [
                    'rev' => (float) $r['sub_rev'],
                    'cnt' => (int) $r['tenant_cnt'],
                ];
            }
            $ordMap = [];
            foreach ($ordRows as $r) {
                $y = (int) $r['y'];
                $yearsFound[] = $y;
                $ordMap[$y] = (float) $r['ord_rev'];
            }

            $minYear = min(min($yearsFound), $currentYear - 4);
            $maxYear = max(max($yearsFound), $currentYear);

            for ($y = $minYear; $y <= $maxYear; $y++) {
                $subRev = $subMap[$y]['rev'] ?? 0.0;
                $ordRev = $ordMap[$y] ?? 0.0;
                $revenueSeries[] = [
                    'label' => (string) $y,
                    'year' => $y,
                    'subscription_revenue' => round($subRev, 2),
                    'order_revenue' => round($ordRev, 2),
                    'total_revenue' => round($subRev + $ordRev, 2),
                    'new_tenants' => $subMap[$y]['cnt'] ?? 0,
                ];
            }
        }

        // Payment Due & Paid summary across all tenants
        $allTenants = $this->db->fetchAll("
            SELECT t.id, t.name, t.slug, t.owner_name, t.owner_phone, t.city,
                   t.status, t.is_active, t.subscription_plan, t.subscription_price,
                   t.subscription_start_date, t.subscription_end_date,
                   DATEDIFF(day, CAST(GETDATE() AS DATE), t.subscription_end_date) AS days_remaining,
                   (SELECT TOP 1 u.username FROM dbo.users u WHERE u.tenant_id = t.id ORDER BY CASE WHEN u.role = 'Admin' THEN 0 ELSE 1 END, u.assigned_at ASC) AS admin_username
            FROM dbo.tenants t
            ORDER BY t.subscription_end_date ASC
        ");

        $paidCount = 0;
        $paidAmount = 0.0;
        $dueSoonCount = 0;
        $dueSoonAmount = 0.0;
        $overdueCount = 0;
        $overdueAmount = 0.0;
        $dueTenants = [];

        foreach ($allTenants as $t) {
            $status = strtolower((string) ($t['status'] ?? 'active'));
            $isActive = (bool) ($t['is_active'] ?? false);
            $daysLeft = (int) ($t['days_remaining'] ?? 0);
            $price = (float) ($t['subscription_price'] ?? 0);

            if ($status === 'suspended' || $status === 'expired' || !$isActive || $daysLeft < 0) {
                $payStatus = 'overdue';
                $overdueCount++;
                $overdueAmount += $price;
            } elseif ($daysLeft <= 30) {
                $payStatus = 'due_soon';
                $dueSoonCount++;
                $dueSoonAmount += $price;
            } else {
                $payStatus = 'paid';
                $paidCount++;
                $paidAmount += $price;
            }

            $dueTenants[] = [
                'id' => $t['id'],
                'name' => $t['name'],
                'slug' => $t['slug'],
                'owner_name' => $t['owner_name'],
                'owner_phone' => $t['owner_phone'],
                'city' => $t['city'],
                'admin_username' => $t['admin_username'] ?? null,
                'status' => $t['status'],
                'is_active' => $isActive,
                'subscription_price' => $price,
                'subscription_start_date' => $t['subscription_start_date'],
                'subscription_end_date' => $t['subscription_end_date'],
                'days_remaining' => $daysLeft,
                'payment_status' => $payStatus,
            ];
        }

        // Order due_tenants: overdue first, then due_soon, then paid (soonest expiry first within group)
        $priorityMap = ['overdue' => 0, 'due_soon' => 1, 'paid' => 2];
        usort($dueTenants, function ($a, $b) use ($priorityMap) {
            $pa = $priorityMap[$a['payment_status']] ?? 3;
            $pb = $priorityMap[$b['payment_status']] ?? 3;
            if ($pa !== $pb) {
                return $pa <=> $pb;
            }
            return $a['days_remaining'] <=> $b['days_remaining'];
        });

        $paymentSummary = [
            'paid_count' => $paidCount,
            'paid_amount' => round($paidAmount, 2),
            'due_soon_count' => $dueSoonCount,
            'due_soon_amount' => round($dueSoonAmount, 2),
            'overdue_count' => $overdueCount,
            'overdue_amount' => round($overdueAmount, 2),
            'total_due_count' => $overdueCount + $dueSoonCount,
            'total_due_amount' => round($overdueAmount + $dueSoonAmount, 2),
        ];

        // Active vs Disabled Users statistics (staff accounts across all restaurants)
        $totalStaffUsers = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.users WHERE role <> 'SuperAdmin'");
        $activeStaffUsers = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.users WHERE role <> 'SuperAdmin' AND is_active = 1");
        $disabledStaffUsers = (int) $this->db->fetchColumn("SELECT COUNT(*) FROM dbo.users WHERE role <> 'SuperAdmin' AND is_active = 0");

        $roleRows = $this->db->fetchAll("
            SELECT role,
                   SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) AS active_count,
                   SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) AS disabled_count,
                   COUNT(*) AS total_count
            FROM dbo.users
            WHERE role <> 'SuperAdmin'
            GROUP BY role
            ORDER BY total_count DESC
        ");
        $roleBreakdown = array_map(fn($r) => [
            'role' => $r['role'],
            'active_count' => (int) $r['active_count'],
            'disabled_count' => (int) $r['disabled_count'],
            'total_count' => (int) $r['total_count'],
        ], $roleRows);

        $userStats = [
            'total_staff_users' => $totalStaffUsers,
            'active_staff_users' => $activeStaffUsers,
            'disabled_staff_users' => $disabledStaffUsers,
            'total_tenants' => $totalTenants,
            'active_tenants' => $activeTenants,
            'disabled_tenants' => $suspendedTenants,
            'role_breakdown' => $roleBreakdown,
        ];

        return [
            'total_tenants' => $totalTenants,
            'active_tenants' => $activeTenants,
            'suspended_tenants' => $suspendedTenants,
            'expiring_soon' => $expiringSoon,
            'total_tables' => $totalTables,
            'total_sessions' => $totalSessions,
            'platform_total_revenue' => round($totalRevenue, 2),
            'mrr' => round($totalSubscriptionMRR, 2),
            'recent_tenants' => $recentTenants,
            'plan_distribution' => $planDistribution,
            'revenue_period' => $period,
            'revenue_year' => $selectedYear,
            'available_years' => $availableYears,
            'revenue_series' => $revenueSeries,
            'payment_summary' => $paymentSummary,
            'due_tenants' => $dueTenants,
            'user_stats' => $userStats,
        ];
    }

    /**
     * List all tenants with filters and live statistics
     */
    public function listTenants(array $filters = []): array
    {
        $search = trim($filters['search'] ?? '');
        $status = trim($filters['status'] ?? '');
        $plan = trim($filters['plan'] ?? '');

        $sql = "
            SELECT t.id, t.name, t.slug, t.tagline, t.owner_name, t.owner_phone, t.owner_email,
                   t.city, t.state, t.status, t.subscription_plan, t.subscription_price,
                   t.subscription_start_date, t.subscription_end_date, t.max_tables, t.is_active,
                   t.created_at,
                   DATEDIFF(day, CAST(GETDATE() AS DATE), t.subscription_end_date) AS days_remaining,
                   (SELECT COUNT(*) FROM dbo.tables tbl WHERE tbl.tenant_id = t.id AND tbl.is_active = 1) AS table_count,
                   (SELECT COUNT(*) FROM dbo.users u WHERE u.tenant_id = t.id AND u.is_active = 1) AS user_count,
                   (SELECT COUNT(*) FROM dbo.users u WHERE u.tenant_id = t.id) AS total_user_count,
                   (SELECT TOP 1 u.username FROM dbo.users u WHERE u.tenant_id = t.id ORDER BY CASE WHEN u.role = 'Admin' THEN 0 ELSE 1 END, u.assigned_at ASC) AS admin_username,
                   (SELECT TOP 1 u.id FROM dbo.users u WHERE u.tenant_id = t.id ORDER BY CASE WHEN u.role = 'Admin' THEN 0 ELSE 1 END, u.assigned_at ASC) AS admin_user_id,
                   (SELECT COUNT(*) FROM dbo.dining_sessions s WHERE s.tenant_id = t.id) AS total_orders
            FROM dbo.tenants t
            WHERE 1=1
        ";

        $params = [];

        if ($search !== '') {
            $sql .= " AND (LOWER(t.name) LIKE :s1 OR LOWER(t.slug) LIKE :s2 OR LOWER(t.owner_name) LIKE :s3 OR t.owner_phone LIKE :s4 OR EXISTS (SELECT 1 FROM dbo.users u WHERE u.tenant_id = t.id AND LOWER(u.username) LIKE :s5))";
            $wildcard = '%' . strtolower($search) . '%';
            $params['s1'] = $wildcard;
            $params['s2'] = $wildcard;
            $params['s3'] = $wildcard;
            $params['s4'] = '%' . $search . '%';
            $params['s5'] = $wildcard;
        }

        if ($status !== '' && $status !== 'all') {
            $sql .= " AND t.status = :status";
            $params['status'] = $status;
        }

        if ($plan !== '' && $plan !== 'all') {
            $sql .= " AND t.subscription_plan = :plan";
            $params['plan'] = $plan;
        }

        $sql .= " ORDER BY t.created_at DESC";

        return $this->db->fetchAll($sql, $params);
    }

    /**
     * Get single tenant details
     */
    public function getTenant(string $id): array
    {
        $tenant = $this->db->fetchOne(
            "SELECT t.*,
                    DATEDIFF(day, CAST(GETDATE() AS DATE), t.subscription_end_date) AS days_remaining,
                    (SELECT COUNT(*) FROM dbo.tables tbl WHERE tbl.tenant_id = t.id AND tbl.is_active = 1) AS table_count,
                    (SELECT COUNT(*) FROM dbo.users u WHERE u.tenant_id = t.id AND u.is_active = 1) AS user_count,
                    (SELECT COUNT(*) FROM dbo.dining_sessions s WHERE s.tenant_id = t.id) AS total_orders,
                    (SELECT COALESCE(SUM(p.amount_received), 0) FROM dbo.payment_records p WHERE p.tenant_id = t.id AND p.status = 'Completed') AS total_revenue
             FROM dbo.tenants t
             WHERE t.id = :id",
            ['id' => $id]
        );

        if (!$tenant) {
            throw new RuntimeException('Restaurant not found.', HTTP_NOT_FOUND);
        }

        // Get tenant users (Admin first)
        $users = $this->db->fetchAll(
            "SELECT id, username, name, email, role, is_active, last_login_at
             FROM dbo.users
             WHERE tenant_id = :id
             ORDER BY CASE WHEN role = 'Admin' THEN 0 ELSE 1 END, role ASC, name ASC",
            ['id' => $id]
        );
        foreach ($users as &$u) {
            $u['is_active'] = (bool) ($u['is_active'] ?? false);
        }
        unset($u);

        // Get tables
        $tables = $this->db->fetchAll(
            "SELECT id, table_code, table_name, capacity, status, location, is_active
             FROM dbo.tables
             WHERE tenant_id = :id
             ORDER BY table_code ASC",
            ['id' => $id]
        );

        return [
            'tenant' => $tenant,
            'users' => $users,
            'tables' => $tables,
        ];
    }

    /**
     * Onboard a new Restaurant (Tenant) with Auto-provisioning
     */
    public function createTenant(array $data): array
    {
        $name = trim($data['name'] ?? '');
        $ownerName = trim($data['owner_name'] ?? '');
        $ownerPhone = trim($data['owner_phone'] ?? '');

        if ($name === '') {
            throw new RuntimeException('Restaurant name is required.', HTTP_BAD_REQUEST);
        }
        if ($ownerName === '') {
            throw new RuntimeException('Owner name is required.', HTTP_BAD_REQUEST);
        }
        if ($ownerPhone === '') {
            throw new RuntimeException('Owner phone number is required.', HTTP_BAD_REQUEST);
        }
        $ownerPhone = $this->validateAndNormalizePhone($ownerPhone);

        if (!empty($data['owner_email'])) {
            $data['owner_email'] = $this->validateEmail((string) $data['owner_email']);
        }

        // Generate or clean slug
        $rawSlug = !empty($data['slug']) ? (string) $data['slug'] : $name;
        $slug = $this->sanitizeSlug($rawSlug);

        // Check unique slug
        $exists = $this->db->fetchOne("SELECT id FROM dbo.tenants WHERE LOWER(slug) = LOWER(:s)", ['s' => $slug]);
        if ($exists) {
            throw new RuntimeException("Domain slug '{$slug}' is already taken. Please choose another one.", HTTP_CONFLICT);
        }

        $tenantId = Uuid::uuid4()->toString();
        $plan = !empty($data['subscription_plan']) ? (string) $data['subscription_plan'] : 'Full Suite';
        $price = isset($data['subscription_price']) ? (float) $data['subscription_price'] : 0.00;
        $maxTables = isset($data['max_tables']) ? (int) $data['max_tables'] : 20;

        $startDate = !empty($data['subscription_start_date'])
            ? date('Y-m-d', strtotime((string) $data['subscription_start_date']))
            : date('Y-m-d');

        $durationMonths = isset($data['duration_months']) ? (int) $data['duration_months'] : 12;
        $endDate = !empty($data['subscription_end_date'])
            ? date('Y-m-d', strtotime((string) $data['subscription_end_date']))
            : date('Y-m-d', strtotime("+{$durationMonths} months"));

        $pdo = $this->db->pdo();
        $pdo->beginTransaction();

        try {
            // 1. Insert Tenant
            $stmt = $pdo->prepare("
                INSERT INTO dbo.tenants (
                    id, name, slug, tagline, owner_name, owner_phone, owner_email,
                    address, city, state, gst_number, fssai_license, currency, currency_symbol,
                    status, subscription_plan, subscription_price, subscription_start_date,
                    subscription_end_date, max_tables, is_active, notes, created_at, updated_at
                ) VALUES (
                    :id, :name, :slug, :tagline, :owner_name, :owner_phone, :owner_email,
                    :address, :city, :state, :gst, :fssai, 'INR', N'₹',
                    'active', :plan, :price, :start_date,
                    :end_date, :max_tables, 1, :notes, SYSUTCDATETIME(), SYSUTCDATETIME()
                )
            ");

            $stmt->execute([
                'id' => $tenantId,
                'name' => $name,
                'slug' => $slug,
                'tagline' => $data['tagline'] ?? null,
                'owner_name' => $ownerName,
                'owner_phone' => $ownerPhone,
                'owner_email' => $data['owner_email'] ?? null,
                'address' => $data['address'] ?? null,
                'city' => $data['city'] ?? null,
                'state' => $data['state'] ?? null,
                'gst' => $data['gst_number'] ?? null,
                'fssai' => $data['fssai_license'] ?? null,
                'plan' => $plan,
                'price' => $price,
                'start_date' => $startDate,
                'end_date' => $endDate,
                'max_tables' => $maxTables,
                'notes' => $data['notes'] ?? null,
            ]);

            // 2. Auto-provision Restaurant Admin User
            $adminUsername = trim($data['admin_username'] ?? ($slug . '-admin'));
            $adminPassword = trim($data['admin_password'] ?? 'Admin@1234');
            $adminEmail = trim($data['admin_email'] ?? ($data['owner_email'] ?? ($slug . '@restaurant.com')));
            $adminName = trim($data['admin_name'] ?? ($ownerName . ' (Admin)'));

            $adminUserId = Uuid::uuid4()->toString();
            $hash = Auth::hashPassword($adminPassword);

            $userStmt = $pdo->prepare("
                INSERT INTO dbo.users (
                    id, username, name, email, password_hash, role,
                    is_active, password_set_at, assigned_by, assigned_at,
                    created_at, updated_at, tenant_id
                ) VALUES (
                    :id, :username, :name, :email, :hash, 'Admin',
                    1, SYSUTCDATETIME(), 'superadmin', SYSUTCDATETIME(),
                    SYSUTCDATETIME(), SYSUTCDATETIME(), :tenant_id
                )
            ");
            $userStmt->execute([
                'id' => $adminUserId,
                'username' => $adminUsername,
                'name' => $adminName,
                'email' => $adminEmail,
                'hash' => $hash,
                'tenant_id' => $tenantId,
            ]);

            // 3. Auto-provision initial Default Tables (T-01 to T-05)
            $tableCountToCreate = min(5, $maxTables);
            $tableStmt = $pdo->prepare("
                INSERT INTO dbo.tables (
                    id, table_code, table_name, capacity, status, location, is_active, created_at, updated_at, tenant_id
                ) VALUES (
                    :id, :code, :name, :cap, 'Available', 'Main Dining Hall', 1, SYSUTCDATETIME(), SYSUTCDATETIME(), :tenant_id
                )
            ");

            for ($i = 1; $i <= $tableCountToCreate; $i++) {
                $tableId = Uuid::uuid4()->toString();
                $code = sprintf('T-%02d', $i);
                $tableStmt->execute([
                    'id' => $tableId,
                    'code' => $code,
                    'name' => "Table {$i}",
                    'cap' => 4,
                    'tenant_id' => $tenantId,
                ]);
            }

            // 4. Auto-provision Default Menu Categories
            $categories = [
                ['name' => 'Starters', 'icon' => 'soup', 'sort' => 1],
                ['name' => 'Main Course', 'icon' => 'utensils', 'sort' => 2],
                ['name' => 'Breads & Rice', 'icon' => 'wheat-awn', 'sort' => 3],
                ['name' => 'Beverages', 'icon' => 'glass-water', 'sort' => 4],
                ['name' => 'Desserts', 'icon' => 'ice-cream', 'sort' => 5],
            ];

            $catStmt = $pdo->prepare("
                INSERT INTO dbo.menu_categories (
                    id, name, display_name, icon, sort_order, item_count, created_at, updated_at, tenant_id
                ) VALUES (
                    :id, :name, :display, :icon, :sort, 0, SYSUTCDATETIME(), SYSUTCDATETIME(), :tenant_id
                )
            ");

            foreach ($categories as $cat) {
                $catId = Uuid::uuid4()->toString();
                $catStmt->execute([
                    'id' => $catId,
                    'name' => $cat['name'],
                    'display' => $cat['name'],
                    'icon' => $cat['icon'],
                    'sort' => $cat['sort'],
                    'tenant_id' => $tenantId,
                ]);
            }

            // 5. Auto-provision Starter Menu Items
            $starterDishes = [
                ['name' => 'Signature House Special', 'category' => 'Main Course', 'price' => 320.00, 'veg' => 1, 'desc' => 'Chef signature specialty dish prepared with traditional spices.'],
                ['name' => 'Crispy Vegetable Spring Rolls', 'category' => 'Starters', 'price' => 220.00, 'veg' => 1, 'desc' => 'Golden fried rolls stuffed with seasoned fresh vegetables.'],
                ['name' => 'Steamed Fragrant Basmati Rice', 'category' => 'Breads & Rice', 'price' => 140.00, 'veg' => 1, 'desc' => 'Aromatic long-grain steamed rice with a hint of cardamom.'],
                ['name' => 'Fresh Lemon Iced Cooler', 'category' => 'Beverages', 'price' => 90.00, 'veg' => 1, 'desc' => 'Refreshing freshly squeezed lemon drink served with crushed ice.'],
                ['name' => 'Classic Gulab Jamun', 'category' => 'Desserts', 'price' => 110.00, 'veg' => 1, 'desc' => 'Warm milk dumplings soaked in rose-flavored sugar syrup.'],
            ];

            $itemStmt = $pdo->prepare("
                INSERT INTO dbo.menu_items (
                    id, busy_item_id, name, busy_print_name, category, description,
                    price, stock_quantity, tax_rate, is_available, is_vegetarian,
                    sort_order, is_deleted, created_at, updated_at, tenant_id
                ) VALUES (
                    :id, :bid, :name, :pname, :cat, :desc,
                    :price, 50, 5.00, 1, :veg,
                    :sort, 0, SYSUTCDATETIME(), SYSUTCDATETIME(), :tid
                )
            ");

            foreach ($starterDishes as $i => $dish) {
                $itemStmt->execute([
                    'id' => Uuid::uuid4()->toString(),
                    'bid' => 'ITM-' . strtoupper(substr(md5($slug . $i), 0, 8)),
                    'name' => $dish['name'],
                    'pname' => $dish['name'],
                    'cat' => $dish['category'],
                    'desc' => $dish['desc'],
                    'price' => $dish['price'],
                    'veg' => $dish['veg'],
                    'sort' => $i + 1,
                    'tid' => $tenantId,
                ]);
            }

            $pdo->commit();

            $this->audit->log('TENANT_CREATED', "New restaurant created: {$name} ({$slug})");

            return [
                'tenant_id' => $tenantId,
                'name' => $name,
                'slug' => $slug,
                'admin_username' => $adminUsername,
                'admin_password' => $adminPassword,
                'table_count' => $tableCountToCreate,
                'message' => "Restaurant '{$name}' created and configured successfully!",
            ];
        } catch (\Throwable $e) {
            $pdo->rollBack();
            Logger::error("Tenant creation failed: " . $e->getMessage());
            throw new RuntimeException("Failed to create restaurant: " . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * Update Tenant configuration / subscription
     */
    public function updateTenant(string $id, array $data): array
    {
        $tenant = $this->db->fetchOne("SELECT * FROM dbo.tenants WHERE id = :id", ['id' => $id]);
        if (!$tenant) {
            throw new RuntimeException('Restaurant not found.', HTTP_NOT_FOUND);
        }

        $fields = [];
        $params = ['id' => $id];

        $allowed = [
            'name',
            'tagline',
            'owner_name',
            'owner_phone',
            'owner_email',
            'address',
            'city',
            'state',
            'gst_number',
            'fssai_license',
            'subscription_plan',
            'subscription_price',
            'max_tables',
            'status',
            'is_active',
            'notes'
        ];

        if (array_key_exists('owner_phone', $data) && $data['owner_phone'] !== null) {
            $data['owner_phone'] = $this->validateAndNormalizePhone((string) $data['owner_phone']);
        }
        if (array_key_exists('owner_email', $data) && $data['owner_email'] !== null && trim((string) $data['owner_email']) !== '') {
            $data['owner_email'] = $this->validateEmail((string) $data['owner_email']);
        }

        foreach ($allowed as $f) {
            if (array_key_exists($f, $data)) {
                $fields[] = "{$f} = :{$f}";
                $params[$f] = $f === 'is_active' ? ((bool) $data[$f] ? 1 : 0) : $data[$f];
            }
        }

        if (array_key_exists('slug', $data) && trim((string) $data['slug']) !== '') {
            $newSlug = $this->sanitizeSlug((string) $data['slug']);
            if (strcasecmp($newSlug, (string) $tenant['slug']) !== 0) {
                $slugConflict = $this->db->fetchOne(
                    "SELECT id FROM dbo.tenants WHERE LOWER(slug) = LOWER(:s) AND id <> :id",
                    ['s' => $newSlug, 'id' => $id]
                );
                if ($slugConflict) {
                    throw new RuntimeException("Domain slug '{$newSlug}' is already taken.", HTTP_CONFLICT);
                }
                $fields[] = "slug = :slug";
                $params['slug'] = $newSlug;
            }
        }

        if (!empty($data['subscription_start_date'])) {
            $fields[] = "subscription_start_date = :ssd";
            $params['ssd'] = date('Y-m-d', strtotime((string) $data['subscription_start_date']));
        }

        if (!empty($data['subscription_end_date'])) {
            $fields[] = "subscription_end_date = :sed";
            $params['sed'] = date('Y-m-d', strtotime((string) $data['subscription_end_date']));
        }

        if (empty($fields)) {
            return $tenant;
        }

        $fields[] = "updated_at = SYSUTCDATETIME()";
        $sql = "UPDATE dbo.tenants SET " . implode(', ', $fields) . " WHERE id = :id";
        $this->db->execute($sql, $params);

        $this->audit->log('TENANT_UPDATED', "Restaurant {$id} updated");

        return $this->getTenant($id);
    }

    /**
     * Toggle status / Kill switch (Active <-> Suspended)
     */
    public function toggleStatus(string $id, ?string $targetStatus = null): array
    {
        $tenant = $this->db->fetchOne("SELECT id, name, slug, status, is_active FROM dbo.tenants WHERE id = :id", ['id' => $id]);
        if (!$tenant) {
            throw new RuntimeException('Restaurant not found.', HTTP_NOT_FOUND);
        }

        if ($targetStatus !== null && in_array($targetStatus, ['active', 'suspended', 'expired', 'trial'], true)) {
            $newStatus = $targetStatus;
            $isActive = ($targetStatus === 'active' || $targetStatus === 'trial') ? 1 : 0;
        } else {
            $newStatus = ($tenant['status'] === 'active') ? 'suspended' : 'active';
            $isActive = ($newStatus === 'active') ? 1 : 0;
        }

        $this->db->execute("
            UPDATE dbo.tenants 
            SET status = :status, is_active = :act, updated_at = SYSUTCDATETIME() 
            WHERE id = :id
        ", [
            'status' => $newStatus,
            'act' => $isActive,
            'id' => $id
        ]);

        $this->audit->log('TENANT_STATUS_CHANGED', "Restaurant {$tenant['name']} status changed to {$newStatus}");

        return [
            'id' => $id,
            'name' => $tenant['name'],
            'slug' => $tenant['slug'],
            'status' => $newStatus,
            'is_active' => (bool) $isActive,
            'message' => "Restaurant status updated to '{$newStatus}'.",
        ];
    }

    /**
     * Permanently delete a Restaurant (Tenant) and all of its associated data
     */
    public function deleteTenant(string $id): array
    {
        $tenant = $this->db->fetchOne(
            "SELECT id, name, slug FROM dbo.tenants WHERE id = :id",
            ['id' => $id]
        );
        if (!$tenant) {
            throw new RuntimeException('Restaurant not found.', HTTP_NOT_FOUND);
        }

        $defaultTenantId = defined('DEFAULT_TENANT_ID') ? DEFAULT_TENANT_ID : '11111111-1111-1111-1111-111111111111';
        if (strcasecmp($id, $defaultTenantId) === 0) {
            throw new RuntimeException('Cannot delete the primary default restaurant.', HTTP_FORBIDDEN);
        }

        $pdo = $this->db->pdo();
        $pdo->beginTransaction();

        try {
            // 1. Delete round_items linked to this tenant's rounds or sessions
            $stmt = $pdo->prepare("
                DELETE ri
                FROM dbo.round_items ri
                INNER JOIN dbo.order_rounds r ON ri.round_id = r.id
                LEFT JOIN dbo.dining_sessions ds ON r.session_id = ds.id
                WHERE r.tenant_id = :tid1 OR ds.tenant_id = :tid2
            ");
            $stmt->execute(['tid1' => $id, 'tid2' => $id]);

            // 2. Delete order_rounds linked to this tenant or its sessions
            $stmt = $pdo->prepare("
                DELETE r
                FROM dbo.order_rounds r
                LEFT JOIN dbo.dining_sessions ds ON r.session_id = ds.id
                WHERE r.tenant_id = :tid1 OR ds.tenant_id = :tid2
            ");
            $stmt->execute(['tid1' => $id, 'tid2' => $id]);

            // 3. Delete payment_records linked to this tenant or its sessions
            $stmt = $pdo->prepare("
                DELETE p
                FROM dbo.payment_records p
                LEFT JOIN dbo.dining_sessions ds ON p.session_id = ds.id
                WHERE p.tenant_id = :tid1 OR ds.tenant_id = :tid2
            ");
            $stmt->execute(['tid1' => $id, 'tid2' => $id]);

            // 4. Delete dining_sessions linked to this tenant or its tables
            $stmt = $pdo->prepare("
                DELETE ds
                FROM dbo.dining_sessions ds
                LEFT JOIN dbo.tables tbl ON ds.table_id = tbl.id
                WHERE ds.tenant_id = :tid1 OR tbl.tenant_id = :tid2
            ");
            $stmt->execute(['tid1' => $id, 'tid2' => $id]);

            // 5. Delete tables, menu_items, menu_categories, notifications, audit_logs
            $childTables = [
                'tables',
                'menu_items',
                'menu_categories',
                'notifications',
                'audit_logs',
            ];
            foreach ($childTables as $table) {
                $stmt = $pdo->prepare("DELETE FROM dbo.{$table} WHERE tenant_id = :tid");
                $stmt->execute(['tid' => $id]);
            }

            // 6. Delete tenant_busy_configs if table exists
            $stmt = $pdo->prepare("
                IF OBJECT_ID('dbo.tenant_busy_configs', 'U') IS NOT NULL
                    DELETE FROM dbo.tenant_busy_configs WHERE tenant_id = :tid
            ");
            $stmt->execute(['tid' => $id]);

            // 7. Delete tenant users (never delete SuperAdmin)
            $stmt = $pdo->prepare("DELETE FROM dbo.users WHERE tenant_id = :tid AND role <> 'SuperAdmin'");
            $stmt->execute(['tid' => $id]);

            // 8. Delete tenant record
            $stmt = $pdo->prepare("DELETE FROM dbo.tenants WHERE id = :tid");
            $stmt->execute(['tid' => $id]);

            $pdo->commit();

            $this->audit->log('TENANT_DELETED', "Restaurant '{$tenant['name']}' ({$tenant['slug']}) permanently deleted");

            return [
                'id' => $id,
                'name' => $tenant['name'],
                'slug' => $tenant['slug'],
                'message' => "Restaurant '{$tenant['name']}' has been permanently deleted.",
            ];
        } catch (\Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Logger::error("Tenant deletion failed ({$id}): " . $e->getMessage());
            throw new RuntimeException('Failed to delete restaurant: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * Create a new user account under a specific tenant
     */
    public function createTenantUser(string $tenantId, array $data): array
    {
        $tenant = $this->db->fetchOne(
            "SELECT id, name, slug FROM dbo.tenants WHERE id = :id",
            ['id' => $tenantId]
        );
        if (!$tenant) {
            throw new RuntimeException('Restaurant not found.', HTTP_NOT_FOUND);
        }

        $username = trim((string) ($data['username'] ?? ''));
        $password = (string) ($data['password'] ?? '');
        $name = trim((string) ($data['name'] ?? ''));
        $email = trim((string) ($data['email'] ?? ''));
        $role = trim((string) ($data['role'] ?? 'Admin'));

        $allowedRoles = ['Admin', 'Accountant', 'Kitchen Staff', 'Waiter'];
        if (!in_array($role, $allowedRoles, true)) {
            throw new RuntimeException('Invalid role selected.', HTTP_UNPROCESSABLE);
        }
        if (strlen($username) < 3) {
            throw new RuntimeException('Username must be at least 3 characters.', HTTP_UNPROCESSABLE);
        }
        if (preg_match('/\s/', $username)) {
            throw new RuntimeException('Username cannot contain spaces.', HTTP_UNPROCESSABLE);
        }
        if (strlen($password) < 4) {
            throw new RuntimeException('Password must be at least 4 characters.', HTTP_UNPROCESSABLE);
        }

        $exists = $this->db->fetchOne(
            "SELECT id FROM dbo.users WHERE LOWER(username) = LOWER(:u)",
            ['u' => $username]
        );
        if ($exists) {
            throw new RuntimeException("Username '{$username}' is already taken.", HTTP_CONFLICT);
        }

        if ($name === '') {
            $name = $username;
        }
        if ($email === '') {
            $safeUser = strtolower(preg_replace('/[^a-zA-Z0-9_\-\.]/', '', $username)) ?: 'user';
            $email = "{$safeUser}@{$tenant['slug']}.local";
        }

        $userId = Uuid::uuid4()->toString();
        $hash = Auth::hashPassword($password);

        $this->db->execute("
            INSERT INTO dbo.users (
                id, username, name, email, password_hash, role,
                is_active, password_set_at, assigned_by, assigned_at,
                created_at, updated_at, tenant_id
            ) VALUES (
                :id, :username, :name, :email, :hash, :role,
                1, SYSUTCDATETIME(), 'superadmin', SYSUTCDATETIME(),
                SYSUTCDATETIME(), SYSUTCDATETIME(), :tid
            )
        ", [
            'id' => $userId,
            'username' => $username,
            'name' => $name,
            'email' => $email,
            'hash' => $hash,
            'role' => $role,
            'tid' => $tenantId,
        ]);

        $this->audit->log('TENANT_USER_CREATED', "Created {$role} user '{$username}' for {$tenant['name']}");

        $user = $this->db->fetchOne(
            "SELECT id, username, name, email, role, is_active, last_login_at
             FROM dbo.users WHERE id = :id",
            ['id' => $userId]
        );
        if ($user) {
            $user['is_active'] = (bool) ($user['is_active'] ?? false);
        }

        return [
            'user' => $user,
            'message' => "User '{$username}' created successfully.",
        ];
    }

    /**
     * Update a tenant user's username, password, name, email, role, or active status
     */
    public function updateTenantUser(string $tenantId, string $userId, array $data): array
    {
        $user = $this->db->fetchOne(
            "SELECT id, username, name, email, role, is_active, tenant_id
             FROM dbo.users
             WHERE id = :uid AND tenant_id = :tid AND role <> 'SuperAdmin'",
            ['uid' => $userId, 'tid' => $tenantId]
        );

        if (!$user) {
            throw new RuntimeException('User not found for this restaurant.', HTTP_NOT_FOUND);
        }

        $fields = [];
        $params = ['uid' => $userId, 'tid' => $tenantId];
        $changes = [];

        // Username update
        if (array_key_exists('username', $data)) {
            $newUsername = trim((string) $data['username']);
            if (strlen($newUsername) < 3) {
                throw new RuntimeException('Username must be at least 3 characters.', HTTP_UNPROCESSABLE);
            }
            if (preg_match('/\s/', $newUsername)) {
                throw new RuntimeException('Username cannot contain spaces.', HTTP_UNPROCESSABLE);
            }
            if (strcasecmp($newUsername, (string) $user['username']) !== 0) {
                $conflict = $this->db->fetchOne(
                    "SELECT id FROM dbo.users WHERE LOWER(username) = LOWER(:u) AND id <> :uid",
                    ['u' => $newUsername, 'uid' => $userId]
                );
                if ($conflict) {
                    throw new RuntimeException("Username '{$newUsername}' is already taken.", HTTP_CONFLICT);
                }
                $fields[] = "username = :username";
                $params['username'] = $newUsername;
                $changes[] = "username: {$user['username']} -> {$newUsername}";
            }
        }

        $rotateTokens = false;

        // Password update (only if provided and non-empty)
        if (isset($data['password']) && (string) $data['password'] !== '') {
            $newPassword = (string) $data['password'];
            if (strlen($newPassword) < 6) {
                throw new RuntimeException('Password must be at least 6 characters.', HTTP_UNPROCESSABLE);
            }
            $fields[] = "password_hash = :hash";
            $fields[] = "password_set_at = SYSUTCDATETIME()";
            $params['hash'] = Auth::hashPassword($newPassword);
            $changes[] = 'password updated';
            $rotateTokens = true;
        }

        // Display name update
        if (array_key_exists('name', $data)) {
            $newName = trim((string) $data['name']);
            if ($newName !== '') {
                $fields[] = "name = :name";
                $params['name'] = $newName;
            }
        }

        // Email update
        if (array_key_exists('email', $data)) {
            $newEmail = trim((string) $data['email']);
            if ($newEmail !== '') {
                $fields[] = "email = :email";
                $params['email'] = $newEmail;
            }
        }

        // Role update
        if (array_key_exists('role', $data)) {
            $newRole = trim((string) $data['role']);
            $allowedRoles = ['Admin', 'Accountant', 'Kitchen Staff', 'Waiter'];
            if (!in_array($newRole, $allowedRoles, true)) {
                throw new RuntimeException('Invalid role selected.', HTTP_UNPROCESSABLE);
            }
            $fields[] = "role = :role";
            $params['role'] = $newRole;
            if ($newRole !== $user['role']) {
                $changes[] = "role: {$user['role']} -> {$newRole}";
                $rotateTokens = true;
            }
        }

        // Active status update
        if (array_key_exists('is_active', $data)) {
            $isActive = (bool) $data['is_active'] ? 1 : 0;
            $fields[] = "is_active = :is_active";
            $params['is_active'] = $isActive;
            if (!$isActive) {
                $rotateTokens = true;
            }
        }

        if (!empty($fields)) {
            if ($rotateTokens) {
                $fields[] = "token_version = ISNULL(token_version, 1) + 1";
            }
            $fields[] = "updated_at = SYSUTCDATETIME()";
            $sql = "UPDATE dbo.users SET " . implode(', ', $fields) . " WHERE id = :uid AND tenant_id = :tid";
            $this->db->execute($sql, $params);

            $summary = !empty($changes) ? implode(', ', $changes) : 'profile updated';
            $this->audit->log('TENANT_USER_UPDATED', "Updated user {$user['username']} ({$summary})");
        }

        $updated = $this->db->fetchOne(
            "SELECT id, username, name, email, role, is_active, last_login_at
             FROM dbo.users WHERE id = :id",
            ['id' => $userId]
        );
        if ($updated) {
            $updated['is_active'] = (bool) ($updated['is_active'] ?? false);
        }

        return [
            'user' => $updated,
            'message' => 'User credentials updated successfully.',
        ];
    }

    /**
     * Activate or deactivate a specific tenant user
     */
    public function toggleTenantUserStatus(string $tenantId, string $userId, ?bool $targetActive = null): array
    {
        $user = $this->db->fetchOne(
            "SELECT id, username, name, role, is_active
             FROM dbo.users
             WHERE id = :uid AND tenant_id = :tid AND role <> 'SuperAdmin'",
            ['uid' => $userId, 'tid' => $tenantId]
        );

        if (!$user) {
            throw new RuntimeException('User not found for this restaurant.', HTTP_NOT_FOUND);
        }

        $newActive = $targetActive !== null ? ($targetActive ? 1 : 0) : ((bool) $user['is_active'] ? 0 : 1);

        $this->db->execute(
            "UPDATE dbo.users
             SET is_active = :act,
                 token_version = CASE WHEN :act2 = 0 THEN ISNULL(token_version, 1) + 1 ELSE ISNULL(token_version, 1) END,
                 updated_at = SYSUTCDATETIME()
             WHERE id = :uid AND tenant_id = :tid",
            ['act' => $newActive, 'act2' => $newActive, 'uid' => $userId, 'tid' => $tenantId]
        );

        $statusLabel = $newActive ? 'activated' : 'deactivated';
        $this->audit->log(
            $newActive ? 'TENANT_USER_ACTIVATED' : 'TENANT_USER_DEACTIVATED',
            "User '{$user['username']}' {$statusLabel}"
        );

        return [
            'id' => $userId,
            'username' => $user['username'],
            'is_active' => (bool) $newActive,
            'message' => "User '{$user['username']}' has been {$statusLabel}.",
        ];
    }

    /**
     * Permanently delete a specific tenant user
     */
    public function deleteTenantUser(string $tenantId, string $userId): array
    {
        $user = $this->db->fetchOne(
            "SELECT id, username, name, role
             FROM dbo.users
             WHERE id = :uid AND tenant_id = :tid AND role <> 'SuperAdmin'",
            ['uid' => $userId, 'tid' => $tenantId]
        );

        if (!$user) {
            throw new RuntimeException('User not found for this restaurant.', HTTP_NOT_FOUND);
        }

        $this->db->execute(
            "DELETE FROM dbo.users WHERE id = :uid AND tenant_id = :tid AND role <> 'SuperAdmin'",
            ['uid' => $userId, 'tid' => $tenantId]
        );

        $this->audit->log('TENANT_USER_DELETED', "User '{$user['username']}' deleted from tenant {$tenantId}");

        return [
            'id' => $userId,
            'username' => $user['username'],
            'message' => "User '{$user['username']}' has been deleted.",
        ];
    }

    /**
     * Impersonate Tenant (SuperAdmin logs into restaurant panel with 1 click).
     *
     * Security guarantees:
     *   - Only real (non-impersonating) SuperAdmin can initiate.
     *   - Issues a short-lived RFC 8693 JWT carrying signed `act` (Actor) claim + unique `jti`.
     *   - Never mutates or invalidates the restaurant's own staff sessions or passwords.
     *   - Supports inspecting suspended/expired or zero-admin tenants safely via virtual support mode.
     */
    public function impersonate(string $tenantId): array
    {
        if (!Auth::isSuperAdmin() || Auth::isImpersonating()) {
            throw new RuntimeException('Only an active SuperAdmin can impersonate a restaurant.', HTTP_FORBIDDEN);
        }

        $superAdmin = Auth::user();
        $parentJti  = Auth::currentJti();

        $tenant = $this->db->fetchOne(
            "SELECT id, name, slug, status, is_active FROM dbo.tenants WHERE id = :id",
            ['id' => $tenantId]
        );
        if (!$tenant) {
            throw new RuntimeException('Restaurant not found.', HTTP_NOT_FOUND);
        }

        // Find primary active Admin user for this tenant
        $admin = $this->db->fetchOne(
            "SELECT TOP 1 id, username, name, email, role, is_active, token_version
             FROM dbo.users
             WHERE tenant_id = :tid AND role = 'Admin' AND is_active = 1
             ORDER BY created_at ASC",
            ['tid' => $tenantId]
        );

        $isVirtual = false;
        if ($admin) {
            $targetUser = [
                'id'                       => $admin['id'],
                'name'                     => $admin['username'],
                'role'                     => 'Admin',
                'is_super_user'            => true,
                'is_active'                => true,
                'is_role_assigned'         => true,
                'tenant_id'                => $tenant['id'],
                'tenant_slug'              => $tenant['slug'],
                'tenant_name'              => $tenant['name'],
                'tenant_status'            => $tenant['status'],
                'token_version'            => (int) ($admin['token_version'] ?? 1),
                'is_virtual_impersonation' => false,
            ];
        } else {
            // Tenant has no active Admin yet — use virtual support Admin identity scoped strictly to this tenant
            $isVirtual = true;
            $targetUser = [
                'id'                       => $superAdmin['id'],
                'name'                     => 'SuperAdmin Support',
                'role'                     => 'Admin',
                'is_super_user'            => true,
                'is_active'                => true,
                'is_role_assigned'         => true,
                'tenant_id'                => $tenant['id'],
                'tenant_slug'              => $tenant['slug'],
                'tenant_name'              => $tenant['name'],
                'tenant_status'            => $tenant['status'],
                'token_version'            => (int) ($superAdmin['token_version'] ?? 1),
                'is_virtual_impersonation' => true,
            ];
        }

        $tokenData = Auth::generateImpersonationToken($targetUser, $superAdmin, $parentJti);

        $targetUser['impersonation'] = [
            'active'        => true,
            'actor_id'      => $superAdmin['id'],
            'actor_name'    => $superAdmin['name'],
            'actor_role'    => 'SuperAdmin',
            'started_at'    => $tokenData['started_at'],
            'expires_at'    => $tokenData['expires_at'],
            'tenant_status' => $tenant['status'],
            'jti'           => $tokenData['jti'],
            'parent_jti'    => $parentJti,
        ];

        // Record impersonation session ledger
        try {
            $this->db->execute(
                "INSERT INTO dbo.impersonation_sessions (
                    jti, superadmin_user_id, superadmin_username,
                    target_tenant_id, target_user_id, parent_jti,
                    ip_address, user_agent, expires_at
                ) VALUES (
                    :jti, :sa_id, :sa_name,
                    :tid, :tuid, :parent_jti,
                    :ip, :ua, :exp
                )",
                [
                    'jti'        => $tokenData['jti'],
                    'sa_id'      => $superAdmin['id'],
                    'sa_name'    => $superAdmin['name'],
                    'tid'        => $tenant['id'],
                    'tuid'       => (!$isVirtual && isset($admin['id'])) ? $admin['id'] : null,
                    'parent_jti' => $parentJti,
                    'ip'         => client_ip(),
                    'ua'         => substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? client_device()), 0, 255),
                    'exp'        => gmdate('Y-m-d H:i:s', time() + $tokenData['expires_in']),
                ]
            );
        } catch (\Throwable $e) {
            Logger::warning('Failed to record impersonation_sessions row: ' . $e->getMessage());
        }

        $this->audit->log(
            'IMPERSONATION_STARTED',
            "SuperAdmin {$superAdmin['name']} started inspecting {$tenant['name']} as {$targetUser['name']}",
            null,
            null,
            [
                'target_tenant_id'   => $tenant['id'],
                'target_tenant_slug' => $tenant['slug'],
                'target_user_name'   => $targetUser['name'],
                'is_virtual'         => $isVirtual,
                'jti'                => $tokenData['jti'],
            ]
        );

        return [
            'token'        => $tokenData['token'],
            'expires_at'   => $tokenData['expires_at'],
            'expires_in'   => $tokenData['expires_in'],
            'user'         => $targetUser,
            'tenant'       => $tenant,
            'redirect_url' => '/admin/dashboard',
        ];
    }

    /**
     * Exit an active SuperAdmin impersonation session cleanly.
     *
     * Security guarantees:
     *   - Only valid signed impersonation JWTs with active SuperAdmin `act.sub` are accepted (normal Admins get 403).
     *   - Revokes ONLY the impersonation `jti` — restaurant staff sessions remain 100% untouched.
     *   - Issues a fresh verified SuperAdmin token so returning to SuperAdmin Dashboard never requires re-login.
     */
    public function exitImpersonation(): array
    {
        if (!Auth::isImpersonating()) {
            throw new RuntimeException('Not currently in an impersonation session.', HTTP_FORBIDDEN);
        }

        $currentUser = Auth::user();
        $payload     = Auth::currentPayload();
        $actor       = Auth::actor();
        $impJti      = $payload['jti'] ?? null;
        $impExp      = isset($payload['exp']) ? (int) $payload['exp'] : null;

        if (!$actor || !is_valid_uuid((string) ($actor['id'] ?? ''))) {
            throw new RuntimeException('Invalid impersonation actor claim.', HTTP_FORBIDDEN);
        }

        // Re-verify acting SuperAdmin is still active in DB
        $saRow = $this->db->fetchOne(
            "SELECT id, username, name, email, role, is_active, token_version
             FROM dbo.users
             WHERE id = :id AND role = 'SuperAdmin' AND is_active = 1",
            ['id' => $actor['id']]
        );

        if (!$saRow) {
            throw new RuntimeException('SuperAdmin account is no longer active.', HTTP_UNAUTHORIZED);
        }

        // Revoke the impersonation token immediately server-side
        Auth::revokeToken($impJti, $saRow['id'], $impExp, 'impersonation_exit');

        // Mark session ended in ledger
        try {
            if ($impJti && is_valid_uuid((string) $impJti)) {
                $this->db->execute(
                    "UPDATE dbo.impersonation_sessions
                     SET ended_at = SYSUTCDATETIME(), end_reason = 'manual_exit'
                     WHERE jti = :jti AND ended_at IS NULL",
                    ['jti' => $impJti]
                );
            }
        } catch (\Throwable $e) {
            Logger::warning('Failed to close impersonation_sessions row: ' . $e->getMessage());
        }

        $durationSec = null;
        if (!empty($actor['started_at'])) {
            $startedTs = strtotime((string) $actor['started_at']);
            if ($startedTs !== false) {
                $durationSec = max(0, time() - $startedTs);
            }
        }

        $this->audit->log(
            'IMPERSONATION_ENDED',
            "SuperAdmin {$saRow['username']} exited inspection of " . ($currentUser['tenant_name'] ?? 'restaurant'),
            null,
            null,
            [
                'target_tenant_id' => $currentUser['tenant_id'] ?? null,
                'duration_seconds' => $durationSec,
                'jti'              => $impJti,
            ]
        );

        $superAdminUser = [
            'id'               => $saRow['id'],
            'name'             => $saRow['username'],
            'email'            => $saRow['email'] ?? null,
            'role'             => 'SuperAdmin',
            'is_super_user'    => true,
            'is_active'        => true,
            'is_role_assigned' => true,
            'tenant_id'        => null,
            'tenant_slug'      => null,
            'tenant_name'      => null,
            'token_version'    => (int) ($saRow['token_version'] ?? 1),
            'impersonation'    => null,
        ];

        $freshToken = Auth::generateToken($superAdminUser);
        Auth::setUser($superAdminUser);

        return [
            'token'        => $freshToken['token'],
            'expires_at'   => $freshToken['expires_at'],
            'user'         => $superAdminUser,
            'redirect_url' => '/superadmin/dashboard',
        ];
    }

    /**
     * Public Slug Resolver (For customer QR code & restaurant landing)
     */
    public function resolveSlug(string $slug): array
    {
        $slug = $this->sanitizeSlug($slug);
        $tenant = $this->db->fetchOne("
            SELECT id, name, slug, tagline, address, city, state, currency, currency_symbol,
                   status, is_active, subscription_plan
            FROM dbo.tenants 
            WHERE LOWER(slug) = LOWER(:s)
        ", ['s' => $slug]);

        if (!$tenant) {
            throw new RuntimeException("Restaurant with domain slug '{$slug}' not found.", HTTP_NOT_FOUND);
        }

        $isOperational = ($tenant['status'] === 'active' || $tenant['status'] === 'trial') && (bool) $tenant['is_active'];

        return [
            'id' => $tenant['id'],
            'name' => $tenant['name'],
            'slug' => $tenant['slug'],
            'tagline' => $tenant['tagline'],
            'address' => $tenant['address'],
            'city' => $tenant['city'],
            'currency' => $tenant['currency'],
            'currency_symbol' => $tenant['currency_symbol'],
            'status' => $tenant['status'],
            'is_operational' => $isOperational,
        ];
    }

    /**
     * Validate international phone number against country dial code length rules
     * and normalize to "+<code> <digits>" (max 20 chars for NVARCHAR(20)).
     */
    private function validateAndNormalizePhone(string $raw): string
    {
        $trimmed = trim($raw);
        if ($trimmed === '') {
            throw new RuntimeException('Phone number is required.', HTTP_UNPROCESSABLE);
        }

        // Country dial code rules: dialCode => [minDigits, maxDigits]
        $countryRules = [
            '+977' => [10, 10], '+975' => [8, 8], '+974' => [8, 8], '+973' => [8, 8],
            '+972' => [9, 9], '+971' => [9, 9], '+968' => [8, 8], '+966' => [9, 9],
            '+965' => [8, 8], '+964' => [10, 10], '+962' => [9, 9], '+960' => [7, 7],
            '+886' => [9, 9], '+880' => [10, 10], '+852' => [8, 8], '+358' => [9, 10],
            '+353' => [9, 9], '+351' => [9, 9], '+254' => [9, 9], '+234' => [10, 10],
            '+98'  => [10, 10], '+95'  => [8, 10], '+94'  => [9, 9], '+93'  => [9, 9],
            '+92'  => [10, 10], '+91'  => [10, 10], '+90'  => [10, 10], '+86'  => [11, 11],
            '+84'  => [9, 10], '+82'  => [9, 10], '+81'  => [10, 10], '+66'  => [9, 9],
            '+65'  => [8, 8], '+64'  => [8, 10], '+63'  => [10, 10], '+62'  => [9, 12],
            '+61'  => [9, 9], '+60'  => [9, 10], '+57'  => [10, 10], '+56'  => [9, 9],
            '+55'  => [10, 11], '+54'  => [10, 10], '+52'  => [10, 10], '+51'  => [9, 9],
            '+49'  => [10, 11], '+48'  => [9, 9], '+47'  => [8, 8], '+46'  => [9, 9],
            '+45'  => [8, 8], '+44'  => [10, 10], '+43'  => [10, 11], '+41'  => [9, 9],
            '+39'  => [9, 10], '+34'  => [9, 9], '+33'  => [9, 9], '+32'  => [9, 9],
            '+31'  => [9, 9], '+30'  => [10, 10], '+27'  => [9, 9], '+20'  => [10, 10],
            '+7'   => [10, 10], '+1'   => [10, 10],
        ];

        $dialCode = '+91';
        $nationalDigits = '';

        if (str_starts_with($trimmed, '+')) {
            $compact = '+' . preg_replace('/\D+/', '', substr($trimmed, 1));
            $matched = false;
            foreach ($countryRules as $code => [$min, $max]) {
                if (str_starts_with($compact, $code)) {
                    $dialCode = $code;
                    $nationalDigits = substr($compact, strlen($code));
                    $len = strlen($nationalDigits);
                    if ($len < $min || $len > $max) {
                        $expected = ($min === $max) ? "exactly {$max}" : "{$min} to {$max}";
                        throw new RuntimeException(
                            "Phone number for {$code} must be {$expected} digits.",
                            HTTP_UNPROCESSABLE
                        );
                    }
                    $matched = true;
                    break;
                }
            }
            if (!$matched) {
                $allDigits = preg_replace('/\D+/', '', substr($trimmed, 1));
                if (strlen($allDigits) < 7 || strlen($allDigits) > 15) {
                    throw new RuntimeException('Phone number must be between 7 and 15 digits.', HTTP_UNPROCESSABLE);
                }
                return '+' . $allDigits;
            }
        } else {
            // Default to India (+91) when no country prefix provided
            $nationalDigits = preg_replace('/\D+/', '', $trimmed);
            if (strlen($nationalDigits) !== 10) {
                throw new RuntimeException('Phone number for +91 must be exactly 10 digits.', HTTP_UNPROCESSABLE);
            }
        }

        $formatted = "{$dialCode} {$nationalDigits}";
        if (strlen($formatted) > 20) {
            $formatted = "{$dialCode}{$nationalDigits}";
        }
        return $formatted;
    }

    /**
     * Validate email address format strictly
     */
    private function validateEmail(string $raw): string
    {
        $email = trim($raw);
        if ($email === '') {
            return '';
        }
        if (
            str_contains($email, '..') ||
            !filter_var($email, FILTER_VALIDATE_EMAIL) ||
            !preg_match('/^[^@\s]+@[^@\s]+\.[a-zA-Z]{2,}$/', $email)
        ) {
            throw new RuntimeException('Please enter a valid email address.', HTTP_UNPROCESSABLE);
        }
        return $email;
    }

    /**
     * Clean string into URL slug
     */
    private function sanitizeSlug(string $str): string
    {
        $slug = strtolower(trim($str));
        $slug = preg_replace('/[^a-z0-9-]+/', '-', $slug);
        $slug = trim($slug, '-');
        return !empty($slug) ? $slug : 'restaurant-' . substr(uniqid(), 0, 6);
    }
}
