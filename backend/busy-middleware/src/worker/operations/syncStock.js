const busyAdapter = require('../../db/busyAdapter');
const dynamicConfig = require('../../config/dynamicConfig');
const syncMenu = require('./syncMenu');
const api = require('../api');
const logger = require('../../utils/logger');

/**
 * Sync stock quantities from BUSY (same as syncMenu now)
 */
async function execute(job) {
    logger.info('Syncing stock from BUSY...');

    const config = await dynamicConfig.loadBusyConfig(true);
    if (config.busy_db_type === 'msaccess' || config.busy_db_type === 'bds') {
        return await syncMenu.execute(job);
    }

    if (!busyAdapter.dbType) {
        throw new Error('BUSY adapter not initialized. Configure BUSY database first.');
    }

    const items = await busyAdapter.fetchStockItems();
    logger.info(`Fetched ${items.length} items with stock`);

    if (items.length === 0) {
        return {
            success: true,
            busyReference: `STOCK-SYNC-${Date.now()}`,
            responseData: {
                items_count: 0,
                message: 'No items to sync',
            },
        };
    }

    // Extract unique categories
    const categories = [...new Set(items.map(i => i.category).filter(Boolean))];

    await api.pushToBackend('stock_update', {
        items: items.map(item => ({
            item_code: item.item_code,
            item_name: item.item_name,
            category: item.category,
            rate: item.sale_rate,
            stock_quantity: item.stock_quantity,
            tax_percent: item.tax_percent,
            description: item.description,
            unit: item.unit,
            reorder_level: item.reorder_level,
            image_url: item.image_url,
            is_active: item.is_active,
        })),
        categories: categories.map((name, idx) => ({
            name,
            display_name: name,
            sort_order: idx + 1,
        })),
        source: 'busy_stock_sync',
        synced_at: new Date().toISOString(),
    });

    return {
        success: true,
        busyReference: `STOCK-SYNC-${Date.now()}`,
        responseData: {
            items_count: items.length,
            categories_count: categories.length,
            synced_at: new Date().toISOString(),
        },
    };
}

module.exports = { execute };