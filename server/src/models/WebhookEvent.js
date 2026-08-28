import mongoose from 'mongoose';

/**
 * Idempotency ledger. Both WhatsApp and Razorpay redeliver on any non-2xx or
 * timeout; the unique index on eventId is what stops a payment being applied twice.
 */
const webhookEventSchema = new mongoose.Schema(
  {
    provider: { type: String, required: true, enum: ['META', 'MSG91', 'RAZORPAY'] },
    eventId: { type: String, required: true },
    eventType: { type: String, default: '' },
    processedAt: { type: Date, default: Date.now },
    result: { type: String, default: 'ok' },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 30 }
  },
  { versionKey: false }
);

webhookEventSchema.index({ provider: 1, eventId: 1 }, { unique: true });

export default mongoose.model('WebhookEvent', webhookEventSchema);
