require('dotenv').config();

/**
 * Build database config from environment variables
 * Supports both port-based and named-instance connections
 */
function buildDbConfig(prefix) {
    const config = {
        server: process.env[`${prefix}_SERVER`] || 'localhost',
        database: process.env[`${prefix}_NAME`],
        user: process.env[`${prefix}_USER`],
        password: process.env[`${prefix}_PASS`],
        options: {
            trustServerCertificate: process.env[`${prefix}_TRUST_CERT`] === 'true',
            encrypt: true,
            connectTimeout: 15000,
            requestTimeout: 30000,
        },
        pool: { max: 5, min: 1, idleTimeoutMillis: 30000 },
    };

    // If port is specified, use it (TCP mode)
    const port = process.env[`${prefix}_PORT`];
    if (port && !isNaN(parseInt(port))) {
        config.port = parseInt(port);
    }

    // If instance name is specified (without port), use named instance
    const instance = process.env[`${prefix}_INSTANCE`];
    if (instance && !port) {
        config.options.instanceName = instance;
    }

    return config;
}

const config = {
    // Worker settings
    workerId: process.env.WORKER_ID || `worker-${process.pid}`,
    pollIntervalMs: parseInt(process.env.POLL_INTERVAL_MS || '3000'),

    // Restaurant database (our system)
    restaurantDb: buildDbConfig('RESTAURANT_DB'),

    // Backend API for webhooks
    backend: {
        url: process.env.BACKEND_URL,
        webhookSecret: process.env.WEBHOOK_SECRET,
    },

    // Fallback BUSY settings (used only if not configured in DB)
    busy: {
        companyCode: process.env.BUSY_COMPANY_CODE || '001',
        xmlInputDir: process.env.BUSY_XML_INPUT_DIR || 'C:\\BUSY\\ImportFolder',
        xmlProcessedDir: process.env.BUSY_XML_PROCESSED_DIR || './xml-processed',
    },

    // Logging
    logging: {
        level: process.env.LOG_LEVEL || 'info',
        dir: process.env.LOG_DIR || './logs',
    },

    // Cron schedules
    schedules: {
        menuSync: process.env.MENU_SYNC_CRON || '0 */30 * * * *',
    },
};

module.exports = config;