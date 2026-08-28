import logger from '../utils/logger.js';

export function notFound(_req, res) {
  res.status(404).json({ error: 'Not found' });
}

export function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  logger.error({ err: err.stack, path: req.path, status }, 'request failed');

  res.status(status).json({
    error: status >= 500 ? 'Something went wrong on our side. Try again.' : err.message
  });
}
