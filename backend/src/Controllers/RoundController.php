<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Core\Auth;
use App\Services\RoundService;

/**
 * Order round endpoints
 */
class RoundController
{
    private RoundService $service;

    public function __construct()
    {
        $this->service = new RoundService();
    }

    /**
     * POST /api/rounds
     * Customer submits a new order round
     */
    public function create(): void
    {
        $body = Request::body();
        $validator = Validator::make($body, [
            'session_id'            => 'required|uuid',
            'items'                 => 'required|array|min:1',
            'special_instructions'  => 'string|max:500',
        ]);

        if ($validator->fails()) {
            Response::validationError(
                $validator->errors(),
                $validator->firstError() ?? 'Invalid order request'
            );
            return;
        }

        $data = $validator->validated();

        if (!Auth::authorizeSessionAccess($data['session_id'])) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        // Validate and normalize each item
        foreach ($data['items'] as $index => &$item) {
            // Pre-normalize types to avoid spurious validation failures
            if (isset($item['busy_item_id'])) {
                $item['busy_item_id'] = (string) $item['busy_item_id'];
            }
            if (!empty($item['quantity'])) {
                $item['quantity'] = (int) $item['quantity'];
            }
            if (isset($item['unit_price'])) {
                $item['unit_price'] = (float) $item['unit_price'];
            }
            if (empty($item['item_category'])) {
                $item['item_category'] = 'General';
            }

            $itemValidator = Validator::make($item, [
                'busy_item_id'  => 'required|string|max:50',
                'item_name'     => 'required|string|max:200',
                'item_category' => 'string|max:100',
                'unit_price'    => 'required|numeric|min:0',
                'quantity'      => 'required|integer|min:1|max:50',
            ]);

            if ($itemValidator->fails()) {
                Response::validationError(
                    ["items.{$index}" => $itemValidator->errors()],
                    "Item #" . ($index + 1) . ": " . ($itemValidator->firstError() ?? 'Invalid item')
                );
                return;
            }
        }
        unset($item);

        try {
            $instructions = !empty($data['special_instructions']) ? trim((string) $data['special_instructions']) : null;
            $round = $this->service->lockRound(
                $data['session_id'],
                $data['items'],
                $instructions
            );
            Response::success($round, 'Order submitted for approval', HTTP_CREATED);
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'LOCK_ROUND_FAILED'
            );
        } catch (\Throwable $e) {
            Response::error(
                'Failed to process order: ' . $e->getMessage(),
                HTTP_INTERNAL_ERROR,
                'LOCK_ROUND_ERROR'
            );
        }
    }

    /**
     * GET /api/rounds/{id}
     */
    public function show(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }

        $round = $this->service->getById($id);
        if (!$round) {
            Response::notFound('Round not found.');
            return;
        }

        if (!empty($round['session_id']) && !Auth::authorizeSessionAccess((string) $round['session_id'])) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        Response::success($round);
    }

    /**
     * GET /api/rounds/pending-approval
     */
    public function pendingApproval(): void
    {
        $filters = Request::only(['table_id', 'business_date']);
        $rounds = $this->service->getPendingApproval($filters);
        Response::success($rounds);
    }

    /**
     * POST /api/rounds/{id}/approve
     */
    public function approve(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }

        try {
            $round = $this->service->approveRound($id);
            Response::success($round, 'Round approved and sent to kitchen');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'APPROVE_FAILED'
            );
        }
    }

    /**
     * POST /api/rounds/{id}/reject
     */
    public function reject(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }
    
        $body   = Request::body();
        $reason = trim((string) ($body['rejection_reason'] ?? ''));
        $code   = trim((string) ($body['rejection_code'] ?? ''));
    
        if ($reason === '' || $code === '') {
            Response::error('Rejection reason and code are required.', HTTP_UNPROCESSABLE);
            return;
        }
    
        try {
            $round = $this->service->rejectRound($id, $reason, $code);   // ← removed Auth::guid()
            Response::success($round, 'Round rejected');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'REJECT_FAILED'
            );
        }
    }

    /**
     * PATCH /api/rounds/{id}/status
     * Kitchen staff / waiter updates status
     */
    public function updateStatus(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }

        $data = Validator::make(Request::body(), [
            'status' => 'required|string|in:Accepted,Preparing,Ready,Served',
        ])->validated();

        $user = \App\Core\Auth::user();
        if ($data['status'] === ROUND_SERVED && $user && ($user['role'] ?? '') === ROLE_KITCHEN) {
            Response::forbidden('Kitchen staff cannot mark orders as served. Orders must be served by a Waiter upon delivery.');
            return;
        }

        try {
            $round = $this->service->updateStatus($id, $data['status']);
            Response::success($round, "Round marked as {$data['status']}");
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'STATUS_UPDATE_FAILED'
            );
        }
    }
}