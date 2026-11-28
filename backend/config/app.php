<?php

/**
 * Application configuration
 */

return [
    'name'        => $_ENV['APP_NAME']        ?? 'Restaurant Management System',
    'env'         => $_ENV['APP_ENV']         ?? 'production',
    'debug'       => filter_var($_ENV['APP_DEBUG'] ?? false, FILTER_VALIDATE_BOOLEAN),
    'url'         => $_ENV['APP_URL']         ?? 'http://localhost:8000',
    'timezone'    => $_ENV['APP_TIMEZONE']    ?? 'Asia/Kolkata',
    'version'     => '1.0.0',

    // Business defaults
    'business'    => [
        'tax_rate'         => (float)($_ENV['DEFAULT_TAX_RATE'] ?? 0.05),
        'currency_symbol'  => $_ENV['CURRENCY_SYMBOL'] ?? '₹',
        'currency_code'    => $_ENV['CURRENCY_CODE']   ?? 'INR',
    ],

    // Logging
    'log' => [
        'channel'   => $_ENV['LOG_CHANNEL']   ?? 'file',
        'level'     => $_ENV['LOG_LEVEL']     ?? 'info',
        'path'      => $_ENV['LOG_PATH']      ?? 'storage/logs',
        'max_files' => (int)($_ENV['LOG_MAX_FILES'] ?? 30),
    ],
];