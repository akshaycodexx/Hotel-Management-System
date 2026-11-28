const fs = require('fs').promises;
const path = require('path');
const config = require('../config');
const dynamicConfig = require('../config/dynamicConfig');
const logger = require('../utils/logger');

function getOutputDir() {
    const dc = dynamicConfig.getCurrentConfig();
    return dc?.busy_xml_output_dir || config.busy?.xmlInputDir || 'C:\\BUSY_Imports';
}

/**
 * BUSY .DAT File Writer
 *
 * Generates BUSY-compatible .DAT files for import.
 * BUSY .DAT format uses pipe-delimited records:
 *
 * MASTER RECORD FORMAT:
 *   RECORD_TYPE|CODE|NAME|GROUP|VALUE1|VALUE2|...
 *
 * VOUCHER RECORD FORMAT:
 *   VOUCHER_TYPE|DATE|VOUCHER_NO|PARTY|ITEM|QTY|RATE|AMOUNT|...
 */

/**
 * Ensure folder exists
 */
async function ensureFolder(folderPath) {
    try {
        await fs.mkdir(folderPath, { recursive: true });
    } catch (err) {
        if (err.code !== 'EEXIST') throw err;
    }
}

/**
 * Format date for BUSY (DD-MM-YYYY)
 */
function formatBusyDate(dateInput) {
    const d = new Date(dateInput);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
}

/**
 * Escape pipe characters in field values
 */
function escapeField(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/\|/g, ' ').replace(/[\r\n]+/g, ' ').trim();
}

/**
 * Build a pipe-delimited record
 */
function buildRecord(fields) {
    return fields.map(escapeField).join('|');
}

// ═══════════════════════════════════════════════════════════
// CUSTOMER LEDGER (Master Data)
// ═══════════════════════════════════════════════════════════

/**
 * Generate .DAT file for customer ledger (Sundry Debtor)
 * Format: MSAll (Master All)
 */
async function writeCustomerLedger(data) {
    const dateStr = formatBusyDate(new Date()).replace(/-/g, '');
    const filename = `${dateStr}_MSAll_${data.phone}.DAT`;

    const outputDir = data.outputDir || getOutputDir();
    await ensureFolder(outputDir);

    const filepath = path.join(outputDir, filename);

    // BUSY Master Record for Ledger Account
    // Format: LEDGER|CODE|NAME|GROUP|OPENING_TYPE|OPENING_AMT|PHONE|EMAIL|ADDRESS|...
    const record = buildRecord([
        'LEDGER',                              // Record type
        data.phone,                             // Unique code (using phone)
        data.name,                              // Ledger name
        data.group || 'Sundry Debtors',        // Parent group
        'DR',                                   // Opening balance type
        '0',                                    // Opening balance amount
        data.phone,                             // Phone
        data.email || '',                       // Email
        data.address || '',                     // Address
        '',                                     // City
        '',                                     // State
        '',                                     // Country
        '',                                     // GSTIN
        '',                                     // PAN
        'Y',                                    // Bill-wise details
        '0',                                    // Credit period days
        '0',                                    // Credit limit
    ]);

    const content = record + '\r\n';
    await fs.writeFile(filepath, content, 'utf8');

    logger.info(`DAT written: ${filename}`);

    return {
        success: true,
        filename,
        filepath,
        message: `Customer ledger DAT file created. ` +
                 `Import via BUSY: Utilities → Data Import → Master`,
    };
}

// ═══════════════════════════════════════════════════════════
// SALES VOUCHER (Order/Invoice)
// ═══════════════════════════════════════════════════════════

/**
 * Generate .DAT file for sales voucher
 * Format: Vh (Voucher)
 */
