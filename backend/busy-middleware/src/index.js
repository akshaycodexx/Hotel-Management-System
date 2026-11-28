const cron = require('node-cron');
const sql = require('mssql');
const { workerLoop } = require('./worker/jobProcessor');
const restaurantDb = require('./db/restaurantDb');
const busyAdapter = require('./db/busyAdapter');
const xmlWatcher = require('./busy/xmlWatcher');
const dynamicConfig = require('./config/dynamicConfig');
const logger = require('./utils/logger');
const config = require('./config');

async function shutdown(signal) {
    logger.info(`\nReceived ${signal}, shutting down...`);
    try {
        await xmlWatcher.stop();
        await restaurantDb.close();
        await busyAdapter.close();
        logger.info('✓ Cleanup complete');
    } catch (err) {
        logger.error('Cleanup error', { error: err.message });
    }
    process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception', { error: err.message, stack: err.stack });
});

process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled rejection', { reason: String(reason) });
});

/**
 * Start XML watcher for xml_files mode (also fallback for msaccess)
 */
async function startXmlWatcher() {
    try {
        const busyConfig = await dynamicConfig.loadBusyConfig(true);
        const dbType = busyConfig.busy_db_type;

        // Start watcher for XML mode OR legacy msaccess mode
        if (dbType !== 'xml_files' && dbType !== 'msaccess') {
            logger.info(`XML watcher not started (db type is ${dbType})`);
            return;
        }

        const enabled = busyConfig.busy_xml_watch_enabled !== 'false';
        if (!enabled) {
            logger.info('XML watcher disabled in settings');
            return;
        }

        const watchDir = busyConfig.busy_xml_output_dir || 'C:\\BUSY_Imports';
        const processedDir = busyConfig.busy_xml_processed_dir || 'C:\\BUSY_Processed';
        const intervalMs = parseInt(busyConfig.busy_xml_watch_interval_ms) || 10000;

        await xmlWatcher.start({
            watchDir,
            processedDir,
            intervalMs,
        });

        logger.info('✓ XML watcher started');
    } catch (err) {
        logger.warn(`XML watcher failed to start: ${err.message}`);
    }
}

/**
 * Initialize SQL Server adapter if configured
 */
async function initializeSqlServerAdapter() {
    try {
        const busyConfig = await dynamicConfig.loadBusyConfig(true);

        if (busyConfig.busy_db_type !== 'sqlserver') {
            return;
        }

        await busyAdapter.initialize(busyConfig);
        logger.info(`✓ BUSY SQL Server adapter ready`);
    } catch (err) {
        logger.warn(`BUSY SQL Server not ready: ${err.message}`);
    }
}

async function start() {
    logger.info('═══════════════════════════════════════════');
    logger.info('  BUSY MIDDLEWARE WORKER v3.1');
    logger.info(`  Worker ID: ${config.workerId}`);
    logger.info('  Modes: XML File Watcher + SQL Server Direct');
    logger.info('═══════════════════════════════════════════');

    try {
        await restaurantDb.connect();
        await initializeSqlServerAdapter();
        await startXmlWatcher();

        // Config reload every 2 minutes
        cron.schedule('*/2 * * * *', async () => {
            try {
                await dynamicConfig.loadBusyConfig(true);
            } catch { /* ignore */ }
        });

        await workerLoop();
    } catch (err) {
        logger.error('Fatal error', { error: err.message, stack: err.stack });
        process.exit(1);
    }
}

start();