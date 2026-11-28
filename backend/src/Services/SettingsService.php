<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use RuntimeException;

/**
 * Application settings management with full Multi-Tenant isolation
 */
class SettingsService
{
    private Database $db;
    private AuditService $audit;
    private ?string $tenantId = null;

    // Settings that should never be exposed in plaintext via API
    private const ENCRYPTED_KEYS = [
        'busy_api_key',
    ];

    // Fields that map directly to dbo.tenants columns
    private const TENANT_PROFILE_FIELDS = [
        'restaurant_name'    => 'name',
        'restaurant_address' => 'address',
        'restaurant_phone'   => 'owner_phone',
        'restaurant_email'   => 'owner_email',
        'restaurant_gst'     => 'gst_number',
        'tax_rate'           => 'tax_rate',
        'currency_symbol'    => 'currency_symbol',
    ];

    public function __construct(?string $tenantId = null)
    {
        $this->db = Database::getInstance();
        $this->audit = new AuditService();
        $this->tenantId = $tenantId ?? Auth::tenantId();
    }

    /**
     * Set active tenant context
     */
    public function setTenantId(?string $tenantId): void
    {
        $this->tenantId = $tenantId;
    }

    /**
     * Get active tenant ID
     */
    public function getTenantId(): ?string
    {
        return $this->tenantId ?? Auth::tenantId();
    }

    /**
     * Fetch tenant record from dbo.tenants
     */
    private function getTenantRecord(?string $tenantId = null): ?array
    {
        $tid = $tenantId ?? $this->getTenantId();
        if (!$tid) {
            return null;
        }

        return $this->db->fetchOne(
            "SELECT id, name, slug, tagline, address, city, state, owner_phone, owner_email,
                    gst_number, fssai_license, currency, currency_symbol, tax_rate, updated_at
             FROM dbo.tenants
             WHERE id = :id",
            ['id' => $tid]
        );
    }

    /**
     * Get all settings grouped by category (mapped for current tenant)
     */
    public function getAll(bool $includeEncrypted = false): array
    {
        // 1. Fetch base/default settings from dbo.app_settings
        $rows = $this->db->fetchAll(
            "SELECT id, setting_key, setting_value, setting_group,
                    description, is_encrypted, updated_at
             FROM dbo.app_settings
             ORDER BY setting_group, setting_key"
        );

        $grouped = [];
        foreach ($rows as $row) {
            $key = $row['setting_key'];

            // Mask encrypted values unless explicitly requested
            if ($row['is_encrypted'] && !$includeEncrypted) {
                $row['setting_value'] = !empty($row['setting_value']) ? '••••••••' : '';
            }

            $group = $row['setting_group'] ?? 'general';
            $grouped[$group][$key] = [
                'value'       => $row['setting_value'],
                'description' => $row['description'],
                'encrypted'   => (bool) $row['is_encrypted'],
                'updated_at'  => $row['updated_at'],
            ];
        }

        // 2. Overlay tenant-specific profile and configs if tenant is active
        $tid = $this->getTenantId();
        if ($tid) {
            $tenant = $this->getTenantRecord($tid);
            if ($tenant) {
                $updatedAt = $tenant['updated_at'] ?? date('Y-m-d H:i:s');
                $address = !empty($tenant['address']) 
                    ? $tenant['address'] 
                    : (trim(($tenant['city'] ?? '') . ', ' . ($tenant['state'] ?? ''), ', '));

                // General group mapping
                $grouped['general']['restaurant_name'] = [
                    'value'       => (string) ($tenant['name'] ?? ''),
                    'description' => 'Restaurant Business Name',
                    'encrypted'   => false,
                    'updated_at'  => $updatedAt,
                ];
                $grouped['general']['restaurant_address'] = [
                    'value'       => (string) ($address ?? ''),
                    'description' => 'Physical Business Address',
                    'encrypted'   => false,
                    'updated_at'  => $updatedAt,
                ];
                $grouped['general']['restaurant_phone'] = [
                    'value'       => (string) ($tenant['owner_phone'] ?? ''),
                    'description' => 'Official Phone Number',
                    'encrypted'   => false,
                    'updated_at'  => $updatedAt,
                ];
                $grouped['general']['restaurant_gst'] = [
                    'value'       => (string) ($tenant['gst_number'] ?? ''),
                    'description' => 'GST Registration Number',
                    'encrypted'   => false,
                    'updated_at'  => $updatedAt,
                ];
                $grouped['general']['currency_symbol'] = [
                    'value'       => (string) ($tenant['currency_symbol'] ?? '₹'),
                    'description' => 'Default Currency Symbol',
                    'encrypted'   => false,
                    'updated_at'  => $updatedAt,
                ];
                $grouped['general']['frontend_url'] = [
                    'value'       => 'http://localhost:5173',
                    'description' => 'Frontend Base URL for QR Codes',
                    'encrypted'   => false,
                    'updated_at'  => $updatedAt,
                ];

                // Billing group mapping
                $rawTax = (float) ($tenant['tax_rate'] ?? 5.0);
                $normalizedTax = $rawTax > 1.0 ? ($rawTax / 100.0) : $rawTax;

                $grouped['billing']['tax_rate'] = [
                    'value'       => (string) $normalizedTax,
                    'description' => 'Default GST / Tax Rate (e.g. 0.05 for 5%)',
                    'encrypted'   => false,
                    'updated_at'  => $updatedAt,
                ];
            }

            // 3. Overlay any custom tenant settings from dbo.tenant_busy_configs
            try {
                $customRows = $this->db->fetchAll(
                    "SELECT setting_key, setting_value, setting_group, updated_at
                     FROM dbo.tenant_busy_configs
                     WHERE tenant_id = :tid",
                    ['tid' => $tid]
                );

                foreach ($customRows as $crow) {
                    $cgroup = $crow['setting_group'] ?? 'general';
                    $grouped[$cgroup][$crow['setting_key']] = [
                        'value'       => $crow['setting_value'],
                        'description' => '',
                        'encrypted'   => false,
                        'updated_at'  => $crow['updated_at'],
                    ];
                }
            } catch (\Throwable $e) {
                // Table might be empty or query bypassed
            }
        }

        return $grouped;
    }

