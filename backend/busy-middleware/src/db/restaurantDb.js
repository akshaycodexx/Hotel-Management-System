const sql = require('mssql');
const config = require('../config');
const logger = require('../utils/logger');

let pool = null;
let isConnecting = false;

async function connect() {
    // Return existing healthy pool
    if (pool && pool.connected) return pool;

    // Prevent parallel connection attempts
    if (isConnecting) {
        // Wait for ongoing connection
        while (isConnecting) {
            await sleep(100);
        }
        if (pool && pool.connected) return pool;
    }

    isConnecting = true;

    try {
        // Close any stale connection
        if (pool) {
            try {
                await pool.close();
            } catch { /* ignore */ }
            pool = null;
        }

        // Create fresh connection with keepalive
        const dbConfig = {
            ...config.restaurantDb,
            options: {
                ...config.restaurantDb.options,
                enableArithAbort: true,
                connectTimeout: 30000,
                requestTimeout: 60000,
            },
            pool: {
                max: 5,
                min: 1,
                idleTimeoutMillis: 300000,  // 5 minutes
                acquireTimeoutMillis: 30000,
            },
        };

        pool = await new sql.ConnectionPool(dbConfig).connect();

        pool.on('error', (err) => {
            logger.error('Restaurant DB pool error', { error: err.message });
            // Mark pool as broken so next call reconnects
            if (pool) {
                pool.close().catch(() => {});
                pool = null;
            }
        });

        logger.info('✓ Connected to Restaurant database');
        return pool;
    } catch (err) {
        pool = null;
        logger.error('Failed to connect to Restaurant database', {
            error: err.message,
        });
        throw err;
    } finally {
        isConnecting = false;
    }
}

async function close() {
    if (pool) {
        try {
            await pool.close();
        } catch (err) {
            logger.warn('Error closing pool', { error: err.message });
        }
        pool = null;
        logger.info('Restaurant DB pool closed');
    }
}

/**
 * Claim next pending job — with auto-reconnect on failure
 */
async function claimNextJob(workerId) {
    try {
        const currentPool = await connect();
        const request = currentPool.request();
        request.input('worker_id', sql.NVarChar(100), workerId);

        const result = await request.execute('sp_ClaimNextBusyJob');

        if (!result || !result.recordset || result.recordset.length === 0) {
            return null;
        }

        return result.recordset[0];
    } catch (err) {
        // On connection errors, reset pool
        if (err.message.includes('closed') ||
            err.message.includes('ECONNRESET') ||
            err.message.includes('ETIMEDOUT')) {
            logger.warn('DB connection lost, will reconnect');
            if (pool) {
                try { await pool.close(); } catch { /* ignore */ }
                pool = null;
            }
        }
        throw err;
    }
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
    connect,
    close,
    claimNextJob,
    getPool: () => pool,
};