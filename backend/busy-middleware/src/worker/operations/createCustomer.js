const datWriter = require('../../busy/datWriter');
const restaurantDb = require('../../db/restaurantDb');
const logger = require('../../utils/logger');

async function execute(job) {
    const payload = JSON.parse(job.payload);
    const { phone, name, ledger_group } = payload;

    logger.info(`Creating BUSY customer DAT: ${name} (${phone})`);

    // Write DAT file for BUSY to import
    const result = await datWriter.writeCustomerLedger({
        name,
        phone,
        group: ledger_group || 'Sundry Debtors',
    });

    // Update local mapping
    try {
        const pool = restaurantDb.getPool();
        if (pool) {
            const request = pool.request();
            request.input('phone', phone);
            request.input('ledger_code', phone); // Use phone as code initially

            await request.query(`
                UPDATE dbo.busy_customers
                SET busy_ledger_code = @ledger_code,
                    sync_status = 'synced',
                    synced_at = GETUTCDATE(),
                    updated_at = GETUTCDATE()
                WHERE customer_phone = @phone
            `);
        }
    } catch (err) {
        logger.warn('Failed to update local mapping', { error: err.message });
    }

    return {
        success: true,
        busyReference: phone, // Use phone as ledger reference
        responseData: {
            action: 'dat_file_created',
            filename: result.filename,
            message: result.message,
            instructions: 'Open BUSY → Utilities → Data Import → Master → Select file',
        },
    };
}

module.exports = { execute };