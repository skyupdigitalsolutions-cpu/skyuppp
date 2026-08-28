import dayjs from 'dayjs';
import env from '../config/env.js';
import { round2 } from '../utils/money.js';
import { routeDistance } from './distance.js';

const B = env.business;

export const LOCAL_PACKAGES = {
  '4_40': { label: '4 hrs / 40 km', hours: 4, km: 40 },
  '8_80': { label: '8 hrs / 80 km', hours: 8, km: 80 },
  '12_120': { label: '12 hrs / 120 km', hours: 12, km: 120 }
};

/** Surge: pickup within 30 minutes of now. Never applies to multi-city via journeys. */
export function isSurge(pickupAt, viaStops = []) {
  if (viaStops.length > 0) return false;
  const diffMin = dayjs(pickupAt).diff(dayjs(), 'minute');
  return diffMin >= 0 && diffMin <= B.surgeWindowMinutes;
}

async function baseFareFor(draft, vehicle) {
  const { tripType, pickup, drop, viaStops = [], localPackage, pickupDate, returnDate } = draft;

  if (tripType === 'LOCAL') {
    const pkg = vehicle.localPackages?.get?.(localPackage) || vehicle.localPackages?.[localPackage];
    const info = LOCAL_PACKAGES[localPackage];
    if (pkg?.base) {
      return { base: pkg.base, km: info.km, note: `${info.label} package` };
    }
    // Derive a package price from the per-km rate when no explicit package is configured.
    const derived = round2(vehicle.perKmRate * info.km + vehicle.driverBhata * (info.hours / 8));
    return { base: derived, km: info.km, note: `${info.label} package` };
  }

  if (tripType === 'AIRPORT') {
    const { km } = await routeDistance(pickup, drop, []);
    if (vehicle.airportFlatFare > 0) {
      return { base: vehicle.airportFlatFare, km, note: 'Airport transfer (flat)' };
    }
    const base = round2(Math.max(km, 30) * vehicle.perKmRate);
    return { base, km, note: `Airport transfer · ${km} km` };
  }

  const { km } = await routeDistance(pickup, drop, viaStops);

  if (tripType === 'ROUND_TRIP') {
    const days = Math.max(1, dayjs(returnDate).diff(dayjs(pickupDate), 'day') + 1);
    const chargeableKm = Math.max(km * 2, vehicle.minKmPerDay * days);
    const base = round2(chargeableKm * vehicle.perKmRate + vehicle.driverBhata * days);
    return {
      base,
      km: km * 2,
      days,
      bhata: vehicle.driverBhata * days,
      note: `${chargeableKm} km × ₹${vehicle.perKmRate}/km + driver bhata ₹${vehicle.driverBhata} × ${days} day(s)`
    };
  }

  // ONE_WAY
  const chargeableKm = Math.max(km, 130);
  const base = round2(chargeableKm * vehicle.perKmRate + vehicle.driverBhata);
  return {
    base,
    km,
    days: 1,
    bhata: vehicle.driverBhata,
    note: `${chargeableKm} km × ₹${vehicle.perKmRate}/km + driver bhata ₹${vehicle.driverBhata}`
  };
}

/**
 * Single source of truth for pricing. The same function computes the quote the
 * customer sees and the amount charged to Razorpay — they can never drift.
 */
export async function computeFare(draft, vehicle) {
  const { base, km, note } = await baseFareFor(draft, vehicle);
  const surgeApplied = isSurge(draft.pickupAt, draft.viaStops || []);
  const surgeFee = surgeApplied ? round2(base * B.surgeRate) : 0;
  const subTotal = round2(base + surgeFee);

  const corporate = draft.invoiceType === 'CORPORATE';
  const cgst = corporate ? round2(subTotal * B.cgstRate) : 0;
  const sgst = corporate ? round2(subTotal * B.sgstRate) : 0;
  const total = round2(subTotal + cgst + sgst);

  return {
    baseFare: round2(base),
    surgeFee,
    subTotal,
    cgst,
    sgst,
    total,
    distanceKm: km,
    driverBhata: vehicle.driverBhata,
    surgeApplied,
    breakdownNote: note
  };
}

/** Cancellation fee ladder from the workflow document. */
export function cancellationQuote(booking) {
  const paid = booking.razorpay?.amountPaid || booking.fare?.total || 0;
  const hoursToPickup = dayjs(booking.pickupAt).diff(dayjs(), 'hour');

  if (booking.paymentMode === 'CASH') {
    return { feePercent: 0, fee: 0, refund: 0, band: 'Cash booking — no advance taken', refundable: false };
  }
  if (['ALLOCATED', 'EN_ROUTE', 'ONGOING'].includes(booking.status) && hoursToPickup < 0) {
    const fee = round2(paid * 0.5);
    return { feePercent: 50, fee, refund: round2(paid - fee), band: 'Driver already arrived / no-show', refundable: true };
  }
  if (booking.status === 'CONFIRMED' || booking.status === 'PENDING') {
    return { feePercent: 0, fee: 0, refund: round2(paid), band: 'Before driver allocation', refundable: true };
  }
  if (hoursToPickup > 24) {
    const fee = round2(paid * 0.1);
    return { feePercent: 10, fee, refund: round2(paid - fee), band: 'After allocation, more than 24 hrs before pickup', refundable: true };
  }
  const fee = round2(paid * 0.25);
  return { feePercent: 25, fee, refund: round2(paid - fee), band: 'Within 24 hrs of pickup', refundable: true };
}
