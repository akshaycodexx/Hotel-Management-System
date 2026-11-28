<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Services\PaymentService;

/**
 * Payment endpoints
 */
class PaymentController
{
    private PaymentService $service;

    public function __construct()
    {
        $this->service = new PaymentService();
    }

    /**
     * POST /api/payments/{sessionId}/confirm
     */
    public function confirm(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        $data = Validator::make(Request::body(), [
            'amount_received'   => 'required|numeric|min:0',
            'payment_method'    => 'required|string|in:Cash,Card,UPI,Online,Mixed',
            'payment_reference' => 'string|max:200',
            'notes'             => 'string|max:500',
        ])->validated();

        try {
            $result = $this->service->confirmPayment(
                $sessionId,
                (float) $data['amount_received'],
                $data['payment_method'],
                $data['payment_reference'] ?? null,
                $data['notes'] ?? null
            );
            Response::success($result, 'Payment confirmed');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'PAYMENT_FAILED'
            );
        }
    }

    /**
     * GET /api/payments/{sessionId}
     */
    public function show(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        $payment = $this->service->getBySession($sessionId);
        Response::success($payment);
    }

    /**
     * GET /api/payments
     */
    public function index(): void
    {
        [$page, $perPage] = array_values(Request::pagination(20));

        $filters = Request::only([
            'status', 'payment_method', 'date_from', 'date_to', 'search',
        ]);

        $result = $this->service->getHistory($filters, $page, $perPage);

        Response::send([
            'success'      => true,
            'data'         => $result['payments'],
            'total'        => $result['total'],
            'total_amount' => $result['total_amount'],
            'meta'         => [
                'current_page' => $page,
                'per_page'     => $perPage,
                'total'        => $result['total'],
                'last_page'    => (int) ceil($result['total'] / $perPage),
            ],
        ]);
    }

    /**
     * GET /api/payments/summary
     */
    public function summary(): void
    {
        $date = Request::query('date');
        $period = Request::query('period', 'today');
        $summary = $this->service->getDailySummary($date, is_string($period) ? $period : 'today');
        Response::success($summary);
    }

    /**
     * POST /api/payments/{sessionId}/refund
     */
    public function refund(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        $data = Validator::make(Request::body(), [
            'reason'        => 'required|string|min:5|max:500',
            'refund_amount' => 'numeric|min:0',
        ])->validated();

        try {
            $result = $this->service->refund(
                $sessionId,
                $data['reason'],
                isset($data['refund_amount']) ? (float) $data['refund_amount'] : null
            );
            Response::success($result, 'Refund processed');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'REFUND_FAILED'
            );
        }
    }

    /**
     * POST /api/payments/{sessionId}/waive
     */
    public function waive(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        $data = Validator::make(Request::body(), [
            'reason' => 'required|string|min:5|max:500',
        ])->validated();

        try {
            $session = $this->service->waive($sessionId, $data['reason']);
            Response::success($session, 'Bill waived');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'WAIVE_FAILED'
            );
        }
    }

    /**
     * GET /api/payments/{sessionId}/receipt
     */
    public function receipt(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!\App\Core\Auth::authorizeSessionAccess($sessionId)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        try {
            $receipt = $this->service->getReceipt($sessionId);
            Response::success($receipt);
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_NOT_FOUND);
        }
    }

    /**
     * POST /api/payments/{sessionId}/submit
     * Customer-initiated payment submission (self-service).
     * Marks session as "Awaiting Confirmation" for accountant to verify.
     */
    public function submit(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!\App\Core\Auth::authorizeSessionAccess($sessionId)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }
    
        $data = Validator::make(Request::body(), [
            'method'    => 'required|string|in:upi_gpay,upi_phonepe,upi_paytm,upi_bhim,upi_other,qr_scan,card,cash',
            'amount'    => 'required|numeric|min:0.01',
            'reference' => 'string|max:200',
            'notes'     => 'string|max:500',
        ])->validated();
    
        try {
            $session = $this->service->submitCustomerPayment(
                $sessionId,
                $data['method'],
                (float) $data['amount'],
                $data['reference'] ?? null,
                $data['notes'] ?? null
            );
            Response::success(['session' => $session], 'Payment submitted for verification');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'SUBMIT_FAILED'
            );
        }
    }
}