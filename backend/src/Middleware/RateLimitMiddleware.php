<?php

declare(strict_types=1);

namespace App\Middleware;

use App\Core\Response;
use App\Core\Logger;

/**
 * IP & Endpoint Rate Limiting Middleware
 */
class RateLimitMiddleware
{
    private int $maxAttempts;
    private int $decaySeconds;
    private string $cacheDir;

    public function __construct(int $maxAttempts = 10, int $decaySeconds = 60)
    {
        $this->maxAttempts = $maxAttempts;
        $this->decaySeconds = $decaySeconds;
        $this->cacheDir = BASE_PATH . '/storage/cache/rate_limits';

        if (!is_dir($this->cacheDir)) {
            @mkdir($this->cacheDir, 0777, true);
        }
    }

    public function handle(callable $next): void
    {
        $ip = client_ip();
        $uri = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?? '';
        $hashKey = md5($ip . '_' . $uri);
        $file = $this->cacheDir . '/' . $hashKey . '.json';

        $now = time();
        $record = ['hits' => 0, 'expires_at' => $now + $this->decaySeconds];

        if (file_exists($file)) {
            $data = json_decode((string)file_get_contents($file), true);
            if (is_array($data) && ($data['expires_at'] ?? 0) > $now) {
                $record = $data;
            }
        }

        $record['hits']++;

        if ($record['hits'] > $this->maxAttempts) {
            $retryAfter = max(1, $record['expires_at'] - $now);
            if (!headers_sent()) {
                header("Retry-After: {$retryAfter}");
            }
            Logger::warning("Rate limit exceeded for IP: {$ip} on {$uri}");
            Response::error(
                "Too many requests. Please wait {$retryAfter} seconds before trying again.",
                HTTP_TOO_MANY_REQUESTS,
                'RATE_LIMIT_EXCEEDED'
            );
            return;
        }

        @file_put_contents($file, json_encode($record), LOCK_EX);

        $next();
    }
}
