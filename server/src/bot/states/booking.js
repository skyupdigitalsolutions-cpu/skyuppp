import dayjs from 'dayjs';
import * as wa from '../../whatsapp/client.js';
import Vehicle from '../../models/Vehicle.js';
import { computeFare, LOCAL_PACKAGES, isSurge } from '../../services/fare.js';
import { inr } from '../../utils/money.js';
import {
  TRIP_TYPES, VEHICLE_CATEGORIES, dateRows, timeRows,
  passengerRows, packageRows, routeLine, summaryText
} from '../ui.js';
import {
  parseDate, parseTime, isValidPlace, isValidName,
  isValidEmail, isValidGstin, combineDateTime, normalizePhone
} from '../validators.js';

const MAX_VIA = 4;

/* ---------------------------------------------------------------- start */

export async function startBooking(convo, { estimateOnly = false } = {}) {
  convo.draft = { estimateOnly, viaStops: [] };
  convo.goto('TRIP_TYPE');

  return wa.sendList(convo.waId, {
    header: estimateOnly ? 'Fare estimate' : 'New booking',
    body: 'What kind of trip is this?',
    button: 'Choose trip type',
    sections: [{
      title: 'Trip types',
      rows: Object.entries(TRIP_TYPES).map(([id, t]) => ({
        id: `TRIP_${id}`, title: t.label, description: t.desc
      }))
    }]
  }, { state: 'TRIP_TYPE' });
}

/* ------------------------------------------------------------ trip type */

export async function handleTripType(convo, msg) {
  const id = msg.replyId?.replace('TRIP_', '');
  if (!TRIP_TYPES[id]) {
    return wa.sendText(convo.waId, 'Tap one of the options in the list above, or type *menu* to start over.');
  }

  convo.draft.tripType = id;

  if (id === 'AIRPORT') {
    convo.goto('AIRPORT_DIRECTION');
    return wa.sendButtons(convo.waId, {
      body: 'Which way is the airport trip?',
      buttons: [
        { id: 'DIR_TO_AIRPORT', title: 'Going to airport' },
        { id: 'DIR_FROM_AIRPORT', title: 'From airport' }
      ]
    }, { state: 'AIRPORT_DIRECTION' });
  }

  convo.goto('PICKUP');
  const prompt = id === 'LOCAL'
    ? 'Where should the cab pick you up?\n\nSend the area or full address — for example *Koramangala, Bangalore*.'
    : 'Where should we pick you up?\n\nSend the city or full address — for example *Indiranagar, Bangalore*.';
  return wa.sendText(convo.waId, prompt);
}

export async function handleAirportDirection(convo, msg) {
  const dir = msg.replyId;
  if (!['DIR_TO_AIRPORT', 'DIR_FROM_AIRPORT'].includes(dir)) {
    return wa.sendText(convo.waId, 'Tap one of the two buttons above.');
  }

  convo.draft.airportDirection = dir.replace('DIR_', '');
  convo.draft.airportCode = 'BLR';
  convo.goto('PICKUP');

  return wa.sendText(convo.waId,
    dir === 'DIR_TO_AIRPORT'
      ? 'Where should we pick you up from?\n\nSend your home or office address.'
      : 'Coming from *Kempegowda International Airport (BLR)*.\n\nWhere are you heading? Send the drop address.');
}

/* --------------------------------------------------------------- places */

export async function handlePickup(convo, msg) {
  const text = msg.text;
  if (!isValidPlace(text)) {
    return wa.sendText(convo.waId, 'I need at least a few characters. Send the area or address again.');
  }

  const d = convo.draft;

  if (d.tripType === 'AIRPORT') {
    if (d.airportDirection === 'TO_AIRPORT') {
      d.pickup = text;
      d.drop = 'Kempegowda International Airport (BLR), Bangalore';
    } else {
      d.pickup = 'Kempegowda International Airport (BLR), Bangalore';
      d.drop = text;
    }
    convo.goto('FLIGHT_NUMBER');
    return wa.sendButtons(convo.waId, {
      body: 'Do you have a flight number? It helps the driver track delays.',
      buttons: [
        { id: 'FLIGHT_YES', title: 'Add flight no.' },
        { id: 'FLIGHT_SKIP', title: 'Skip' }
      ]
    }, { state: 'FLIGHT_NUMBER' });
  }

  d.pickup = text;

  if (d.tripType === 'LOCAL') {
    convo.goto('LOCAL_PACKAGE');
    return wa.sendList(convo.waId, {
      header: 'Local package',
      body: `Pickup from *${text}*.\n\nWhich package do you need? Whichever limit you hit first ends the package; extra km are charged at the vehicle rate.`,
      button: 'Choose package',
      sections: [{ title: 'Hourly packages', rows: packageRows() }]
    }, { state: 'LOCAL_PACKAGE' });
  }

  convo.goto('DROP');
  return wa.sendText(convo.waId, `Pickup: *${text}*\n\nWhere are you going? Send the drop city or address.`);
}

