<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Core\Auth;
use App\Core\Logger;
use App\Core\Database;
use App\Services\SessionService;
use App\Services\RoundService;

/**
 * Dining session endpoints
 */
class SessionController
{
    private SessionService $service;
    private RoundService $roundService;
    private Database $db;                       // ← ADDED

    public function __construct()
    {
        $this->service      = new SessionService();
        $this->roundService = new RoundService();
        $this->db           = Database::getInstance();   // ← ADDED
    }

    /**
     * GET /api/sessions/lookup
     */
    public function lookup(): void
    {
        $query = Request::query();
        $phone = !empty($query['phone']) ? normalize_phone($query['phone']) : null;
        if (!$phone || !preg_match('/^[6-9]\d{9}$/', $phone)) {
            Response::error('Valid 10-digit phone number is required', HTTP_UNPROCESSABLE);
            return;
        }

        $tableId = !empty($query['table_id']) ? (string) $query['table_id'] : null;
        $businessDate = !empty($query['business_date']) ? (string) $query['business_date'] : null;

        $session = $this->service->lookup($tableId, $phone, $businessDate);

        if ($session) {
            $session['session_token'] = Auth::generateCustomerSessionToken($session);
        }

        Response::success($session, $session ? 'Active session restored' : 'No active session');
    }

    /**
     * GET /api/customer/orders?phone=9876543210
     */
    public function customerOrderHistory(): void
    {
        $query = Request::query();
        $phone = !empty($query['phone']) ? normalize_phone($query['phone']) : null;
        if (!$phone || !preg_match('/^[6-9]\d{9}$/', $phone)) {
            Response::error('Valid 10-digit phone number is required', HTTP_UNPROCESSABLE);
            return;
        }

        $result = $this->service->getCustomerOrderHistory($phone);
        Response::success($result);
    }

    /**
     * DELETE /api/customer/orders/{id}?phone=9876543210
     */
    public function deleteCustomerOrderHistory(string $id): void
    {
        $query = Request::query();
        $body = Request::json() ?? Request::body();
        $phone = !empty($query['phone']) ? $query['phone'] : ($body['phone'] ?? null);
        $phone = $phone ? normalize_phone($phone) : null;

        if (!$phone) {
            Response::error('Customer phone number is required to delete history', HTTP_UNPROCESSABLE);
            return;
        }

        $deleted = $this->service->deleteCustomerOrderHistory($id, $phone);
        Response::success(['deleted' => $deleted], 'Order history item removed');
    }

    /**
     * POST /api/customer/orders/clear
     */
    public function clearCustomerOrderHistory(): void
    {
        $body = Request::json() ?? Request::body();
        $phone = !empty($body['phone']) ? normalize_phone($body['phone']) : null;

        if (!$phone) {
            Response::error('Customer phone number is required', HTTP_UNPROCESSABLE);
            return;
        }

        $cleared = $this->service->clearCustomerOrderHistory($phone);
        Response::success(['cleared' => $cleared], 'All past order history cleared');
    }

    /**
     * POST /api/sessions
     */
    public function create(): void
    {
        $body = Request::body();

        if (empty($body['table_id'])) {
            Response::error('Table ID is required', HTTP_UNPROCESSABLE);
            return;
        }
        if (empty($body['customer_name'])) {
            Response::error('Customer name is required', HTTP_UNPROCESSABLE);
            return;
        }
        if (empty($body['customer_phone'])) {
            Response::error('Phone number is required', HTTP_UNPROCESSABLE);
            return;
        }

        $customerPhone = normalize_phone($body['customer_phone']);
        if (!preg_match('/^[6-9]\d{9}$/', $customerPhone)) {
            Response::error('Please enter a valid 10-digit Indian mobile number', HTTP_UNPROCESSABLE);
            return;
        }

        if (empty($body['business_date'])) {
            Response::error('Business date is required', HTTP_UNPROCESSABLE);
            return;
        }

        try {
            $session = $this->service->lookupOrCreate(
                $body['table_id'],
                sanitize_string($body['customer_name']),
                $customerPhone,
                $body['business_date']
            );

            $isNew = $session['is_new'] ?? false;
            $session['session_token'] = Auth::generateCustomerSessionToken($session);
            Response::success(
                $session,
                $isNew ? 'Session created' : 'Session resumed',
                $isNew ? HTTP_CREATED : HTTP_OK
            );
        } catch (\Throwable $e) {
            Logger::error('Session create failed', [
                'error'    => $e->getMessage(),
                'code'     => $e->getCode(),
                'table_id' => $body['table_id'] ?? 'unknown',
            ]);

            $httpCode = (int) $e->getCode();
            if ($httpCode < 100 || $httpCode > 599) {
                $httpCode = HTTP_INTERNAL_ERROR;
            }

            Response::error(
                'Could not start your session: ' . $e->getMessage(),
                $httpCode,
                'SESSION_ERROR'
            );
        }
    }

    /**
     * GET /api/sessions
     */
    public function index(): void
    {
        [$page, $perPage] = array_values(Request::pagination(20));

        $filters = Request::only([
            'status', 'table_id', 'business_date', 'payment_status', 'search',
        ]);

        $result = $this->service->getAll($filters, $page, $perPage);

        Response::paginated($result['sessions'], $result['total'], $page, $perPage);
    }

    /**
     * GET /api/sessions/active
     */
    public function active(): void
    {
        $sessions = $this->service->getActive();
        Response::success($sessions);
    }

