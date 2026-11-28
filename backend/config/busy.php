<?php

/**
 * BUSY Accounting Software Integration Configuration
 */

return [
    'enabled'          => filter_var($_ENV['BUSY_ENABLED'] ?? false, FILTER_VALIDATE_BOOLEAN),
    'api_url'          => rtrim($_ENV['BUSY_API_URL'] ?? '', '/'),
    'company_code'     => $_ENV['BUSY_COMPANY_CODE'] ?? '',
    'api_key'          => $_ENV['BUSY_API_KEY']      ?? '',
    'timeout'          => (int)($_ENV['BUSY_API_TIMEOUT'] ?? 30),
    'auto_sync'        => filter_var($_ENV['BUSY_AUTO_SYNC'] ?? true, FILTER_VALIDATE_BOOLEAN),
    'retry_attempts'   => (int)($_ENV['BUSY_RETRY_ATTEMPTS'] ?? 3),
    'retry_delay'      => (int)($_ENV['BUSY_RETRY_DELAY']    ?? 5),

    // BUSY API endpoints (adjust based on your BUSY version)
    'endpoints' => [
        'health'           => '/api/health',
        'stock_list'       => '/api/stock/list',
        'stock_item'       => '/api/stock/item/{id}',
        'sales_order'      => '/api/sales-order',
        'sales_order_item' => '/api/sales-order/{ref}/items',
        'invoice'          => '/api/invoice',
        'invoice_generate' => '/api/invoice/generate',
    ],

    // Request headers for BUSY API
    'headers' => [
        'Accept'          => 'application/json',
        'Content-Type'    => 'application/json',
        'X-Client'        => 'RestaurantMS',
    ],
];