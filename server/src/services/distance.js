import axios from 'axios';
import env from '../config/env.js';
import logger from '../utils/logger.js';

/**
 * Fallback matrix for common Karnataka routes, in km (one way).
 * Used when Google Maps is unavailable so the bot never dead-ends on a quote.
 */
const FALLBACK = {
  'bangalore|mysore': 145, 'bangalore|coorg': 265, 'bangalore|mangalore': 352,
  'bangalore|chennai': 347, 'bangalore|hyderabad': 570, 'bangalore|goa': 560,
  'bangalore|ooty': 270, 'bangalore|hampi': 340, 'bangalore|tirupati': 250,
  'bangalore|chikmagalur': 245, 'bangalore|shivamogga': 275, 'bangalore|hassan': 185,
  'bangalore|udupi': 405, 'bangalore|wayanad': 285, 'bangalore|pondicherry': 310
};

const norm = (s) =>
  String(s || '').toLowerCase().replace(/bengaluru/g, 'bangalore').replace(/[^a-z]/g, '').slice(0, 40);

const DEFAULT_KM = 150;

function fallbackKm(origin, destination) {
  const a = norm(origin);
  const b = norm(destination);
  for (const [key, km] of Object.entries(FALLBACK)) {
    const [x, y] = key.split('|');
    if ((a.includes(x) && b.includes(y)) || (a.includes(y) && b.includes(x))) return km;
  }
  return DEFAULT_KM;
}

/**
 * Returns { km, minutes, estimated } for pickup -> [via...] -> drop.
 * `estimated: true` means the number came from the fallback table, not Maps.
 */
export async function routeDistance(origin, destination, viaStops = []) {
  const legs = [origin, ...viaStops, destination].filter(Boolean);

  if (!env.maps.googleKey) {
    let km = 0;
    for (let i = 0; i < legs.length - 1; i++) km += fallbackKm(legs[i], legs[i + 1]);
    return { km, minutes: Math.round(km * 1.6), estimated: true };
  }

  try {
    const { data } = await axios.get('https://maps.googleapis.com/maps/api/directions/json', {
      params: {
        origin: legs[0],
        destination: legs[legs.length - 1],
        waypoints: legs.slice(1, -1).join('|') || undefined,
        region: 'in',
        key: env.maps.googleKey
      },
      timeout: 8000
    });

    if (data.status !== 'OK' || !data.routes?.length) {
      throw new Error(`Directions API: ${data.status} ${data.error_message || ''}`);
    }

    const route = data.routes[0];
    const meters = route.legs.reduce((s, l) => s + (l.distance?.value || 0), 0);
    const seconds = route.legs.reduce((s, l) => s + (l.duration?.value || 0), 0);

    return { km: Math.round(meters / 1000), minutes: Math.round(seconds / 60), estimated: false };
  } catch (err) {
    logger.warn({ err: err.message, origin, destination }, 'maps lookup failed, using fallback');
    let km = 0;
    for (let i = 0; i < legs.length - 1; i++) km += fallbackKm(legs[i], legs[i + 1]);
    return { km, minutes: Math.round(km * 1.6), estimated: true };
  }
}
