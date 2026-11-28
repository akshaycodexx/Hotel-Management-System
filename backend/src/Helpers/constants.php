<?php

/**
 * Application constants
 */

// HTTP Status Codes
if (!defined('HTTP_OK'))                   define('HTTP_OK', 200);
if (!defined('HTTP_CREATED'))              define('HTTP_CREATED', 201);
if (!defined('HTTP_NO_CONTENT'))           define('HTTP_NO_CONTENT', 204);
if (!defined('HTTP_BAD_REQUEST'))          define('HTTP_BAD_REQUEST', 400);
if (!defined('HTTP_UNAUTHORIZED'))         define('HTTP_UNAUTHORIZED', 401);
if (!defined('HTTP_FORBIDDEN'))            define('HTTP_FORBIDDEN', 403);
if (!defined('HTTP_NOT_FOUND'))            define('HTTP_NOT_FOUND', 404);
if (!defined('HTTP_METHOD_NOT_ALLOWED'))   define('HTTP_METHOD_NOT_ALLOWED', 405);
if (!defined('HTTP_CONFLICT'))             define('HTTP_CONFLICT', 409);
if (!defined('HTTP_UNPROCESSABLE'))        define('HTTP_UNPROCESSABLE', 422);
if (!defined('HTTP_TOO_MANY_REQUESTS'))    define('HTTP_TOO_MANY_REQUESTS', 429);
if (!defined('HTTP_INTERNAL_ERROR'))       define('HTTP_INTERNAL_ERROR', 500);
if (!defined('HTTP_SERVICE_UNAVAILABLE'))  define('HTTP_SERVICE_UNAVAILABLE', 503);

// User Roles
if (!defined('ROLE_SUPERADMIN'))    define('ROLE_SUPERADMIN', 'SuperAdmin');
if (!defined('ROLE_ADMIN'))         define('ROLE_ADMIN', 'Admin');
if (!defined('ROLE_ACCOUNTANT'))    define('ROLE_ACCOUNTANT', 'Accountant');
if (!defined('ROLE_KITCHEN'))       define('ROLE_KITCHEN', 'Kitchen Staff');
if (!defined('ROLE_WAITER'))        define('ROLE_WAITER', 'Waiter');

// Multi-Tenant Platform Constants
if (!defined('DEFAULT_TENANT_ID'))  define('DEFAULT_TENANT_ID', '11111111-1111-1111-1111-111111111111');

// Session Statuses
if (!defined('SESSION_CREATED'))    define('SESSION_CREATED', 'Created');
if (!defined('SESSION_ACTIVE'))     define('SESSION_ACTIVE', 'Active');
if (!defined('SESSION_BILLED'))     define('SESSION_BILLED', 'Billed');
if (!defined('SESSION_CLOSED'))     define('SESSION_CLOSED', 'Closed');
if (!defined('SESSION_ARCHIVED'))   define('SESSION_ARCHIVED', 'Archived');
if (!defined('SESSION_CANCELLED'))  define('SESSION_CANCELLED', 'Cancelled');

// Round Statuses
if (!defined('ROUND_DRAFT'))            define('ROUND_DRAFT', 'Draft');
if (!defined('ROUND_LOCKED'))           define('ROUND_LOCKED', 'Locked');
if (!defined('ROUND_PENDING'))          define('ROUND_PENDING', 'Pending Approval');
if (!defined('ROUND_APPROVED'))         define('ROUND_APPROVED', 'Approved');
if (!defined('ROUND_REJECTED'))         define('ROUND_REJECTED', 'Rejected');
if (!defined('ROUND_IN_QUEUE'))         define('ROUND_IN_QUEUE', 'In Kitchen Queue');
if (!defined('ROUND_ACCEPTED'))         define('ROUND_ACCEPTED', 'Kitchen Accepted');
if (!defined('ROUND_PREPARING'))        define('ROUND_PREPARING', 'Preparing');
if (!defined('ROUND_READY'))            define('ROUND_READY', 'Ready');
if (!defined('ROUND_SERVED'))           define('ROUND_SERVED', 'Served');


// Waiter ownership mode
// false = any waiter can approve/serve any round (recommended for small teams)
// true  = waiter can only manage rounds from sessions they created
if (!defined('WAITER_STRICT_OWNERSHIP')) define('WAITER_STRICT_OWNERSHIP', false);

// Payment Statuses
if (!defined('PAYMENT_PENDING'))    define('PAYMENT_PENDING', 'Pending');
if (!defined('PAYMENT_PARTIAL'))    define('PAYMENT_PARTIAL', 'Partial');
if (!defined('PAYMENT_COMPLETED'))  define('PAYMENT_COMPLETED', 'Completed');
if (!defined('PAYMENT_REFUNDED'))   define('PAYMENT_REFUNDED', 'Refunded');
if (!defined('PAYMENT_WAIVED'))     define('PAYMENT_WAIVED', 'Waived');

// BUSY Sync Statuses
if (!defined('BUSY_SYNC_PENDING'))      define('BUSY_SYNC_PENDING', 'pending');
if (!defined('BUSY_SYNC_SYNCED'))       define('BUSY_SYNC_SYNCED', 'synced');
if (!defined('BUSY_SYNC_FAILED'))       define('BUSY_SYNC_FAILED', 'failed');
if (!defined('BUSY_SYNC_NOT_REQUIRED')) define('BUSY_SYNC_NOT_REQUIRED', 'not_required');

// Audit Events
if (!defined('EVENT_SESSION_CREATED'))     define('EVENT_SESSION_CREATED', 'SESSION_CREATED');
if (!defined('EVENT_SESSION_CLOSED'))      define('EVENT_SESSION_CLOSED', 'SESSION_CLOSED');
if (!defined('EVENT_SESSION_CANCELLED'))   define('EVENT_SESSION_CANCELLED', 'SESSION_CANCELLED');
if (!defined('EVENT_ROUND_LOCKED'))        define('EVENT_ROUND_LOCKED', 'ROUND_LOCKED');
if (!defined('EVENT_ROUND_APPROVED'))      define('EVENT_ROUND_APPROVED', 'ROUND_APPROVED');
if (!defined('EVENT_ROUND_REJECTED'))      define('EVENT_ROUND_REJECTED', 'ROUND_REJECTED');
if (!defined('EVENT_ROUND_STATUS'))        define('EVENT_ROUND_STATUS', 'ROUND_STATUS_CHANGE');
if (!defined('EVENT_PAYMENT_CONFIRMED'))   define('EVENT_PAYMENT_CONFIRMED', 'PAYMENT_CONFIRMED');
if (!defined('EVENT_BUSY_SYNC_SUCCESS'))   define('EVENT_BUSY_SYNC_SUCCESS', 'BUSY_SYNC_SUCCESS');
if (!defined('EVENT_BUSY_SYNC_FAILURE'))   define('EVENT_BUSY_SYNC_FAILURE', 'BUSY_SYNC_FAILURE');
if (!defined('EVENT_LOGIN'))               define('EVENT_LOGIN', 'USER_LOGIN');
if (!defined('EVENT_LOGOUT'))              define('EVENT_LOGOUT', 'USER_LOGOUT');