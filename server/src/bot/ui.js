import dayjs from 'dayjs';
import { LOCAL_PACKAGES } from '../services/fare.js';
import { inr } from '../utils/money.js';

export const MENU_ROW = { id: 'GLOBAL_MENU', title: '⬅️ Main menu' };

export const TRIP_TYPES = {
  ONE_WAY: { label: 'One Way', desc: 'Single journey, no return' },
  ROUND_TRIP: { label: 'Round Trip', desc: 'Go and return on different dates' },
  LOCAL: { label: 'Local Package', desc: 'Hourly, within city' },
  AIRPORT: { label: 'Airport Transfer', desc: 'To or from BLR airport' }
};

export const VEHICLE_CATEGORIES = {
  CABS: { label: '🚖 Cabs', desc: 'Sedan, SUV, Premium · up to 8' },
  TEMPO_BUS: { label: '🚐 Tempo & Bus', desc: 'Traveller, Urbania, coaches · 9–49' },
  LUXURY: { label: '💎 Luxury', desc: 'Hycross, Urbania Maharaja · up to 20' }
};

/** Next 7 days as list rows, plus a manual-entry escape hatch. */
export function dateRows(minDate = null) {
  const start = minDate ? dayjs(minDate) : dayjs();
  const rows = [];
  for (let i = 0; i < 7; i++) {
    const d = start.add(i, 'day');
    const label = i === 0 && !minDate ? 'Today' : i === 1 && !minDate ? 'Tomorrow' : d.format('ddd, DD MMM');
    rows.push({ id: `DATE_${d.format('YYYY-MM-DD')}`, title: label, description: d.format('DD MMM YYYY') });
  }
  rows.push({ id: 'DATE_OTHER', title: 'Another date', description: 'Type it as DD-MM-YYYY' });
  return rows;
}

export function timeRows() {
  return [
    { id: 'TIME_05:00', title: '05:00 AM', description: 'Early morning' },
    { id: 'TIME_06:00', title: '06:00 AM', description: 'Early morning' },
    { id: 'TIME_08:00', title: '08:00 AM', description: 'Morning' },
    { id: 'TIME_10:00', title: '10:00 AM', description: 'Late morning' },
    { id: 'TIME_12:00', title: '12:00 PM', description: 'Noon' },
    { id: 'TIME_15:00', title: '03:00 PM', description: 'Afternoon' },
    { id: 'TIME_18:00', title: '06:00 PM', description: 'Evening' },
    { id: 'TIME_21:00', title: '09:00 PM', description: 'Night' },
    { id: 'TIME_OTHER', title: 'Another time', description: 'Type it as HH:MM (24-hr)' }
  ];
}

export function passengerRows() {
  return [
    { id: 'PAX_1', title: '1 passenger' },
    { id: 'PAX_2', title: '2 passengers' },
    { id: 'PAX_3', title: '3 passengers' },
    { id: 'PAX_4', title: '4 passengers' },
    { id: 'PAX_6', title: '5–6 passengers', description: 'SUV / Innova' },
    { id: 'PAX_8', title: '7–8 passengers', description: 'Innova Crysta / large SUV' },
    { id: 'PAX_12', title: '9–12 passengers', description: 'Tempo Traveller' },
    { id: 'PAX_20', title: '13–20 passengers', description: 'Urbania / mini coach' },
    { id: 'PAX_OTHER', title: 'More than 20', description: 'Type the exact number' }
  ];
}

export function packageRows() {
  return Object.entries(LOCAL_PACKAGES).map(([id, p]) => ({
    id: `PKG_${id}`,
    title: p.label,
    description: `${p.hours} hours or ${p.km} km, whichever is earlier`
  }));
}

export function mainMenuSections() {
  return [
    {
      title: 'Book a cab',
      rows: [
        { id: 'MENU_BOOK', title: '🚕 Book a cab', description: 'Outstation, local, airport' },
        { id: 'MENU_ESTIMATE', title: '💰 Get a fare estimate', description: 'No booking, just the price' }
      ]
    },
    {
      title: 'Existing booking',
      rows: [
        { id: 'MENU_STATUS', title: '📋 Check my booking', description: 'Status, driver, invoice' },
        { id: 'MENU_INVOICE', title: '🧾 Download invoice', description: 'PDF for a completed trip' },
        { id: 'MENU_CANCEL', title: '❌ Cancel a booking', description: 'See the refund first' }
      ]
    },
    {
      title: 'Help',
      rows: [
        { id: 'MENU_AGENT', title: '💬 Talk to our team', description: 'A person will reply here' },
        { id: 'MENU_FARES', title: 'ℹ️ Rates & policies', description: 'Pricing, GST, cancellation' }
      ]
    }
  ];
}

/** Human-readable trip line used in summaries and confirmations. */
export function routeLine(d) {
  if (d.tripType === 'LOCAL') return `${d.pickup} · ${LOCAL_PACKAGES[d.localPackage]?.label || ''}`;
  const parts = [d.pickup, ...(d.viaStops || []), d.drop].filter(Boolean);
  return parts.join(' → ');
}

export function fareLines(fare, invoiceType) {
  const out = [`Base fare: ${inr(fare.baseFare)}`];
  if (fare.surgeFee > 0) out.push(`⚡ Surge fee (5%): ${inr(fare.surgeFee)}`);
  if (invoiceType === 'CORPORATE') {
    out.push(`CGST (2.5%): ${inr(fare.cgst)}`);
    out.push(`SGST (2.5%): ${inr(fare.sgst)}`);
  }
  out.push(`*Total: ${inr(fare.total)}*`);
  return out.join('\n');
}

export function summaryText(d, fare) {
  const lines = [
    '*Please check your booking*',
    '',
    `📍 ${routeLine(d)}`,
    `🗓 ${dayjs(d.pickupAt).format('ddd, DD MMM YYYY · hh:mm A')}`
  ];
  if (d.returnAt) lines.push(`↩️ Returns ${dayjs(d.returnAt).format('ddd, DD MMM · hh:mm A')}`);
  if (d.flightNumber) lines.push(`✈️ Flight ${d.flightNumber}`);
  lines.push(
    `🚗 ${d.vehicle.name} · ${d.vehicle.seats} seats`,
    `👤 ${d.passengers} passenger${d.passengers > 1 ? 's' : ''}`,
    `🧾 ${d.invoiceType === 'CORPORATE' ? 'Tax invoice (GST)' : 'Non-tax invoice'}`,
    '',
    fareLines(fare, d.invoiceType)
  );
  if (fare.distanceKm) lines.push(`_Approx ${fare.distanceKm} km · ${fare.breakdownNote}_`);
  return lines.join('\n');
}
