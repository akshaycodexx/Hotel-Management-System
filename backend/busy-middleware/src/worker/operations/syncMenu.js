const busyAdapter = require('../../db/busyAdapter');
const xmlWatcher = require('../../busy/xmlWatcher');
const dynamicConfig = require('../../config/dynamicConfig');
const api = require('../api');
const logger = require('../../utils/logger');

/**
 * Manual menu sync - triggers immediate processing
 */
async function execute(job) {
    logger.info('═══ Manual Menu Sync ═══');

    const config = await dynamicConfig.loadBusyConfig(true);

    if (config.busy_db_type === 'xml_files') {
        return await syncFromXml(config);
    } else if (config.busy_db_type === 'sqlserver') {
        return await syncFromSqlServer(config);
    } else if (config.busy_db_type === 'msaccess' || config.busy_db_type === 'bds') {
        return await syncFromBds(config);
    } else {
        throw new Error(`Unsupported db type: ${config.busy_db_type}`);
    }
}

async function syncFromBds(config) {
    logger.info('Triggering BDS menu sync via PHP backend...');
    const backendUrl = require('../../config').backend?.url || process.env.BACKEND_URL || 'http://localhost:8000/api';
    const webhookSecret = require('../../config').backend?.webhookSecret || process.env.WEBHOOK_SECRET || '';
    const axios = require('axios');

    const response = await axios.post(`${backendUrl}/busy/menu/sync`, {}, {
        headers: {
            'X-Webhook-Secret': webhookSecret,
            'Content-Type': 'application/json',
        },
        timeout: 60000,
    });

    const resData = response.data?.data || response.data || {};
    logger.info(`BDS Menu sync completed: items_fetched=${resData.items_fetched || 0}, created=${resData.items_created || 0}, updated=${resData.items_updated || 0}`);

    return {
        success: true,
        busyReference: `MENU-SYNC-BDS-${Date.now()}`,
        responseData: {
            mode: 'bds_direct',
            ...resData,
            synced_at: new Date().toISOString(),
        },
    };
}

async function syncFromXml(config) {
    logger.info('Triggering XML folder scan...');
    await xmlWatcher.scan();

    return {
        success: true,
        busyReference: `MENU-SYNC-${Date.now()}`,
        responseData: {
            mode: 'xml_files',
            message: 'Folder scan triggered. Check logs for details.',
            synced_at: new Date().toISOString(),
        },
    };
}

async function syncFromSqlServer(config) {
    logger.info('Fetching items from BUSY SQL Server...');

    if (!busyAdapter.dbType) {
        await busyAdapter.initialize(config);
    }

    const items = await busyAdapter.fetchStockItems();
    logger.info(`Fetched ${items.length} items`);

    if (items.length === 0) {
        return {
            success: true,
            busyReference: `MENU-SYNC-${Date.now()}`,
            responseData: {
                mode: 'sqlserver',
                items_count: 0,
                message: 'No items found',
            },
        };
    }

    const categories = [...new Set(items.map(i => i.category).filter(Boolean))];

    await api.pushToBackend('item_change', {
        items: items.map(i => ({
            item_code: i.item_code,
            item_name: i.item_name,
            category: i.category,
            rate: i.sale_rate,
            purchase_rate: i.purchase_rate,
            mrp: i.mrp,
            stock_quantity: i.stock_quantity,
            tax_percent: i.tax_percent,
            unit: i.unit,
            hsn_code: i.hsn_code,
            alias: i.alias,
            description: i.description,
            image_url: i.image_url,
            is_active: i.is_active,
        })),
        categories: categories.map((name, idx) => ({
            name,
            display_name: name,
            sort_order: idx + 1,
        })),
        source: 'busy_sql_sync',
        synced_at: new Date().toISOString(),
    });

    return {
        success: true,
        busyReference: `MENU-SYNC-${Date.now()}`,
        responseData: {
            mode: 'sqlserver',
            items_count: items.length,
            categories_count: categories.length,
            synced_at: new Date().toISOString(),
        },
    };
}

module.exports = { execute };