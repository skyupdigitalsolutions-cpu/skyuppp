import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
dayjs.extend(customParseFormat);

export function parseDate(input) {
  const s = String(input || '').trim();
  const formats = ['DD-MM-YYYY', 'DD/MM/YYYY', 'D-M-YYYY', 'D/M/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY', 'DD MMM'];
  for (const f of formats) {
    const d = dayjs(s, f, true);
    if (d.isValid()) {
      const withYear = f === 'DD MMM' ? d.year(dayjs().year()) : d;
      return withYear.format('YYYY-MM-DD');
    }
  }
  if (/^today$/i.test(s)) return dayjs().format('YYYY-MM-DD');
  if (/^tomorrow$/i.test(s)) return dayjs().add(1, 'day').format('YYYY-MM-DD');
  return null;
}

export function parseTime(input) {
  const s = String(input || '').trim().toUpperCase().replace(/\./g, ':');
  let m = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/);
  if (!m) m = s.match(/^(\d{1,2})\s*(AM|PM)$/) ? [s, s.match(/^(\d{1,2})/)[1], '00', s.slice(-2)] : null;
  if (!m) return null;

  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const mer = m[3];

  if (mer === 'PM' && hh < 12) hh += 12;
  if (mer === 'AM' && hh === 12) hh = 0;
  if (hh > 23 || mm > 59) return null;

  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function normalizePhone(raw, cc = '91') {
  let d = String(raw ?? '').replace(/[^0-9]/g, '');
  if (!d) return null;
  if (d.length > 10 && d.startsWith('0')) d = d.replace(/^0+/, '');
  if (d.length === 10) d = cc + d;
  if (d.length < 11 || d.length > 15) return null;
  return d;
}

export function isValidEmail(s) {
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(String(s || '').trim());
}

// 2-digit state code, 10-char PAN, entity number, Z, checksum
export function isValidGstin(s) {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(s || '').trim().toUpperCase());
}

export function isValidName(s) {
  const t = String(s || '').trim();
  return t.length >= 2 && t.length <= 60 && /[a-zA-Z\u0900-\u0DFF]/.test(t);
}

export function isValidPlace(s) {
  const t = String(s || '').trim();
  return t.length >= 3 && t.length <= 120;
}

export function isValidBookingId(s) {
  return /^ABHI-[A-Z0-9]{6}$/i.test(String(s || '').trim());
}

/** Combine date + time into a Date in IST, rejecting anything in the past. */
export function combineDateTime(dateStr, timeStr) {
  const dt = dayjs(`${dateStr}T${timeStr}:00+05:30`);
  if (!dt.isValid()) return { ok: false, error: 'That date and time did not parse.' };
  if (dt.isBefore(dayjs().subtract(2, 'minute'))) {
    return { ok: false, error: 'That time is already in the past. Pick a later one.' };
  }
  if (dt.isAfter(dayjs().add(1, 'year'))) {
    return { ok: false, error: 'We take bookings up to a year ahead only.' };
  }
  return { ok: true, at: dt.toDate() };
}
