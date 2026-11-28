<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Response;
use App\Core\Auth;
use App\Services\NotificationService;

/**
 * Notification endpoints
 */
class NotificationController
{
    private NotificationService $service;

    public function __construct()
    {
        $this->service = new NotificationService();
    }

    /**
     * GET /api/notifications/unread
     */
    public function unread(): void
    {
        // Auto-check table inactivity (15m warning & 20m auto-release) on notification poll
        try {
            (new \App\Services\TableStatusService())->checkInactivityAndAutoRelease();
        } catch (\Throwable) {}

        $user = Auth::user();
        $role = $user['role'] ?? null;

        // Admin sees every staff-facing notification, not just ones targeted at "Admin"
        $notifications = $role === 'Admin'
            ? $this->service->getUnread(null)
            : $this->service->getUnread($role);

        Response::success($notifications);
    }

    /**
     * POST /api/notifications/{id}/read
     */
    public function markRead(string $id): void
    {
        $this->service->markAsRead($id);
        Response::success(null, 'Marked as read');
    }

    /**
     * POST /api/notifications/mark-all-read
     */
    public function markAllRead(): void
    {
        $user = Auth::user();
        $role = $user['role'] ?? null;
    
        $count = $role === 'Admin'
            ? $this->service->markAllAsRead(null)
            : $this->service->markAllAsRead($role);
    
        Response::success(['marked_count' => $count], "{$count} notifications marked as read");
    }

    /**
     * GET /api/notifications/session/{sessionId}
     * Customer-side (no auth needed).
     */
    public function forSession(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!Auth::authorizeSessionAccess($sessionId)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        $notifications = $this->service->getForSession($sessionId);
        $unread = $this->service->countUnreadForSession($sessionId);

        Response::success([
            'notifications' => $notifications,
            'unread_count'  => $unread,
        ]);
    }

    /**
     * POST /api/notifications/session/{sessionId}/mark-all-read
     */
    public function markAllReadForSession(string $sessionId): void
    {
        if (!is_valid_uuid($sessionId)) {
            Response::error('Invalid session ID.', HTTP_BAD_REQUEST);
            return;
        }

        if (!Auth::authorizeSessionAccess($sessionId)) {
            Response::unauthorized('Valid session token or staff authentication required.');
            return;
        }

        $this->service->markAllReadForSession($sessionId);
        Response::success(null, 'All notifications marked as read');
    }
}