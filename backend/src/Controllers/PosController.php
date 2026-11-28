<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Logger;
use App\Services\PosService;
use Throwable;

/**
 * POS Ordering & Counter Settlement Controller
 * Protected by AuthMiddleware + AdminOrAccountant.
 */
class PosController
{
    private PosService $service;

    public function __construct()
    {
        $this->service = new PosService();
    }

    /**
     * GET /api/pos/bootstrap
     */
    public function bootstrap(): void
    {
        try {
            Response::success($this->service->bootstrap());
        } catch (Throwable $e) {
            Logger::error('PosController::bootstrap failed: ' . $e->getMessage());
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * GET /api/pos/frequently-ordered?limit=50
     */
    public function frequentlyOrdered(): void
    {
        try {
            $limit = max(1, min(100, (int) Request::query('limit', 50)));
            Response::success($this->service->getFrequentlyOrderedItems($limit));
        } catch (Throwable $e) {
            Logger::error('PosController::frequentlyOrdered failed: ' . $e->getMessage());
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * GET /api/pos/customer-lookup?phone=...
     */
    public function customerLookup(): void
    {
        $phone = (string) Request::query('phone', '');
        try {
            $customer = $this->service->lookupCustomerByPhone($phone);
            Response::success($customer);
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * POST /api/pos/orders
     */
    public function createOrder(): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $idempotencyKey = Request::header('X-Idempotency-Key');
            $result = $this->service->createOrder($body, $idempotencyKey);
            $status = !empty($result['idempotent_replay']) ? HTTP_OK : HTTP_CREATED;
            Response::success($result, !empty($result['settlement']) ? 'Order placed & settled' : 'Order sent to kitchen', $status);
        } catch (Throwable $e) {
            Logger::warning('PosController::createOrder error: ' . $e->getMessage());
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * GET /api/pos/sessions/{id}/running
     */
    public function runningSession(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            Response::success($this->service->getRunningSession($id));
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * POST /api/pos/sessions/{id}/print-bill
     */
    public function printBill(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            Response::success($this->service->printProformaBill($id), 'Proforma bill generated');
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * POST /api/pos/sessions/{id}/shift-table
     */
    public function shiftTable(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }
        $body = (array) (Request::json() ?? Request::body() ?? []);
        $targetTableId = (string) ($body['target_table_id'] ?? '');
        if (!is_valid_uuid($targetTableId)) {
            Response::error('Valid target_table_id is required.', HTTP_UNPROCESSABLE);
            return;
        }
        try {
            Response::success($this->service->shiftTable($id, $targetTableId), 'Table shifted successfully');
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * POST /api/pos/sessions/{id}/settle
     */
    public function settleSession(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            Response::success($this->service->settleSession($id, $body), 'Payment settled successfully');
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * GET /api/pos/live-orders
     */
    public function liveOrders(): void
    {
        try {
            Response::success($this->service->getLiveOrders());
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * GET /api/pos/history
     */
    public function history(): void
    {
        try {
            $filters = Request::only([
                'search',
                'date',
                'date_from',
                'date_to',
                'month',
                'year',
                'time_from',
                'time_to',
                'payment_method',
                'order_type',
                'payment_status',
                'page',
                'per_page',
            ]);
            Response::success($this->service->getOrderHistory($filters));
        } catch (Throwable $e) {
            Logger::error('PosController::history failed: ' . $e->getMessage());
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * POST /api/pos/sessions/{id}/complete
     * Mark rounds served/handed over and release any booked table once paid.
     */
    public function completeSession(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            $markServed = array_key_exists('mark_served', $body) ? (bool) $body['mark_served'] : true;
            $freeTable = array_key_exists('free_table', $body) ? (bool) $body['free_table'] : true;
            Response::success(
                $this->service->completePosOrder($id, $markServed, $freeTable),
                'POS order updated'
            );
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * POST /api/pos/sessions/{id}/reprint
     */
    public function recordReprint(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            Response::success($this->service->recordReceiptReprint($id));
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * GET /api/pos/held-orders
     */
    public function listHeldOrders(): void
    {
        try {
            Response::success($this->service->listHeldOrders());
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * POST /api/pos/held-orders
     */
    public function holdOrder(): void
    {
        try {
            $body = (array) (Request::json() ?? Request::body() ?? []);
            Response::success($this->service->holdOrder($body), 'Order parked', HTTP_CREATED);
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    /**
     * DELETE /api/pos/held-orders/{id}
     */
    public function deleteHeldOrder(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid held order ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            Response::success($this->service->deleteHeldOrder($id), 'Held order removed');
        } catch (Throwable $e) {
            Response::error($e->getMessage(), $this->httpCode($e));
        }
    }

    private function httpCode(Throwable $e): int
    {
        $code = (int) $e->getCode();
        return ($code >= 400 && $code <= 599) ? $code : HTTP_BAD_REQUEST;
    }
}
