import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import env from './config/env.js';
import { rawJson } from './middleware/rawBody.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import whatsappWebhook from './routes/whatsappWebhook.js';
import razorpayWebhook from './routes/razorpayWebhook.js';
import adminRoutes from './routes/admin.js';
import mongoose from 'mongoose';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(compression());
  app.use(cors({ origin: env.adminOrigin === '*' ? true : env.adminOrigin.split(','), credentials: true }));
  app.use(rawJson);

  // Health check for Railway/Render. Reports the DB state so a half-up
  // instance is taken out of rotation instead of silently dropping messages.
  app.get('/health', (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({
      status: dbUp ? 'ok' : 'degraded',
      db: mongoose.connection.readyState,
      uptime: Math.round(process.uptime()),
      provider: env.waProvider,
      version: '1.0.0'
    });
  });

  app.use('/webhook/whatsapp', whatsappWebhook);
  app.use('/webhook/razorpay', razorpayWebhook);

  app.use('/api/admin', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true }), adminRoutes);

  // Invoice PDFs. Served from disk; on Railway/Render attach a volume at
  // INVOICE_DIR or these vanish on redeploy.
  const invoiceDir = process.env.INVOICE_DIR || path.join(process.cwd(), 'invoices');
  if (!fs.existsSync(invoiceDir)) fs.mkdirSync(invoiceDir, { recursive: true });
  app.use('/invoices', express.static(invoiceDir, { maxAge: '1h', index: false }));

  // Where Razorpay drops the customer after payment.
  app.get('/pay/return', (req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Payment received</title>
<style>
  body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
    background:#0B3D91;color:#fff;display:grid;place-items:center;min-height:100vh;padding:24px}
  .card{background:#fff;color:#101828;border-radius:16px;padding:32px;max-width:380px;text-align:center;
    box-shadow:0 20px 60px rgba(0,0,0,.25)}
  .tick{width:56px;height:56px;border-radius:50%;background:#12B76A;color:#fff;display:grid;
    place-items:center;margin:0 auto 16px;font-size:28px}
  h1{font-size:20px;margin:0 0 8px} p{margin:0 0 6px;color:#475467}
  code{background:#F2F4F7;padding:2px 6px;border-radius:6px}
</style></head>
<body><div class="card">
  <div class="tick">✓</div>
  <h1>Payment received</h1>
  <p>Booking <code>${String(req.query.b || '').replace(/[^A-Za-z0-9-]/g, '')}</code></p>
  <p>Head back to WhatsApp — your confirmation and invoice are already on the way.</p>
</div></body></html>`);
  });

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