    /**
     * Get a single setting by key (tenant-aware)
     */
    public function get(string $key, mixed $default = null, ?string $tenantId = null): mixed
    {
        $tid = $tenantId ?? $this->getTenantId();

        if ($tid) {
            // Check if key is a tenant profile column
            if (isset(self::TENANT_PROFILE_FIELDS[$key])) {
                $tenant = $this->getTenantRecord($tid);
                if ($tenant) {
                    $col = self::TENANT_PROFILE_FIELDS[$key];
                    if ($key === 'restaurant_address' && empty($tenant['address'])) {
                        $addr = trim(($tenant['city'] ?? '') . ', ' . ($tenant['state'] ?? ''), ', ');
                        return !empty($addr) ? $addr : $default;
                    }
                    return $tenant[$col] ?? $default;
                }
            }

            // Check dbo.tenant_busy_configs
            try {
                $customVal = $this->db->fetchColumn(
                    "SELECT setting_value FROM dbo.tenant_busy_configs
                     WHERE tenant_id = :tid AND setting_key = :key",
                    ['tid' => $tid, 'key' => $key]
                );
                if ($customVal !== false && $customVal !== null) {
                    return $customVal;
                }
            } catch (\Throwable $e) {
                // Fall through to app_settings
            }
        }

        // Fallback to global app_settings
        $value = $this->db->fetchColumn(
            "SELECT setting_value FROM dbo.app_settings
             WHERE setting_key = :key",
            ['key' => $key]
        );

        return $value ?? $default;
    }

    /**
     * Get multiple settings at once (tenant-aware)
     */
    public function getMultiple(array $keys, ?string $tenantId = null): array
    {
        if (empty($keys)) return [];

        $tid = $tenantId ?? $this->getTenantId();
        $result = [];

        // If tenant is known, populate tenant profile fields first
        if ($tid) {
            $tenant = $this->getTenantRecord($tid);
            if ($tenant) {
                foreach ($keys as $k) {
                    if (isset(self::TENANT_PROFILE_FIELDS[$k])) {
                        $col = self::TENANT_PROFILE_FIELDS[$k];
                        if ($k === 'restaurant_address' && empty($tenant['address'])) {
                            $addr = trim(($tenant['city'] ?? '') . ', ' . ($tenant['state'] ?? ''), ', ');
                            $result[$k] = !empty($addr) ? $addr : '';
                        } else {
                            $result[$k] = (string)($tenant[$col] ?? '');
                        }
                    }
                }
            }

            // Check custom tenant settings for keys not yet resolved
            $missingKeys = array_diff($keys, array_keys($result));
            if (!empty($missingKeys)) {
                try {
                    $placeholders = implode(',', array_fill(0, count($missingKeys), '?'));
                    $params = array_merge([$tid], array_values($missingKeys));
                    $customRows = $this->db->fetchAll(
                        "SELECT setting_key, setting_value
                         FROM dbo.tenant_busy_configs
                         WHERE tenant_id = ? AND setting_key IN ({$placeholders})",
                        $params
                    );
                    foreach ($customRows as $crow) {
                        $result[$crow['setting_key']] = $crow['setting_value'];
                    }
                } catch (\Throwable $e) {
                    // Fall through
                }
            }
        }

        // For any remaining keys, fetch from dbo.app_settings
        $stillMissing = array_diff($keys, array_keys($result));
        if (!empty($stillMissing)) {
            $placeholders = implode(',', array_fill(0, count($stillMissing), '?'));
            $rows = $this->db->fetchAll(
                "SELECT setting_key, setting_value
                 FROM dbo.app_settings
                 WHERE setting_key IN ({$placeholders})",
                array_values($stillMissing)
            );

            foreach ($rows as $row) {
                $result[$row['setting_key']] = $row['setting_value'];
            }
        }

        return $result;
    }

