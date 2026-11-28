const restaurantDb = require('../db/restaurantDb');
const busyAdapter = require('../db/busyAdapter');
const api = require('./api');
const logger = require('../utils/logger');
const config = require('../config');

const operations = {
    sync_menu:            require('./operations/syncMenu'),
    sync_stock:           require('./operations/syncStock'),
    create_sales_order:   require('./operations/createSalesOrder'),
    append_items:         require('./operations/appendItems'),
    remove_items:         require('./operations/removeItems'),
    finalize_invoice:     require('./operations/finalizeInvoice'),
    create_customer:      require('./operations/createCustomer'),
    test_connection:      require('./operations/testConnection'),
};

async function processJob(job) {
    const startTime = Date.now();
    logger.info(`▶ Processing job ${job.id}`, {
        operation: job.operation,
        entity: `${job.entity_type}/${job.entity_id}`,
        attempt: job.attempt_count,
    });

    try {
        const handler = operations[job.operation];
        if (!handler) {
            throw new Error(`Unknown operation: ${job.operation}`);
        }

        const result = await handler.execute(job);

        await api.reportJobComplete(
            job.id,
            result.busyReference,
            result.responseData
        );

        const duration = Date.now() - startTime;
        logger.info(`✓ Job completed in ${duration}ms`, {
            jobId: job.id,
            busyRef: result.busyReference,
        });
    } catch (err) {
        const errorMsg = err.message || 'Unknown error';
        logger.error(`✗ Job failed: ${errorMsg}`, {
            jobId: job.id,
            operation: job.operation,
        });

        try {
            await api.reportJobFailure(job.id, errorMsg);
        } catch (reportErr) {
            logger.error('Failed to report job failure', {
                error: reportErr.message,
            });
        }
    }
}

async function workerLoop() {
    logger.info('▶ Worker loop started');

    let consecutiveErrors = 0;
    const maxConsecutiveErrors = 5;

    while (true) {
        try {
            const job = await restaurantDb.claimNextJob(config.workerId);

            if (job) {
                await processJob(job);
                consecutiveErrors = 0;
            } else {
                await sleep(config.pollIntervalMs);
            }
        } catch (err) {
            consecutiveErrors++;

            // Silent for connection issues (they self-heal)
            if (err.message.includes('closed') || err.message.includes('ECONNRESET')) {
                logger.warn(`Connection issue (${consecutiveErrors}/${maxConsecutiveErrors}), will reconnect...`);
                await sleep(config.pollIntervalMs * 2);
            } else {
                logger.error(`Worker loop error (${consecutiveErrors}/${maxConsecutiveErrors})`, {
                    error: err.message,
                });
                await sleep(config.pollIntervalMs * 2);
            }

            if (consecutiveErrors >= maxConsecutiveErrors) {
                logger.error('Too many errors — waiting 30s before retry');
                await sleep(30000);
                consecutiveErrors = 0;
            }
        }
    }
}

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = {
    workerLoop,
    processJob,
};