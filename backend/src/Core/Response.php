<?php

declare(strict_types=1);

namespace App\Core;

/**
 * Standard HTTP JSON response helper with safety guarantees
 */
class Response
{
    public static function success(
        mixed $data = null,
        string $message = 'Success',
        int $status = HTTP_OK,
        ?array $meta = null
    ): void {
        self::send([
            'success' => true,
            'message' => $message,
            'data'    => $data,
            'meta'    => $meta,
        ], $status);
    }

    public static function error(
        string $message,
        int $status = HTTP_BAD_REQUEST,
        ?string $code = null,
        ?array $errors = null
    ): void {
        // Sanitize message to prevent XSS
        $message = self::sanitizeMessage($message);

        self::send([
            'success' => false,
            'message' => $message,
            'code'    => $code,
            'errors'  => $errors,
        ], $status);
    }

    public static function validationError(
        array $errors,
        string $message = 'Validation failed'
    ): void {
        self::error($message, HTTP_UNPROCESSABLE, 'VALIDATION_ERROR', $errors);
    }

    public static function unauthorized(string $message = 'Unauthorized'): void
    {
        self::error($message, HTTP_UNAUTHORIZED, 'UNAUTHORIZED');
    }

    public static function forbidden(string $message = 'Access denied'): void
    {
        self::error($message, HTTP_FORBIDDEN, 'FORBIDDEN');
    }

    public static function notFound(string $message = 'Resource not found'): void
    {
        self::error($message, HTTP_NOT_FOUND, 'NOT_FOUND');
    }

    public static function serverError(string $message = 'Internal server error'): void
    {
        self::error($message, HTTP_INTERNAL_ERROR, 'INTERNAL_ERROR');
    }

    /**
     * Send arbitrary JSON payload or fallback
     */
    public static function json(mixed $data, int $status = HTTP_OK): void
    {
        if (is_array($data)) {
            self::send($data, $status);
        } else {
            self::send(['data' => $data], $status);
        }
    }

    public static function paginated(
        array $data,
        int $total,
        int $page,
        int $perPage,
        string $message = 'Success'
    ): void {
        $lastPage = (int) ceil($total / max(1, $perPage));
        self::success(
            $data,
            $message,
            HTTP_OK,
            [
                'total'        => $total,
                'per_page'     => $perPage,
                'current_page' => $page,
                'last_page'    => $lastPage,
                'from'         => max(0, ($page - 1) * $perPage + 1),
                'to'           => min($page * $perPage, $total),
            ]
        );
    }

    /**
     * Send raw JSON response with safety guarantees
     */
    public static function send(array $payload, int $status = HTTP_OK): void
    {
        try {
            $payload = self::cleanPayload($payload);

            // ✅ NEW — Normalize all datetime fields to ISO 8601 UTC
            // Ensures frontend always receives "2025-01-20T07:15:00Z" format
            // (prevents timezone bugs like 330-minute wait timer)
            if (function_exists('normalize_timestamps')) {
                $payload = normalize_timestamps($payload);
            }

            if (!headers_sent()) {
                http_response_code($status);
                header('Content-Type: application/json; charset=utf-8');
                header('X-Response-Time: ' . response_time_ms() . 'ms');
            }

            $json = json_encode(
                $payload,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PARTIAL_OUTPUT_ON_ERROR
            );

            if ($json === false) {
                // JSON encoding failed - send minimal error response
                if (!headers_sent()) {
                    http_response_code(500);
                }
                echo '{"success":false,"message":"Response encoding error"}';
            } else {
                echo $json;
            }
        } catch (\Throwable $e) {
            // Absolute last-resort fallback
            if (!headers_sent()) {
                http_response_code(500);
                header('Content-Type: application/json');
            }
            echo '{"success":false,"message":"Response error"}';
        } finally {
            if (!defined('RMS_TEST_MODE')) {
                exit;
            }
        }
    }

    /**
     * Remove null values for cleaner responses
     */
    private static function cleanPayload(array $payload): array
    {
        return array_filter(
            $payload,
            fn($v) => $v !== null
        );
    }

    /**
     * Sanitize error messages
     */
    private static function sanitizeMessage(string $message): string
    {
        // Remove potentially dangerous content
        $message = strip_tags($message);
        // Limit length
        if (strlen($message) > 500) {
            $message = substr($message, 0, 497) . '...';
        }
        return $message;
    }
}