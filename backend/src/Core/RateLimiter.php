<?php

declare(strict_types=1);

namespace App\Core;

/**
 * IP-based rate limiter using file storage
 * Prevents DoS and brute force attacks
 */
class RateLimiter
{
    private const DEFAULT_MAX_REQUESTS = 300;   // per window
    private const DEFAULT_WINDOW = 60;          // seconds
    private const LOGIN_MAX_ATTEMPTS = 10;      // per window
    private const LOGIN_WINDOW = 300;           // 5 minutes
    private const CACHE_DIR = 'storage/cache/rate_limit';

    /**
     * Check rate limit for current request
     */
    public static function check(): void
    {
        $ip = self::getClientIp();

        // Skip rate limiting for local development if needed
        if (self::shouldSkip($ip)) return;

        $uri = $_SERVER['REQUEST_URI'] ?? '/';
        $isLoginAttempt = self::isLoginRequest($uri);

        // Stricter limits for login endpoints
        if ($isLoginAttempt) {
            self::enforceLimit(
                "login_{$ip}",
                self::LOGIN_MAX_ATTEMPTS,
                self::LOGIN_WINDOW,
                'Too many login attempts. Please try again in a few minutes.'
            );
        } else {
            // General API rate limit (allows override via RATE_LIMIT_MAX_REQUESTS env)
            $maxRequests = (int)($_ENV['RATE_LIMIT_MAX_REQUESTS'] ?? self::DEFAULT_MAX_REQUESTS);
            if ($maxRequests <= 0) $maxRequests = self::DEFAULT_MAX_REQUESTS;

            self::enforceLimit(
                "api_{$ip}",
                $maxRequests,
                self::DEFAULT_WINDOW,
                'Too many requests. Please slow down.'
            );
        }
    }

    /**
     * Enforce limit for a specific key
     */
    private static function enforceLimit(
        string $key,
        int $maxRequests,
        int $windowSeconds,
        string $message
    ): void {
        $cacheDir = BASE_PATH . '/' . self::CACHE_DIR;

        // Ensure cache directory exists
        if (!is_dir($cacheDir)) {
            @mkdir($cacheDir, 0755, true);
        }

        $cacheFile = $cacheDir . '/' . hash('sha256', $key) . '.json';
        $now = time();

        // Load existing data
        $data = ['requests' => [], 'first_seen' => $now];
        if (file_exists($cacheFile)) {
            $content = @file_get_contents($cacheFile);
            if ($content) {
                $decoded = json_decode($content, true);
                if (is_array($decoded)) {
                    $data = $decoded;
                }
            }
        }

        // Remove old requests outside window
        $cutoff = $now - $windowSeconds;
        $data['requests'] = array_filter(
            $data['requests'] ?? [],
            fn($ts) => $ts > $cutoff
        );

        $requestCount = count($data['requests']);

        // Check if limit exceeded
        if ($requestCount >= $maxRequests) {
            $oldestRequest = min($data['requests']);
            $retryAfter = ($oldestRequest + $windowSeconds) - $now;

            header('Retry-After: ' . max(1, $retryAfter));
            header('X-RateLimit-Limit: ' . $maxRequests);
            header('X-RateLimit-Remaining: 0');
            header('X-RateLimit-Reset: ' . ($oldestRequest + $windowSeconds));

            http_response_code(429);
            echo json_encode([
                'success'      => false,
                'message'      => $message,
                'code'         => 'RATE_LIMIT_EXCEEDED',
                'retry_after'  => $retryAfter,
            ]);
            exit;
        }

        // Record this request
        $data['requests'][] = $now;

        // Save back
        @file_put_contents($cacheFile, json_encode($data), LOCK_EX);

        // Set rate limit headers
        header('X-RateLimit-Limit: ' . $maxRequests);
        header('X-RateLimit-Remaining: ' . ($maxRequests - $requestCount - 1));
        header('X-RateLimit-Reset: ' . ($now + $windowSeconds));

        // Housekeeping: clean old cache files randomly (1% chance)
        if (rand(1, 100) === 1) {
            self::cleanOldCache($cacheDir);
        }
    }

    /**
     * Get client IP safely (prevents header spoofing unless behind a trusted proxy)
     */
    private static function getClientIp(): string
    {
        $remoteAddr = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
        $trustedProxies = array_filter(array_map('trim', explode(',', $_ENV['TRUSTED_PROXIES'] ?? '')));

        // If behind an explicitly trusted proxy, parse forwarded headers
        if (!empty($trustedProxies) && in_array($remoteAddr, $trustedProxies, true)) {
            $keys = [
                'HTTP_CF_CONNECTING_IP',
                'HTTP_X_FORWARDED_FOR',
                'HTTP_X_REAL_IP',
            ];

            foreach ($keys as $key) {
                if (!empty($_SERVER[$key])) {
                    $ips = explode(',', $_SERVER[$key]);
                    $ip = trim($ips[0]);
                    if (filter_var($ip, FILTER_VALIDATE_IP)) {
                        return $ip;
                    }
                }
            }
        }

        return filter_var($remoteAddr, FILTER_VALIDATE_IP) ? $remoteAddr : '0.0.0.0';
    }

    /**
     * Check if request is a login attempt
     */
    private static function isLoginRequest(string $uri): bool
    {
        $loginPaths = ['/api/auth/login', '/api/auth/change-password'];
        foreach ($loginPaths as $path) {
            if (strpos($uri, $path) !== false) return true;
        }
        return false;
    }

    /**
     * Skip rate limiting for certain scenarios
     */
    private static function shouldSkip(string $ip): bool
    {
        // Skip for whitelisted IPs
        $whitelist = explode(',', $_ENV['RATE_LIMIT_WHITELIST'] ?? '');
        $whitelist = array_filter(array_map('trim', $whitelist));

        if (in_array($ip, $whitelist, true)) return true;

        // Auto-skip localhost in development
        $env = strtolower($_ENV['APP_ENV'] ?? 'development');
        if ($env === 'development' || $env === 'local') {
            if (in_array($ip, ['127.0.0.1', '::1', '0.0.0.0', 'localhost'], true)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Clean up old cache files (older than 1 hour)
     */
    private static function cleanOldCache(string $cacheDir): void
    {
        try {
            $cutoff = time() - 3600;
            $files = glob($cacheDir . '/*.json');
            if (!$files) return;

            foreach ($files as $file) {
                if (@filemtime($file) < $cutoff) {
                    @unlink($file);
                }
            }
        } catch (\Throwable $e) {
            // Silent — don't let cleanup break requests
        }
    }
}