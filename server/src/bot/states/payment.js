import dayjs from 'dayjs';
import * as wa from '../../whatsapp/client.js';
import Booking from '../../models/Booking.js';
import Vehicle from '../../models/Vehicle.js';
import Counter from '../../models/Counter.js';
import env from '../../config/env.js';
import logger from '../../utils/logger.js';
import { bookingId as newBookingId, invoiceNumber } from '../../utils/ids.js';
import { inr } from '../../utils/money.js';
import { computeFare } from '../../services/fare.js';
import { createPaymentLink } from '../../services/payment.js';
import { generateInvoice, invoiceUrl } from '../../services/invoice.js';
import { routeLine, fareLines } from '../ui.js';
import { showMainMenu } from './menu.js';

/* --------------------------------------------------------- confirmation */

export async function handleConfirm(convo, msg, ctx) {
  if (msg.replyId === 'CONFIRM_CANCEL') {
    convo.reset();
    await wa.sendText(convo.waId, 'Booking discarded. Nothing was charged.');
    return showMainMenu(convo);
  }

  if (msg.replyId === 'CONFIRM_EDIT') {
    convo.goto('EDIT_PICK');
    return wa.sendList(convo.waId, {
      header: 'Change booking',
      body: 'What do you want to change?',
      button: 'Choose',
      sections: [{
        title: 'Editable',
        rows: [
          { id: 'EDIT_DATETIME', title: 'Date & time' },
          { id: 'EDIT_VEHICLE', title: 'Vehicle' },
          { id: 'EDIT_PAX', title: 'Passengers' },
          { id: 'EDIT_NAME', title: 'Name & contact' },
          { id: 'EDIT_RESTART', title: 'Start over' }
        ]
      }]
    }, { state: 'EDIT_PICK' });
  }

  if (msg.replyId !== 'CONFIRM_YES') {
    return wa.sendText(convo.waId, 'Tap *Confirm booking* to go ahead, or *Discard* to drop it.');
  }

  // Re-price at confirm time. The quote may be minutes old and surge may have
  // started or ended since — the customer always pays the fare they just saw
  // unless it actually changed, in which case we show the new one first.
  const d = convo.draft;
  const vehicle = await Vehicle.findById(d.vehicle.vehicleId).lean();
  if (!vehicle) {
    convo.reset();
    await wa.sendText(convo.waId, 'That vehicle is no longer available. Let us start again.');
    return showMainMenu(convo);
  }

  const fresh = await computeFare(d, vehicle);
  if (Math.abs(fresh.total - (d.fare?.total || 0)) > 1) {
    d.fare = fresh;
    convo.markModified('draft');
    await wa.sendText(convo.waId,
      `The fare changed while we were talking — it is now *${inr(fresh.total)}*.\n\n${fareLines(fresh, d.invoiceType)}`);
  }

  const booking = await createBooking(convo, fresh);
  convo.activeBookingId = booking.bookingId;
  convo.goto('PAYMENT_METHOD');

  await wa.sendText(convo.waId,
    `✅ Booking created.\n\nYour Booking ID is *${booking.bookingId}*. Keep it — you need it for status, invoice and cancellation.`);

  return wa.sendList(convo.waId, {
    header: 'Payment',
    body: `Amount payable: *${inr(booking.fare.total)}*\n\nHow do you want to pay?`,
    button: 'Choose payment',
    footer: 'Online payments are confirmed instantly',
    sections: [{
      title: 'Payment method',
      rows: [
        { id: 'PAY_ONLINE', title: '💳 Pay online now', description: 'UPI, card or net banking' },
        { id: 'PAY_CASH', title: '💵 Pay the driver', description: 'Cash at the end of the trip' }
      ]
    }]
  }, { state: 'PAYMENT_METHOD' });
}