async function writeSalesVoucher(data) {
    const dateStr = formatBusyDate(new Date()).replace(/-/g, '');
    const busyDate = formatBusyDate(data.business_date || new Date());
    const voucherDate = busyDate.replace(/-/g, '');

    const filename = `${dateStr}_Vh${voucherDate}_${data.reference}.DAT`;
    const outputDir = data.outputDir || getOutputDir();
    await ensureFolder(outputDir);

    const filepath = path.join(outputDir, filename);

    const lines = [];

    // Header record
    // Format: HEADER|VOUCHER_TYPE|VOUCHER_NO|DATE|PARTY_CODE|PARTY_NAME|NARRATION|TOTAL
    lines.push(buildRecord([
        'HEADER',
        data.voucher_type || 'Sales',
        data.reference,
        busyDate,
        data.customer_phone,
        data.customer_name,
        data.narration || `Table: ${data.table_code}`,
        data.grand_total || 0,
    ]));

    // Item records
    // Format: ITEM|ITEM_CODE|ITEM_NAME|QTY|UNIT|RATE|AMOUNT|TAX_PCT|TAX_AMT
    for (const item of data.items || []) {
        lines.push(buildRecord([
            'ITEM',
            item.item_code,
            item.item_name,
            item.quantity,
            item.unit || 'PCS',
            item.rate,
            item.amount,
            item.tax_percent || 0,
            item.tax_amount || 0,
        ]));
    }

    // Tax record (if applicable)
    if (data.tax_amount && data.tax_amount > 0) {
        lines.push(buildRecord([
            'TAX',
            'GST',
            data.tax_percent || 5,
            data.tax_amount,
        ]));
    }

    // Payment record (for invoices)
    if (data.payment_method) {
        lines.push(buildRecord([
            'PAYMENT',
            data.payment_method,
            data.payment_reference || '',
            data.grand_total,
        ]));
    }

    // Footer/Total
    lines.push(buildRecord([
        'TOTAL',
        data.subtotal || 0,
        data.tax_amount || 0,
        data.discount_amount || 0,
        data.grand_total || 0,
    ]));

    const content = lines.join('\r\n') + '\r\n';
    await fs.writeFile(filepath, content, 'utf8');

    logger.info(`Sales voucher DAT written: ${filename}`);

    return {
        success: true,
        filename,
        filepath,
        message: `Sales voucher DAT file created. ` +
                 `Import via BUSY: Utilities → Data Import → Voucher`,
    };
}

// ═══════════════════════════════════════════════════════════
// ROUND ITEMS (Append to existing voucher — separate DAT)
// ═══════════════════════════════════════════════════════════

async function writeRoundItems(data) {
    return await writeSalesVoucher({
        reference: `${data.busy_so_ref}_R${data.round_number}`,
        voucher_type: 'Sales Order',
        customer_phone: data.customer_phone || '',
        customer_name: data.customer_name || '',
        narration: `Round ${data.round_number} for ${data.busy_so_ref}`,
        business_date: new Date(),
        items: data.items,
        grand_total: (data.items || []).reduce((sum, i) => sum + (parseFloat(i.amount) || 0), 0),
    });
}

// ═══════════════════════════════════════════════════════════
// TEST FILE (For connection verification)
// ═══════════════════════════════════════════════════════════

async function writeTestFile() {
    const outputDir = getOutputDir();

    // Verify folder is writable
    await ensureFolder(outputDir);

    const testFile = path.join(outputDir, `TEST_${Date.now()}.txt`);
    const content = `BUSY Middleware Test File\r\n` +
                    `Timestamp: ${new Date().toISOString()}\r\n` +
                    `This confirms the middleware can write to the BUSY folder.\r\n`;

    await fs.writeFile(testFile, content, 'utf8');

    // Clean up test file after 2 seconds
    setTimeout(async () => {
        try {
            await fs.unlink(testFile);
        } catch { /* ignore */ }
    }, 2000);

    return {
        success: true,
        folder: outputDir,
        message: 'Successfully wrote test file to BUSY import folder',
    };
}

module.exports = {
    writeCustomerLedger,
    writeSalesVoucher,
    writeRoundItems,
    writeTestFile,
    formatBusyDate,
    ensureFolder,
};