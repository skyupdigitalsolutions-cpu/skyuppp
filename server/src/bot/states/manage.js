import dayjs from 'dayjs';
import * as wa from '../../whatsapp/client.js';
import Booking from '../../models/Booking.js';
import env from '../../config/env.js';
import logger from '../../utils/logger.js';
import { inr } from '../../utils/money.js';
import { cancellationQuote } from '../../services/fare.js';
import { refund, cancelPaymentLink } from '../../services/payment.js';
import { invoiceUrl } from '../../services/invoice.js';
import { isValidBookingId } from '../validators.js';
import { routeLine } from '../ui.js';
import { showMainMenu } from './menu.js';
import { issueInvoice, sendInvoiceDoc } from './payment.js';

const STATUS_COPY = {
  PENDING: 'Awaiting payment. No driver assigned yet.',
  CONFIRMED: 'Payment received. We are allocating a driver.',
  ALLOCATED: 'Driver and vehicle assigned.',
  EN_ROUTE: 'Your driver is on the way to the pickup point.',
  ONGOING: 'Trip in progress.',
  COMPLETED: 'Trip completed. Final invoice issued.',
  CANCELLED: 'This booking is cancelled.',
  EXPIRED: 'This booking expired unpaid. No amount was charged.'
};

export async function handleLookup(convo, msg) {
  const raw = String(msg.text || '').trim().toUpperCase();
  const id = raw.startsWith('ABHI') ? raw : `ABHI-${raw.replace(/[^A-Z0-9]/g, '')}`;

  if (!isValidBookingId(id)) {
    return wa.sendText(convo.waId,
      'That does not look like a Booking ID. It is *ABHI-* followed by six characters, like ABHI-K7M2QP.');
  }

  // Only the number that made the booking can see it.
  const booking = await Booking.findOne({ bookingId: id, waId: convo.waId });
  if (!booking) {
    return wa.sendText(convo.waId,
      `I cannot find *${id}* against this WhatsApp number.\n\nCheck the ID, or call ${env.business.supportPhone} if you booked from a different number.`);
  }

  convo.activeBookingId = booking.bookingId;
  const intent = convo.draft?.lookupIntent || 'STATUS';

  if (intent === 'INVOICE') return sendInvoice(convo, booking);
  if (intent === 'CANCEL') return startCancel(convo, booking);
  return showStatus(convo, booking);
}

export async function showStatus(convo, booking) {
  const lines = [
    `*${booking.bookingId}*`,
    `Status: *${booking.status.replace('_', ' ')}* — ${STATUS_COPY[booking.status]}`,
    '',
    `📍 ${routeLine(booking)}`,
    `🗓 ${dayjs(booking.pickupAt).format('ddd, DD MMM YYYY · hh:mm A')}`,
    `🚗 ${booking.vehicle.name} · ${booking.passengers} passenger${booking.passengers > 1 ? 's' : ''}`,
    `💰 ${inr(booking.fare.total)} · ${booking.paymentStatus === 'PAID' ? 'Paid' : booking.paymentMode === 'CASH' ? 'Pay on completion' : 'Unpaid'}`
  ];

  if (booking.driver?.name) {
    lines.push('', '*Your driver*', `${booking.driver.name} · +${booking.driver.phone}`,
      booking.driver.vehicleNumber ? `Vehicle ${booking.driver.vehicleNumber}` : null);
  }
  if (booking.status === 'CANCELLED') {
    lines.push('', `Cancellation fee: ${inr(booking.cancellation?.feeAmount || 0)}`,
      `Refund: ${inr(booking.cancellation?.refundAmount || 0)} — reaches you in 5–7 business days.`);
  }

  const rows = [];
  if (booking.invoiceNo) rows.push({ id: 'ACT_INVOICE', title: '🧾 Get invoice PDF' });
  if (['PENDING', 'CONFIRMED', 'ALLOCATED'].includes(booking.status)) {
    rows.push({ id: 'ACT_CANCEL', title: '❌ Cancel this booking', description: 'See the refund first' });
  }
  if (booking.status === 'PENDING' && booking.paymentMode === 'ONLINE' && booking.razorpay.shortUrl) {
    rows.push({ id: 'ACT_PAY', title: '💳 Complete payment' });
  }
  rows.push({ id: 'ACT_AGENT', title: '💬 Talk to our team' });
  rows.push({ id: 'GLOBAL_MENU', title: '⬅️ Main menu' });

  convo.goto('BOOKING_ACTIONS');
  await wa.sendText(convo.waId, lines.filter(Boolean).join('\n'));

  return wa.sendList(convo.waId, {
    body: 'Anything else for this booking?',
    button: 'Choose',
    sections: [{ title: 'Actions', rows }]
  }, { state: 'BOOKING_ACTIONS' });
}