    /**
     * GET /api/sessions/{id}
     */
    public function show(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!Auth::authorizeSessionAccess($id)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        // Auto-check table inactivity on session fetch
        try {
            (new \App\Services\TableStatusService())->checkInactivityAndAutoRelease();
        } catch (\Throwable) {}

        $session = $this->service->getById($id);
        if (!$session) {
            Response::notFound('Session not found.');
            return;
        }

        Response::success($session);
    }

    /**
     * GET /api/sessions/{id}/bill
     */
    public function bill(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!Auth::authorizeSessionAccess($id)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        try {
            $bill = $this->service->getBill($id);
            Response::success($bill);
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_NOT_FOUND
            );
        }
    }

    /**
     * POST /api/sessions/{id}/request-bill
     */
    public function requestBill(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!Auth::authorizeSessionAccess($id)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        try {
            $session = $this->service->requestBill($id);
            Response::success($session, 'Bill requested successfully');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'REQUEST_BILL_FAILED'
            );
        }
    }

    /**
     * POST /api/sessions/{id}/cancel
     */
    public function cancel(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        $data = Validator::make(Request::body(), [
            'reason' => 'required|string|min:5|max:500',
        ])->validated();

        try {
            $session = $this->service->cancel($id, $data['reason']);
            Response::success($session, 'Session cancelled');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'CANCEL_FAILED'
            );
        }
    }

    /**
     * POST /api/sessions/{id}/archive
     */
    public function archive(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $session = $this->service->archive($id);
            Response::success($session, 'Session archived');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'ARCHIVE_FAILED'
            );
        }
    }

    /**
     * GET /api/sessions/{id}/rounds
     * Returns all order rounds for a dining session, with their items.
     */
    public function rounds(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!Auth::authorizeSessionAccess($id)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        try {
            // 1. Verify session exists
            $session = $this->db->fetchOne(
                "SELECT id FROM dbo.dining_sessions WHERE id = :sid",
                ['sid' => $id]
            );

            if (!$session) {
                Response::notFound('Session not found.');
                return;
            }

            // 2. Fetch all rounds for this session
            $rounds = $this->db->fetchAll(
                "SELECT
                    r.id,
                    r.round_code,
                    r.session_id,
                    r.round_number,
                    r.status,
                    r.special_instructions,
                    r.rejection_reason,
                    r.rejection_code,
                    r.rejected_by,
                    r.approved_by,
                    r.round_subtotal,
                    r.busy_sync_status,
                    r.busy_sync_error,
                    r.busy_synced_at,
                    r.locked_at,
                    r.approved_at,
                    r.rejected_at,
                    r.kitchen_accepted_at,
                    r.prepared_at,
                    r.ready_at,
                    r.served_at,
                    r.created_at,
                    r.updated_at
                 FROM dbo.order_rounds r
                 WHERE r.session_id = :sid
                 ORDER BY r.round_number ASC",
                ['sid' => $id]
            );

            if (empty($rounds)) {
                Response::success([]);
                return;
            }

            // 3. Fetch all items for these rounds in a single query
            $roundIds     = array_column($rounds, 'id');
            $placeholders = [];
            $params       = [];
            foreach ($roundIds as $i => $rid) {
                $key            = "rid{$i}";
                $placeholders[] = ":{$key}";
                $params[$key]   = $rid;
            }

            $items = $this->db->fetchAll(
                "SELECT
                    i.id,
                    i.round_id,
                    i.busy_item_id,
                    i.item_name,
                    i.item_category,
                    i.unit_price,
                    i.quantity,
                    i.line_total,
                    i.item_notes,
                    i.is_vegetarian,
                    i.image_url,
                    i.created_at
                 FROM dbo.round_items i
                 WHERE i.round_id IN (" . implode(',', $placeholders) . ")
                 ORDER BY i.created_at ASC",
                $params
            );

            // 4. Group items by round_id
            $itemsByRound = [];
            foreach ($items as $item) {
                $itemsByRound[$item['round_id']][] = $item;
            }

            // 5. Attach items + normalize numerics
            foreach ($rounds as &$round) {
                $round['items']          = $itemsByRound[$round['id']] ?? [];
                $round['item_count']     = count($round['items']);
                $round['round_subtotal'] = (float) $round['round_subtotal'];
                $round['round_number']   = (int)   $round['round_number'];

                foreach ($round['items'] as &$it) {
                    $it['unit_price']    = (float) $it['unit_price'];
                    $it['line_total']    = (float) $it['line_total'];
                    $it['quantity']      = (int)   $it['quantity'];
                    $it['is_vegetarian'] = (bool)  $it['is_vegetarian'];
                }
                unset($it);
            }
            unset($round);

            Response::success($rounds);
        } catch (\Throwable $e) {
            Logger::error(
                'SessionController::rounds failed: ' . $e->getMessage() .
                ' | id=' . $id
            );
            Response::error(
                'Failed to load rounds: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR
            );
        }
    }

    /**
     * POST /api/sessions/{id}/leave
     * Customer leaves table / finishes dining.
     * Marks session closed and frees table.
     */
    public function leave(string $id): void
    {
        try {
            $result = $this->service->leaveTable($id);
            Response::success($result, 'Table departed successfully');
        } catch (\Throwable $e) {
            Logger::error('Leave table failed', ['session_id' => $id, 'error' => $e->getMessage()]);
            Response::error($e->getMessage(), (int) $e->getCode() ?: HTTP_INTERNAL_ERROR);
        }
    }
}