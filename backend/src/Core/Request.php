<?php

declare(strict_types=1);

namespace App\Core;

/**
 * HTTP Request handler
 */
class Request
{
    private static ?array $body = null;
    private static ?array $headers = null;

    /**
     * Get request method
     */
    public static function method(): string
    {
        return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    }

    /**
     * Get request URI without query string
     */
    public static function uri(): string
    {
        $uri = $_SERVER['REQUEST_URI'] ?? '/';
        $pos = strpos($uri, '?');
        if ($pos !== false) {
            $uri = substr($uri, 0, $pos);
        }
        return rtrim($uri, '/') ?: '/';
    }

    /**
     * Get query parameters
     */
    public static function query(?string $key = null, mixed $default = null): mixed
    {
        if ($key === null) return $_GET;
        return $_GET[$key] ?? $default;
    }

    public static function setBody(array $body): void
    {
        self::$body = $body;
    }

    /**
     * Get JSON body (parsed and cached)
     */
    public static function body(?string $key = null, mixed $default = null): mixed
    {
        if (self::$body === null) {
            $raw = file_get_contents('php://input');
            $decoded = $raw ? json_decode($raw, true) : null;
            self::$body = is_array($decoded) ? $decoded : (!empty($_POST) ? $_POST : []);
        }

        if ($key === null) return self::$body;
        return self::$body[$key] ?? $default;
    }

    /**
     * Get JSON body or specific key (alias for body)
     */
    public static function json(?string $key = null, mixed $default = null): mixed
    {
        return self::body($key, $default);
    }

    /**
     * Get all input (query + body merged, body takes priority)
     */
    public static function input(?string $key = null, mixed $default = null): mixed
    {
        $merged = array_merge($_GET, self::body() ?? []);
        if ($key === null) return $merged;
        return $merged[$key] ?? $default;
    }

    /**
     * Get specific input or default (alias for input)
     */
    public static function get(?string $key = null, mixed $default = null): mixed
    {
        return self::input($key, $default);
    }

    /**
     * Get all input parameters as array
     */
    public static function all(): array
    {
        return (array) (self::input() ?? []);
    }

    /**
     * Get only specified input keys
     */
    public static function only(array $keys): array
    {
        return array_pick(self::input(), $keys);
    }

    /**
     * Get all input except specified keys
     */
    public static function except(array $keys): array
    {
        return array_omit(self::input(), $keys);
    }

    /**
     * Check if input key exists
     */
    public static function has(string $key): bool
    {
        return array_key_exists($key, self::input());
    }

    /**
     * Get request headers
     */
    public static function headers(?string $key = null): mixed
    {
        if (self::$headers === null) {
            self::$headers = [];
            foreach ($_SERVER as $k => $v) {
                if (str_starts_with($k, 'HTTP_')) {
                    $name = str_replace('_', '-', strtolower(substr($k, 5)));
                    self::$headers[$name] = $v;
                }
            }
            if (isset($_SERVER['CONTENT_TYPE'])) {
                self::$headers['content-type'] = $_SERVER['CONTENT_TYPE'];
            }
        }

        if ($key === null) return self::$headers;
        return self::$headers[strtolower($key)] ?? null;
    }

    /**
     * Get single request header by key
     */
    public static function header(string $key, mixed $default = null): mixed
    {
        return self::headers($key) ?? $default;
    }

    /**
     * Get Bearer token from Authorization header
     */
    public static function bearerToken(): ?string
    {
        $auth = self::headers('authorization') ?? '';
        if (preg_match('/Bearer\s+(.+)/i', $auth, $matches)) {
            return trim($matches[1]);
        }
        return null;
    }

    /**
     * Get pagination parameters
     */
    public static function pagination(int $defaultPerPage = 20): array
    {
        return [
            'page'     => max(1, (int) self::input('page', 1)),
            'per_page' => min(100, max(1, (int) self::input('per_page', $defaultPerPage))),
        ];
    }

    /**
     * Reset cached request state (useful for tests and long-running tasks)
     */
    public static function reset(): void
    {
        self::$body = null;
        self::$headers = null;
    }

    /**
     * Check if request expects JSON
     */
    public static function expectsJson(): bool
    {
        $accept = self::headers('accept') ?? '';
        return str_contains($accept, 'application/json') ||
               str_contains($accept, '+json');
    }

    /**
     * Magic caller for instance method access (e.g. $request->json(), $request->input())
     */
    public function __call(string $name, array $arguments): mixed
    {
        return self::__callStatic($name, $arguments);
    }

    /**
     * Magic static caller for dynamic aliases
     */
    public static function __callStatic(string $name, array $arguments): mixed
    {
        if (method_exists(self::class, $name)) {
            return forward_static_call_array([self::class, $name], $arguments);
        }
        if ($name === 'json') {
            return self::body(...$arguments);
        }
        if ($name === 'header') {
            return self::header(...$arguments);
        }
        if ($name === 'all') {
            return self::all();
        }
        if ($name === 'get') {
            return self::input(...$arguments);
        }
        throw new \BadMethodCallException("Method App\\Core\\Request::{$name}() does not exist.");
    }
}
