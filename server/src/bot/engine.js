import * as wa from '../whatsapp/client.js';
import MessageLog from '../models/MessageLog.js';
import Booking from '../models/Booking.js';
import logger from '../utils/logger.js';
import env from '../config/env.js';
import { acquire, release } from './session.js';
import * as menu from './states/menu.js';
import * as booking from './states/booking.js';
import * as payment from './states/payment.js';
import * as manage from './states/manage.js';
import { fetchPaymentLink } from '../services/payment.js';
import { fromPaise } from '../utils/money.js';

/* Words that always work, whatever state the user is in. */
const GLOBAL = {
  menu: 'MENU', hi: 'GREET', hello: 'GREET', hey: 'GREET', start: 'GREET',
  hii: 'GREET', namaste: 'GREET', restart: 'MENU', cancel: 'MENU',
  back: 'BACK', stop: 'STOP', help: 'MENU', agent: 'AGENT', human: 'AGENT', support: 'AGENT'
};

/**
 * ctx is passed into every handler so states can call across modules without
 * importing each other in a cycle.
 */
const ctx = {
  startBooking: booking.startBooking,
  showMainMenu: menu.showMainMenu,
  reconcilePayment
};

const ROUTES = {
  IDLE: (c, m) => menu.showMainMenu(c, true),
  MAIN_MENU: (c, m) => menu.handleMainMenu(c, m, ctx),

  TRIP_TYPE: booking.handleTripType,
  AIRPORT_DIRECTION: booking.handleAirportDirection,
  PICKUP: booking.handlePickup,
  DROP: booking.handleDrop,
  VIA_ASK: booking.handleViaAsk,
  VIA_INPUT: booking.handleViaInput,
  FLIGHT_NUMBER: booking.handleFlightNumber,
  FLIGHT_INPUT: booking.handleFlightInput,
  LOCAL_PACKAGE: booking.handleLocalPackage,

  PICKUP_DATE: booking.handlePickupDate,
  PICKUP_DATE_INPUT: booking.handlePickupDateInput,
  PICKUP_TIME: booking.handlePickupTime,
  PICKUP_TIME_INPUT: booking.handlePickupTimeInput,
  RETURN_DATE: booking.handleReturnDate,
  RETURN_DATE_INPUT: booking.handleReturnDateInput,
  RETURN_TIME: booking.handleReturnTime,
  RETURN_TIME_INPUT: booking.handleReturnTimeInput,

  PASSENGERS: booking.handlePassengers,
  PASSENGERS_INPUT: booking.handlePassengersInput,
  VEHICLE_CATEGORY: booking.handleVehicleCategory,
  VEHICLE_SELECT: booking.handleVehicleSelect,

  INVOICE_TYPE: booking.handleInvoiceType,
  CUST_NAME: booking.handleCustName,
  CUST_PHONE: booking.handleCustPhone,
  CUST_PHONE_INPUT: booking.handleCustPhoneInput,
  CUST_EMAIL: booking.handleCustEmail,
  CUST_EMAIL_INPUT: booking.handleCustEmailInput,
  CUST_COMPANY: booking.handleCustCompany,
  CUST_GSTIN: booking.handleCustGstin,
  CUST_GSTIN_INPUT: booking.handleCustGstinInput,
  CUST_NOTES: (c, m) => booking.handleCustNotes(c, m, ctx),
  CUST_NOTES_INPUT: (c, m) => booking.handleCustNotesInput(c, m, ctx),

  CONFIRM: (c, m) => payment.handleConfirm(c, m, ctx),
  EDIT_PICK: handleEditPick,
  PAYMENT_METHOD: payment.handlePaymentMethod,
  AWAITING_PAYMENT: (c, m) => payment.handleAwaitingPayment(c, m, ctx),

  LOOKUP_BOOKING_ID: manage.handleLookup,
  BOOKING_ACTIONS: (c, m) => manage.handleBookingActions(c, m, ctx),
  CANCEL_CONFIRM: manage.handleCancelConfirm,

  AGENT_HANDOFF: handleAgentHandoff
};

async function handleEditPick(convo, msg) {
  switch (msg.replyId) {
    case 'EDIT_DATETIME': return booking.askDate(convo);
    case 'EDIT_VEHICLE': return booking.showVehicles(convo, 0);
    case 'EDIT_PAX': return booking.askPassengers(convo);
    case 'EDIT_NAME':
      convo.goto('CUST_NAME');
      return wa.sendText(convo.waId, 'What name should the booking be in?');
    case 'EDIT_RESTART':
      return booking.startBooking(convo, { estimateOnly: false });
    default:
      return payment.handleConfirm(convo, { replyId: 'CONFIRM_EDIT' }, ctx);
  }
}

async function handleAgentHandoff(convo, msg) {
  // Silence while a human is handling it — only the escape word wakes the bot.
  if (/^(menu|bot|start)$/i.test(String(msg.text || '').trim())) {
    convo.handoffToAgent = false;
    return menu.showMainMenu(convo);
  }
  return null;
}

/* ------------------------------------------------------------ entry point */

