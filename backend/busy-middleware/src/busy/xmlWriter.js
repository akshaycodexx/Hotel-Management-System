const fs = require('fs').promises;
const path = require('path');
const config = require('../config');
const logger = require('../utils/logger');

/**
 * Write XML file to BUSY's watch folder
 * BUSY monitors this folder and auto-imports valid XML files
 */
async function writeToBusy(operation, xmlContent, referenceId) {
    // Ensure directories exist
    await ensureDir(config.busy.xmlInputDir);
    await ensureDir(config.busy.xmlProcessedDir);

    const timestamp = Date.now();
    const filename = `${operation}_${referenceId}_${timestamp}.xml`;
    const filepath = path.join(config.busy.xmlInputDir, filename);

    try {
        await fs.writeFile(filepath, xmlContent, 'utf8');
        logger.info(`XML written: ${filename}`, { operation, referenceId });

        // Wait for BUSY to process it
        const processed = await waitForBusyProcessing(filename);

        if (processed) {
            // Move to processed archive
            const archivePath = path.join(config.busy.xmlProcessedDir, filename);
            await fs.rename(filepath, archivePath);
            logger.info(`XML processed by BUSY: ${filename}`);
            return { success: true, filename };
        } else {
            throw new Error('BUSY did not process the XML within timeout');
        }
    } catch (err) {
        logger.error(`XML write failed: ${err.message}`, { operation, referenceId });
        throw err;
    }
}

/**
 * Wait for BUSY to remove the file from input folder (indicates processing)
 * Or check for a response/status file
 */
async function waitForBusyProcessing(filename, maxWaitMs = 30000) {
    const filepath = path.join(config.busy.xmlInputDir, filename);
    const checkInterval = 500;
    const maxChecks = maxWaitMs / checkInterval;

    for (let i = 0; i < maxChecks; i++) {
        try {
            await fs.access(filepath);
            // File still exists, BUSY hasn't processed it
            await sleep(checkInterval);
        } catch {
            // File no longer exists - BUSY processed it
            return true;
        }
    }

    return false;
}

async function ensureDir(dirPath) {
    try {
        await fs.mkdir(dirPath, { recursive: true });
    } catch (err) {
        if (err.code !== 'EEXIST') throw err;
    }
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = {
    writeToBusy,
    ensureDir,
};