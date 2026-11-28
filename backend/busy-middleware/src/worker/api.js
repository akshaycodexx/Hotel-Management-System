const axios = require('axios');
const config = require('../config');
const logger = require('../utils/logger');

const api = axios.create({
    baseURL: config.backend.url,
    timeout: 10000,
    headers: {
        'Content-Type': 'application/json',
        'X-Webhook-Secret': config.backend.webhookSecret,
    },
});

async function reportJobComplete(jobId, busyReference, responseData = null) {
    try {
        await api.post(`/busy/jobs/${jobId}/complete`, {
            busy_reference: busyReference,
            response_data: responseData,
        });
        logger.debug(`Reported job complete: ${jobId}`);
    } catch (err) {
        logger.error(`Failed to report job complete: ${jobId}`, {
            error: err.response?.data || err.message,
        });
        throw err;
    }
}

async function reportJobFailure(jobId, errorMessage) {
    try {
        await api.post(`/busy/jobs/${jobId}/fail`, {
            error_message: errorMessage.substring(0, 2000),
        });
        logger.debug(`Reported job failure: ${jobId}`);
    } catch (err) {
        logger.error(`Failed to report job failure: ${jobId}`, {
            error: err.response?.data || err.message,
        });
    }
}

async function pushToBackend(messageType, payload) {
    try {
        await api.post('/busy/webhook', {
            message_type: messageType,
            payload,
        });
        logger.info(`Pushed to backend: ${messageType}`);
    } catch (err) {
        logger.error(`Failed to push to backend: ${messageType}`, {
            error: err.response?.data || err.message,
        });
        throw err;
    }
}

module.exports = {
    reportJobComplete,
    reportJobFailure,
    pushToBackend,
};