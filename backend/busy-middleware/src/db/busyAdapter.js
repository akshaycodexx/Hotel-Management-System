const sql = require('mssql');
const fs = require('fs').promises;
const logger = require('../utils/logger');
const AccessConnector = require('../busy/accessConnector');

class BusyAdapter {
    constructor() {
        this.dbType = null;
        this.connection = null;
        this.accessConnector = null;
        this.config = null;
        this.discoveredTables = null;
    }

    async initialize(config) {
        this.config = config;
        this.dbType = config.busy_db_type || 'sqlserver';

        logger.info(`Initializing BUSY adapter: ${this.dbType}`);

        if (this.dbType === 'sqlserver') {
            await this.initSqlServer();
        } else if (this.dbType === 'msaccess') {
            await this.initMsAccess();
        } else {
            throw new Error(`Unsupported database type: ${this.dbType}`);
        }

        await this.discoverTables();
    }

    async initSqlServer() {
        const sqlConfig = {
            server: this.config.busy_db_server || 'localhost',
            database: this.config.busy_db_name,
            user: this.config.busy_db_user,
            password: this.config.busy_db_password,
            options: {
                trustServerCertificate: this.config.busy_db_trust_cert === 'true',
                encrypt: true,
                connectTimeout: 15000,
                requestTimeout: 30000,
            },
            pool: { max: 3, min: 1, idleTimeoutMillis: 30000 },
        };

        const port = this.config.busy_db_port;
        if (port && !isNaN(parseInt(port))) {
            sqlConfig.port = parseInt(port);
        }

        const instance = this.config.busy_db_instance;
        if (instance && !port) {
            sqlConfig.options.instanceName = instance;
        }

        this.connection = await sql.connect(sqlConfig);
        logger.info('✓ Connected to BUSY SQL Server');
    }

    async initMsAccess() {
        this.accessConnector = new AccessConnector();
        await this.accessConnector.initialize(
            this.config.busy_access_path,
            this.config.busy_access_password
        );
        logger.info('✓ Access connector initialized');
    }

    async discoverTables() {
        try {
            let tables = [];

            if (this.dbType === 'sqlserver') {
                const result = await this.query(
                    "SELECT name FROM sys.tables ORDER BY name"
                );
                tables = result.map(r => r.name);
            } else {
                // Use Access connector's getTables method
                tables = await this.accessConnector.getTables();
            }

            this.discoveredTables = tables;
            logger.info(`Discovered ${tables.length} tables in BUSY database`);

            const itemTables = tables.filter(t => /item|stock|product/i.test(t));
            const groupTables = tables.filter(t => /grp|group|category/i.test(t));

            logger.info(`Item tables: ${itemTables.slice(0, 5).join(', ') || 'none'}`);
            logger.info(`Group tables: ${groupTables.slice(0, 5).join(', ') || 'none'}`);
        } catch (err) {
            logger.warn(`Table discovery failed: ${err.message}`);
        }
    }

    findTable(patterns) {
        if (!this.discoveredTables) return null;
        for (const pattern of patterns) {
            const regex = new RegExp(pattern, 'i');
            const match = this.discoveredTables.find(t => regex.test(t));
            if (match) return match;
        }
        return null;
    }

    async query(sqlQuery, params = {}) {
        if (this.dbType === 'sqlserver') {
            return await this.querySqlServer(sqlQuery, params);
        } else {
            // For Access, substitute params inline
            let processedQuery = sqlQuery;
            Object.entries(params).forEach(([key, value]) => {
                const placeholder = `:${key}`;
                const escaped = this.escapeAccessValue(value);
                processedQuery = processedQuery.replace(
                    new RegExp(placeholder, 'g'),
                    escaped
                );
            });
            return await this.accessConnector.query(processedQuery);
        }
    }

    async querySqlServer(sqlQuery, params) {
        const request = this.connection.request();
        Object.entries(params).forEach(([key, value]) => {
            request.input(key, this.getSqlType(value), value);
        });
        const result = await request.query(sqlQuery);
        return result.recordset;
    }

    escapeAccessValue(value) {
        if (value === null || value === undefined) return 'NULL';
        if (typeof value === 'number') return value.toString();
        if (typeof value === 'boolean') return value ? '-1' : '0';
        if (value instanceof Date) {
            return `#${value.toISOString().split('T')[0]}#`;
        }
        return `'${String(value).replace(/'/g, "''")}'`;
    }

    getSqlType(value) {
        if (typeof value === 'number') {
            return Number.isInteger(value) ? sql.Int : sql.Decimal(18, 4);
        }
        if (typeof value === 'boolean') return sql.Bit;
        if (value instanceof Date) return sql.DateTime;
        return sql.NVarChar;
    }

