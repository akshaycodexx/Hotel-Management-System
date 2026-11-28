const xml2js = require('xml2js');
const logger = require('../utils/logger');

/**
 * BUSY 21 XML Parser
 * Uses exact field names from BUSY 21 Export Schema Reference
 */
class BusyXmlParser {
    constructor() {
        this.parser = new xml2js.Parser({
            explicitArray: false,
            ignoreAttrs: false,
            trim: true,
            emptyTag: null,
            mergeAttrs: true,
        });
    }

    async parse(xmlContent) {
        try {
            let cleaned = xmlContent.trim();
            if (cleaned.charCodeAt(0) === 0xFEFF) {
                cleaned = cleaned.slice(1);
            }

            const result = await this.parser.parseStringPromise(cleaned);
            const busyData = result?.BusyData || {};

            const parsed = {
                finYear: busyData.FinYear || null,
                accountGroups: this.extractAccountGroups(busyData),
                accounts: this.extractAccounts(busyData),
                itemGroups: this.extractItemGroups(busyData),
                items: this.extractItems(busyData),
                units: this.extractUnits(busyData),
                metadata: this.extractMetadata(busyData),
            };

            logger.info(`XML Parsed: ${parsed.items.length} items, ${parsed.itemGroups.length} groups, ${parsed.accounts.length} accounts`);

            // Debug: Log first item if any
            if (parsed.items.length > 0) {
                logger.debug(`Sample item: ${JSON.stringify(parsed.items[0])}`);
            } else {
                // Log available top-level keys to debug
                const keys = Object.keys(busyData);
                logger.warn(`No items found. Available XML sections: ${keys.join(', ')}`);

                // Try to find items under any key
                for (const key of keys) {
                    const section = busyData[key];
                    if (section && typeof section === 'object') {
                        const subKeys = Object.keys(section);
                        if (subKeys.some(k => k.toLowerCase().includes('item'))) {
                            logger.info(`Found item-like section under '${key}': ${subKeys.join(', ')}`);
                        }
                    }
                }
            }

            return parsed;
        } catch (err) {
            throw new Error(`XML parse failed: ${err.message}`);
        }
    }

    extractAccountGroups(data) {
        const raw = data.AccountGroups?.AccountGroup;
        if (!raw) return [];
        const groups = Array.isArray(raw) ? raw : [raw];
        return groups.map(g => ({
            name: this.t(g.Name),
            parent: this.t(g.ParentGroupName),
            isPrimary: this.t(g.PrimaryGroup) === 'True',
            code: this.t(g.tmpCode),
            parentCode: this.t(g.tmpParentGrpCode),
        })).filter(g => g.name);
    }

    extractAccounts(data) {
        const raw = data.Accounts?.Account;
        if (!raw) return [];
        const accounts = Array.isArray(raw) ? raw : [raw];
        return accounts.map(a => ({
            name: this.t(a.Name),
            printName: this.t(a.PrintName),
            parentGroup: this.t(a.ParentGroup),
            code: this.t(a.tmpCode),
        })).filter(a => a.name);
    }

    extractItemGroups(data) {
        const raw = data.ItemGroups?.ItemGroup;
        if (!raw) return [];
        const groups = Array.isArray(raw) ? raw : [raw];
        return groups.map(g => ({
            name: this.t(g.Name),
            parent: this.t(g.ParentGroupName),
            isPrimary: this.t(g.PrimaryGroup) === 'True',
            code: this.t(g.tmpCode),
            parentCode: this.t(g.tmpParentGrpCode),
        })).filter(g => g.name);
    }

