<?php

/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  Global Helper Functions
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 *  Grouped by purpose:
 *    - Environment & Config
 *    - UUIDs & Codes
 *    - Dates & Time
 *    - Arrays & Strings
 *    - Client Info
 *    - Encryption / Secrets
 * ═══════════════════════════════════════════════════════════════════════════
 */

// ═══════════════════════════════════════════════════════════════════════════
// ENVIRONMENT & CONFIG
// ═══════════════════════════════════════════════════════════════════════════

if (!function_exists('config')) {
    /**
     * Load a configuration value using dot notation.
     * Example: config('busy.default_password_key')
     */
    function config(string $key, mixed $default = null): mixed
    {
        static $configs = [];

        $parts = explode('.', $key);
        $file  = array_shift($parts);

        if (!isset($configs[$file])) {
            $path = BASE_PATH . "/config/{$file}.php";
            if (!file_exists($path)) return $default;
            $configs[$file] = require $path;
        }

        $value = $configs[$file];
        foreach ($parts as $segment) {
            if (!is_array($value) || !array_key_exists($segment, $value)) {
                return $default;
            }
            $value = $value[$segment];
        }

        return $value;
    }
}

if (!function_exists('env')) {
    /**
     * Get an environment variable with a default fallback.
     * Handles boolean/null strings from .env files.
     */
    function env(string $key, mixed $default = null): mixed
    {
        $value = $_ENV[$key] ?? $_SERVER[$key] ?? getenv($key);
        if ($value === false || $value === null) return $default;

        return match (strtolower((string) $value)) {
            'true',  '(true)'  => true,
            'false', '(false)' => false,
            'null',  '(null)'  => null,
            'empty', '(empty)' => '',
            default            => $value,
        };
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// UUIDs & CODES
// ═══════════════════════════════════════════════════════════════════════════

if (!function_exists('generate_uuid')) {
    /**
     * Generate a UUID v4.
     */
    function generate_uuid(): string
    {
        return Ramsey\Uuid\Uuid::uuid4()->toString();
    }
}

if (!function_exists('generate_log_code')) {
    /**
     * Generate a unique audit log code.
     * Format: LOG-20250120143005-a1b2c3
     */
    function generate_log_code(): string
    {
        return 'LOG-' . date('YmdHis') . '-' .
               substr(str_replace('-', '', generate_uuid()), 0, 6);
    }
}

if (!function_exists('is_valid_uuid')) {
    /**
     * Check if a string is a valid UUID v4 format.
     */
    function is_valid_uuid(?string $uuid): bool
    {
        if (!$uuid) return false;
        return (bool) preg_match(
            '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i',
            $uuid
        );
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// DATES & TIME
// ═══════════════════════════════════════════════════════════════════════════

if (!function_exists('current_business_date')) {
    /**
     * Get today's business date in YYYY-MM-DD format.
     */
    function current_business_date(): string
    {
        return date('Y-m-d');
    }
}

if (!function_exists('to_iso_utc')) {
    /**
     * Normalize a SQL Server datetime string to ISO 8601 UTC format.
     * 
     * Input:  "2025-01-20 07:15:00.000" or "2025-01-20 07:15:00"
     * Output: "2025-01-20T07:15:00Z"
     * 
     * Backend stores UTC via GETUTCDATE(), so this adds the UTC marker
     * so JavaScript's Date constructor parses it correctly instead of
     * treating it as local time.
     */
    function to_iso_utc(mixed $value): ?string
    {
        if (empty($value)) return null;

        try {
            if ($value instanceof \DateTimeInterface) {
                return $value->setTimezone(new \DateTimeZone('UTC'))
                             ->format('Y-m-d\TH:i:s\Z');
            }
            $dt = new \DateTime((string) $value, new \DateTimeZone('UTC'));
            return $dt->format('Y-m-d\TH:i:s\Z');
        } catch (\Throwable) {
            return null;
        }
    }
}

if (!function_exists('normalize_timestamps')) {
    /**
     * Recursively normalize all datetime-like fields in a data structure
     * to ISO 8601 UTC strings with 'Z' suffix.
     * 
     * Detects fields by:
     *   1. Known datetime column names (created_at, opened_at, etc.)
     *   2. Any field ending with "_at" or "_time"
     * 
     * Safe to call on any array — non-matching keys pass through untouched.
     */
    function normalize_timestamps(mixed $data): mixed
    {
        if (!is_array($data)) return $data;

        static $knownDateFields = [
            'created_at', 'updated_at', 'deleted_at',
            'locked_at', 'approved_at', 'rejected_at',
            'kitchen_accepted_at', 'prepared_at', 'ready_at', 'served_at',
            'opened_at', 'billed_at', 'closed_at', 'archived_at',
            'payment_confirmed_at', 'busy_synced_at',
            'last_login_at', 'expires_at', 'submitted_at',
            'requested_at', 'completed_at', 'started_at', 'ended_at',
            'sent_at', 'read_at', 'scheduled_at',
        ];

        foreach ($data as $key => $value) {
            if (is_array($value)) {
                $data[$key] = normalize_timestamps($value);
                continue;
            }

            if (!is_string($value) || $value === '') continue;

            $isDateField = in_array($key, $knownDateFields, true)
                || (is_string($key) && (str_ends_with($key, '_at') || str_ends_with($key, '_time')));

            if (!$isDateField) continue;

            if (preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/', $value)
                && !preg_match('/(Z|[+-]\d{2}:?\d{2})$/', $value)
            ) {
                $data[$key] = to_iso_utc($value);
            }
        }

        return $data;
    }
}

if (!function_exists('response_time_ms')) {
    /**
     * Get response time in milliseconds since APP_START.
     */
    function response_time_ms(): float
    {
        return round((microtime(true) - APP_START) * 1000, 2);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// ARRAYS & STRINGS
// ═══════════════════════════════════════════════════════════════════════════

if (!function_exists('array_pick')) {
    /**
     * Pick only specified keys from an array.
     */
    function array_pick(array $array, array $keys): array
    {
        return array_intersect_key($array, array_flip($keys));
    }
}

if (!function_exists('array_omit')) {
    /**
     * Omit specified keys from an array.
     */
    function array_omit(array $array, array $keys): array
    {
        return array_diff_key($array, array_flip($keys));
    }
}

if (!function_exists('sanitize_string')) {
    /**
     * Sanitize a string for safe storage.
     */
    function sanitize_string(string $input): string
    {
        return trim(strip_tags($input));
    }
}

if (!function_exists('normalize_phone')) {
    /**
     * Normalize phone number to 10 digits (India format).
     */
    function normalize_phone(string $phone): string
    {
        $cleaned = preg_replace('/[\s\-\(\)\+]/', '', $phone);
        if (str_starts_with($cleaned, '91') && strlen($cleaned) === 12) {
            return substr($cleaned, 2);
        }
        if (str_starts_with($cleaned, '0') && strlen($cleaned) === 11) {
            return substr($cleaned, 1);
        }
        return substr($cleaned, 0, 10);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// CLIENT INFO
// ═══════════════════════════════════════════════════════════════════════════

if (!function_exists('client_ip')) {
    /**
     * Get the client IP address safely (prevents header spoofing unless behind a trusted proxy).
     */
    function client_ip(): string
    {
        $remoteAddr = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
        $trustedProxies = array_filter(array_map('trim', explode(',', $_ENV['TRUSTED_PROXIES'] ?? '')));

        if (!empty($trustedProxies) && in_array($remoteAddr, $trustedProxies, true)) {
            $keys = [
                'HTTP_CF_CONNECTING_IP',
                'HTTP_X_FORWARDED_FOR',
                'HTTP_X_FORWARDED',
                'HTTP_X_CLUSTER_CLIENT_IP',
                'HTTP_FORWARDED_FOR',
                'HTTP_FORWARDED',
            ];

            foreach ($keys as $key) {
                if (!empty($_SERVER[$key])) {
                    $ips = explode(',', $_SERVER[$key]);
                    $ip  = trim($ips[0]);
                    if (filter_var($ip, FILTER_VALIDATE_IP)) {
                        return $ip;
                    }
                }
            }
        }

        return filter_var($remoteAddr, FILTER_VALIDATE_IP) ? $remoteAddr : '0.0.0.0';
    }
}

if (!function_exists('client_device')) {
    /**
     * Get client user agent (truncated).
     */
    function client_device(): string
    {
        return substr($_SERVER['HTTP_USER_AGENT'] ?? 'Unknown', 0, 200);
    }
}

// ═══════════════════════════════════════════════════════════════════════════
// ENCRYPTION / SECRETS
// ═══════════════════════════════════════════════════════════════════════════

if (!function_exists('busy_password')) {
    /**
     * Get the plain BUSY database password.
     *
     * Reads BUSY_INTEGRATION_PASS from .env (encrypted with AES-256-GCM),
     * decrypts it using APP_ENCRYPTION_KEY, and returns the plain password.
     * 
     * Cached in-process — decryption happens once per PHP request.
     *
     * ⚠️ SECURITY RULES:
     *   • Never log the return value
     *   • Never include in API responses  
     *   • Never store the decrypted result outside memory
     *   • Only use to connect to BUSY database
     *
     * @return string  Plain password (e.g., "HELLOWORLD")
     * @throws \RuntimeException  If .env is missing key/ciphertext or decryption fails
     */
    function busy_password(): string
    {
        static $cached = null;
        if ($cached !== null) return $cached;

        $token = (string) env('BUSY_INTEGRATION_PASS', '');
        if ($token === '') {
            throw new \RuntimeException(
                'BUSY_INTEGRATION_PASS is not set in .env. ' .
                'Run: php scripts/encrypt_secret.php "YOUR_PASSWORD"',
                HTTP_INTERNAL_ERROR
            );
        }

        try {
            $cached = \App\Core\Crypto::decrypt($token);
            return $cached;
        } catch (\Throwable $e) {
            \App\Core\Logger::error('BUSY password decrypt failed: ' . $e->getMessage());
            throw new \RuntimeException(
                'Unable to decrypt BUSY password. Verify APP_ENCRYPTION_KEY in .env.',
                HTTP_INTERNAL_ERROR
            );
        }
    }
}

if (!function_exists('is_busy_password_configured')) {
    /**
     * Check whether BUSY password is properly configured and decryptable.
     * Never exposes the actual value — safe to use in API responses.
     * 
     * @return bool  true if .env has valid encrypted password AND key
     */
    function is_busy_password_configured(): bool
    {
        try {
            return busy_password() !== '';
        } catch (\Throwable) {
            return false;
        }
    }
}