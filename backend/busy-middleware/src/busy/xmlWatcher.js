const fs = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const sql = require('mssql');
const logger = require('../utils/logger');
const xmlParser = require('./xmlParser');
const api = require('../worker/api');
const restaurantDb = require('../db/restaurantDb');

class XmlWatcher {
    constructor() {
        this.isRunning = false;
        this.watchInterval = null;
        this.knownHashes = new Set();
        this.processingFiles = new Set();
    }

    async start(options = {}) {
        const { watchDir, processedDir, intervalMs = 15000 } = options;

        if (this.isRunning) return;

        await this.ensureDir(watchDir);
        await this.ensureDir(processedDir);

        this.watchDir = watchDir;
        this.processedDir = processedDir;
        this.intervalMs = intervalMs;
        this.isRunning = true;

        logger.info(`▶ XML Watcher started`);
        logger.info(`  Watch dir:     ${watchDir}`);
        logger.info(`  Processed dir: ${processedDir}`);
        logger.info(`  Interval:      ${intervalMs}ms`);

        await this.loadKnownHashes();
        await this.scan();

        this.watchInterval = setInterval(
            () => this.scan().catch(err => logger.error('Scan error', { error: err.message })),
            intervalMs
        );
    }

    async stop() {
        if (this.watchInterval) {
            clearInterval(this.watchInterval);
            this.watchInterval = null;
        }
        this.isRunning = false;
        logger.info('XML watcher stopped');
    }

    async loadKnownHashes() {
        try {
            const pool = await restaurantDb.connect();
            const result = await pool.request().query(`
                SELECT file_hash FROM dbo.busy_xml_files
                WHERE status = 'completed' AND file_hash IS NOT NULL
            `);
            this.knownHashes = new Set(
                result.recordset.map(r => r.file_hash).filter(Boolean)
            );
            logger.info(`Loaded ${this.knownHashes.size} known file hashes`);
        } catch (err) {
            logger.warn('Could not load known hashes', { error: err.message });
        }
    }

    async scan() {
        try {
            const files = await fs.readdir(this.watchDir);
            const dataFiles = files.filter(f => {
                const ext = path.extname(f).toLowerCase();
                return ext === '.dat' || ext === '.xml';
            });

            if (dataFiles.length === 0) return;

            for (const filename of dataFiles) {
                if (this.processingFiles.has(filename)) continue;
                const filepath = path.join(this.watchDir, filename);
                await this.processFile(filepath, filename);
            }
        } catch (err) {
            if (err.code !== 'ENOENT') {
                logger.error(`Scan failed: ${err.message}`);
            }
        }
    }

    async processFile(filepath, filename) {
        this.processingFiles.add(filename);

        try {
            // Wait for file to be stable
            const stats1 = await fs.stat(filepath);
            await this.sleep(500);
            const stats2 = await fs.stat(filepath);
            if (stats1.size !== stats2.size) return;

            // Read content
            const content = await fs.readFile(filepath, 'utf8');
            const trimmed = content.trim();

            // Verify it's XML
            if (!trimmed.startsWith('<?xml') && !trimmed.includes('<BusyData')) {
                logger.warn(`Skipping non-XML: ${filename}`);
                await this.moveFile(filepath, filename, 'skipped');
                return;
            }

            // Hash for dedup
            const hash = crypto.createHash('sha256').update(content).digest('hex');

            // Skip if already processed successfully
            if (this.knownHashes.has(hash)) {
                await this.moveFile(filepath, filename, 'duplicate');
                return;
            }

            logger.info(`📄 Processing: ${filename} (${(stats1.size / 1024).toFixed(2)} KB)`);

            // Record file using MERGE (handles duplicates gracefully)
            const fileId = await this.recordFileUpsert(filename, filepath, stats1.size, hash);

            // Parse XML
            const data = await xmlParser.parse(content);

            logger.info(`  Parsed: ${data.items.length} items, ${data.itemGroups.length} groups, ${data.accounts.length} accounts`);

            // Sync if we have data
            if (data.items.length > 0 || data.itemGroups.length > 0) {
                await this.syncToBackend(data);

                await this.updateFileStatus(fileId, 'completed', {
                    items: data.items.length,
                    categories: data.itemGroups.length,
                    accounts: data.accounts.length,
                });

                logger.info(`  ✓ Synced: ${data.items.length} items, ${data.itemGroups.length} categories`);
            } else {
                logger.info(`  ⓘ No items found — skipping menu sync`);
                await this.updateFileStatus(fileId, 'completed', {
                    accounts: data.accounts.length,
                });
            }

            this.knownHashes.add(hash);
            await this.moveFile(filepath, filename, 'processed');
            logger.info(`✓ Completed: ${filename}`);

        } catch (err) {
            logger.error(`Failed: ${filename}: ${err.message}`);
        } finally {
            this.processingFiles.delete(filename);
        }
    }

