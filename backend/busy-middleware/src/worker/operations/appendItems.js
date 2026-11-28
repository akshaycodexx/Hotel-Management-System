const datWriter = require('../../busy/datWriter');
const logger = require('../../utils/logger');

async function execute(job) {
    const payload = JSON.parse(job.payload);

    logger.info(`Writing round items DAT for ${payload.busy_so_ref}`);

    const result = await datWriter.writeRoundItems({
        busy_so_ref: payload.busy_so_ref,
        round_number: payload.round_number,
        items: payload.items,
    });

    return {
        success: true,
        busyReference: payload.busy_so_ref,
        responseData: {
            action: 'dat_file_created',
            filename: result.filename,
            items_count: payload.items.length,
        },
    };
}

module.exports = { execute };