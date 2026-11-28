<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Services\ReportService;

/**
 * Reports and analytics endpoints
 */
class ReportController
{
    private ReportService $service;

    public function __construct()
    {
        $this->service = new ReportService();
    }

    /**
     * GET /api/reports/dashboard-stats
     */
    public function dashboardStats(): void
{
    try {
        $stats = $this->service->getDashboardStats();
        Response::success($stats);
    } catch (\Throwable $e) {
        Logger::error('dashboardStats controller error: ' . $e->getMessage());
        Response::error(
            'Dashboard stats temporarily unavailable',
            HTTP_INTERNAL_ERROR,
            'DASHBOARD_ERROR'
        );
    }
}

    /**
     * GET /api/reports/dashboard-analytics
     */
    public function dashboardAnalytics(): void
    {
        $period = sanitize_string(Request::query('period', '7d'));
        $fromDate = Request::query('from_date', Request::query('start_date'));
        $toDate = Request::query('to_date', Request::query('end_date'));

        $fromDate = $fromDate ? sanitize_string($fromDate) : null;
        $toDate = $toDate ? sanitize_string($toDate) : null;

        try {
            $data = $this->service->getDashboardAnalytics($period, $fromDate, $toDate);
            Response::success($data);
        } catch (\Throwable $e) {
            \App\Core\Logger::error('dashboardAnalytics controller error: ' . $e->getMessage());
            Response::error(
                'Dashboard analytics temporarily unavailable: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR,
                'DASHBOARD_ANALYTICS_ERROR'
            );
        }
    }

    /**
     * GET /api/reports/daily-sales
     */
    public function dailySales(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $report = $this->service->getDailySales($startDate, $endDate);
        Response::success($report);
    }

    /**
     * GET /api/reports/table-utilization
     */
    public function tableUtilization(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $report = $this->service->getTableUtilization($startDate, $endDate);
        Response::success($report);
    }

    /**
     * GET /api/reports/item-popularity
     */
    public function itemPopularity(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $category = Request::query('category');
        $limit = min(100, max(1, (int) Request::query('limit', 20)));

        $report = $this->service->getItemPopularity(
            $startDate,
            $endDate,
            $category,
            $limit
        );
        Response::success($report);
    }

    /**
     * GET /api/reports/round-analytics
     */
    public function roundAnalytics(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $report = $this->service->getRoundAnalytics($startDate, $endDate);
        Response::success($report);
    }

    /**
     * GET /api/reports/payment-breakdown
     */
    public function paymentBreakdown(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $report = $this->service->getPaymentBreakdown($startDate, $endDate);
        Response::success($report);
    }

    /**
     * GET /api/reports/rejections
     */
    public function rejections(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $report = $this->service->getRejectionReport($startDate, $endDate);
        Response::success($report);
    }

    /**
     * GET /api/reports/kitchen-performance
     */
    public function kitchenPerformance(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $report = $this->service->getKitchenPerformance($startDate, $endDate);
        Response::success($report);
    }

    /**
     * GET /api/reports/session-duration
     */
    public function sessionDuration(): void
    {
        [$startDate, $endDate] = $this->getDateRange();
        $report = $this->service->getSessionDuration($startDate, $endDate);
        Response::success($report);
    }

    /**
     * GET /api/reports/busy-reconciliation
     */
    public function busyReconciliation(): void
    {
        $data = Validator::make(Request::query(), [
            'date' => 'required|date',
        ])->validated();

        $report = $this->service->getBusyReconciliation($data['date']);
        Response::success($report);
    }

