const fs = require('fs').promises;
const path = require('path');
const logger = require('../utils/logger');

/**
 * Generates BUSY 21-compatible Sales Order XML in .DAT format
 * Follows the exact schema from your Busy 21 export reference
 */
class SalesOrderWriter {
    /**
     * Write a sales order as BUSY-compatible XML .DAT file
     */
    async writeSalesOrder(data, outputDir) {
        await this.ensureDir(outputDir);

        const dateStr = this.formatExportDate(new Date());
        const fyStart = this.getFinancialYearStart();
        const filename = `${dateStr}_Vh${fyStart}_Voucher_${data.session_code}.DAT`;
        const filepath = path.join(outputDir, filename);

        const xml = this.buildSalesOrderXml(data);

        await fs.writeFile(filepath, xml, { encoding: 'latin1' });

        logger.info(`✓ Sales order DAT written: ${filename}`);

        return {
            success: true,
            filename,
            filepath,
            session_code: data.session_code,
        };
    }

    /**
     * Build complete BUSY-compatible Sales Order XML
     */
    buildSalesOrderXml(data) {
        const fyDate = this.formatBusyDate(this.getFinancialYearStartDate());
        const orderDate = this.formatBusyDate(new Date(data.business_date || new Date()));
        const now = new Date();

        // Build item entries
        let itemEntriesXml = '';
        let itemMasterXml = '';
        let totalAmount = 0;
        let totalTaxAmount = 0;

        (data.items || []).forEach((item, idx) => {
            const unitPrice = parseFloat(item.unit_price || item.rate || 0) || 0;
            const qty = parseFloat(item.quantity || 0) || 0;
            const lineAmt = qty * unitPrice;
            totalAmount += lineAmt;

            itemEntriesXml += `<ItemDetail>` +
                `<ItemName>${this.escapeXml(item.item_name)}</ItemName>` +
                `<UnitName>${this.escapeXml(item.unit || 'PCS')}</UnitName>` +
                `<Qty>${qty}</Qty>` +
                `<QtyMainUnit>${qty}</QtyMainUnit>` +
                `<Price>${unitPrice.toFixed(2)}</Price>` +
                `<Amt>${lineAmt.toFixed(2)}</Amt>` +
                `<NettAmount>${lineAmt.toFixed(2)}</NettAmount>` +
                `<ItemTaxCategory>${this.escapeXml(item.tax_category || '')}</ItemTaxCategory>` +
                `<tmpItemCode>${idx + 1}</tmpItemCode>` +
                `<tmpVchCode>1</tmpVchCode>` +
                `<MC>Main Store</MC>` +
                `<RecType>4</RecType>` +
                `</ItemDetail>`;

            // Item master entry
            itemMasterXml += `<Item>` +
                `<Name>${this.escapeXml(item.item_name)}</Name>` +
                `<PrintName>${this.escapeXml(item.item_name)}</PrintName>` +
                `<ParentGroup>${this.escapeXml(item.item_category || 'General')}</ParentGroup>` +
                `<MainUnit>${this.escapeXml(item.unit || 'PCS')}</MainUnit>` +
                `<tmpCode>${idx + 1}</tmpCode>` +
                `</Item>`;
        });

        // Tax calculation
        const taxRate = parseFloat(data.tax_rate) || 0.05;
        const taxPercent = taxRate * 100;
        const halfTax = taxPercent / 2;
        totalTaxAmount = totalAmount * taxRate;
        const discountAmount = parseFloat(data.discount_amount) || 0;
        const grandTotal = totalAmount + totalTaxAmount - discountAmount;

        // Build tax sundries
        let billSundriesXml = '';
        if (taxPercent > 0) {
            const cgst = (totalAmount * halfTax / 100).toFixed(2);
            const sgst = (totalAmount * halfTax / 100).toFixed(2);

            billSundriesXml = `<BillSundries>` +
                `<BSDetail>` +
                `<BSName>CGST</BSName>` +
                `<PercentVal>${halfTax.toFixed(2)}</PercentVal>` +
                `<PercentOperatedOn>${totalAmount.toFixed(2)}</PercentOperatedOn>` +
                `<Amt>${cgst}</Amt>` +
                `<tmpBSCode>1</tmpBSCode>` +
                `<tmpVchCode>1</tmpVchCode>` +
                `</BSDetail>` +
                `<BSDetail>` +
                `<BSName>SGST</BSName>` +
                `<PercentVal>${halfTax.toFixed(2)}</PercentVal>` +
                `<PercentOperatedOn>${totalAmount.toFixed(2)}</PercentOperatedOn>` +
                `<Amt>${sgst}</Amt>` +
                `<tmpBSCode>2</tmpBSCode>` +
                `<tmpVchCode>1</tmpVchCode>` +
                `</BSDetail>` +
                `</BillSundries>`;
        }

        // Customer account entry
        const customerXml = `<Account>` +
            `<Name>${this.escapeXml(data.customer_name)}</Name>` +
            `<PrintName>${this.escapeXml(data.customer_name)}</PrintName>` +
            `<ParentGroup>Sundry Debtors</ParentGroup>` +
            `<Address><CountryName>India</CountryName></Address>` +
            `<tmpCode>1</tmpCode>` +
            `<tmpParentGrpCode>116</tmpParentGrpCode>` +
            `</Account>`;

        // Main XML structure
        const xml = `<?xml version="1.0" encoding="iso8859-1"?>` +
            `<BusyData FinYear="${fyDate}">` +

            // Sales Order
            `<SlOds>` +
            `<SaleOrder>` +
            `<VchSeriesName>Main</VchSeriesName>` +
            `<Date>${orderDate}</Date>` +
            `<VchType>12</VchType>` +
            `<VchNo>${data.session_code}</VchNo>` +
            `<MasterName1>${this.escapeXml(data.customer_name)}</MasterName1>` +
            `<MasterName2>Main Store</MasterName2>` +
            `<OriginalID>Main;${orderDate};${data.session_code};SlOd</OriginalID>` +
            `<BillingDetails>` +
            `<PartyName>${this.escapeXml(data.customer_name)}</PartyName>` +
            `<tmpVchCode>1</tmpVchCode>` +
            `</BillingDetails>` +
            `<ItemEntries>${itemEntriesXml}</ItemEntries>` +
            billSundriesXml +
            `<Narration>Table: ${data.table_code || ''} | Phone: ${data.customer_phone || ''}</Narration>` +
            `<tmpVchCode>1</tmpVchCode>` +
            `<tmpTotalAmt>${grandTotal.toFixed(2)}</tmpTotalAmt>` +
            `<tmpSalePurcAmt>${totalAmount.toFixed(2)}</tmpSalePurcAmt>` +
            `</SaleOrder>` +
            `</SlOds>` +

            // Referenced accounts
            `<Accounts>${customerXml}</Accounts>` +

            // Referenced items
            `<Items>${itemMasterXml}</Items>` +

            // Material Center
            `<MaterialCenter><MC><Name>Main Store</Name><tmpCode>1</tmpCode></MC></MaterialCenter>` +

            // Bill Sundries master
            `<BillSundries>` +
            `<BillSundry><Name>CGST</Name><BSMethod>On Percentage</BSMethod><tmpCode>1</tmpCode></BillSundry>` +
            `<BillSundry><Name>SGST</Name><BSMethod>On Percentage</BSMethod><tmpCode>2</tmpCode></BillSundry>` +
            `</BillSundries>` +

            // Version
            `<Version><MajorVer>21</MajorVer><MinorVer>0</MinorVer><RevisionNo>14.7</RevisionNo></Version>` +

            `</BusyData>`;

        return xml;
    }

    // ═══════════════════════════════════════════════════════
    // HELPERS
    // ═══════════════════════════════════════════════════════

    formatBusyDate(date) {
        const d = new Date(date);
        const dd = String(d.getDate()).padStart(2, '0');
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const yyyy = d.getFullYear();
        return `${dd}-${mm}-${yyyy}`;
    }

    formatExportDate(date) {
        const d = new Date(date);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${yyyy}${mm}${dd}`;
    }

    getFinancialYearStart() {
        const now = new Date();
        const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        return `01042${year}`;
    }

    getFinancialYearStartDate() {
        const now = new Date();
        const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        return new Date(year, 3, 1); // April 1
    }

    escapeXml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    async ensureDir(dirPath) {
        try { await fs.mkdir(dirPath, { recursive: true }); }
        catch (err) { if (err.code !== 'EEXIST') throw err; }
    }
}

module.exports = new SalesOrderWriter();