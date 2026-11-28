<?php

declare(strict_types=1);

namespace App\Core;

use Closure;
use Throwable;

/**
 * HTTP router with proper nested-prefix handling
 */
class Router
{
    private array $routes = [];
    private array $groupStack = [];

    public function get(string $path, callable|array $handler, array $middleware = []): self
    {
        return $this->addRoute('GET', $path, $handler, $middleware);
    }

    public function post(string $path, callable|array $handler, array $middleware = []): self
    {
        return $this->addRoute('POST', $path, $handler, $middleware);
    }

    public function put(string $path, callable|array $handler, array $middleware = []): self
    {
        return $this->addRoute('PUT', $path, $handler, $middleware);
    }

    public function patch(string $path, callable|array $handler, array $middleware = []): self
    {
        return $this->addRoute('PATCH', $path, $handler, $middleware);
    }

    public function delete(string $path, callable|array $handler, array $middleware = []): self
    {
        return $this->addRoute('DELETE', $path, $handler, $middleware);
    }

    /**
     * Group routes with a common prefix and/or middleware
     */
    public function group(array $attributes, Closure $callback): void
    {
        $this->groupStack[] = [
            'prefix'     => $attributes['prefix']     ?? '',
            'middleware' => $attributes['middleware'] ?? [],
        ];

        try {
            $callback($this);
        } finally {
            array_pop($this->groupStack);
        }
    }

    /**
     * Add a route to the routing table
     * FIXED: Proper prefix concatenation that handles empty prefixes
     */
    private function addRoute(
        string $method,
        string $path,
        callable|array $handler,
        array $middleware
    ): self {
        // Build the full path from group stack
        $pathParts = [];

        foreach ($this->groupStack as $group) {
            $prefix = trim($group['prefix'] ?? '', '/');
            if ($prefix !== '') {
                $pathParts[] = $prefix;
            }
        }

        // Add the route's own path
        $ownPath = trim($path, '/');
        if ($ownPath !== '') {
            $pathParts[] = $ownPath;
        }

        // Assemble the full path
        $fullPath = '/' . implode('/', $pathParts);

        // Aggregate middleware from all groups
        $allMiddleware = [];
        foreach ($this->groupStack as $group) {
            $allMiddleware = array_merge($allMiddleware, $group['middleware'] ?? []);
        }
        $allMiddleware = array_merge($allMiddleware, $middleware);

        $this->routes[] = [
            'method'     => $method,
            'path'       => $fullPath,
            'pattern'    => $this->pathToRegex($fullPath),
            'params'     => $this->extractParamNames($fullPath),
            'handler'    => $handler,
            'middleware' => $allMiddleware,
        ];

        return $this;
    }

    /**
     * Convert /users/{id} to regex pattern
     */
    private function pathToRegex(string $path): string
    {
        $pattern = preg_replace('/\{([a-zA-Z0-9_]+)\}/', '([^/]+)', $path);
        return '#^' . $pattern . '$#';
    }

    /**
     * Extract parameter names from route path
     */
    private function extractParamNames(string $path): array
    {
        preg_match_all('/\{([a-zA-Z0-9_]+)\}/', $path, $matches);
        return $matches[1] ?? [];
    }

    /**
     * Dispatch the current request
     */
    public function dispatch(): void
    {
        try {
            $method = Request::method();
            $uri    = Request::uri();

            // Handle OPTIONS preflight
            if ($method === 'OPTIONS') {
                http_response_code(HTTP_NO_CONTENT);
                exit;
            }

            foreach ($this->routes as $route) {
                if ($route['method'] !== $method) continue;

                if (preg_match($route['pattern'], $uri, $matches)) {
                    array_shift($matches);
                    $params = array_combine($route['params'], $matches) ?: [];

                    try {
                        $this->runMiddleware(
                            $route['middleware'],
                            function () use ($route, $params) {
                                $this->invokeHandler($route['handler'], $params);
                            }
                        );
                    } catch (Throwable $e) {
                        $this->handleHandlerError($e, $route['path']);
                    }
                    return;
                }
            }

            // No route matched
            Response::notFound("Route not found: {$method} {$uri}");

        } catch (Throwable $e) {
            Logger::error('Router dispatch error', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);
            Response::serverError('Request could not be processed');
        }
    }

    /**
     * Handle errors thrown by route handlers safely
     */
    private function handleHandlerError(Throwable $e, string $routePath): void
    {
        Logger::error('Route handler error', [
            'uri'   => $routePath,
            'error' => $e->getMessage(),
            'file'  => $e->getFile(),
            'line'  => $e->getLine(),
        ]);

        $debug = ($_ENV['APP_DEBUG'] ?? 'false') === 'true';

        if (!headers_sent()) {
            if ($debug) {
                Response::error($e->getMessage(), HTTP_INTERNAL_ERROR, 'HANDLER_ERROR', [
                    'file' => basename($e->getFile()),
                    'line' => $e->getLine(),
                ]);
            } else {
                Response::serverError('An unexpected error occurred');
            }
        }
    }

    /**
     * Run middleware pipeline
     */
    private function runMiddleware(array $middleware, callable $target): void
    {
        $pipeline = array_reduce(
            array_reverse($middleware),
            function (callable $next, string $middlewareClass) {
                return function () use ($middlewareClass, $next) {
                    if (!class_exists($middlewareClass)) {
                        throw new \RuntimeException("Middleware not found: {$middlewareClass}");
                    }

                    $instance = new $middlewareClass();
                    if (!method_exists($instance, 'handle')) {
                        throw new \RuntimeException(
                            "Middleware {$middlewareClass} must have handle() method"
                        );
                    }

                    $instance->handle($next);
                };
            },
            $target
        );

        $pipeline();
    }

    /**
     * Invoke the route handler
     */
    private function invokeHandler(callable|array $handler, array $params): void
    {
        if (is_array($handler)) {
            [$class, $method] = $handler;

            if (!class_exists($class)) {
                throw new \RuntimeException("Controller not found: {$class}");
            }

            $instance = new $class();

            if (!method_exists($instance, $method)) {
                throw new \RuntimeException("Method not found: {$class}::{$method}");
            }

            call_user_func_array([$instance, $method], $params);
        } else {
            call_user_func_array($handler, $params);
        }
    }
}