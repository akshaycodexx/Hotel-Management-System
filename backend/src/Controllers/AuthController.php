<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Request;
use App\Core\Response;
use App\Core\Validator;
use App\Core\Auth;
use App\Core\Logger;
use App\Services\AuthService;
use App\Services\TenantService;

/**
 * Authentication controller
 */
class AuthController
{
    private AuthService $service;

    public function __construct()
    {
        $this->service = new AuthService();
    }

    /**
     * POST /auth/login
     */
    public function login(): void
    {
        $body = Request::body();
        $username = trim((string) ($body['username'] ?? ''));
        $password = (string) ($body['password'] ?? '');
    
        if ($username === '' || $password === '') {
            Response::error('Username and password are required.', HTTP_UNPROCESSABLE);
            return;
        }
    
        try {
            $result = $this->service->login($username, $password);
            Response::success($result, 'Login successful');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_UNAUTHORIZED,
                'LOGIN_FAILED'
            );
        } catch (\Throwable $e) {
            \App\Core\Logger::error('Login fatal: ' . $e->getMessage(), [
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'trace' => $e->getTraceAsString(),
            ]);
            $msg = (($_ENV['APP_DEBUG'] ?? 'false') === 'true')
                ? 'Login system error: ' . $e->getMessage()
                : 'Authentication service temporarily unavailable. Please try again.';
            Response::error(
                $msg,
                HTTP_INTERNAL_ERROR,
                'LOGIN_SYSTEM_ERROR'
            );
        }
    }

    /**
     * POST /auth/logout
     */
    public function logout(): void
    {
        $this->service->logout();
        Response::success(null, 'Logged out successfully');
    }

    /**
     * GET /auth/me
     */
    public function me(): void
    {
        $user = Auth::user();
        if (!$user) {
            Response::unauthorized();
            return;
        }

        $fullUser = $this->service->getUser($user['id']);
        Response::success($fullUser, 'Current user');
    }

    /**
     * POST /auth/refresh
     */
    public function refresh(): void
    {
        $user = Auth::user();
        if (!$user) {
            Response::unauthorized();
            return;
        }

        if (Auth::isImpersonating()) {
            Response::forbidden('Impersonation sessions cannot be refreshed. Exit and re-enter from SuperAdmin Dashboard.');
            return;
        }

        $tokenData = Auth::generateToken($user);
        Response::success([
            'token'      => $tokenData['token'],
            'expires_at' => $tokenData['expires_at'],
        ], 'Token refreshed');
    }

    /**
     * POST /auth/impersonation/exit
     * Exits SuperAdmin impersonation, revokes impersonation JTI, and restores verified SuperAdmin session.
     */
    public function exitImpersonation(): void
    {
        try {
            $tenantService = new TenantService();
            $result = $tenantService->exitImpersonation();
            Response::success($result, 'Exited restaurant inspection mode');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_FORBIDDEN,
                'EXIT_IMPERSONATION_FAILED'
            );
        } catch (\Throwable $e) {
            Logger::error('exitImpersonation error: ' . $e->getMessage());
            Response::error('Failed to exit impersonation session.', HTTP_INTERNAL_ERROR);
        }
    }

    /**
     * POST /auth/change-password
     */
    public function changePassword(): void
    {
        $user = Auth::user();
        if (!$user) {
            Response::unauthorized();
            return;
        }

        $data = Validator::make(Request::body(), [
            'current_password' => 'required|string|min:1',
            'new_password'     => 'required|string|min:6|max:100',
            'confirm_password' => 'required|string|min:6|max:100',
        ])->validated();

        if ($data['new_password'] !== $data['confirm_password']) {
            Response::validationError([
                'confirm_password' => ['Passwords do not match.'],
            ]);
            return;
        }

        try {
            $this->service->changePassword(
                $user['id'],
                $data['current_password'],
                $data['new_password']
            );
            Response::success(null, 'Password changed successfully');
        } catch (\RuntimeException $e) {
            Response::error(
                $e->getMessage(),
                $e->getCode() ?: HTTP_BAD_REQUEST,
                'CHANGE_PASSWORD_FAILED'
            );
        }
    }
}