export async function handleDrop(convo, msg) {
  if (!isValidPlace(msg.text)) {
    return wa.sendText(convo.waId, 'Send the drop city or address again.');
  }

  convo.draft.drop = msg.text;
  convo.goto('VIA_ASK');

  return wa.sendButtons(convo.waId, {
    body: `Route: *${convo.draft.pickup} → ${msg.text}*\n\nAny stops on the way? You can add up to ${MAX_VIA} places the cab passes through.`,
    buttons: [
      { id: 'VIA_ADD', title: 'Add a stop' },
      { id: 'VIA_NONE', title: 'No stops' }
    ]
  }, { state: 'VIA_ASK' });
}

export async function handleViaAsk(convo, msg) {
  if (msg.replyId === 'VIA_ADD') {
    convo.goto('VIA_INPUT');
    const n = (convo.draft.viaStops || []).length;
    return wa.sendText(convo.waId, `Type the stop ${n + 1} of ${MAX_VIA} — for example *Mysore*.`);
  }
  return askDate(convo);
}

export async function handleViaInput(convo, msg) {
  if (!isValidPlace(msg.text)) {
    return wa.sendText(convo.waId, 'Send the name of the place to stop at.');
  }

  convo.draft.viaStops = convo.draft.viaStops || [];
  convo.draft.viaStops.push(msg.text);
  convo.markModified('draft');

  if (convo.draft.viaStops.length >= MAX_VIA) {
    await wa.sendText(convo.waId, `That is all ${MAX_VIA} stops.\n\nRoute: *${routeLine(convo.draft)}*`);
    return askDate(convo);
  }

  convo.goto('VIA_ASK');
  return wa.sendButtons(convo.waId, {
    body: `Route so far: *${routeLine(convo.draft)}*\n\nAdd another stop? (${convo.draft.viaStops.length}/${MAX_VIA} used)`,
    buttons: [
      { id: 'VIA_ADD', title: 'Add another' },
      { id: 'VIA_NONE', title: 'Done' }
    ]
  }, { state: 'VIA_ASK' });
}

export async function handleFlightNumber(convo, msg) {
  if (msg.replyId === 'FLIGHT_SKIP') return askDate(convo);

  if (msg.replyId === 'FLIGHT_YES') {
    convo.goto('FLIGHT_INPUT');
    return wa.sendText(convo.waId, 'Type the flight number — for example *AI 505*.');
  }
  return askDate(convo);
}

export async function handleFlightInput(convo, msg) {
  const f = String(msg.text || '').trim().toUpperCase();
  if (f.length < 3 || f.length > 10) {
    return wa.sendText(convo.waId, 'That does not look like a flight number. Try *AI 505*, or type *skip*.');
  }
  convo.draft.flightNumber = f;
  return askDate(convo);
}

export async function handleLocalPackage(convo, msg) {
  const key = msg.replyId?.replace('PKG_', '');
  if (!LOCAL_PACKAGES[key]) {
    return wa.sendText(convo.waId, 'Pick one of the three packages from the list.');
  }
  convo.draft.localPackage = key;
  return askDate(convo);
}

/* ------------------------------------------------------------ date/time */

export async function askDate(convo) {
  convo.goto('PICKUP_DATE');
  return wa.sendList(convo.waId, {
    header: 'Pickup date',
    body: 'Which day do you travel?',
    button: 'Choose date',
    sections: [{ title: 'Next 7 days', rows: dateRows() }]
  }, { state: 'PICKUP_DATE' });
}

