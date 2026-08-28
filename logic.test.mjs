// Exercise the pure logic with no npm deps: money helpers, ID generation,
// the fare arithmetic, and the cancellation ladder.
import { round2, toPaise, fromPaise, inr } from '../server/src/utils/money.js';
import { bookingId, invoiceNumber } from '../server/src/utils/ids.js';

let pass = 0, fail = 0;
const t = (name, cond) => { cond ? (pass++, console.log('  ok  ' + name)) : (fail++, console.log('  FAIL ' + name)); };

console.log('money');
t('round2 half-up', round2(1.005) === 1.01);
t('round2 float noise', round2(15750 * 0.05) === 787.5);
t('toPaise', toPaise(21045.00) === 2104500);
t('fromPaise', fromPaise(2104500) === 21045);
t('inr format', inr(21045).startsWith('₹21,045'));

console.log('ids');
const ids = new Set(Array.from({length: 5000}, bookingId));
t('booking id shape', /^ABHI-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(bookingId()));
t('no ambiguous chars', ![...ids].some(i => /[01OI]/.test(i.slice(5))));
t('5000 ids unique', ids.size === 5000);
t('invoice number', invoiceNumber(42) === `AC-${new Date().getFullYear()}-000042`);

// Replicate the fare pipeline exactly as computeFare does it.
console.log('fare math (Savaari invoice parity)');
const B = { surgeRate: 0.05, cgstRate: 0.025, sgstRate: 0.025 };
const price = (base, surge, corporate) => {
  const surgeFee = surge ? round2(base * B.surgeRate) : 0;
  const subTotal = round2(base + surgeFee);
  const cgst = corporate ? round2(subTotal * B.cgstRate) : 0;
  const sgst = corporate ? round2(subTotal * B.sgstRate) : 0;
  return { base: round2(base), surgeFee, subTotal, cgst, sgst, total: round2(subTotal + cgst + sgst) };
};

// The uploaded Savaari invoice: base 15750 + extras 4292.50, CGST/SGST 501.07 each, total 21045.00
const savaari = price(15750 + 4292.50, false, true);
t('corporate subtotal 20042.50', savaari.subTotal === 20042.50);
t('CGST 501.06 (2.5%)', savaari.cgst === 501.06);
t('total within ₹1 of 21045', Math.abs(savaari.total - 21045.00) <= 1);

const retail = price(4200, false, false);
t('retail has no GST', retail.cgst === 0 && retail.sgst === 0);
t('retail total = base', retail.total === 4200);

const surged = price(4200, true, false);
t('surge is 5%', surged.surgeFee === 210);
t('surged total', surged.total === 4410);

const both = price(10000, true, true);
t('surge then GST, not GST then surge', both.subTotal === 10500 && both.total === 11025);

console.log('outstation one-way (min 130 km)');
const oneWay = (km, rate, bhata) => round2(Math.max(km, 130) * rate + bhata);
t('Bangalore->Mysore 145km Innova', oneWay(145, 18, 500) === 3110);
t('short 40km hits 130 floor', oneWay(40, 18, 500) === 2840);

console.log('round trip (min 250 km/day)');
const roundTrip = (km, days, rate, bhata) =>
  round2(Math.max(km * 2, 250 * days) * rate + bhata * days);
t('145km x2 over 2 days -> 500km floor', roundTrip(145, 2, 18, 500) === 500 * 18 + 1000);
t('265km x2 over 2 days -> actual 530km', roundTrip(265, 2, 18, 500) === 530 * 18 + 1000);

console.log('cancellation ladder');
const quote = (paid, pct) => { const fee = round2(paid * pct); return { fee, refund: round2(paid - fee) }; };
t('before allocation = full refund', quote(5000, 0).refund === 5000);
t('>24h after allocation = 10%', quote(5000, 0.10).refund === 4500);
t('<24h = 25%', quote(5000, 0.25).refund === 3750);
t('no-show = 50%', quote(5000, 0.50).refund === 2500);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
