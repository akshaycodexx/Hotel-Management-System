<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;
use App\Services\SettingsService;

/**
 * Application settings — fully isolated per tenant with global fallback
 */
class SettingsController
{
    private Database $db;
    private SettingsService $settingsService;

    public function __construct()
    {
        $this->db = Database::getInstance();
        $this->settingsService = new SettingsService();
    }

    /**
     * GET /api/settings
     * Returns all settings grouped (isolated per active tenant)
     */
    public function index(): void
    {
        try {
            $grouped = $this->settingsService->getAll();
            Response::success($grouped);
        } catch (\Throwable $e) {
            Logger::error('Settings index failed: ' . $e->getMessage());
            Response::serverError('Failed to load settings');
        }
    }

    /**
     * GET /api/settings/group/{group}
     */
    public function group(string $group): void
    {
        try {
            $result = $this->settingsService->getGroup($group);
            Response::success($result);
        } catch (\Throwable $e) {
            Response::serverError('Failed to load settings group');
        }
    }

    /**
     * GET /api/settings/{key}
     */
    public function show(string $key): void
    {
        try {
            $val = $this->settingsService->get($key);

            if ($val === null) {
                Response::notFound("Setting '{$key}' not found");
                return;
            }

            Response::success([
                'key'   => $key,
                'value' => $val,
            ]);
        } catch (\Throwable $e) {
            Response::serverError('Failed to load setting');
        }
    }

    /**
     * PATCH /api/settings/{key}
     * Update a single setting
     */
    public function update(string $key): void
    {
        try {
            $body = Request::body();
            $value = $body['value'] ?? null;

            if ($value === null) {
                Response::error('Value is required', HTTP_UNPROCESSABLE);
                return;
            }

            $this->settingsService->set($key, $value);

            Response::success(
                ['key' => $key, 'value' => $value],
                'Setting updated'
            );
        } catch (\Throwable $e) {
            Logger::error('Setting update failed: ' . $e->getMessage());
            Response::error('Failed to update setting: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * POST /api/settings/bulk
     * Update multiple settings at once
     */
    public function bulkUpdate(): void
    {
        try {
            $body = Request::body();
            $settings = $body['settings'] ?? [];

            if (empty($settings) || !is_array($settings)) {
                Response::error('Settings object is required', HTTP_UNPROCESSABLE);
                return;
            }

            $count = $this->settingsService->setMultiple($settings);

            Response::success(
                ['updated_count' => $count],
                "{$count} settings updated"
            );
        } catch (\Throwable $e) {
            Logger::error('Bulk settings update failed: ' . $e->getMessage());
            Response::error('Failed to update settings: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * GET /api/settings/public
     * Unauthenticated public restaurant settings for customer views and bills
     * Automatically adapts to authenticated tenant or ?slug= query parameter.
     */
    public function publicSettings(): void
    {
        try {
            // Priority 1: Authenticated user's tenant
            $tenantId = Auth::tenantId();

            // Priority 2: Query parameters (?slug=... or ?tenant_id=...)
            if (!$tenantId) {
                $slug = Request::query('slug');
                $tId = Request::query('tenant_id');
                if (!empty($slug)) {
                    $tenant = $this->db->fetchOne(
                        "SELECT id, name, address, owner_phone, gst_number, tax_rate, currency_symbol 
                         FROM dbo.tenants WHERE LOWER(slug) = LOWER(:s)",
                        ['s' => trim((string)$slug)]
                    );
                    if ($tenant) {
                        $tenantId = $tenant['id'];
                    }
                } elseif (!empty($tId) && is_valid_uuid((string)$tId)) {
                    $tenantId = (string)$tId;
                }
            }

            // Priority 3: Custom request header (X-Tenant-Slug)
            if (!$tenantId) {
                $slugHeader = Request::header('X-Tenant-Slug');
                if (!empty($slugHeader)) {
                    $tenant = $this->db->fetchOne(
                        "SELECT id, name, address, owner_phone, gst_number, tax_rate, currency_symbol 
                         FROM dbo.tenants WHERE LOWER(slug) = LOWER(:s)",
                        ['s' => trim((string)$slugHeader)]
                    );
                    if ($tenant) {
                        $tenantId = $tenant['id'];
                    }
                }
            }

            // If tenant resolved, return tenant specific business profile
            if ($tenantId) {
                $tenant = $this->db->fetchOne(
                    "SELECT id, name, address, owner_phone, gst_number, tax_rate, currency_symbol 
                     FROM dbo.tenants WHERE id = :id",
                    ['id' => $tenantId]
                );
                if ($tenant) {
                    $name = !empty($tenant['name']) ? trim((string)$tenant['name']) : 'Restaurant';
                    Response::success([
                        'tenant_id'          => $tenant['id'],
                        'restaurant_name'    => $name,
                        'restaurant_address' => !empty($tenant['address']) ? trim((string)$tenant['address']) : '',
                        'restaurant_phone'   => !empty($tenant['owner_phone']) ? trim((string)$tenant['owner_phone']) : '',
                        'restaurant_gst'     => !empty($tenant['gst_number']) ? trim((string)$tenant['gst_number']) : '',
                        'tax_rate'           => isset($tenant['tax_rate']) ? (float)$tenant['tax_rate'] : 5.0,
                        'currency_symbol'    => !empty($tenant['currency_symbol']) ? trim((string)$tenant['currency_symbol']) : '₹',
                        'upi_id'             => '',
                        'upi_payee_name'     => $name,
                    ]);
                    return;
                }
            }

            // Fallback for default tenant / unauthenticated generic
            $data = $this->settingsService->getMultiple([
                'restaurant_name',
                'restaurant_address',
                'restaurant_phone',
                'restaurant_gst',
                'tax_rate',
                'currency_symbol',
                'upi_id',
                'payment_upi_id',
                'upi_payee_name',
            ]);

            $restName = !empty($data['restaurant_name']) ? trim((string)$data['restaurant_name']) : 'Restaurant';
            Response::success([
                'restaurant_name'    => $restName,
                'restaurant_address' => !empty($data['restaurant_address']) ? trim((string)$data['restaurant_address']) : '',
                'restaurant_phone'   => !empty($data['restaurant_phone']) ? trim((string)$data['restaurant_phone']) : '',
                'restaurant_gst'     => !empty($data['restaurant_gst']) ? trim((string)$data['restaurant_gst']) : '',
                'tax_rate'           => isset($data['tax_rate']) ? (float)$data['tax_rate'] : 5.0,
                'currency_symbol'    => !empty($data['currency_symbol']) ? trim((string)$data['currency_symbol']) : '₹',
                'upi_id'             => !empty($data['upi_id']) ? trim((string)$data['upi_id']) : (!empty($data['payment_upi_id']) ? trim((string)$data['payment_upi_id']) : ''),
                'upi_payee_name'     => !empty($data['upi_payee_name']) ? trim((string)$data['upi_payee_name']) : $restName,
            ]);
        } catch (\Throwable $e) {
            Logger::error('Public settings failed: ' . $e->getMessage());
            Response::serverError('Failed to load public settings');
        }
    }
}
