<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Services\AuditService;

/**
 * Audit logs endpoints
 */
class AuditController
{
    private AuditService $service;

    public function __construct()
    {
        $this->service = new AuditService();
    }

    /**
     * GET /api/audit-logs
     */
    public function index(): void
    {
        [$page, $perPage] = array_values(Request::pagination(50));

        $filters = Request::only([
            'event_type', 'session_id', 'performed_by',
            'date_from', 'date_to',
        ]);

        $result = $this->service->getLogs($filters, $page, $perPage);

        Response::paginated(
            $result['logs'],
            $result['total'],
            $page,
            $perPage
        );
    }
}