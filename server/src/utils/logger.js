import pino from 'pino';
import env from '../config/env.js';

export const logger = pino({
  level: process.env.LOG_LEVEL || (env.nodeEnv === 'production' ? 'info' : 'debug'),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers["x-hub-signature-256"]',
      'req.headers["x-razorpay-signature"]',
      '*.accessToken', '*.authKey', '*.keySecret'
    ],
    censor: '[redacted]'
  }
});

export default logger;
