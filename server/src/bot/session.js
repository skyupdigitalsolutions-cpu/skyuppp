import Conversation from '../models/Conversation.js';
import logger from '../utils/logger.js';

const LOCK_TTL_MS = 25000;

/**
 * Acquire a conversation with a short-lived lock. WhatsApp delivers the same
 * message more than once under load, and a user can fire two taps in a row —
 * without this, two handlers advance the same FSM and the draft corrupts.
 */
export async function acquire(waId, profileName = '') {
  const staleBefore = new Date(Date.now() - LOCK_TTL_MS);

  const convo = await Conversation.findOneAndUpdate(
    { waId, $or: [{ lockedAt: null }, { lockedAt: { $lt: staleBefore } }] },
    {
      $set: { lockedAt: new Date(), ...(profileName ? { profileName } : {}) },
      $setOnInsert: { waId, state: 'IDLE', draft: {} }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).catch(async (err) => {
    // Duplicate key = another worker created it between our read and write.
    if (err.code === 11000) return null;
    throw err;
  });

  return convo;
}

export async function release(convo) {
  if (!convo) return;
  try {
    convo.lockedAt = null;
    convo.touch();
    await convo.save();
  } catch (err) {
    logger.error({ err: err.message, waId: convo.waId }, 'failed to release conversation');
    await Conversation.updateOne({ _id: convo._id }, { $set: { lockedAt: null } }).catch(() => {});
  }
}

export async function forceUnlock(waId) {
  await Conversation.updateOne({ waId }, { $set: { lockedAt: null } });
}
