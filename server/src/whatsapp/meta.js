import axios from 'axios';
import crypto from 'crypto';
import env from '../config/env.js';
import logger from '../utils/logger.js';

const api = axios.create({ timeout: 15000 });

const url = () =>
  `https://graph.facebook.com/${env.meta.graphVersion}/${env.meta.phoneNumberId}/messages`;

const headers = () => ({
  Authorization: `Bearer ${env.meta.accessToken}`,
  'Content-Type': 'application/json'
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Send with bounded retry. Meta returns 429/5xx under load; 4xx other than 429 is permanent. */
export async function send(payload, attempt = 1) {
  try {
    const { data } = await api.post(url(), payload, { headers: headers() });
    return { ok: true, messageId: data?.messages?.[0]?.id || '', raw: data };
  } catch (err) {
    const status = err.response?.status;
    const body = err.response?.data;
    const retryable = !status || status === 429 || status >= 500;

    if (retryable && attempt < 4) {
      await sleep(400 * Math.pow(2, attempt));
      return send(payload, attempt + 1);
    }

    logger.error({ status, body, attempt }, 'meta send failed');
    return { ok: false, error: body?.error?.message || err.message, status };
  }
}

/** Meta signs the raw body with the app secret. Verify before trusting anything. */
export function verifySignature(rawBody, signatureHeader) {
  if (!env.meta.appSecret) return true; // allow local dev without a secret
  if (!signatureHeader) return false;
  const expected =
    'sha256=' + crypto.createHmac('sha256', env.meta.appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Normalise a Meta webhook body into a flat inbound message, or null. */
export function parseInbound(body) {
  const entry = body?.entry?.[0];
  const change = entry?.changes?.[0];
  const value = change?.value;
  const msg = value?.messages?.[0];
  if (!msg) return null;

  const contact = value?.contacts?.[0];
  const base = {
    provider: 'META',
    messageId: msg.id,
    waId: msg.from,
    profileName: contact?.profile?.name || '',
    timestamp: msg.timestamp,
    type: msg.type
  };

  switch (msg.type) {
    case 'text':
      return { ...base, text: msg.text?.body?.trim() || '', replyId: '' };
    case 'interactive': {
      const i = msg.interactive;
      if (i?.type === 'list_reply') {
        return { ...base, text: i.list_reply.title, replyId: i.list_reply.id };
      }
      if (i?.type === 'button_reply') {
        return { ...base, text: i.button_reply.title, replyId: i.button_reply.id };
      }
      return { ...base, text: '', replyId: '' };
    }
    case 'button':
      return { ...base, text: msg.button?.text || '', replyId: msg.button?.payload || '' };
    case 'location':
      return {
        ...base,
        text: msg.location?.name || msg.location?.address || '',
        replyId: '',
        location: { lat: msg.location?.latitude, lng: msg.location?.longitude }
      };
    default:
      return { ...base, text: '', replyId: '', unsupported: true };
  }
}

/** Status callbacks (sent/delivered/read/failed) arrive on the same webhook. */
export function parseStatus(body) {
  const s = body?.entry?.[0]?.changes?.[0]?.value?.statuses?.[0];
  if (!s) return null;
  return {
    messageId: s.id,
    status: s.status,
    waId: s.recipient_id,
    error: s.errors?.[0]?.title || ''
  };
}
