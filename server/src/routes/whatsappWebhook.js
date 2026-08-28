import express from 'express';
import env from '../config/env.js';
import logger from '../utils/logger.js';
import * as meta from '../whatsapp/meta.js';
import MessageLog from '../models/MessageLog.js';
import WebhookEvent from '../models/WebhookEvent.js';
import { handleInbound } from '../bot/engine.js';

const router = express.Router();

/** Meta's one-time subscription handshake. */
router.get('/', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === env.meta.verifyToken) {
    logger.info('whatsapp webhook verified');
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

/**
 * Always 200 immediately, then process. Meta retries for up to 7 days on any
 * non-2xx or slow response, which would replay the whole conversation.
 */
router.post('/', async (req, res) => {
  if (!meta.verifySignature(req.rawBody, req.headers['x-hub-signature-256'])) {
    logger.warn('whatsapp webhook signature mismatch');
    return res.sendStatus(401);
  }

  res.sendStatus(200);

  setImmediate(async () => {
    try {
      const status = meta.parseStatus(req.body);
      if (status) {
        await MessageLog.updateOne(
          { providerMessageId: status.messageId },
          { $set: { status: status.status, error: status.error } }
        ).catch(() => {});
        return;
      }

      const msg = meta.parseInbound(req.body);
      if (!msg) return;

      // Dedupe across process restarts and concurrent instances.
      try {
        await WebhookEvent.create({ provider: 'META', eventId: msg.messageId, eventType: msg.type });
      } catch (err) {
        if (err.code === 11000) {
          logger.info({ messageId: msg.messageId }, 'duplicate whatsapp delivery ignored');
          return;
        }
        throw err;
      }

      await meta.markRead(msg.messageId).catch(() => {});
      await handleInbound(msg);
    } catch (err) {
      logger.error({ err: err.stack }, 'whatsapp webhook processing failed');
    }
  });
});

export default router;
