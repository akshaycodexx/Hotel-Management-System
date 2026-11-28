const winston = require('winston');
const path = require('path');
const fs = require('fs');
const config = require('../config');

// Ensure log directory exists
if (!fs.existsSync(config.logging.dir)) {
    fs.mkdirSync(config.logging.dir, { recursive: true });
}

const logger = winston.createLogger({
    level: config.logging.level,
    format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.printf(({ timestamp, level, message, ...meta }) => {
            const metaStr = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
            return `${timestamp} [${level.toUpperCase()}] ${message}${metaStr}`;
        })
    ),
    transports: [
        new winston.transports.Console({
            format: winston.format.combine(
                winston.format.colorize(),
                winston.format.printf(({ timestamp, level, message, ...meta }) => {
                    const metaStr = Object.keys(meta).length
                        ? ` ${JSON.stringify(meta)}`
                        : '';
                    return `${timestamp} ${level}: ${message}${metaStr}`;
                })
            ),
        }),
        new winston.transports.File({
            filename: path.join(config.logging.dir, 'error.log'),
            level: 'error',
        }),
        new winston.transports.File({
            filename: path.join(config.logging.dir, 'combined.log'),
        }),
    ],
});

module.exports = logger;