async function createBooking(convo, fare) {
  const d = convo.draft;

  const booking = await Booking.create({
    bookingId: newBookingId(),
    source: 'WHATSAPP',
    waId: convo.waId,
    tripType: d.tripType,
    pickup: d.pickup,
    drop: d.drop || '',
    viaStops: d.viaStops || [],
    pickupDate: d.pickupDate,
    pickupTime: d.pickupTime,
    pickupAt: d.pickupAt,
    returnDate: d.returnDate || '',
    returnTime: d.returnTime || '',
    returnAt: d.returnAt || undefined,
    localPackage: d.localPackage || '',
    airportDirection: d.airportDirection || '',
    airportCode: d.airportCode || '',
    flightNumber: d.flightNumber || '',
    passengers: d.passengers,
    vehicle: {
      vehicleId: d.vehicle.vehicleId,
      code: d.vehicle.code,
      name: d.vehicle.name,
      category: d.vehicle.category,
      seats: d.vehicle.seats
    },
    invoiceType: d.invoiceType,
    customer: {
      name: d.customerName,
      phone: d.customerPhone || convo.waId,
      email: d.customerEmail || '',
      companyName: d.companyName || '',
      gstin: d.gstin || '',
      specialInstructions: d.specialInstructions || ''
    },
    fare,
    status: 'PENDING',
    statusHistory: [{ status: 'PENDING', by: 'bot', note: 'Created from WhatsApp' }]
  });

  return booking;
}

/* ------------------------------------------------------------- payment */

export async function handlePaymentMethod(convo, msg) {
  const booking = await Booking.findOne({ bookingId: convo.activeBookingId });
  if (!booking) {
    convo.reset();
    await wa.sendText(convo.waId, 'I lost track of that booking. Let us start again.');
    return showMainMenu(convo);
  }

  if (msg.replyId === 'PAY_CASH') {
    booking.paymentMode = 'CASH';
    booking.paymentStatus = 'UNPAID';
    booking.setStatus('CONFIRMED', 'bot', 'Cash booking confirmed');
    await issueInvoice(booking);
    await booking.save();

    convo.goto('MAIN_MENU');
    await sendConfirmation(convo.waId, booking);
    return sendInvoiceDoc(convo.waId, booking);
  }

  if (msg.replyId !== 'PAY_ONLINE') {
    return wa.sendText(convo.waId, 'Pick a payment method from the list.');
  }

  booking.paymentMode = 'ONLINE';

  try {
    const link = await createPaymentLink(booking);
    booking.razorpay.paymentLinkId = link.id;
    booking.razorpay.shortUrl = link.shortUrl;
    booking.paymentStatus = 'PENDING';
    await booking.save();

    convo.goto('AWAITING_PAYMENT');

    await wa.sendCtaUrl(convo.waId, {
      header: 'Secure payment',
      body: [
        `*${booking.bookingId}*`,
        `${routeLine(booking)}`,
        `${dayjs(booking.pickupAt).format('ddd, DD MMM · hh:mm A')}`,
        '',
        `Amount: *${inr(booking.fare.total)}*`,
        '',
        'Tap below to pay by UPI, card or net banking. I will confirm here the moment it goes through.'
      ].join('\n'),
      footer: 'Link expires in 24 hours',
      buttonText: 'Pay now',
      url: link.shortUrl
    }, { state: 'AWAITING_PAYMENT' });

    return wa.sendButtons(convo.waId, {
      body: 'Once you have paid, I will send the confirmation automatically. No need to send a screenshot.',
      buttons: [
        { id: 'PAY_CHECK', title: 'Check payment' },
        { id: 'PAY_SWITCH_CASH', title: 'Pay driver instead' },
        { id: 'GLOBAL_MENU', title: 'Main menu' }
      ]
    });
  } catch (err) {
    logger.error({ err: err.message, bookingId: booking.bookingId }, 'payment link creation failed');
    booking.paymentStatus = 'FAILED';
    await booking.save();

    convo.goto('PAYMENT_METHOD');
    return wa.sendButtons(convo.waId, {
      body: `The payment link could not be created just now. Your booking *${booking.bookingId}* is saved and held.`,
      buttons: [
        { id: 'PAY_ONLINE', title: 'Try online again' },
        { id: 'PAY_CASH', title: 'Pay driver instead' }
      ]
    });
  }
}