    /**
     * Extract items using BUSY 21's EXACT field names
     * Reference: BUSY 21 Export Schema
     */
    extractItems(data) {
        const raw = data.Items?.Item;
        if (!raw) {
            logger.warn('No Items.Item found in XML');
            return [];
        }

        const items = Array.isArray(raw) ? raw : [raw];
        logger.info(`Found ${items.length} raw item entries`);

        // Debug: log field names of first item
        if (items.length > 0) {
            const firstItemKeys = Object.keys(items[0]);
            logger.debug(`Item fields available: ${firstItemKeys.join(', ')}`);
        }

        return items.map(item => {
            const mapped = {
                // Identity — BUSY 21 exact field names
                code: this.t(item.tmpCode) || this.t(item.Name),
                name: this.t(item.Name),
                printName: this.t(item.PrintName),
                alias: this.t(item.Alias),

                // Category — BUSY 21 uses ParentGroup
                group: this.t(item.ParentGroup) || 'Uncategorized',
                groupCode: this.t(item.tmpParentGrpCode),

                // Pricing — BUSY 21 uses SalePriceDU (not SalePrice)
                salePrice: this.n(item.SalePriceDU) ||
                           this.n(item.SalePrice) ||
                           this.n(item.SaleRate) ||
                           this.n(item.Rate) ||
                           this.n(item.Price),

                purchasePrice: this.n(item.PurchasePrice) ||
                               this.n(item.PurcRate) ||
                               this.n(item.PurcPrice),

                mrp: this.n(item.MRP) ||
                     this.n(item.MaxRetailPrice),

                // Stock — BUSY uses OPStockInMainUnit, OpeningStock, StockQty, etc.
                openingStock: this.n(item.OPStockInMainUnit) ||
                              this.n(item.OpeningStock) ||
                              this.n(item.OpStock) ||
                              this.n(item.CurrentStock) ||
                              this.n(item.StockQty) ||
                              this.n(item.Stock) ||
                              this.n(item.BalQty) ||
                              this.n(item.Quantity) ||
                              this.n(item.ClosingStock) || 0,

                openingStockAlt: this.n(item.OPStockInAltUnit),

                stockValue: this.n(item.OPStockValue) ||
                            this.n(item.OpeningStockValue),

                // Units — BUSY 21 uses MainUnit and AltUnit
                unit: this.t(item.MainUnit) || this.t(item.Unit) || 'PCS',
                altUnit: this.t(item.AltUnit),
                conversionFactor: this.n(item.ConversionFactor) || 1,

                // Tax — BUSY 21 uses TaxCategory, TaxRateLocal, TaxRateCentral
                taxCategory: this.t(item.TaxCategory),
                taxRateLocal: this.n(item.TaxRateLocal),
                taxRateCentral: this.n(item.TaxRateCentral),

                // Combined GST rate
                gstRate: this.n(item.TaxRateCentral) ||
                         (this.n(item.TaxRateLocal) * 2) ||
                         this.n(item.GSTRate) ||
                         this.n(item.TaxRate) ||
                         this.n(item.TaxPct),

                // HSN
                hsnCode: this.t(item.HSNCode) ||
                         this.t(item.HSN_SAC) ||
                         this.t(item.HSN),

                // Linked accounts
                salesAccount: this.t(item.SalesAccount),
                purchaseAccount: this.t(item.PurchaseAccount),

                // Description
                description: this.t(item.Description) ||
                             this.t(item.ItemDescription),

                // Status
                isService: this.t(item.ServiceItem) === 'True',
                isActive: this.t(item.IsActive) !== 'False' &&
                          this.t(item.Status) !== 'D',

                // OPStock Details (per material center)
                opStockDetails: this.extractOPStockDetails(item),
            };

            return mapped;
        }).filter(i => i.name);
    }

    /**
     * Extract opening stock per material center
     */
    extractOPStockDetails(item) {
        const details = item.OPStockDetails?.OPMCStockDetail;
        if (!details) return [];

        const arr = Array.isArray(details) ? details : [details];
        return arr.map(d => ({
            mcName: this.t(d.MCName),
            stockMainUnit: this.n(d.OPStockMainUnit),
            stockAltUnit: this.n(d.OPStockAltUnit),
        }));
    }

    extractUnits(data) {
        const raw = data.Units?.Unit;
        if (!raw) return [];
        const units = Array.isArray(raw) ? raw : [raw];
        return units.map(u => ({
            name: this.t(u.Name),
            formalName: this.t(u.FormalName),
            code: this.t(u.tmpCode),
        })).filter(u => u.name);
    }

    extractMetadata(data) {
        const version = data.Version || {};
        return {
            finYear: data.FinYear,
            busyVersion: `${this.t(version.MajorVer)}.${this.t(version.MinorVer)}.${this.t(version.RevisionNo)}`,
        };
    }

    /**
     * Text extraction — handles all XML value types
     */
    t(value) {
        if (value === null || value === undefined) return null;
        if (typeof value === 'string') return value.trim() || null;
        if (typeof value === 'object' && value._) return String(value._).trim() || null;
        if (typeof value === 'number') return String(value);
        const str = String(value).trim();
        return str || null;
    }

    /**
     * Number extraction
     */
    n(value) {
        const text = this.t(value);
        if (!text) return 0;
        const num = parseFloat(text);
        return isNaN(num) ? 0 : num;
    }
}

module.exports = new BusyXmlParser();