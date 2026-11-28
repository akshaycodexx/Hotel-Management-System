<?php

declare(strict_types=1);

namespace App\Services;

use App\Core\Database;
use App\Core\Auth;
use App\Core\Logger;
use RuntimeException;

/**
 * Payment operations business logic
 */
class PaymentService
{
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
     * Confirm payment for a session
     */
    public function confirmPayment(
        string $sessionId,
        float $amountReceived,
        string $paymentMethod,
        ?string $paymentReference,
        ?string $notes
    ): array {
        return $this->sessionService->confirmPayment(
            $sessionId,
            $amountReceived,
            $paymentMethod,
            $paymentReference,
            $notes
        );
    }

    /**
     * Get payment record for a session
     */
    public function getBySession(string $sessionId): ?array
    {
        return $this->db->fetchOne(
            "SELECT TOP 1 pr.*, u.username AS confirmed_by_name
             FROM dbo.payment_records pr
             LEFT JOIN dbo.users u ON u.username = pr.confirmed_by
             WHERE pr.session_id = :sid
             ORDER BY pr.confirmed_at DESC",
            ['sid' => $sessionId]
        );
    }

    /**
     * Get payment history with filters
     */
    public function getHistory(array $filters = [], int $page = 1, int $perPage = 20): array
    {
        $tenantId = Auth::activeTenantId();
        $where = ['ds.tenant_id = :tid'];
        $params = ['tid' => $tenantId];

        if (!empty($filters['status'])) {
            $where[] = 'pr.status = :status';
            $params['status'] = $filters['status'];
        }

        if (!empty($filters['payment_method'])) {
            $where[] = 'pr.payment_method = :method';
            $params['method'] = $filters['payment_method'];
        }

        if (!empty($filters['date_from'])) {
            $where[] = 'pr.confirmed_at >= :from';
            $params['from'] = $filters['date_from'];
        }

        if (!empty($filters['date_to'])) {
            $where[] = 'pr.confirmed_at <= :to';
            $params['to'] = $filters['date_to'] . ' 23:59:59';
        }

        if (!empty($filters['search'])) {
            $where[] = '(pr.payment_reference LIKE :search
                     OR ds.session_code LIKE :search
                     OR ds.customer_name LIKE :search)';
            $params['search'] = '%' . $filters['search'] . '%';
        }

        $whereClause = implode(' AND ', $where);
        $offset = ($page - 1) * $perPage;

        // Total count and sum
        $summary = $this->db->fetchOne(
            "SELECT
                COUNT(*) AS total_count,
                ISNULL(SUM(pr.amount_received), 0) AS total_amount
             FROM dbo.payment_records pr
             JOIN dbo.dining_sessions ds ON ds.id = pr.session_id
             WHERE {$whereClause}",
            $params
        );

        // Paginated results
        $payments = $this->db->fetchAll(
            "SELECT
                pr.*,
                u.username AS confirmed_by_name,
                ds.session_code,
                ds.customer_name,
                ds.grand_total,
                t.busy_table_code,
                t.table_name
             FROM dbo.payment_records pr
             LEFT JOIN dbo.users u ON u.username = pr.confirmed_by
             JOIN dbo.dining_sessions ds ON ds.id = pr.session_id
             JOIN dbo.tables t ON t.id = ds.table_id
             WHERE {$whereClause}
             ORDER BY pr.confirmed_at DESC
             OFFSET {$offset} ROWS FETCH NEXT {$perPage} ROWS ONLY",
            $params
        );

