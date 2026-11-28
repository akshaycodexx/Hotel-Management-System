const salesOrderWriter = require('../../busy/salesOrderWriter');
const dynamicConfig = require('../../config/dynamicConfig');
const logger = require('../../utils/logger');

async function execute(job) {
    const payload = JSON.parse(job.payload);
    logger.info(`Creating BUSY Sales Order: ${payload.session_code}`);

    // Get output directory from config
    const config = await dynamicConfig.loadBusyConfig();
    const outputDir = config.busy_xml_processed_dir || 'C:\\BUSY_Processed';

    // Write the sales order DAT file
    const result = await salesOrderWriter.writeSalesOrder(payload, outputDir);

    logger.info(`✓ Sales order written: ${result.filename}`);

    return {
        success: true,
        busyReference: payload.session_code,
        responseData: {
            filename: result.filename,
            filepath: result.filepath,
            session_code: payload.session_code,
            items_count: (payload.items || []).length,
            grand_total: payload.grand_total,
            message: 'Sales order DAT file created. Import into BUSY: Utilities → Data Import → Voucher',
        },
    };
}

module.exports = { execute };