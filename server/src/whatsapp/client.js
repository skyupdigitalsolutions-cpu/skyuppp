import env from '../config/env.js';
import logger from '../utils/logger.js';
import MessageLog from '../models/MessageLog.js';
import * as meta from './meta.js';
import * as msg91 from './msg91.js';

const provider = env.waProvider === 'msg91' ? msg91 : meta;

/**
 * WhatsApp hard limits — exceeding any of these makes the API reject the whole
 * message, so everything is truncated defensively rather than trusted.
 */
export const LIMITS = {
  bodyText: 4096,
  listButton: 20,
  listHeader: 60,
  listBody: 1024,
  listFooter: 60,
  rowTitle: 24,
  rowDescription: 72,
  sectionTitle: 24,
  maxRows: 10,
  maxButtons: 3,
  buttonTitle: 20
};

const clip = (s, n) => {
  const t = String(s ?? '').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

async function dispatch(waId, payload, meta_ = {}) {
  const res = await provider.send(payload);

  await MessageLog.create({
    waId,
    direction: 'OUT',
    providerMessageId: res.messageId || '',
    type: payload.type || 'text',
    body: meta_.preview || '',
    payload,
    state: meta_.state || '',
    status: res.ok ? 'sent' : 'failed',
    error: res.ok ? '' : String(res.error || '')
  }).catch((e) => logger.warn({ err: e.message }, 'message log write failed'));

  if (!res.ok) logger.error({ waId, error: res.error }, 'outbound send failed');
  return res;
}

export function sendText(waId, text, opts = {}) {
  return dispatch(
    waId,
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: waId,
      type: 'text',
      text: { preview_url: Boolean(opts.previewUrl), body: clip(text, LIMITS.bodyText) }
    },
    { preview: text, state: opts.state }
  );
}

/**
 * Interactive list — the primary input control for this bot.
 * sections: [{ title, rows: [{ id, title, description }] }]
 * Max 10 rows TOTAL across all sections. Callers must paginate beyond that.
 */
export function sendList(waId, { header, body, footer, button, sections }, opts = {}) {
  let remaining = LIMITS.maxRows;
  const built = [];

  for (const section of sections) {
    if (remaining <= 0) break;
    const rows = section.rows.slice(0, remaining).map((r) => {
      const row = { id: String(r.id).slice(0, 200), title: clip(r.title, LIMITS.rowTitle) };
      if (r.description) row.description = clip(r.description, LIMITS.rowDescription);
      return row;
    });
    if (!rows.length) continue;
    remaining -= rows.length;
    built.push({ title: clip(section.title || 'Options', LIMITS.sectionTitle), rows });
  }

  const interactive = {
    type: 'list',
    body: { text: clip(body, LIMITS.listBody) },
    action: { button: clip(button || 'Choose', LIMITS.listButton), sections: built }
  };
  if (header) interactive.header = { type: 'text', text: clip(header, LIMITS.listHeader) };
  if (footer) interactive.footer = { text: clip(footer, LIMITS.listFooter) };

  return dispatch(
    waId,
    { messaging_product: 'whatsapp', recipient_type: 'individual', to: waId, type: 'interactive', interactive },
    { preview: body, state: opts.state }
  );
}

/** Reply buttons — max 3. Use for yes/no and short confirmations. */
export function sendButtons(waId, { header, body, footer, buttons }, opts = {}) {
  const interactive = {
    type: 'button',
    body: { text: clip(body, LIMITS.listBody) },
    action: {
      buttons: buttons.slice(0, LIMITS.maxButtons).map((b) => ({
        type: 'reply',
        reply: { id: String(b.id).slice(0, 200), title: clip(b.title, LIMITS.buttonTitle) }
      }))
    }
  };
  if (header) interactive.header = { type: 'text', text: clip(header, LIMITS.listHeader) };
  if (footer) interactive.footer = { text: clip(footer, LIMITS.listFooter) };

  return dispatch(
    waId,
    { messaging_product: 'whatsapp', recipient_type: 'individual', to: waId, type: 'interactive', interactive },
    { preview: body, state: opts.state }
  );
}

/** CTA URL button — used for the Razorpay payment link. */
export function sendCtaUrl(waId, { header, body, footer, buttonText, url }, opts = {}) {
  return dispatch(
    waId,
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: waId,
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        header: header ? { type: 'text', text: clip(header, LIMITS.listHeader) } : undefined,
        body: { text: clip(body, LIMITS.listBody) },
        footer: footer ? { text: clip(footer, LIMITS.listFooter) } : undefined,
        action: { name: 'cta_url', parameters: { display_text: clip(buttonText, LIMITS.buttonTitle), url } }
      }
    },
    { preview: body, state: opts.state }
  );
}

export function sendDocument(waId, { link, filename, caption }, opts = {}) {
  return dispatch(
    waId,
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: waId,
      type: 'document',
      document: { link, filename, caption: clip(caption || '', 1024) }
    },
    { preview: caption, state: opts.state }
  );
}

export function markRead(messageId) {
  return provider.send({ messaging_product: 'whatsapp', status: 'read', message_id: messageId });
}

export const sendTemplate = msg91.sendTemplate;
export { clip };
