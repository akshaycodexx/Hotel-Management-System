const logger = require('../../utils/logger');

async function execute(job) {
    const payload = JSON.parse(job.payload);

    logger.info(`Round removal noted: ${payload.round_code}`);
    logger.warn('Manual action required in BUSY: Delete/edit voucher for rejected round');

    // BUSY doesn't support automatic removal via .DAT
    // Log the action for manual handling

    return {
        success: true,
        busyReference: payload.busy_so_ref,
        responseData: {
            action: 'manual_action_required',
            round_code: payload.round_code,
            reason: payload.reason,
            note: 'Round rejected — please manually adjust voucher in BUSY if it was already imported',
        },
    };
}

module.exports = { execute };