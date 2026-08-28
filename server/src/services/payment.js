import crypto from 'crypto';
import Razorpay from 'razorpay';
import env from '../config/env.js';
import logger from '../utils/logger.js';
import { toPaise, fromPaise } from '../utils/money.js';

let client = null;
export function razorpay() {
  if (!client) {
    if (!env.razorpay.keyId || !env.razorpay.keySecret) {
      throw new Error('Razorpay keys are not configured');
    }
    client = new Razorpay({ key_id: env.razorpay.keyId, key_secret: env.razorpay.keySecret });
  }
  return client;
}

/**
 * Creates a Razorpay Payment Link pre-filled with the customer's real name,
 * phone and the exact computed fare. reference_id is the booking ID, which is
 * what the webhook uses to find the booking again.
 */
export async function createPaymentLink(booking) {
  const rp = razorpay();

  const description =
    `${booking.tripType.replace('_', ' ')} · ${booking.pickup}` +
    (booking.drop ? ` to ${booking.drop}` : '') +
    ` · ${booking.pickupDate} ${booking.pickupTime}`;

  const link = await rp.paymentLink.create({
    amount: toPaise(booking.fare.total),
    currency: 'INR',
    accept_partial: false,
    description: description.slice(0, 250),
    reference_id: booking.bookingId,
    customer: {
      name: booking.customer.name,
      contact: `+${booking.customer.phone}`,
      email: booking.customer.email || undefined
    },
    notify: { sms: false, email: Boolean(booking.customer.email) },
    reminder_enable: true,
    notes: {
      bookingId: booking.bookingId,
      waId: booking.waId,
      vehicle: booking.vehicle?.name || '',
      invoiceType: booking.invoiceType
    },
    callback_url: `${env.publicUrl}/pay/return?b=${booking.bookingId}`,
    callback_method: 'get',
    expire_by: Math.floor(Date.now() / 1000) + 60 * 60 * 24 // 24h
  });

  return { id: link.id, shortUrl: link.short_url, amount: fromPaise(link.amount) };
}

export async function cancelPaymentLink(paymentLinkId) {
  try {
    await razorpay().paymentLink.cancel(paymentLinkId);
    return true;
  } catch (err) {
    logger.warn({ err: err.message, paymentLinkId }, 'payment link cancel failed');
    return false;
  }
}

export async function fetchPaymentLink(paymentLinkId) {
  return razorpay().paymentLink.fetch(paymentLinkId);
}

export async function refund(paymentId, amountRupees, notes = {}) {
  const rp = razorpay();
  return rp.payments.refund(paymentId, {
    amount: toPaise(amountRupees),
    speed: 'normal',
    notes
  });
}

/** Razorpay signs the raw request body with the webhook secret. */
export function verifyWebhookSignature(rawBody, signature) {
  if (!env.razorpay.webhookSecret) {
    logger.error('RAZORPAY_WEBHOOK_SECRET not set — rejecting webhook');
    return false;
  }
  const expected = crypto
    .createHmac('sha256', env.razorpay.webhookSecret)
    .update(rawBody)
    .digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