export async function handlePickupDate(convo, msg) {
  let date = null;

  if (msg.replyId === 'DATE_OTHER') {
    convo.goto('PICKUP_DATE_INPUT');
    return wa.sendText(convo.waId, 'Type the date as *DD-MM-YYYY* — for example 15-09-2026.');
  }
  if (msg.replyId?.startsWith('DATE_')) date = msg.replyId.replace('DATE_', '');
  else date = parseDate(msg.text);

  if (!date) {
    return wa.sendText(convo.waId, 'I could not read that date. Type it as *DD-MM-YYYY*.');
  }
  if (dayjs(date).isBefore(dayjs().startOf('day'))) {
    return wa.sendText(convo.waId, 'That date has already passed. Pick a later one.');
  }

  convo.draft.pickupDate = date;
  convo.goto('PICKUP_TIME');

  return wa.sendList(convo.waId, {
    header: 'Pickup time',
    body: `Travelling on *${dayjs(date).format('ddd, DD MMM YYYY')}*.\n\nWhat time should the cab arrive?`,
    button: 'Choose time',
    sections: [{ title: 'Common times', rows: timeRows() }]
  }, { state: 'PICKUP_TIME' });
}

export const handlePickupDateInput = handlePickupDate;

export async function handlePickupTime(convo, msg) {
  let time = null;

  if (msg.replyId === 'TIME_OTHER') {
    convo.goto('PICKUP_TIME_INPUT');
    return wa.sendText(convo.waId, 'Type the time in 24-hour format — for example *14:30*.');
  }
  if (msg.replyId?.startsWith('TIME_')) time = msg.replyId.replace('TIME_', '');
  else time = parseTime(msg.text);

  if (!time) {
    return wa.sendText(convo.waId, 'I could not read that time. Type it as *HH:MM* in 24-hour format.');
  }

  const combined = combineDateTime(convo.draft.pickupDate, time);
  if (!combined.ok) return wa.sendText(convo.waId, combined.error);

  convo.draft.pickupTime = time;
  convo.draft.pickupAt = combined.at;

  if (isSurge(combined.at, convo.draft.viaStops)) {
    await wa.sendText(convo.waId,
      '⚡ *Immediate booking* — your pickup is within 30 minutes, so a 5% surge fee applies to the fare.');
  }

  if (convo.draft.tripType === 'ROUND_TRIP') {
    convo.goto('RETURN_DATE');
    return wa.sendList(convo.waId, {
      header: 'Return date',
      body: 'When do you come back?',
      button: 'Choose date',
      sections: [{ title: 'From your pickup date', rows: dateRows(convo.draft.pickupDate) }]
    }, { state: 'RETURN_DATE' });
  }

  return askPassengers(convo);
}

export const handlePickupTimeInput = handlePickupTime;

export async function handleReturnDate(convo, msg) {
  let date = null;
  if (msg.replyId === 'DATE_OTHER') {
    convo.goto('RETURN_DATE_INPUT');
    return wa.sendText(convo.waId, 'Type the return date as *DD-MM-YYYY*.');
  }
  if (msg.replyId?.startsWith('DATE_')) date = msg.replyId.replace('DATE_', '');
  else date = parseDate(msg.text);

  if (!date) return wa.sendText(convo.waId, 'I could not read that date. Type it as *DD-MM-YYYY*.');
  if (dayjs(date).isBefore(dayjs(convo.draft.pickupDate))) {
    return wa.sendText(convo.waId, 'The return date cannot be before the pickup date. Send it again.');
  }

  convo.draft.returnDate = date;
  convo.goto('RETURN_TIME');

  return wa.sendList(convo.waId, {
    header: 'Return time',
    body: `Returning on *${dayjs(date).format('ddd, DD MMM YYYY')}*.\n\nWhat time?`,
    button: 'Choose time',
    sections: [{ title: 'Common times', rows: timeRows() }]
  }, { state: 'RETURN_TIME' });
}

export const handleReturnDateInput = handleReturnDate;

export async function handleReturnTime(convo, msg) {
  let time = null;
  if (msg.replyId === 'TIME_OTHER') {
    convo.goto('RETURN_TIME_INPUT');
    return wa.sendText(convo.waId, 'Type the return time as *HH:MM* in 24-hour format.');
  }
  if (msg.replyId?.startsWith('TIME_')) time = msg.replyId.replace('TIME_', '');
  else time = parseTime(msg.text);

  if (!time) return wa.sendText(convo.waId, 'I could not read that time. Type it as *HH:MM*.');

  const combined = combineDateTime(convo.draft.returnDate, time);
  if (!combined.ok) return wa.sendText(convo.waId, combined.error);
  if (dayjs(combined.at).isBefore(dayjs(convo.draft.pickupAt))) {
    return wa.sendText(convo.waId, 'The return has to be after the pickup. Send a later time.');
  }

  convo.draft.returnTime = time;
  convo.draft.returnAt = combined.at;
  return askPassengers(convo);
}