export async function handleInbound(msg) {
  const convo = await acquire(msg.waId, msg.profileName);
  if (!convo) {
    logger.warn({ waId: msg.waId }, 'conversation locked, dropping duplicate delivery');
    return;
  }

  try {
    await MessageLog.create({
      waId: msg.waId,
      direction: 'IN',
      providerMessageId: msg.messageId,
      type: msg.type,
      body: msg.text || '',
      payload: { replyId: msg.replyId },
      state: convo.state
    }).catch(() => {});

    // Same message id twice = a redelivery. Ignore it.
    if (msg.messageId && convo.lastMessageId === msg.messageId) {
      logger.info({ waId: msg.waId, messageId: msg.messageId }, 'duplicate message, skipped');
      return;
    }
    convo.lastMessageId = msg.messageId || '';

    if (msg.unsupported) {
      await wa.sendText(convo.waId,
        'I can only read text and the buttons I send. Tap an option above, or type *menu*.');
      return;
    }

    const globalAction = resolveGlobal(msg);
    if (globalAction) {
      const handled = await runGlobal(convo, globalAction);
      if (handled) return;
    }

    if (msg.replyId === 'GLOBAL_MENU') return menu.showMainMenu(convo);
    if (msg.replyId === 'EST_BOOK') {
      convo.draft.estimateOnly = false;
      convo.goto('INVOICE_TYPE');
      return wa.sendList(convo.waId, {
        header: 'Invoice type',
        body: 'Who is this booking for? This decides whether GST is charged.',
        button: 'Choose',
        sections: [{
          title: 'Invoice type',
          rows: [
            { id: 'INV_RETAIL', title: '🧑 Personal', description: 'Non-tax invoice · no GST' },
            { id: 'INV_CORPORATE', title: '🏢 Company', description: 'Tax invoice · CGST + SGST 5%' }
          ]
        }]
      }, { state: 'INVOICE_TYPE' });
    }

    const handler = ROUTES[convo.state] || ROUTES.IDLE;
    await handler(convo, msg, ctx);
    convo.errorCount = 0;
  } catch (err) {
    logger.error({ err: err.stack, waId: msg.waId, state: convo.state }, 'handler threw');
    convo.errorCount = (convo.errorCount || 0) + 1;

    // Never leave the user stuck. Two failures in a row and we reset the flow.
    if (convo.errorCount >= 2) {
      convo.reset();
      await wa.sendText(msg.waId,
        `Something went wrong on our side and I have reset this conversation. Nothing was charged.\n\nCall ${env.business.supportPhone} if you need a person.`)
        .catch(() => {});
      await menu.showMainMenu(convo).catch(() => {});
    } else {
      await wa.sendText(msg.waId, 'Sorry, that did not go through. Try that last step again.').catch(() => {});
    }
  } finally {
    await release(convo);
  }
}

function resolveGlobal(msg) {
  if (msg.replyId) return null; // list/button taps are never global words
  const t = String(msg.text || '').trim().toLowerCase();
  if (t.length > 12) return null;
  return GLOBAL[t] || null;
}

async function runGlobal(convo, action) {
  switch (action) {
    case 'GREET':
      if (convo.state === 'IDLE' || convo.state === 'MAIN_MENU') {
        await menu.showMainMenu(convo, true);
        return true;
      }
      return false; // mid-flow "hi" is probably a stray, let the state handle it
    case 'MENU':
      convo.reset();
      await menu.showMainMenu(convo);
      return true;
    case 'AGENT':
      convo.handoffToAgent = true;
      convo.goto('AGENT_HANDOFF');
      await wa.sendText(convo.waId,
        `Passing you to our team. Someone will reply here shortly. Urgent? Call ${env.business.supportPhone}.\n\nType *menu* to come back to the bot.`);
      return true;
    case 'STOP':
      convo.reset();
      await wa.sendText(convo.waId, 'Stopped. Send *hi* whenever you need a cab.');
      return true;
    default:
      return false;
  }
}

/* -------------------------------------------------- payment reconciliation */

/**
 * Pulls the truth from Razorpay and applies it. Called by the "Check payment"
 * button and by the sweeper cron, so a missed webhook can never strand a paid
 * booking in PENDING.
 */
export async function reconcilePayment(bookingDoc) {
  if (!bookingDoc?.razorpay?.paymentLinkId) return false;
  if (bookingDoc.paymentStatus === 'PAID') return true;

  try {
    const link = await fetchPaymentLink(bookingDoc.razorpay.paymentLinkId);
    if (link.status !== 'paid') return false;

    const pay = link.payments?.find((p) => p.status === 'captured') || link.payments?.[0];
    await applyPayment(bookingDoc, {
      paymentId: pay?.payment_id || link.id,
      orderId: link.order_id || '',
      amount: fromPaise(link.amount_paid || link.amount)
    });
    return true;
  } catch (err) {
    logger.error({ err: err.message, bookingId: bookingDoc.bookingId }, 'reconcile failed');
    return false;
  }
}

/**
 * The single place a booking becomes paid. Both the webhook and the reconciler
 * funnel through here, and the guard at the top makes it idempotent.
 */
export async function applyPayment(bookingDoc, { paymentId, orderId, amount }) {
  if (bookingDoc.paymentStatus === 'PAID') return bookingDoc;

  bookingDoc.paymentStatus = 'PAID';
  bookingDoc.razorpay.paymentId = paymentId;
  bookingDoc.razorpay.orderId = orderId || '';
  bookingDoc.razorpay.amountPaid = amount;
  bookingDoc.razorpay.paidAt = new Date();
  bookingDoc.setStatus('CONFIRMED', 'razorpay', `Payment ${paymentId} captured`);

  await payment.issueInvoice(bookingDoc);

  try {
    await bookingDoc.save();
  } catch (err) {
    // Unique index on razorpay.paymentId — another worker got there first.
    if (err.code === 11000) {
      logger.info({ paymentId }, 'payment already applied by another worker');
      return Booking.findOne({ bookingId: bookingDoc.bookingId });
    }
    throw err;
  }

  await payment.sendConfirmation(bookingDoc.waId, bookingDoc).catch((e) =>
    logger.error({ err: e.message }, 'confirmation send failed'));
  await payment.sendInvoiceDoc(bookingDoc.waId, bookingDoc).catch((e) =>
    logger.error({ err: e.message }, 'invoice send failed'));

  return bookingDoc;
}

export { ctx };
