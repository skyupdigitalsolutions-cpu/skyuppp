import mongoose from 'mongoose';

const messageLogSchema = new mongoose.Schema(
  {
    waId: { type: String, index: true },
    direction: { type: String, enum: ['IN', 'OUT'], required: true },
    providerMessageId: { type: String, index: true, sparse: true },
    type: { type: String, default: 'text' },
    body: { type: String, default: '' },
    payload: { type: mongoose.Schema.Types.Mixed },
    state: { type: String, default: '' },
    status: { type: String, default: '' },
    error: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 60 } // 60-day retention
  },
  { versionKey: false }
);

export default mongoose.model('MessageLog', messageLogSchema);
