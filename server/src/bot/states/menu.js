import * as wa from '../../whatsapp/client.js';
import { mainMenuSections } from '../ui.js';
import env from '../../config/env.js';

export async function showMainMenu(convo, greeting = false) {
  const name = convo.profileName ? convo.profileName.split(' ')[0] : '';
  const body = greeting
    ? `Hello${name ? ' ' + name : ''}! 👋\n\nThis is *${env.business.name}*. I can book a cab, check a booking or sort out an invoice — all right here.\n\nWhat do you need?`
    : 'What would you like to do?';

  convo.goto('MAIN_MENU');
  await wa.sendList(convo.waId, {
    header: env.business.name,
    body,
    footer: 'Type "menu" any time to come back here',
    button: 'Open menu',
    sections: mainMenuSections()
  }, { state: 'MAIN_MENU' });
}

export async function handleMainMenu(convo, msg, ctx) {
  const id = msg.replyId;

  switch (id) {
    case 'MENU_BOOK':
      return ctx.startBooking(convo, { estimateOnly: false });
    case 'MENU_ESTIMATE':
      return ctx.startBooking(convo, { estimateOnly: true });
    case 'MENU_STATUS':
      convo.goto('LOOKUP_BOOKING_ID');
      convo.draft.lookupIntent = 'STATUS';
      return wa.sendText(convo.waId,
        'Send me your Booking ID and I will pull it up.\n\nIt looks like *ABHI-XXXXXX* and is in your confirmation message.');
    case 'MENU_INVOICE':
      convo.goto('LOOKUP_BOOKING_ID');
      convo.draft.lookupIntent = 'INVOICE';
      return wa.sendText(convo.waId, 'Send me the Booking ID (*ABHI-XXXXXX*) and I will send the invoice PDF.');
    case 'MENU_CANCEL':
      convo.goto('LOOKUP_BOOKING_ID');
      convo.draft.lookupIntent = 'CANCEL';
      return wa.sendText(convo.waId,
        'Send me the Booking ID (*ABHI-XXXXXX*) you want to cancel. I will show the refund amount before anything is cancelled.');
    case 'MENU_AGENT':
      convo.handoffToAgent = true;
      convo.goto('AGENT_HANDOFF');
      return wa.sendText(convo.waId,
        `Passing you to our team now. Someone will reply in this chat shortly.\n\nIf it is urgent, call ${env.business.supportPhone}.\n\nType *menu* to go back to the bot.`);
    case 'MENU_FARES':
      return showPolicies(convo);
    default:
      return showMainMenu(convo);
  }
}

export async function showPolicies(convo) {
  const text = [
    '*Rates & policies*',
    '',
    '*Pricing*',
    '• Outstation is charged per km with a driver bhata (daily allowance). One-way has a 130 km minimum; round trips have a 250 km/day minimum.',
    '• Local packages are fixed: 4 hrs/40 km, 8 hrs/80 km, 12 hrs/120 km. Extra km beyond the package are billed at the vehicle per-km rate.',
    '• Tolls, parking, airport entry and state permits are extra, paid as per actuals.',
    '',
    '*Surge*',
    '• Pickups within 30 minutes carry a 5% surge fee. Planned multi-city trips never surge.',
    '',
    '*GST*',
    '• Corporate bookings get a tax invoice with CGST 2.5% + SGST 2.5%. Retail bookings get a non-tax invoice with no GST.',
    '',
    '*Cancellation*',
    '• Before a driver is allocated: full refund, no fee.',
    '• After allocation, more than 24 hrs before pickup: small fee.',
    '• Within 24 hrs of pickup: cancellation fee applies.',
    '• Driver arrived / no-show: higher fee, partial or no refund.',
    '• Refunds reach the original payment method in 5–7 business days.',
    '',
    'Type *menu* to go back.'
  ].join('\n');

  convo.goto('MAIN_MENU');
  return wa.sendText(convo.waId, text);
}