    /**
     * UPSERT file record — never fails on duplicate
     */
    async recordFileUpsert(filename, filepath, size, hash) {
        const pool = await restaurantDb.connect();

        // First try to find existing record
        const existing = await pool.request()
            .input('hash', sql.NVarChar, hash)
            .query(`SELECT id FROM dbo.busy_xml_files WHERE file_hash = @hash`);

        if (existing.recordset.length > 0) {
            // Update existing record
            const id = existing.recordset[0].id;
            await pool.request()
                .input('id', sql.UniqueIdentifier, id)
                .input('filename', sql.NVarChar, filename)
                .input('filepath', sql.NVarChar, filepath)
                .input('size', sql.BigInt, size)
                .query(`
                    UPDATE dbo.busy_xml_files
                    SET filename = @filename,
                        file_path = @filepath,
                        file_size_bytes = @size,
                        status = 'processing',
                        error_message = NULL,
                        processed_at = NULL
                    WHERE id = @id
                `);
            return id;
        }

        // Insert new record
        const result = await pool.request()
            .input('filename', sql.NVarChar, filename)
            .input('filepath', sql.NVarChar, filepath)
            .input('size', sql.BigInt, size)
            .input('hash', sql.NVarChar, hash)
            .query(`
                INSERT INTO dbo.busy_xml_files (
                    filename, file_path, file_size_bytes, file_hash, status
                )
                OUTPUT INSERTED.id
                VALUES (@filename, @filepath, @size, @hash, 'processing')
            `);

        return result.recordset[0].id;
    }

    async updateFileStatus(fileId, status, counts = {}) {
        try {
            const pool = await restaurantDb.connect();
            await pool.request()
                .input('id', sql.UniqueIdentifier, fileId)
                .input('status', sql.NVarChar, status)
                .input('items', sql.Int, counts.items || 0)
                .input('cats', sql.Int, counts.categories || 0)
                .input('accs', sql.Int, counts.accounts || 0)
                .query(`
                    UPDATE dbo.busy_xml_files
                    SET status = @status,
                        items_count = @items,
                        categories_count = @cats,
                        accounts_count = @accs,
                        processed_at = GETUTCDATE()
                    WHERE id = @id
                `);

            // Update last sync settings
            if (status === 'completed' && (counts.items || 0) > 0) {
                await pool.request()
                    .input('count', sql.NVarChar, String(counts.items || 0))
                    .query(`
                        UPDATE dbo.app_settings
                        SET setting_value = CONVERT(NVARCHAR, GETUTCDATE(), 126),
                            updated_at = GETUTCDATE()
                        WHERE setting_key = 'busy_last_sync_at';

                        UPDATE dbo.app_settings
                        SET setting_value = @count,
                            updated_at = GETUTCDATE()
                        WHERE setting_key = 'busy_last_sync_count';
                    `);
            }
        } catch (err) {
            logger.warn(`Could not update file status: ${err.message}`);
        }
    }

            async syncToBackend(data) {
        const categories = data.itemGroups.map((g, idx) => ({
            name: g.name,
            display_name: g.name,
            sort_order: idx + 1,
            busy_group_code: g.code,
            busy_parent_group_code: g.parentCode,
        }));

        const items = data.items.map(item => ({
            // Identity
            item_code: item.code || item.name,
            item_name: item.name,
            print_name: item.printName || item.name,
            alias: item.alias,

            // Category
            category: item.group || 'Uncategorized',
            group_code: item.groupCode,

            // Pricing
            rate: item.salePrice || 0,
            purchase_rate: item.purchasePrice || 0,
            mrp: item.mrp || 0,

            // Stock — BOTH main and alt unit quantities
            stock_quantity: item.openingStock || 0,
            stock_quantity_alt: item.openingStockAlt || 0,

            // Units — BOTH main and alternate
            unit: item.unit || 'PCS',
            alt_unit: item.altUnit || null,
            conversion_factor: item.conversionFactor || 1,

            // Tax — ALL tax fields
            gst_rate: item.gstRate || 0,
            tax_percent: item.gstRate || 0,
            tax_category: item.taxCategory || '',
            tax_rate_local: item.taxRateLocal || 0,
            tax_rate_central: item.taxRateCentral || 0,
            hsn_code: item.hsnCode || '',

            // Accounts
            sales_account: item.salesAccount || '',
            purchase_account: item.purchaseAccount || '',

            // Description
            description: item.description || '',

            // Status
            is_service: item.isService || false,
            is_active: item.isActive !== false,

            image_url: null,
        }));

        logger.info(`  Sending: ${items.length} items, ${categories.length} categories`);

        if (items.length > 0) {
            const sample = items[0];
            logger.info(`  Sample: ${sample.item_name} | ₹${sample.rate} | ${sample.unit}${sample.alt_unit ? ' / ' + sample.alt_unit : ''} | Stock: ${sample.stock_quantity} ${sample.unit}${sample.stock_quantity_alt ? ' / ' + sample.stock_quantity_alt + ' ' + (sample.alt_unit || '') : ''} | Tax: ${sample.tax_category} | HSN: ${sample.hsn_code}`);
        }

        await api.pushToBackend('item_change', {
            items,
            categories,
            source: 'busy_xml_sync',
            synced_at: new Date().toISOString(),
        });

        logger.info(`  ✓ Sent to backend`);
    }

    async moveFile(filepath, filename, tag) {
        try {
            const ts = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 19);
            const dest = path.join(this.processedDir, `${ts}_${tag}_${filename}`);
            await fs.rename(filepath, dest);
        } catch (err) {
            try {
                await fs.copyFile(filepath, path.join(this.processedDir, `${Date.now()}_${filename}`));
                await fs.unlink(filepath);
            } catch { logger.warn(`Could not move ${filename}`); }
        }
    }

    async ensureDir(dirPath) {
        try { await fs.mkdir(dirPath, { recursive: true }); }
        catch (err) { if (err.code !== 'EEXIST') throw err; }
    }

    sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
}

module.exports = new XmlWatcher();