    async getTableColumns(tableName) {
        try {
            if (this.dbType === 'sqlserver') {
                const result = await this.query(
                    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
                     WHERE TABLE_NAME = :tbl ORDER BY ORDINAL_POSITION`,
                    { tbl: tableName }
                );
                return result.map(r => r.COLUMN_NAME);
            } else {
                // Get columns via TOP 1 query
                const sample = await this.query(
                    `SELECT TOP 1 * FROM [${tableName}]`
                );
                if (sample.length > 0) {
                    return Object.keys(sample[0]);
                }
                // Empty table - try schema
                try {
                    const empty = await this.query(`SELECT * FROM [${tableName}] WHERE 1=0`);
                    return Object.keys(empty[0] || {});
                } catch {
                    return [];
                }
            }
        } catch (err) {
            logger.warn(`Could not get columns for ${tableName}: ${err.message}`);
            return [];
        }
    }

    async fetchStockItems() {
        const itemTable = this.findTable([
            '^Item_?Master$',
            '^Master001$',
            '^Master1$',
            '^Item$',
            '^Items$',
            '^ITEMS$',
        ]);

        if (!itemTable) {
            logger.error('No item table found');
            logger.info(`Available tables: ${this.discoveredTables?.slice(0, 30).join(', ')}`);
            throw new Error(
                `No item master table found. Tables: ${this.discoveredTables?.slice(0, 15).join(', ')}`
            );
        }

        const groupTable = this.findTable([
            '^Item_?Grp$',
            '^Item_?Group$',
            '^Group_?Master$',
            '^ITMGRP$',
        ]);

        logger.info(`Using item table: ${itemTable}, group: ${groupTable || 'none'}`);

        const itemColumns = await this.getTableColumns(itemTable);
        logger.info(`Item columns (${itemColumns.length}): ${itemColumns.slice(0, 20).join(', ')}...`);

        return await this.queryItemsAdaptive(itemTable, groupTable, itemColumns);
    }

    async queryItemsAdaptive(itemTable, groupTable, columns) {
        const colMap = {
            code: this.findColumn(columns, ['ItemCode', 'Code', 'MC1', 'ID']),
            name: this.findColumn(columns, ['ItemName', 'Name', 'MC2', 'Description']),
            group: this.findColumn(columns, ['GroupName', 'Group', 'GroupCode', 'MC3', 'Category']),
            rate: this.findColumn(columns, ['SaleRate', 'Rate', 'SalePrice', 'MN1', 'Price']),
            purchaseRate: this.findColumn(columns, ['PurcRate', 'PurchaseRate', 'MN5', 'CostRate']),
            stock: this.findColumn(columns, ['StockQty', 'Stock', 'ClosingStock', 'MN2', 'BalQty', 'OpStock', 'OpeningStock', 'D1', 'D2']),
            unit: this.findColumn(columns, ['Unit', 'UOM', 'MC4', 'MainUnit']),
            tax: this.findColumn(columns, ['TaxPct', 'TaxPercent', 'MN3', 'GST', 'TaxRate']),
            hsn: this.findColumn(columns, ['HSN', 'HSNCode', 'HSN_SAC']),
            alias: this.findColumn(columns, ['Alias', 'ShortName', 'PrintName']),
            description: this.findColumn(columns, ['Description', 'ItemDesc', 'Narration']),
            mrp: this.findColumn(columns, ['MRP', 'MaxRetailPrice']),
        };

        logger.info(`Column mapping: ${JSON.stringify(colMap)}`);

        const selectParts = [];
        Object.entries(colMap).forEach(([alias, colName]) => {
            if (colName) {
                selectParts.push(`i.[${colName}] AS ${alias}`);
            } else {
                selectParts.push(`NULL AS ${alias}`);
            }
        });

        let query = `SELECT ${selectParts.join(', ')} FROM [${itemTable}] i`;

        if (colMap.name) {
            query += ` ORDER BY i.[${colMap.name}]`;
        }

        const rows = await this.query(query);
        logger.info(`Query returned ${rows.length} rows`);

        return rows.map(row => ({
            item_code: String(row.code || '').trim(),
            item_name: String(row.name || 'Unnamed').trim(),
            category: String(row.group || 'Uncategorized').trim(),
            sale_rate: parseFloat(row.rate) || 0,
            purchase_rate: parseFloat(row.purchaseRate) || 0,
            mrp: parseFloat(row.mrp) || 0,
            stock_quantity: parseFloat(row.stock) || 0,
            tax_percent: parseFloat(row.tax) || 0,
            unit: String(row.unit || 'PCS').trim(),
            hsn_code: row.hsn ? String(row.hsn).trim() : null,
            alias: row.alias ? String(row.alias).trim() : null,
            description: row.description ? String(row.description).trim() : null,
            image_url: null,
            is_active: true,
        })).filter(item => item.item_code);
    }

    findColumn(columns, patterns) {
        for (const pattern of patterns) {
            const match = columns.find(c =>
                c.toLowerCase() === pattern.toLowerCase()
            );
            if (match) return match;
        }
        return null;
    }

    async findCustomerLedger(phone) {
        // Simplified - just return null for now
        return null;
    }

    async findSalesOrder(reference) {
        return null;
    }

    async testConnection() {
        try {
            if (this.dbType === 'sqlserver') {
                const result = await this.query(
                    'SELECT @@VERSION AS version, DB_NAME() AS db_name'
                );

                return {
                    success: true,
                    db_type: 'sqlserver',
                    version: (result[0]?.version || '').substring(0, 100),
                    database: result[0]?.db_name || 'Unknown',
                    tables_found: this.discoveredTables?.length || 0,
                    sample_tables: this.discoveredTables?.slice(0, 15) || [],
                };
            } else {
                return {
                    success: true,
                    db_type: 'msaccess',
                    database: this.config.busy_access_path,
                    tables_found: this.discoveredTables?.length || 0,
                    sample_tables: this.discoveredTables?.slice(0, 15) || [],
                };
            }
        } catch (err) {
            return {
                success: false,
                db_type: this.dbType,
                error: err.message,
            };
        }
    }

    async close() {
        try {
            if (this.dbType === 'sqlserver' && this.connection) {
                await this.connection.close();
            }
            if (this.accessConnector) {
                await this.accessConnector.close();
            }
            this.connection = null;
            this.accessConnector = null;
        } catch (err) {
            logger.error('Error closing connection', { error: err.message });
        }
    }
}

module.exports = new BusyAdapter();