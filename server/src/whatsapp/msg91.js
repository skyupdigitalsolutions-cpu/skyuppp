import axios from 'axios';
import env from '../config/env.js';
import logger from '../utils/logger.js';

const ENDPOINT =
  'https://control.msg91.com/api/v5/whatsapp/whatsapp-outbound-message/bulk/';

/**
 * MSG91 adapter — template-initiated outbound only. It cannot render native
 * interactive list pickers, so the bot's menu flow requires the Meta provider.
 * Kept here for re-engagement blasts outside the 24h window.
 */
export async function sendTemplate({ to, templateName, language = 'en', bodyValues = [] }) {
  const components = {};
  bodyValues.forEach((v, i) => {
    components[`body_${i + 1}`] = { type: 'text', value: String(v) };
  });

  const payload = {
    integrated_number: env.msg91.integratedNumber,
    content_type: 'template',
    payload: {
      messaging_product: 'whatsapp',
      type: 'template',
      template: {
        name: templateName,
        language: { code: language, policy: 'deterministic' },
        to_and_components: [{ to: [to], components }]
      }
    }
  };

  try {
    const { data } = await axios.post(ENDPOINT, payload, {
      headers: { authkey: env.msg91.authKey, accept: 'application/json' },
      timeout: 15000
    });
    if (data?.type === 'error' || data?.status === 'error') {
      return { ok: false, error: data.message || 'MSG91 error' };
    }
    return { ok: true, messageId: data?.request_id || '', raw: data };
  } catch (err) {
    logger.error({ err: err.message, body: err.response?.data }, 'msg91 send failed');
    return { ok: false, error: err.response?.data?.message || err.message };
  }
}

export async function send() {
  return { ok: false, error: 'MSG91 provider does not support interactive sends. Use WA_PROVIDER=meta.' };
}
