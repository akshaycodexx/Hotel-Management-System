const datWriter = require('../../busy/datWriter');
const logger = require('../../utils/logger');

async function execute(job) {
    const payload = JSON.parse(job.payload);
    logger.info(`Creating invoice DAT: ${payload.session_code}`);

    const result = await datWriter.writeSalesVoucher({
        reference: payload.session_code,
        voucher_type: 'Sales Invoice',
        customer_phone: payload.customer_phone,
        customer_name: payload.customer_name,
        narration: `Invoice for session ${payload.session_code}`,
        business_date: payload.business_date,
        items: [], // Items are already in the SO
        subtotal: payload.subtotal,
        tax_amount: payload.tax_amount,
        tax_percent: 5,
        discount_amount: payload.discount_amount,
        grand_total: payload.grand_total,
        payment_method: payload.payment_method,
        payment_reference: payload.payment_ref,
    });

    return {
        success: true,
        busyReference: `INV-${payload.session_code}`,
        responseData: {
            action: 'dat_file_created',
            filename: result.filename,
            grand_total: payload.grand_total,
        },
    };
}

module.exports = { execute };