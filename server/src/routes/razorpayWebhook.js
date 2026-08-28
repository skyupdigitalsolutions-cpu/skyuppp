import express from 'express';
import logger from '../utils/logger.js';
import Booking from '../models/Booking.js';
import WebhookEvent from '../models/WebhookEvent.js';
import { verifyWebhookSignature } from '../services/payment.js';
import { applyPayment } from '../bot/engine.js';
import * as wa from '../whatsapp/client.js';
import { fromPaise } from '../utils/money.js';

const router = express.Router();

router.post('/', async (req, res) => {
  if (!verifyWebhookSignature(req.rawBody, req.headers['x-razorpay-signature'])) {
    logger.warn('razorpay webhook signature mismatch');
    return res.sendStatus(401);
  }

  res.sendStatus(200);

  setImmediate(async () => {
    const event = req.body;
    const eventId = req.headers['x-razorpay-event-id'] || `${event.event}-${event.created_at}`;

    try {
      await WebhookEvent.create({ provider: 'RAZORPAY', eventId, eventType: event.event });
    } catch (err) {
      if (err.code === 11000) {
        logger.info({ eventId }, 'duplicate razorpay event ignored');
        return;
      }
      logger.error({ err: err.message }, 'webhook ledger write failed');
      return;
    }

    try {
      await process_(event);
    } catch (err) {
      logger.error({ err: err.stack, event: event.event }, 'razorpay processing failed');
    }
  });
});

async function process_(event) {
  const type = event.event;

  if (type === 'payment_link.paid') {
    const link = event.payload?.payment_link?.entity;
    const pay = event.payload?.payment?.entity;
    const bookingId = link?.reference_id || link?.notes?.bookingId;
    if (!bookingId) return;

    const booking = await Booking.findOne({ bookingId });
    if (!booking) return logger.warn({ bookingId }, 'paid link has no matching booking');

    await applyPayment(booking, {
      paymentId: pay?.id || link.id,
      orderId: pay?.order_id || '',
      amount: fromPaise(pay?.amount || link.amount_paid || link.amount)
    });
    return;
  }

  if (type === 'payment.captured') {
    const pay = event.payload?.payment?.entity;
    const bookingId = pay?.notes?.bookingId;
    if (!bookingId) return;

    const booking = await Booking.findOne({ bookingId });
    if (!booking) return;

    await applyPayment(booking, {
      paymentId: pay.id,
      orderId: pay.order_id || '',
      amount: fromPaise(pay.amount)
    });
    return;
  }

  if (type === 'payment.failed') {
    const pay = event.payload?.payment?.entity;
    const bookingId = pay?.notes?.bookingId;
    if (!bookingId) return;

    const booking = await Booking.findOne({ bookingId });
    if (!booking || booking.paymentStatus === 'PAID') return;

    booking.paymentStatus = 'FAILED';
    booking.statusHistory.push({
      status: booking.status, by: 'razorpay',
      note: `Payment failed: ${pay.error_description || pay.error_reason || 'unknown'}`
    });
    await booking.save();

    await wa.sendButtons(booking.waId, {
      body: `Payment did not go through for *${booking.bookingId}*. No amount was deducted — if your bank shows a debit it will reverse automatically.`,
      buttons: [
        { id: 'PAY_CHECK', title: 'Try again' },
        { id: 'PAY_SWITCH_CASH', title: 'Pay driver instead' }
      ]
    }).catch(() => {});
    return;
  }

  if (type === 'refund.processed') {
    const r = event.payload?.refund?.entity;
    const booking = await Booking.findOne({ 'razorpay.refundId': r?.id });
    if (!booking) return;

    booking.paymentStatus = 'REFUNDED';
    await booking.save();

    await wa.sendText(booking.waId,
      `Your refund for *${booking.bookingId}* has been processed. It should reach your account within 5–7 business days.`)
      .catch(() => {});
  }
}

export default router;
