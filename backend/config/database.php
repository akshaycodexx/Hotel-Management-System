<?php

/**
 * Database configuration — Microsoft SQL Server
 */

return [
    'driver'      => $_ENV['DB_DRIVER']      ?? 'sqlsrv',
    'host'        => $_ENV['DB_HOST']        ?? 'localhost',
    'port'        => !empty($_ENV['DB_PORT']) ? (int)$_ENV['DB_PORT'] : null,
    'database'    => $_ENV['DB_DATABASE']    ?? 'RestaurantMS',
    'username'    => $_ENV['DB_USERNAME']    ?? 'sa',
    'password'    => $_ENV['DB_PASSWORD']    ?? '',
    'charset'     => $_ENV['DB_CHARSET']     ?? 'UTF-8',
    'trust_cert'  => filter_var($_ENV['DB_TRUST_CERT'] ?? true, FILTER_VALIDATE_BOOLEAN),

    // Connection options — ONLY sqlsrv-compatible attributes
    'options' => [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        // NOTE: EMULATE_PREPARES and PERSISTENT are NOT supported by sqlsrv
    ],

    // Pool settings
    'pool' => [
        'timeout' => 30,
        'retry_attempts' => 3,
        'retry_delay_ms' => 500,
    ],
];