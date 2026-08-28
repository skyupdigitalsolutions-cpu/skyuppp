import crypto from 'crypto';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O/1/I

export function bookingId() {
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return `ABHI-${out}`;
}

export function invoiceNumber(seq) {
  return `AC-${new Date().getFullYear()}-${String(seq).padStart(6, '0')}`;
}
