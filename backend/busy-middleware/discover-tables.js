/**
 * BUSY Database Table Discovery Tool
 * Run this to see what tables and columns your BUSY has
 * Usage: node discover-tables.js
 */

require('dotenv').config();
const dynamicConfig = require('./src/config/dynamicConfig');
const busyAdapter = require('./src/db/busyAdapter');
const restaurantDb = require('./src/db/restaurantDb');

async function discover() {
    console.log('\n═══════════════════════════════════════════════════');
    console.log('  BUSY DATABASE DISCOVERY TOOL');
    console.log('═══════════════════════════════════════════════════\n');

    try {
        // Connect to restaurant DB to get BUSY config
        await restaurantDb.connect();
        const config = await dynamicConfig.loadBusyConfig(true);

        console.log(`Database Type: ${config.busy_db_type}`);

        if (config.busy_db_type === 'msaccess') {
            console.log(`File Path: ${config.busy_access_path}\n`);
        }

        // Initialize BUSY adapter
        await busyAdapter.initialize(config);

        console.log('\n─── All Tables ───');
        const tables = busyAdapter.discoveredTables || [];
        tables.forEach((t, i) => console.log(`  ${(i+1).toString().padStart(3)}. ${t}`));

        console.log('\n─── Item-Related Tables ───');
        const itemTables = tables.filter(t => /item|stock|product/i.test(t));
        for (const table of itemTables) {
            console.log(`\n▶ ${table}`);
            try {
                const cols = await busyAdapter.getTableColumns(table);
                console.log(`  Columns (${cols.length}):`);
                cols.forEach(c => console.log(`    - ${c}`));

                // Try to get sample data
                const sample = await busyAdapter.query(`SELECT TOP 3 * FROM [${table}]`);
                if (sample.length > 0) {
                    console.log(`  Sample data (${sample.length} rows):`);
                    console.log(JSON.stringify(sample[0], null, 4).substring(0, 500));
                }
            } catch (err) {
                console.log(`  Error: ${err.message}`);
            }
        }

        console.log('\n─── Group/Category Tables ───');
        const groupTables = tables.filter(t => /grp|group|category/i.test(t));
        for (const table of groupTables) {
            console.log(`\n▶ ${table}`);
            try {
                const cols = await busyAdapter.getTableColumns(table);
                console.log(`  Columns (${cols.length}):`);
                cols.forEach(c => console.log(`    - ${c}`));

                const sample = await busyAdapter.query(`SELECT TOP 5 * FROM [${table}]`);
                if (sample.length > 0) {
                    console.log(`  Sample data:`);
                    sample.forEach(row => console.log(`    ${JSON.stringify(row)}`));
                }
            } catch (err) {
                console.log(`  Error: ${err.message}`);
            }
        }

        console.log('\n─── Testing Item Fetch ───');
        try {
            const items = await busyAdapter.fetchStockItems();
            console.log(`✓ Successfully fetched ${items.length} items`);

            if (items.length > 0) {
                console.log('\nFirst 3 items:');
                items.slice(0, 3).forEach((item, i) => {
                    console.log(`\n  Item ${i + 1}:`);
                    console.log(JSON.stringify(item, null, 4));
                });

                const categories = [...new Set(items.map(i => i.category))];
                console.log(`\n✓ Found ${categories.length} categories:`);
                categories.forEach(c => console.log(`  - ${c}`));
            }
        } catch (err) {
            console.log(`✗ Item fetch failed: ${err.message}`);
        }

    } catch (err) {
        console.error(`\n✗ ERROR: ${err.message}`);
        console.error(err.stack);
    } finally {
        await busyAdapter.close();
        await restaurantDb.close();
    }

    console.log('\n═══════════════════════════════════════════════════');
    console.log('  DISCOVERY COMPLETE');
    console.log('═══════════════════════════════════════════════════\n');

    process.exit(0);
}

discover();