    /**
     * Update a single setting (tenant-isolated)
     */
    public function set(string $key, mixed $value, ?string $tenantId = null): void
    {
        $tid = $tenantId ?? $this->getTenantId();
        $strValue = is_scalar($value) ? (string) $value : json_encode($value);

        if ($tid) {
            // If setting maps to dbo.tenants, update the tenant record directly
            if (isset(self::TENANT_PROFILE_FIELDS[$key])) {
                $col = self::TENANT_PROFILE_FIELDS[$key];
                $valToSave = $strValue;

                if ($key === 'tax_rate') {
                    $taxNum = (float) $strValue;
                    $valToSave = $taxNum <= 1.0 && $taxNum > 0 ? (string)($taxNum * 100.0) : (string)$taxNum;
                }

                $this->db->execute(
                    "UPDATE dbo.tenants
                     SET {$col} = :val, updated_at = SYSUTCDATETIME()
                     WHERE id = :tid",
                    ['val' => $valToSave, 'tid' => $tid]
                );
                $this->audit->log('TENANT_SETTING_UPDATED', "Updated tenant setting '{$key}'");
                return;
            }

            // Otherwise, save into dbo.tenant_busy_configs
            $group = $this->resolveGroupForKey($key);
            $this->db->execute("
                IF EXISTS (SELECT 1 FROM dbo.tenant_busy_configs WHERE tenant_id = :tid AND setting_key = :key)
                BEGIN
                    UPDATE dbo.tenant_busy_configs
                    SET setting_value = :val, setting_group = :grp, updated_at = GETUTCDATE()
                    WHERE tenant_id = :tid AND setting_key = :key;
                END
                ELSE
                BEGIN
                    INSERT INTO dbo.tenant_busy_configs (tenant_id, setting_key, setting_value, setting_group, updated_at)
                    VALUES (:tid, :key, :val, :grp, GETUTCDATE());
                END
            ", [
                'tid' => $tid,
                'key' => $key,
                'val' => $strValue,
                'grp' => $group,
            ]);
            $this->audit->log('TENANT_SETTING_UPDATED', "Saved tenant custom setting '{$key}'");
            return;
        }

        // Global SuperAdmin fallback: update dbo.app_settings
        $userId = Auth::id();
        $exists = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.app_settings WHERE setting_key = :key",
            ['key' => $key]
        );

        if ($exists) {
            $this->db->execute(
                "UPDATE dbo.app_settings
                 SET setting_value = :value,
                     updated_by = :uid,
                     updated_at = GETUTCDATE()
                 WHERE setting_key = :key",
                [
                    'key'   => $key,
                    'value' => $strValue,
                    'uid'   => $userId,
                ]
            );
        } else {
            $group = $this->resolveGroupForKey($key);
            $this->db->execute(
                "INSERT INTO dbo.app_settings (
                    setting_key, setting_value, setting_group, updated_by
                 ) VALUES (
                    :key, :value, :grp, :uid
                 )",
                [
                    'key'   => $key,
                    'value' => $strValue,
                    'grp'   => $group,
                    'uid'   => $userId,
                ]
            );
        }

        $this->audit->log('SETTING_UPDATED', "Global setting '{$key}' updated");
    }

    /**
     * Update multiple settings at once
     */
    public function setMultiple(array $settings, ?string $tenantId = null): int
    {
        $count = 0;
        foreach ($settings as $key => $value) {
            $this->set((string)$key, $value, $tenantId);
            $count++;
        }
        return $count;
    }

    /**
     * Delete a setting
     */
    public function delete(string $key, ?string $tenantId = null): void
    {
        $tid = $tenantId ?? $this->getTenantId();
        if ($tid) {
            $this->db->execute(
                "DELETE FROM dbo.tenant_busy_configs WHERE tenant_id = :tid AND setting_key = :key",
                ['tid' => $tid, 'key' => $key]
            );
        } else {
            $this->db->execute(
                "DELETE FROM dbo.app_settings WHERE setting_key = :key",
                ['key' => $key]
            );
        }
        $this->audit->log('SETTING_DELETED', "Setting '{$key}' deleted");
    }

    /**
     * Get all settings for a specific group
     */
    public function getGroup(string $group): array
    {
        $all = $this->getAll();
        $groupData = $all[$group] ?? [];
        $result = [];
        foreach ($groupData as $k => $item) {
            $result[$k] = $item['value'] ?? '';
        }
        return $result;
    }

    /**
     * Resolve default setting group by key name
     */
    private function resolveGroupForKey(string $key): string
    {
        if (str_starts_with($key, 'busy_')) return 'busy';
        if (str_starts_with($key, 'kitchen_')) return 'kitchen';
        if (str_contains($key, 'alert') || str_contains($key, 'idle') || str_contains($key, 'timeout')) return 'ops';
        if (str_contains($key, 'tax') || str_contains($key, 'billing')) return 'billing';
        return 'general';
    }
}
