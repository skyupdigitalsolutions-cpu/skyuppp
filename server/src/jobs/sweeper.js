import cron from 'node-cron';
import dayjs from 'dayjs';
import Booking from '../models/Booking.js';
import Conversation from '../models/Conversation.js';
import logger from '../utils/logger.js';
import { reconcilePayment } from '../bot/engine.js';
import * as wa from '../whatsapp/client.js';
import { inr } from '../utils/money.js';

/**
 * Safety net for anything the webhooks missed. Runs every 5 minutes:
 *  1. Re-checks PENDING online bookings against Razorpay.
 *  2. Expires unpaid bookings past their pickup time.
 *  3. Clears conversation locks left behind by a crashed process.
 */
export function startSweeper() {
  cron.schedule('*/5 * * * *', async () => {
    try {
      await reconcilePending();
      await expireStale();
      await clearStuckLocks();
    } catch (err) {
      logger.error({ err: err.stack }, 'sweeper run failed');
    }
  });

  // Pickup reminders, hourly on the hour.
  cron.schedule('0 * * * *', async () => {
    try { await sendReminders(); } catch (err) {
      logger.error({ err: err.stack }, 'reminder run failed');
    }
  });

  logger.info('sweeper scheduled');
}

async function reconcilePending() {
  const candidates = await Booking.find({
    paymentStatus: 'PENDING',
    paymentMode: 'ONLINE',
    'razorpay.paymentLinkId': { $ne: '' },
    createdAt: { $gte: dayjs().subtract(26, 'hour').toDate() }
  }).limit(50);

  for (const b of candidates) {
    const paid = await reconcilePayment(b);
    if (paid) logger.info({ bookingId: b.bookingId }, 'sweeper recovered a missed payment');
  }
}

async function expireStale() {
  const stale = await Booking.find({
    status: 'PENDING',
    paymentStatus: { $in: ['UNPAID', 'PENDING', 'FAILED'] },
    pickupAt: { $lt: new Date() }
  }).limit(100);

  for (const b of stale) {
    b.setStatus('EXPIRED', 'system', 'Unpaid past pickup time');
    await b.save();
    await wa.sendText(b.waId,
      `*${b.bookingId}* has expired — payment was not completed before the pickup time. Nothing was charged.\n\nSend *menu* to book again.`)
      .catch(() => {});
  }

  if (stale.length) logger.info({ count: stale.length }, 'expired unpaid bookings');
}

async function clearStuckLocks() {
  const res = await Conversation.updateMany(
    { lockedAt: { $lt: dayjs().subtract(2, 'minute').toDate() } },
    { $set: { lockedAt: null } }
  );
  if (res.modifiedCount) logger.warn({ count: res.modifiedCount }, 'cleared stuck conversation locks');
}

async function sendReminders() {
  const from = dayjs().add(2, 'hour').startOf('hour').toDate();
  const to = dayjs().add(3, 'hour').startOf('hour').toDate();

  const soon = await Booking.find({
    status: { $in: ['CONFIRMED', 'ALLOCATED'] },
    pickupAt: { $gte: from, $lt: to },
    reminderSentAt: { $exists: false }
  }).limit(100);

  for (const b of soon) {
    const lines = [
      `⏰ Reminder — *${b.bookingId}*`,
      '',
      `Pickup in about 2 hours: ${dayjs(b.pickupAt).format('hh:mm A')}`,
      `📍 ${b.pickup}`,
      `🚗 ${b.vehicle.name}`
    ];
    if (b.driver?.name) lines.push('', `Driver: ${b.driver.name} · +${b.driver.phone}`);
    if (b.paymentMode === 'CASH') lines.push('', `💵 ${inr(b.fare.total)} payable to the driver.`);

    await wa.sendText(b.waId, lines.join('\n')).catch(() => {});
    await Booking.updateOne({ _id: b._id }, { $set: { reminderSentAt: new Date() } });
  }
}
