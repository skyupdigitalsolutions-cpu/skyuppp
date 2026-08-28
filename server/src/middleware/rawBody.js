import express from 'express';

/**
 * Webhook signatures are computed over the exact bytes received. Parsing to
 * JSON first and re-stringifying changes whitespace and breaks verification,
 * so these routes keep the raw buffer alongside the parsed body.
 */
export const rawJson = express.json({
  limit: '1mb',
  verify: (req, _res, buf) => { req.rawBody = buf; }
});