    /**
     * GET /api/reports/billing-export
     * Structured CA-grade Billing & History Export Data (Day/Range/Month/Year + Time-Wise + Mode + Source)
     */
    public function billingExport(): void
    {
        try {
            $filters = Request::only([
                'date',
                'date_from',
                'date_to',
                'month',
                'year',
                'time_from',
                'time_to',
                'source',
                'order_type',
                'payment_method',
                'payment_status',
                'search',
            ]);
            $data = $this->service->getBillingExportData($filters);
            Response::success($data);
        } catch (\Throwable $e) {
            \App\Core\Logger::error('ReportController::billingExport failed: ' . $e->getMessage());
            Response::error('Failed to prepare billing export: ' . $e->getMessage(), HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * POST /api/reports/export
     * Generates downloadable CSV or PDF report
     */
    public function export(): void
    {
        $data = Validator::make(Request::body(), [
            'report_type' => 'required|string|in:daily_sales,table_utilization,item_popularity,payment_breakdown,rejections,kitchen_performance',
            'format'      => 'required|string|in:csv,pdf',
        ])->validated();

        [$startDate, $endDate] = $this->getDateRange();

        // Route to correct report method
        $reportData = match ($data['report_type']) {
            'daily_sales'         => $this->service->getDailySales($startDate, $endDate),
            'table_utilization'   => $this->service->getTableUtilization($startDate, $endDate),
            'item_popularity'     => $this->service->getItemPopularity($startDate, $endDate),
            'payment_breakdown'   => $this->service->getPaymentBreakdown($startDate, $endDate),
            'rejections'          => $this->service->getRejectionReport($startDate, $endDate),
            'kitchen_performance' => $this->service->getKitchenPerformance($startDate, $endDate),
            default               => [],
        };

        if ($data['format'] === 'csv') {
            $this->exportAsCsv($data['report_type'], $reportData);
        } else {
            // PDF export placeholder — requires additional library
            Response::success([
                'download_url' => '',
                'filename'     => "{$data['report_type']}_{$startDate}_to_{$endDate}.pdf",
                'note'         => 'PDF export requires PDF library setup',
            ]);
        }
    }

    /**
     * Extract date range from request with fallback to current month
     */
    private function getDateRange(): array
    {
        $startDate = Request::query('start_date') ?? Request::query('date_from');
        $endDate = Request::query('end_date') ?? Request::query('date_to');

        // Default: last 30 days
        if (!$startDate) {
            $startDate = date('Y-m-d', strtotime('-30 days'));
        }
        if (!$endDate) {
            $endDate = current_business_date();
        }

        // Validate
        if (!strtotime($startDate) || !strtotime($endDate)) {
            Response::error('Invalid date range.', HTTP_BAD_REQUEST);
        }

        // Ensure start <= end
        if (strtotime($startDate) > strtotime($endDate)) {
            [$startDate, $endDate] = [$endDate, $startDate];
        }

        return [$startDate, $endDate];
    }

    /**
     * Generate and stream CSV file
     */
    private function exportAsCsv(string $reportType, array $data): void
    {
        if (empty($data)) {
            Response::error('No data to export.', HTTP_NO_CONTENT);
            return;
        }

        // Handle nested data structures
        if (isset($data['breakdown']) && is_array($data['breakdown'])) {
            $data = $data['breakdown'];
        } elseif (isset($data['by_reason']) && is_array($data['by_reason'])) {
            $data = $data['by_reason'];
        }

        $filename = $reportType . '_' . date('YmdHis') . '.csv';

        header('Content-Type: text/csv; charset=utf-8');
        header("Content-Disposition: attachment; filename=\"{$filename}\"");
        header('X-Response-Time: ' . response_time_ms() . 'ms');

        $output = fopen('php://output', 'w');

        // BOM for Excel UTF-8 support
        fwrite($output, "\xEF\xBB\xBF");

        // Header row
        fputcsv($output, array_keys((array) reset($data)));

        // Data rows (sanitized against CSV/Excel formula injection)
        foreach ($data as $row) {
            $sanitizedRow = array_map(function ($value) {
                if (is_string($value) && preg_match('/^[=+\-@\t\r]/', $value)) {
                    return "'" . $value;
                }
                return $value;
            }, (array) $row);

            fputcsv($output, $sanitizedRow);
        }

        fclose($output);
        exit;
    }
}