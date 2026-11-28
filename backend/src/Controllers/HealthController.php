<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Response;
use App\Core\Database;
use App\Core\Logger;

/**
 * Health check controller — used to verify API is running
 */
class HealthController
{
    /**
     * GET /health
     */
    public function check(): void
    {
        $checks = [
            'api'      => 'ok',
            'database' => $this->checkDatabase(),
            'time'     => date('c'),
            'version'  => config('app.version', '1.0.0'),
        ];

        $allHealthy = $checks['database'] === 'ok';

        Response::send([
            'success' => $allHealthy,
            'status'  => $allHealthy ? 'healthy' : 'degraded',
            'checks'  => $checks,
        ], $allHealthy ? HTTP_OK : HTTP_SERVICE_UNAVAILABLE);
    }

    /**
     * Check database connectivity
     */
    private function checkDatabase(): string
    {
        try {
            $db = Database::getInstance();
            $result = $db->fetchColumn("SELECT 1");
            return $result == 1 ? 'ok' : 'error';
        } catch (\Throwable $e) {
            Logger::warning('Health check DB error: ' . $e->getMessage());
            return 'error';
        }
    }
}