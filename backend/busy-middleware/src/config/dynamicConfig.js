const restaurantDb = require('../db/restaurantDb');
const logger = require('../utils/logger');

let currentConfig = null;
let lastLoadedAt = null;
const RELOAD_INTERVAL = 60000; // Reload every minute

async function loadBusyConfig(forceReload = false) {
    if (!forceReload && currentConfig && lastLoadedAt) {
        const age = Date.now() - lastLoadedAt;
        if (age < RELOAD_INTERVAL) {
            return currentConfig;
        }
    }

    try {
        const pool = await restaurantDb.connect();

        const result = await pool.request().query(`
            SELECT setting_key, setting_value
            FROM dbo.app_settings
            WHERE setting_group = 'busy_db'
        `);

        const config = {};
        result.recordset.forEach((row) => {
            config[row.setting_key] = row.setting_value;
        });

        currentConfig = config;
        lastLoadedAt = Date.now();

        logger.debug('BUSY config loaded from database', {
            db_type: config.busy_db_type,
        });

        return config;
    } catch (err) {
        logger.error('Failed to load BUSY config', { error: err.message });
        throw err;
    }
}

function getCurrentConfig() {
    return currentConfig;
}

function invalidateCache() {
    currentConfig = null;
    lastLoadedAt = null;
}

module.exports = {
    loadBusyConfig,
    getCurrentConfig,
    invalidateCache,
};