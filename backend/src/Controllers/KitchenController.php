<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Core\Database;
use App\Core\Logger;
use App\Services\KitchenService;
use App\Services\RoundService;
use App\Services\NotificationService;

/**
 * Kitchen operations endpoints
 */
class KitchenController
{
    private KitchenService $service;
    private RoundService $roundService;

    public function __construct()
    {
        $this->service = new KitchenService();
        $this->roundService = new RoundService();
    }

    /** GET /api/kitchen/queue */
    public function queue(): void
    {
        $filters = Request::only(['status_filter', 'table_id']);
        $orders = $this->service->getQueue($filters);
        Response::success($orders);
    }

    /** GET /api/kitchen/stats */
    public function stats(): void
    {
        $stats = $this->service->getStats();
        Response::success($stats);
    }

    /** POST /api/kitchen/rounds/{id}/accept */
    public function accept(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            $round = $this->roundService->updateStatus($id, ROUND_ACCEPTED);
            Response::success(['success' => true, 'round' => $round], 'Round accepted');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /** POST /api/kitchen/rounds/{id}/preparing */
    public function preparing(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            $round = $this->roundService->updateStatus($id, ROUND_PREPARING);
            $this->notifyCustomer($id, 'preparing');
            Response::success(['success' => true, 'round' => $round], 'Marked as preparing');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /** POST /api/kitchen/rounds/{id}/ready */
    public function ready(string $id): void
    {
        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            $round = $this->roundService->updateStatus($id, ROUND_READY);
            $this->notifyCustomer($id, 'ready');
            Response::success(['success' => true, 'round' => $round], 'Marked as ready');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    /** POST /api/kitchen/rounds/{id}/served */
    public function served(string $id): void
    {
        $user = \App\Core\Auth::user();
        if ($user && ($user['role'] ?? '') === ROLE_KITCHEN) {
            Response::forbidden('Kitchen staff cannot mark orders as served. Orders must be served by a Waiter upon delivery.');
            return;
        }

        if (!is_valid_uuid($id)) {
            Response::error('Invalid round ID.', HTTP_BAD_REQUEST);
            return;
        }
        try {
            $round = $this->roundService->updateStatus($id, ROUND_SERVED);
            $this->notifyCustomer($id, 'served');
            Response::success(['success' => true, 'round' => $round], 'Marked as served');
        } catch (\RuntimeException $e) {
            Response::error($e->getMessage(), $e->getCode() ?: HTTP_BAD_REQUEST);
        }
    }

    private function primaryRole($user): string
    {
        $roles = (array) ($user->roles ?? []);
        foreach (['kitchen', 'waiter', 'admin', 'manager'] as $r) {
            if (in_array($r, $roles))
                return $r;
        }
        return 'staff';
    }

    /** GET /api/kitchen/history */
    public function history(): void
    {
        $filters = Request::only(['business_date', 'table_id']);
        $limit = (int) Request::query('limit', 100);
        $history = $this->service->getHistory($filters, min($limit, 500));
        Response::success($history);
    }

    // ═══════════════════════════════════════════════════════════
    // PRIVATE
    // ═══════════════════════════════════════════════════════════

    /**
     * Notify customer of kitchen status change.
     * Always fetches session_id + round_number fresh from DB —
     * bulletproof against any updateStatus() return shape.
     */
    private function notifyCustomer(string $roundId, string $event): void
    {
        try {
            $db = Database::getInstance();
            $meta = $db->fetchOne(
                "SELECT session_id, round_number
                 FROM dbo.order_rounds
                 WHERE id = :id",
                ['id' => $roundId]
            );

            if (!$meta || empty($meta['session_id'])) {
                error_log("[KITCHEN notify:{$event}] No session_id for round {$roundId}");
                return;
            }

            $sessionId = (string) $meta['session_id'];
            $roundNum = (int) $meta['round_number'];
            $svc = new NotificationService();

            switch ($event) {
                case 'preparing':
                    $svc->notifyOrderPreparing($sessionId, $roundNum);
                    break;
                case 'ready':
                    $svc->notifyOrderReady($sessionId, $roundNum);
                    break;
                case 'served':
                    $svc->notifyOrderServed($sessionId, $roundNum);
                    break;
            }

            error_log("[KITCHEN notify:{$event}] Created for session={$sessionId} round=#{$roundNum}");
        } catch (\Throwable $e) {
            Logger::warning("Notify {$event} failed: " . $e->getMessage());
            error_log("[KITCHEN notify:{$event}] ERROR: " . $e->getMessage());
        }
    }
}