export async function handleAwaitingPayment(convo, msg, ctx) {
  const booking = await Booking.findOne({ bookingId: convo.activeBookingId });
  if (!booking) return showMainMenu(convo);

  if (msg.replyId === 'PAY_SWITCH_CASH') {
    booking.paymentMode = 'CASH';
    booking.paymentStatus = 'UNPAID';
    booking.setStatus('CONFIRMED', 'bot', 'Switched to cash');
    await issueInvoice(booking);
    await booking.save();
    convo.goto('MAIN_MENU');
    await sendConfirmation(convo.waId, booking);
    return sendInvoiceDoc(convo.waId, booking);
  }

  if (booking.paymentStatus === 'PAID') {
    convo.goto('MAIN_MENU');
    return sendConfirmation(convo.waId, booking);
  }

  // Poll Razorpay directly — the webhook is authoritative but can lag.
  if (msg.replyId === 'PAY_CHECK') {
    const paid = await ctx.reconcilePayment(booking);
    if (paid) {
      convo.goto('MAIN_MENU');
      return; // reconcile sends the confirmation itself
    }
    return wa.sendButtons(convo.waId, {
      body: `No payment received yet for *${booking.bookingId}*.\n\nIf you have just paid, give it a minute — I will message you automatically.`,
      buttons: [
        { id: 'PAY_CHECK', title: 'Check again' },
        { id: 'GLOBAL_MENU', title: 'Main menu' }
      ]
    });
  }

  return wa.sendCtaUrl(convo.waId, {
    body: `Still waiting on payment for *${booking.bookingId}* (${inr(booking.fare.total)}).`,
    buttonText: 'Pay now',
    url: booking.razorpay.shortUrl
  });
}

/* -------------------------------------------------- invoice + messages */

export async function issueInvoice(booking) {
  if (booking.invoiceNo) return booking;
  const seq = await Counter.next('invoice');
  booking.invoiceNo = invoiceNumber(seq);
  booking.invoiceIssuedAt = new Date();
  try {
    await generateInvoice(booking);
  } catch (err) {
    logger.error({ err: err.message, bookingId: booking.bookingId }, 'invoice generation failed');
  }
  return booking;
}

export async function sendConfirmation(waId, booking) {
  const lines = [
    '✅ *Booking confirmed*',
    '',
    `Booking ID: *${booking.bookingId}*`,
    `${booking.invoiceType === 'CORPORATE' ? '🏢 Tax invoice (GST applied)' : '🧑 Non-tax invoice'}`,
    '',
    `📍 ${routeLine(booking)}`,
    `🗓 ${dayjs(booking.pickupAt).format('ddd, DD MMM YYYY · hh:mm A')}`
  ];
  if (booking.returnAt) lines.push(`↩️ Returns ${dayjs(booking.returnAt).format('ddd, DD MMM · hh:mm A')}`);
  if (booking.flightNumber) lines.push(`✈️ Flight ${booking.flightNumber}`);
  lines.push(
    `🚗 ${booking.vehicle.name} · ${booking.passengers} passenger${booking.passengers > 1 ? 's' : ''}`,
    `👤 ${booking.customer.name} · +${booking.customer.phone}`
  );
  if (booking.customer.specialInstructions) lines.push(`📝 ${booking.customer.specialInstructions}`);
  lines.push(
    '',
    fareLines(booking.fare, booking.invoiceType),
    '',
    booking.paymentMode === 'CASH'
      ? '💵 *Pay the driver* at the end of the trip.'
      : `💳 Paid online${booking.razorpay.paymentId ? ` · Ref ${booking.razorpay.paymentId}` : ''}`,
    '',
    'Driver details reach you a few hours before pickup. Send *menu* any time for status, invoice or cancellation.'
  );

  return wa.sendText(waId, lines.join('\n'));
}

export async function sendInvoiceDoc(waId, booking) {
  if (!booking.invoiceNo) return null;
  return wa.sendDocument(waId, {
    link: invoiceUrl(booking.bookingId),
    filename: `${booking.bookingId}-invoice.pdf`,
    caption: `${booking.invoiceType === 'CORPORATE' ? 'Tax invoice' : 'Invoice'} ${booking.invoiceNo} · ${env.business.name}`
  });
}
