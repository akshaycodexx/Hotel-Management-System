<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;

/**
 * Service for writing audit trail entries
 */
class AuditService
{
    private Database $db;

    public function __construct()
    {
        $this->db = Database::getInstance();
    }

    /**
     * Record an audit log entry
     */
    public function log(
        string $eventType,
        string $details,
        ?string $sessionId = null,
        ?string $roundId = null,
        ?array $metadata = null
    ): void {
        try {
            $user = Auth::user();
            $tenantId = Auth::tenantId();
            $actor = Auth::actor();

            $performedBy = $user['id'] ?? null;
            $performedByName = $user['name'] ?? 'system';
            $enrichedMetadata = $metadata ?? [];

            if ($actor && !empty($actor['id'])) {
                // Dual-actor accountability: record acting SuperAdmin while preserving target tenant context
                $performedBy = $actor['id'];
                $performedByName = sprintf('%s (via SuperAdmin: %s)', $performedByName, $actor['name'] ?? 'superadmin');
                $enrichedMetadata['impersonation'] = [
                    'actor_id'         => $actor['id'],
                    'actor_name'       => $actor['name'] ?? 'superadmin',
                    'target_user_id'   => $user['id'] ?? null,
                    'target_user_name' => $user['name'] ?? null,
                    'target_tenant_id' => $tenantId,
                    'jti'              => $user['impersonation']['jti'] ?? null,
                ];
            }

            if ($performedBy && !is_valid_uuid((string) $performedBy)) {
                $performedBy = null;
            }

            $this->db->execute(
                "INSERT INTO dbo.audit_logs (
                    log_code, event_type, session_id, round_id,
                    performed_by, performed_by_name,
                    details, ip_address, device, metadata, tenant_id
                ) VALUES (
                    :log_code, :event_type, :session_id, :round_id,
                    :performed_by, :performed_by_name,
                    :details, :ip_address, :device, :metadata, :tenant_id
                )",
                [
                    'log_code'          => generate_log_code(),
                    'event_type'        => $eventType,
                    'session_id'        => $sessionId,
                    'round_id'          => $roundId,
                    'performed_by'      => $performedBy,
                    'performed_by_name' => $performedByName,
                    'details'           => $details,
                    'ip_address'        => client_ip(),
                    'device'            => client_device(),
                    'metadata'          => !empty($enrichedMetadata) ? json_encode($enrichedMetadata) : null,
                    'tenant_id'         => $tenantId,
                ]
            );
        } catch (\Throwable $e) {
            // Never let audit logging break the main flow
            Logger::error('Audit log failed', [
                'event' => $eventType,
                'error' => $e->getMessage(),
            ]);
        }
    }

    /**
     * Get audit logs with filters
     */
    public function getLogs(array $filters = [], int $page = 1, int $perPage = 20): array
    {
        $tenantId = Auth::activeTenantId();
        $where = ['(tenant_id = :tid OR tenant_id IS NULL)'];
        $params = ['tid' => $tenantId];

        if (!empty($filters['event_type'])) {
            $where[] = 'event_type LIKE :event_type';
            $params['event_type'] = '%' . $filters['event_type'] . '%';
        }

        if (!empty($filters['session_id'])) {
            $where[] = 'session_id = :session_id';
            $params['session_id'] = $filters['session_id'];
        }

        if (!empty($filters['performed_by'])) {
            $where[] = 'performed_by = :performed_by';
            $params['performed_by'] = $filters['performed_by'];
        }

        if (!empty($filters['date_from'])) {
            $where[] = 'created_at >= :date_from';
            $params['date_from'] = $filters['date_from'];
        }

        if (!empty($filters['date_to'])) {
            $where[] = 'created_at <= :date_to';
            $params['date_to'] = $filters['date_to'] . ' 23:59:59';
        }

        $whereClause = implode(' AND ', $where);

        // Total count
        $total = (int) $this->db->fetchColumn(
            "SELECT COUNT(*) FROM dbo.audit_logs WHERE {$whereClause}",
            $params
        );

        // Paginated results
        $offset = ($page - 1) * $perPage;
        $logs = $this->db->fetchAll(
            "SELECT * FROM dbo.audit_logs
             WHERE {$whereClause}
             ORDER BY created_at DESC
             OFFSET {$offset} ROWS FETCH NEXT {$perPage} ROWS ONLY",
            $params
        );

        return [
            'logs'  => $logs,
            'total' => $total,
        ];
    }
}