export async function handleBookingActions(convo, msg, ctx) {
  const booking = await Booking.findOne({ bookingId: convo.activeBookingId, waId: convo.waId });
  if (!booking) return showMainMenu(convo);

  switch (msg.replyId) {
    case 'ACT_INVOICE': return sendInvoice(convo, booking);
    case 'ACT_CANCEL': return startCancel(convo, booking);
    case 'ACT_PAY':
      return wa.sendCtaUrl(convo.waId, {
        body: `Complete the payment for *${booking.bookingId}* — ${inr(booking.fare.total)}.`,
        buttonText: 'Pay now',
        url: booking.razorpay.shortUrl
      });
    case 'ACT_AGENT':
      convo.handoffToAgent = true;
      convo.goto('AGENT_HANDOFF');
      return wa.sendText(convo.waId,
        `Our team has your booking *${booking.bookingId}* and will reply here shortly.\n\nUrgent? Call ${env.business.supportPhone}.`);
    default:
      return showMainMenu(convo);
  }
}

async function sendInvoice(convo, booking) {
  if (!['CONFIRMED', 'ALLOCATED', 'EN_ROUTE', 'ONGOING', 'COMPLETED'].includes(booking.status)) {
    return wa.sendText(convo.waId,
      `No invoice yet for *${booking.bookingId}* — it is still ${booking.status.toLowerCase()}. The invoice is issued once the booking is confirmed.`);
  }

  if (!booking.invoiceNo) {
    await issueInvoice(booking);
    await booking.save();
  }

  await sendInvoiceDoc(convo.waId, booking);
  return wa.sendText(convo.waId, `Invoice *${booking.invoiceNo}* sent above. You can also open it here:\n${invoiceUrl(booking.bookingId)}`);
}

/* --------------------------------------------------------- cancellation */

async function startCancel(convo, booking) {
  if (['CANCELLED', 'COMPLETED', 'EXPIRED'].includes(booking.status)) {
    return wa.sendText(convo.waId, `*${booking.bookingId}* is already ${booking.status.toLowerCase()} — nothing to cancel.`);
  }
  if (['EN_ROUTE', 'ONGOING'].includes(booking.status)) {
    convo.handoffToAgent = true;
    convo.goto('AGENT_HANDOFF');
    return wa.sendText(convo.waId,
      `Your trip is already under way, so I cannot cancel it here. Our team will call you — or reach them on ${env.business.supportPhone}.`);
  }

  const quote = cancellationQuote(booking);
  convo.draft.cancelQuote = quote;
  convo.markModified('draft');
  convo.goto('CANCEL_CONFIRM');

  const lines = [
    `*Cancellation quote — ${booking.bookingId}*`,
    '',
    `Band: ${quote.band}`,
    `Amount paid: ${inr(booking.razorpay?.amountPaid || 0)}`,
    `Cancellation fee: ${inr(quote.fee)}${quote.feePercent ? ` (${quote.feePercent}%)` : ''}`,
    `*Refund to you: ${inr(quote.refund)}*`,
    '',
    quote.refund > 0
      ? 'Refunds go back to the original payment method in 5–7 business days.'
      : 'No advance was taken, so there is nothing to refund.'
  ];

  await wa.sendText(convo.waId, lines.join('\n'));

  return wa.sendButtons(convo.waId, {
    body: 'Go ahead and cancel?',
    footer: 'This cannot be undone',
    buttons: [
      { id: 'CANCEL_YES', title: 'Yes, cancel' },
      { id: 'CANCEL_NO', title: 'Keep booking' }
    ]
  }, { state: 'CANCEL_CONFIRM' });
}

export async function handleCancelConfirm(convo, msg) {
  const booking = await Booking.findOne({ bookingId: convo.activeBookingId, waId: convo.waId });
  if (!booking) return showMainMenu(convo);

  if (msg.replyId !== 'CANCEL_YES') {
    await wa.sendText(convo.waId, `*${booking.bookingId}* is unchanged. See you on the trip.`);
    return showMainMenu(convo);
  }

  const quote = convo.draft?.cancelQuote || cancellationQuote(booking);

  booking.setStatus('CANCELLED', 'customer', quote.band);
  booking.cancellation = {
    cancelledAt: new Date(),
    cancelledBy: 'CUSTOMER',
    reason: quote.band,
    feeAmount: quote.fee,
    refundAmount: quote.refund
  };

  if (booking.paymentStatus === 'PENDING' && booking.razorpay.paymentLinkId) {
    await cancelPaymentLink(booking.razorpay.paymentLinkId);
    booking.paymentStatus = 'UNPAID';
  }

  if (booking.paymentStatus === 'PAID' && quote.refund > 0 && booking.razorpay.paymentId) {
    try {
      const r = await refund(booking.razorpay.paymentId, quote.refund, {
        bookingId: booking.bookingId,
        reason: quote.band
      });
      booking.razorpay.refundId = r.id;
      booking.paymentStatus = 'REFUND_PENDING';
    } catch (err) {
      logger.error({ err: err.message, bookingId: booking.bookingId }, 'refund failed');
      booking.paymentStatus = 'REFUND_PENDING';
      booking.statusHistory.push({
        status: 'CANCELLED', by: 'system',
        note: `Automatic refund failed: ${err.message}. Needs manual processing.`
      });
    }
  }

  await booking.save();
  convo.reset();

  await wa.sendText(convo.waId, [
    `*${booking.bookingId} is cancelled.*`,
    '',
    quote.refund > 0
      ? `Refund of ${inr(quote.refund)} is on its way to your original payment method. Allow 5–7 business days.`
      : 'No amount was charged.',
    '',
    'Send *menu* whenever you need another cab.'
  ].join('\n'));

  return showMainMenu(convo);
}