export const handleReturnTimeInput = handleReturnTime;

/* ----------------------------------------------------------- passengers */

export async function askPassengers(convo) {
  convo.goto('PASSENGERS');
  return wa.sendList(convo.waId, {
    header: 'Passengers',
    body: 'How many people are travelling? This decides which vehicles I show you.',
    button: 'Choose',
    sections: [{ title: 'Group size', rows: passengerRows() }]
  }, { state: 'PASSENGERS' });
}

export async function handlePassengers(convo, msg) {
  let pax = null;

  if (msg.replyId === 'PAX_OTHER') {
    convo.goto('PASSENGERS_INPUT');
    return wa.sendText(convo.waId, 'How many passengers exactly? Send a number between 1 and 49.');
  }
  if (msg.replyId?.startsWith('PAX_')) pax = parseInt(msg.replyId.replace('PAX_', ''), 10);
  else pax = parseInt(String(msg.text).replace(/[^0-9]/g, ''), 10);

  if (!pax || pax < 1 || pax > 49) {
    return wa.sendText(convo.waId, 'Send a number between 1 and 49.');
  }

  convo.draft.passengers = pax;

  const suggested = pax <= 8 ? 'CABS' : 'TEMPO_BUS';
  convo.goto('VEHICLE_CATEGORY');

  return wa.sendList(convo.waId, {
    header: 'Vehicle type',
    body: `${pax} passenger${pax > 1 ? 's' : ''}. I have pre-selected *${VEHICLE_CATEGORIES[suggested].label}* for that group size, but pick whatever suits you.`,
    button: 'Choose type',
    sections: [{
      title: 'Vehicle types',
      rows: Object.entries(VEHICLE_CATEGORIES).map(([id, c]) => ({
        id: `CAT_${id}`, title: c.label, description: c.desc
      }))
    }]
  }, { state: 'VEHICLE_CATEGORY' });
}

export const handlePassengersInput = handlePassengers;

/* -------------------------------------------------------------- vehicle */

export async function handleVehicleCategory(convo, msg) {
  const cat = msg.replyId?.replace('CAT_', '');
  if (!VEHICLE_CATEGORIES[cat]) {
    return wa.sendText(convo.waId, 'Pick one of the three vehicle types from the list.');
  }

  convo.draft.category = cat;
  return showVehicles(convo, 0);
}

export async function showVehicles(convo, page = 0) {
  const d = convo.draft;
  const PER_PAGE = 8;

  const all = await Vehicle.find({
    category: d.category,
    active: true,
    seats: { $gte: d.passengers }
  }).sort({ sortOrder: 1, perKmRate: 1 }).lean();

  if (!all.length) {
    convo.goto('VEHICLE_CATEGORY');
    return wa.sendList(convo.waId, {
      body: `No ${VEHICLE_CATEGORIES[d.category].label} vehicle seats ${d.passengers} passengers. Try another type.`,
      button: 'Choose type',
      sections: [{
        title: 'Vehicle types',
        rows: Object.entries(VEHICLE_CATEGORIES).map(([id, c]) => ({ id: `CAT_${id}`, title: c.label, description: c.desc }))
      }]
    }, { state: 'VEHICLE_CATEGORY' });
  }

  const slice = all.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE);
  const surge = isSurge(d.pickupAt, d.viaStops);

  // Price every vehicle up front so the list shows the real fare, not a guess.
  const priced = [];
  for (const v of slice) {
    const fare = await computeFare({ ...d, invoiceType: d.invoiceType || 'RETAIL' }, v);
    priced.push({ v, fare });
  }

  convo.cursor = { vehiclePage: page, vehicleIds: priced.map((p) => String(p.v._id)) };
  convo.markModified('cursor');
  convo.goto('VEHICLE_SELECT');

  const rows = priced.map(({ v, fare }) => ({
    id: `VEH_${v._id}`,
    title: v.name,
    description: `${inr(fare.total)} · ${v.seats} seats · ${v.ac ? 'A/C' : 'Non-A/C'}${surge ? ' · ⚡+5%' : ''}`
  }));

  const hasMore = all.length > (page + 1) * PER_PAGE;
  if (hasMore) rows.push({ id: 'VEH_MORE', title: '➡️ Show more', description: `${all.length - rows.length} more vehicles` });

  const header = surge ? '⚡ Surge pricing active' : 'Available vehicles';
  const body = [
    `*${routeLine(d)}*`,
    `${dayjs(d.pickupAt).format('ddd, DD MMM · hh:mm A')} · ${d.passengers} passenger${d.passengers > 1 ? 's' : ''}`,
    '',
    surge
      ? 'Fares below include the 5% immediate-booking surge.'
      : 'Fares below are all-inclusive of the base fare and driver allowance. Tolls and parking are extra.'
  ].join('\n');

  return wa.sendList(convo.waId, {
    header, body, button: 'See vehicles',
    footer: 'Tap a vehicle to continue',
    sections: [{ title: VEHICLE_CATEGORIES[d.category].label, rows }]
  }, { state: 'VEHICLE_SELECT' });
}

