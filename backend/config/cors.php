<?php

/**
 * CORS Configuration
 */

return [
    'allowed_origins' => array_map(
        'trim',
        explode(',', $_ENV['CORS_ALLOWED_ORIGINS'] ?? '*')
    ),

    'allowed_methods' => array_map(
        'trim',
        explode(',', $_ENV['CORS_ALLOWED_METHODS'] ?? 'GET,POST,PUT,PATCH,DELETE,OPTIONS')
    ),

    'allowed_headers' => array_values(array_unique(array_merge(
        array_map(
            'trim',
            explode(',', $_ENV['CORS_ALLOWED_HEADERS'] ?? 'Content-Type,Authorization,X-Session-Token,X-App-Client,X-App-Version,X-Requested-With')
        ),
        ['X-Session-Token', 'X-Idempotency-Key']
    ))),

    'exposed_headers' => [
        'X-Total-Count',
        'X-Response-Time',
    ],

    'max_age' => 86400,

    'allow_credentials' => true,
];