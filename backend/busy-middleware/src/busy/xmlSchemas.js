const { create } = require('xmlbuilder2');
const config = require('../config');

/**
 * Generate BUSY-compatible XML for Sales Order
 *
 * NOTE: BUSY XML format varies by version. This is a common structure.
 * Consult your BUSY documentation for exact schema.
 */
function buildSalesOrderXml(data) {
    const doc = create({ version: '1.0', encoding: 'UTF-8' })
        .ele('BusyData')
            .att('Version', '17')
            .att('CompanyCode', config.busy.companyCode)
            .ele('SalesOrder')
                .att('Action', 'CREATE')
                .ele('VoucherType').txt('Sales Order').up()
                .ele('Reference').txt(data.reference).up()
                .ele('Date').txt(formatBusyDate(data.business_date)).up()
                .ele('PartyName').txt(data.customer_name).up()
                .ele('PartyPhone').txt(data.customer_phone).up()
                .ele('Narration').txt(`Table: ${data.table_code}`).up()
                .ele('Status').txt('DRAFT').up()
            .up()
        .up();

    return doc.end({ prettyPrint: true });
}

/**
 * Generate BUSY XML for adding items to existing sales order
 */
function buildAppendItemsXml(data) {
    const doc = create({ version: '1.0', encoding: 'UTF-8' });
    const root = doc.ele('BusyData')
        .att('Version', '17')
        .att('CompanyCode', config.busy.companyCode);

    const salesOrder = root.ele('SalesOrder')
        .att('Action', 'APPEND_ITEMS')
        .ele('Reference').txt(data.busy_so_ref).up();

    const itemsNode = salesOrder.ele('Items');

    data.items.forEach((item) => {
        itemsNode.ele('Item')
            .ele('ItemCode').txt(item.item_code).up()
            .ele('ItemName').txt(item.item_name).up()
            .ele('Quantity').txt(item.quantity.toString()).up()
            .ele('Rate').txt(item.rate.toFixed(2)).up()
            .ele('Amount').txt(item.amount.toFixed(2)).up()
            .ele('Remarks').txt(item.notes || '').up()
        .up();
    });

    // Include special instructions if any
    if (data.special_instructions) {
        salesOrder.ele('Narration').txt(data.special_instructions).up();
    }

    return doc.end({ prettyPrint: true });
}

/**
 * Generate BUSY XML for invoice
 */
function buildInvoiceXml(data) {
    const doc = create({ version: '1.0', encoding: 'UTF-8' })
        .ele('BusyData')
            .att('Version', '17')
            .att('CompanyCode', config.busy.companyCode)
            .ele('Invoice')
                .att('Action', 'CREATE')
                .ele('VoucherType').txt('Sales Invoice').up()
                .ele('Reference').txt(data.session_code).up()
                .ele('BasedOn').txt(data.busy_so_ref || '').up()
                .ele('Date').txt(formatBusyDate(data.business_date)).up()
                .ele('PartyName').txt(data.customer_name).up()
                .ele('PartyPhone').txt(data.customer_phone).up()
                .ele('Subtotal').txt(data.subtotal.toFixed(2)).up()
                .ele('TaxAmount').txt(data.tax_amount.toFixed(2)).up()
                .ele('Discount').txt(data.discount_amount.toFixed(2)).up()
                .ele('TotalAmount').txt(data.grand_total.toFixed(2)).up()
                .ele('PaymentMode').txt(data.payment_method).up()
                .ele('PaymentReference').txt(data.payment_ref || '').up()
                .ele('Status').txt('FINAL').up()
            .up()
        .up();

    return doc.end({ prettyPrint: true });
}

/**
 * Generate BUSY XML for removing items
 */
function buildRemoveItemsXml(data) {
    const doc = create({ version: '1.0', encoding: 'UTF-8' })
        .ele('BusyData')
            .att('Version', '17')
            .att('CompanyCode', config.busy.companyCode)
            .ele('SalesOrder')
                .att('Action', 'REMOVE_ITEMS')
                .ele('Reference').txt(data.busy_so_ref).up()
                .ele('RemoveReference').txt(data.round_code).up()
                .ele('Reason').txt(data.reason).up()
            .up()
        .up();

    return doc.end({ prettyPrint: true });
}

/**
 * Format date for BUSY (DD-MM-YYYY)
 */
function formatBusyDate(dateString) {
    const d = new Date(dateString);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
}

/**
 * Generate BUSY XML for creating customer ledger (Sundry Debtor)
 */
function buildCustomerLedgerXml(data) {
    const doc = create({ version: '1.0', encoding: 'UTF-8' })
        .ele('BusyData')
            .att('Version', '17')
            .att('CompanyCode', config.busy.companyCode)
            .ele('Ledger')
                .att('Action', 'CREATE')
                .ele('LedgerName').txt(data.name).up()
                .ele('Group').txt(data.group || 'Sundry Debtors').up()
                .ele('Phone').txt(data.phone).up()
                .ele('OpeningBalance').txt((data.opening_balance || 0).toString()).up()
                .ele('OpeningType').txt('DR').up()
                .ele('BillWiseDetails').txt('Y').up()
                .ele('CreditPeriod').txt('0').up()
                .ele('CreditLimit').txt('0').up()
            .up()
        .up();

    return doc.end({ prettyPrint: true });
}

module.exports = {
    buildSalesOrderXml,
    buildAppendItemsXml,
    buildInvoiceXml,
    buildRemoveItemsXml,
    buildCustomerLedgerXml,
    formatBusyDate,
};