export async function handleVehicleSelect(convo, msg) {
  if (msg.replyId === 'VEH_MORE') {
    return showVehicles(convo, (convo.cursor?.vehiclePage || 0) + 1);
  }

  const id = msg.replyId?.replace('VEH_', '');
  if (!id) return wa.sendText(convo.waId, 'Tap a vehicle from the list above.');

  const v = await Vehicle.findById(id).lean().catch(() => null);
  if (!v) return showVehicles(convo, 0);

  convo.draft.vehicle = {
    vehicleId: v._id, code: v.code, name: v.name,
    category: v.category, seats: v.seats,
    perKmRate: v.perKmRate, driverBhata: v.driverBhata
  };
  convo.markModified('draft');

  // Fare estimate flow ends here — no personal details collected.
  if (convo.draft.estimateOnly) {
    const fare = await computeFare({ ...convo.draft, invoiceType: 'RETAIL' }, v);
    convo.goto('MAIN_MENU');
    await wa.sendText(convo.waId, [
      '*Your estimate*', '',
      `📍 ${routeLine(convo.draft)}`,
      `🚗 ${v.name}`,
      '',
      `Base fare: ${inr(fare.baseFare)}`,
      fare.surgeFee ? `⚡ Surge (5%): ${inr(fare.surgeFee)}` : null,
      `*Estimated total: ${inr(fare.total)}*`,
      '',
      '_Retail (no GST). Corporate bookings add 5% GST. Tolls, parking and permits are extra._'
    ].filter(Boolean).join('\n'));

    return wa.sendButtons(convo.waId, {
      body: 'Want to book this?',
      buttons: [
        { id: 'EST_BOOK', title: 'Book it' },
        { id: 'GLOBAL_MENU', title: 'Main menu' }
      ]
    });
  }

  convo.goto('INVOICE_TYPE');
  return wa.sendList(convo.waId, {
    header: 'Invoice type',
    body: `*${v.name}* selected.\n\nWho is this booking for? This decides whether GST is charged.`,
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

/* ------------------------------------------------------------- customer */

export async function handleInvoiceType(convo, msg) {
  const t = msg.replyId;
  if (!['INV_RETAIL', 'INV_CORPORATE'].includes(t)) {
    return wa.sendText(convo.waId, 'Pick personal or company from the list.');
  }

  convo.draft.invoiceType = t === 'INV_CORPORATE' ? 'CORPORATE' : 'RETAIL';
  convo.goto('CUST_NAME');

  return wa.sendText(convo.waId, 'What name should the booking be in?');
}

export async function handleCustName(convo, msg) {
  if (!isValidName(msg.text)) {
    return wa.sendText(convo.waId, 'Send the passenger name — at least two characters.');
  }

  convo.draft.customerName = msg.text.trim();
  convo.goto('CUST_PHONE');

  return wa.sendButtons(convo.waId, {
    body: `Thanks, ${convo.draft.customerName.split(' ')[0]}.\n\nShould the driver call you on *+${convo.waId}*?`,
    buttons: [
      { id: 'PHONE_SAME', title: 'Yes, this number' },
      { id: 'PHONE_OTHER', title: 'Different number' }
    ]
  }, { state: 'CUST_PHONE' });
}

export async function handleCustPhone(convo, msg) {
  if (msg.replyId === 'PHONE_SAME') {
    convo.draft.customerPhone = convo.waId;
    return askEmail(convo);
  }
  if (msg.replyId === 'PHONE_OTHER') {
    convo.goto('CUST_PHONE_INPUT');
    return wa.sendText(convo.waId, 'Send the 10-digit mobile number the driver should call.');
  }

  const phone = normalizePhone(msg.text);
  if (!phone) return wa.sendText(convo.waId, 'That is not a valid mobile number. Send 10 digits.');
  convo.draft.customerPhone = phone;
  return askEmail(convo);
}

export const handleCustPhoneInput = handleCustPhone;

async function askEmail(convo) {
  convo.goto('CUST_EMAIL');
  return wa.sendButtons(convo.waId, {
    body: 'Want the invoice emailed too? Add an email address, or skip and I will send the PDF here.',
    buttons: [
      { id: 'EMAIL_ADD', title: 'Add email' },
      { id: 'EMAIL_SKIP', title: 'Skip' }
    ]
  }, { state: 'CUST_EMAIL' });
}

export async function handleCustEmail(convo, msg) {
  if (msg.replyId === 'EMAIL_SKIP') return afterEmail(convo);
  if (msg.replyId === 'EMAIL_ADD') {
    convo.goto('CUST_EMAIL_INPUT');
    return wa.sendText(convo.waId, 'Send the email address.');
  }

  if (!isValidEmail(msg.text)) {
    return wa.sendText(convo.waId, 'That email does not look right. Send it again, or type *skip*.');
  }
  convo.draft.customerEmail = msg.text.trim();
  return afterEmail(convo);
}

export const handleCustEmailInput = handleCustEmail;

async function afterEmail(convo) {
  if (convo.draft.invoiceType === 'CORPORATE') {
    convo.goto('CUST_COMPANY');
    return wa.sendText(convo.waId, 'What is the registered company name for the invoice?');
  }
  return askInstructions(convo);
}

export async function handleCustCompany(convo, msg) {
  const t = String(msg.text || '').trim();
  if (t.length < 2) return wa.sendText(convo.waId, 'Send the company name as it should appear on the invoice.');

  convo.draft.companyName = t;
  convo.goto('CUST_GSTIN');

  return wa.sendButtons(convo.waId, {
    body: 'Add the company GSTIN? Without it the invoice is still a tax invoice, but you cannot claim input credit.',
    buttons: [
      { id: 'GSTIN_ADD', title: 'Add GSTIN' },
      { id: 'GSTIN_SKIP', title: 'Skip' }
    ]
  }, { state: 'CUST_GSTIN' });
}

export async function handleCustGstin(convo, msg) {
  if (msg.replyId === 'GSTIN_SKIP') return askInstructions(convo);
  if (msg.replyId === 'GSTIN_ADD') {
    convo.goto('CUST_GSTIN_INPUT');
    return wa.sendText(convo.waId, 'Send the 15-character GSTIN — for example *29AABCT1332L1ZU*.');
  }

  const g = String(msg.text || '').trim().toUpperCase();
  if (!isValidGstin(g)) {
    return wa.sendText(convo.waId, 'That GSTIN is not in the right format. Send the 15-character number again, or type *skip*.');
  }
  convo.draft.gstin = g;
  return askInstructions(convo);
}

export const handleCustGstinInput = handleCustGstin;

async function askInstructions(convo) {
  convo.goto('CUST_NOTES');
  return wa.sendButtons(convo.waId, {
    body: 'Anything the driver should know? Child seat, extra luggage, a pickup landmark.',
    buttons: [
      { id: 'NOTES_ADD', title: 'Add a note' },
      { id: 'NOTES_SKIP', title: 'Nothing' }
    ]
  }, { state: 'CUST_NOTES' });
}

export async function handleCustNotes(convo, msg, ctx) {
  if (msg.replyId === 'NOTES_ADD') {
    convo.goto('CUST_NOTES_INPUT');
    return wa.sendText(convo.waId, 'Type the note for the driver.');
  }
  if (msg.replyId !== 'NOTES_SKIP') {
    convo.draft.specialInstructions = String(msg.text || '').trim().slice(0, 300);
  }
  return showSummary(convo, ctx);
}

export const handleCustNotesInput = handleCustNotes;

/* -------------------------------------------------------------- summary */

export async function showSummary(convo, ctx) {
  const d = convo.draft;
  const vehicle = await Vehicle.findById(d.vehicle.vehicleId).lean();
  const fare = await computeFare(d, vehicle);

  d.fare = fare;
  convo.markModified('draft');
  convo.goto('CONFIRM');

  await wa.sendText(convo.waId, summaryText(d, fare));

  return wa.sendButtons(convo.waId, {
    body: 'Shall I confirm this booking?',
    footer: 'Nothing is charged until you choose a payment method',
    buttons: [
      { id: 'CONFIRM_YES', title: 'Confirm booking' },
      { id: 'CONFIRM_EDIT', title: 'Change something' },
      { id: 'CONFIRM_CANCEL', title: 'Discard' }
    ]
  }, { state: 'CONFIRM' });
}