        return [
            'payments'     => $payments,
            'total'        => (int) $summary['total_count'],
            'total_amount' => (float) $summary['total_amount'],
        ];
    }

    /**
     * Get daily/weekly/monthly payment summary
     */
    public function getDailySummary(?string $date = null, string $period = 'today'): array
    {
        $date = $date ?? date('Y-m-d');
        $period = in_array($period, ['today', 'week', 'month'], true) ? $period : 'today';
        $daysBack = $period === 'week' ? 6 : ($period === 'month' ? 29 : 0);
        $startDate = $daysBack > 0
            ? date('Y-m-d', strtotime($date . " -{$daysBack} days"))
            : $date;
    
        // ─── Auto-sync: Ensure all completed sessions exist in payment_records ───
        try {
            $this->db->execute(
                "INSERT INTO dbo.payment_records (
                    id, session_id, amount_received, payment_method,
                    payment_reference, notes, status,
                    confirmed_by, confirmed_at, created_at
                )
                SELECT 
                    NEWID(), ds.id, ISNULL(ds.grand_total, 0), 
                    ISNULL(NULLIF(ds.payment_method, ''), 'Cash'),
                    ds.payment_reference, 
                    ISNULL(ds.payment_notes, 'Table Settlement'), 
                    'Completed',
                    ISNULL(
                        TRY_CAST(ds.payment_confirmed_by AS UNIQUEIDENTIFIER),
                        (SELECT TOP 1 id FROM dbo.users WHERE is_active = 1)
                    ),
                    ISNULL(ds.payment_confirmed_at, ISNULL(ds.closed_at, GETUTCDATE())),
                    ISNULL(ds.payment_confirmed_at, ISNULL(ds.closed_at, GETUTCDATE()))
                FROM dbo.dining_sessions ds
                WHERE ds.payment_status = 'Completed'
                  AND NOT EXISTS (
                      SELECT 1 FROM dbo.payment_records pr WHERE pr.session_id = ds.id
                  )"
            );
        } catch (\Throwable $e) {
            Logger::warning('Failed to sync completed sessions into payment_records: ' . $e->getMessage());
        }

        // ─── IST-aware date filter (UTC + 5:30 = IST) scoped to active tenant ───
        $tenantId = Auth::activeTenantId();
        $dateCondition = $daysBack > 0
            ? "CAST(DATEADD(MINUTE, 330, pr.confirmed_at) AS DATE) BETWEEN :start_date AND :end_date"
            : "CAST(DATEADD(MINUTE, 330, pr.confirmed_at) AS DATE) = :end_date";
        $dateParams = $daysBack > 0
            ? ['start_date' => $startDate, 'end_date' => $date, 'tid' => $tenantId]
            : ['end_date' => $date, 'tid' => $tenantId];

        $totals = $this->db->fetchOne(
            "SELECT
                COUNT(DISTINCT pr.session_id) AS session_count,
                ISNULL(SUM(CASE WHEN pr.status = 'Completed' THEN pr.amount_received ELSE 0 END), 0) AS total_collected,
                ISNULL(SUM(CASE WHEN pr.status = 'Refunded' THEN pr.amount_received ELSE 0 END), 0) AS total_refunded
             FROM dbo.payment_records pr
             JOIN dbo.dining_sessions ds ON ds.id = pr.session_id
             WHERE {$dateCondition}
               AND ds.tenant_id = :tid",
            $dateParams
        );

        $waivedCondition = $daysBack > 0
            ? "business_date BETWEEN :start_date AND :end_date"
            : "business_date = :end_date";
        $waived = (float) $this->db->fetchColumn(
            "SELECT ISNULL(SUM(grand_total), 0)
             FROM dbo.dining_sessions
             WHERE {$waivedCondition}
               AND payment_status = 'Waived'
               AND tenant_id = :tid",
            $dateParams
        );

        $byMethod = $this->db->fetchAll(
            "SELECT
                pr.payment_method AS method,
                COUNT(*) AS count,
                SUM(pr.amount_received) AS amount
             FROM dbo.payment_records pr
             JOIN dbo.dining_sessions ds ON ds.id = pr.session_id
             WHERE {$dateCondition}
               AND pr.status = 'Completed'
               AND ds.tenant_id = :tid
             GROUP BY pr.payment_method",
            $dateParams
        );

        $methodBreakdown = [];
        foreach ($byMethod as $row) {
            $methodBreakdown[$row['method']] = [
                'count'  => (int) $row['count'],
                'amount' => (float) $row['amount'],
            ];
        }

        return [
            'date'            => $date,
            'period'          => $period,
            'total_collected' => (float) $totals['total_collected'],
            'total_waived'    => $waived,
            'total_refunded'  => (float) $totals['total_refunded'],
            'by_method'       => $methodBreakdown,
            'session_count'   => (int) $totals['session_count'],
        ];
    }

    /**
     * Process a refund
     */
    public function refund(string $sessionId, string $reason, ?float $refundAmount): array
    {
        $session = $this->sessionService->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if ($session['payment_status'] !== PAYMENT_COMPLETED) {
            throw new RuntimeException(
                'Only completed payments can be refunded.',
                HTTP_CONFLICT
            );
        }

        $amount = $refundAmount ?? (float) $session['grand_total'];
        $confirmedBy = Auth::id();

        $refundRef = 'REFUND-' . date('YmdHis') . '-' .
                     substr(str_replace('-', '', generate_uuid()), 0, 6);

        $this->db->transaction(function () use ($sessionId, $amount, $reason, $confirmedBy, $refundRef) {

            // Update session status
            $this->db->execute(
                "UPDATE dbo.dining_sessions
                 SET payment_status = 'Refunded',
                     payment_notes = CONCAT(ISNULL(payment_notes, ''),
                                     ' | REFUND: ', :reason),
                     updated_at = GETUTCDATE()
                 WHERE id = :id",
                [
                    'id'     => $sessionId,
                    'reason' => $reason,
                ]
            );

            // Create refund record
            $this->db->execute(
                "INSERT INTO dbo.payment_records (
                    session_id, amount_received, payment_method,
                    payment_reference, notes, status,
                    confirmed_by, confirmed_at
                ) VALUES (
                    :sid, :amount, 'Refund',
                    :ref, :notes, 'Refunded',
                    :cby, GETUTCDATE()
                )",
                [
                    'sid'    => $sessionId,
                    'amount' => $amount,
                    'ref'    => $refundRef,
                    'notes'  => "Refund: {$reason}",
                    'cby'    => $confirmedBy,
                ]
            );

            $this->audit->log(
                'PAYMENT_REFUNDED',
                "Refund of {$amount} processed. Reason: {$reason}",
                $sessionId
            );
        });

        return [
            'success'    => true,
            'refund_ref' => $refundRef,
            'amount'     => $amount,
        ];
    }

    /**
     * Waive a bill (complimentary)
     */
    public function waive(string $sessionId, string $reason): array
    {
        $session = $this->sessionService->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        if ($session['payment_status'] === PAYMENT_COMPLETED) {
            throw new RuntimeException(
                'Cannot waive an already-paid session.',
                HTTP_CONFLICT
            );
        }

        $confirmedBy = Auth::id();

        $this->db->transaction(function () use ($session, $sessionId, $reason, $confirmedBy) {

            $this->db->execute(
                "UPDATE dbo.dining_sessions
                 SET status               = 'Closed',
                     payment_status       = 'Waived',
                     payment_notes        = :notes,
                     payment_confirmed_at = GETUTCDATE(),
                     payment_confirmed_by = :cby,
                     closed_at            = GETUTCDATE(),
                     updated_at           = GETUTCDATE()
                 WHERE id = :id",
                [
                    'id'    => $sessionId,
                    'notes' => "WAIVED: {$reason}",
                    'cby'   => $confirmedBy,
                ]
            );

            // Free the table
            $this->db->execute(
                "UPDATE dbo.tables
                 SET status = 'Available', updated_at = GETUTCDATE()
                 WHERE id = :tid",
                ['tid' => $session['table_id']]
            );

            $this->audit->log(
                'BILL_WAIVED',
                "Bill of {$session['grand_total']} waived. Reason: {$reason}",
                $sessionId
            );
        });

        return $this->sessionService->getById($sessionId);
    }

    /**
     * Get receipt data for a session
     */
    public function getReceipt(string $sessionId): array
    {
        $session = $this->sessionService->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }

        $bill = $this->sessionService->getBill($sessionId);
        $payment = $this->getBySession($sessionId);

        return [
            'session'        => $session,
            'bill'           => $bill,
            'payment'        => $payment,
            'invoice_number' => $session['busy_invoice_ref'] ?? 'PENDING',
        ];
    }

    /**
     * Customer-initiated payment submission.
     * Sets session to "Awaiting Confirmation" for accountant verification.
     */
    public function submitCustomerPayment(
        string $sessionId,
        string $customerMethod,
        float $amount,
        ?string $reference,
        ?string $notes
    ): array {
        $session = $this->sessionService->getById($sessionId);
        if (!$session) {
            throw new RuntimeException('Session not found.', HTTP_NOT_FOUND);
        }
        if ($session['payment_status'] === PAYMENT_COMPLETED) {
            throw new RuntimeException('Payment already completed.', HTTP_CONFLICT);
        }

        // Map customer method → accountant-side enum
        $methodMap = [
            'upi_gpay' => 'UPI', 'upi_phonepe' => 'UPI', 'upi_paytm' => 'UPI',
            'upi_bhim' => 'UPI', 'upi_other' => 'UPI', 'qr_scan' => 'UPI',
            'card' => 'Card', 'cash' => 'Cash',
        ];
        $accountantMethod = $methodMap[$customerMethod] ?? 'Cash';

        // Human-readable app label preserved in notes
        $labels = [
            'upi_gpay' => 'Google Pay', 'upi_phonepe' => 'PhonePe',
            'upi_paytm' => 'Paytm', 'upi_bhim' => 'BHIM', 'upi_other' => 'Other UPI',
            'qr_scan' => 'QR Scan', 'card' => 'Card', 'cash' => 'Cash',
        ];
        $customerApp = $labels[$customerMethod] ?? $customerMethod;

        $combinedNotes = "[Customer via {$customerApp}]";
        if (!empty($notes)) $combinedNotes .= " {$notes}";

        $this->db->execute(
            "UPDATE dbo.dining_sessions
                SET payment_status    = 'Partial',
                    payment_method    = :method,
                    payment_reference = :ref,
                    payment_notes     = :notes,
                    updated_at        = GETUTCDATE()
              WHERE id = :id",
            [
                'method' => $accountantMethod,
                'ref'    => $reference,
                'notes'  => $combinedNotes,
                'id'     => $sessionId,
            ]
        );

        try {
            (new NotificationService())->notifyPaymentSubmitted(
                $sessionId,
                $session['table_name'] ?? 'Table',
                $accountantMethod
            );
        } catch (\Throwable $e) {
            Logger::warning('Notify payment submitted failed: ' . $e->getMessage());
        }

        $this->audit->log(
            'PAYMENT_SUBMITTED_BY_CUSTOMER',
            "Session {$session['session_code']}: {$customerApp} — ₹" . number_format($amount, 2),
            $sessionId
        );

        return $this->sessionService->getById($sessionId);
    }
}