import mongoose from 'mongoose';
import env from '../config/env.js';

/**
 * One document per WhatsApp user. Holds the FSM cursor plus the draft booking.
 * `lockedAt` guards against two webhook deliveries processing the same user
 * concurrently — WhatsApp retries aggressively and will happily double-deliver.
 */
const conversationSchema = new mongoose.Schema(
  {
    waId: { type: String, required: true, unique: true, index: true }, // 91XXXXXXXXXX
    profileName: { type: String, default: '' },

    state: { type: String, default: 'IDLE', index: true },
    previousState: { type: String, default: '' },
    draft: { type: mongoose.Schema.Types.Mixed, default: {} },

    // pagination cursors for long list menus
    cursor: { type: mongoose.Schema.Types.Mixed, default: {} },

    activeBookingId: { type: String, default: '' },
    handoffToAgent: { type: Boolean, default: false },

    lastInboundAt: { type: Date, default: Date.now },
    lastOutboundAt: { type: Date },
    lastMessageId: { type: String, default: '' },

    lockedAt: { type: Date, default: null },
    errorCount: { type: Number, default: 0 },

    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + env.sessionTtlHours * 3600 * 1000),
      index: { expireAfterSeconds: 0 }
    }
  },
  { timestamps: true }
);

conversationSchema.methods.touch = function () {
  this.expiresAt = new Date(Date.now() + env.sessionTtlHours * 3600 * 1000);
  this.lastInboundAt = new Date();
};

conversationSchema.methods.goto = function (state) {
  this.previousState = this.state;
  this.state = state;
  this.markModified('draft');
};

conversationSchema.methods.reset = function () {
  this.previousState = this.state;
  this.state = 'IDLE';
  this.draft = {};
  this.cursor = {};
  this.handoffToAgent = false;
  this.markModified('draft');
};

export default mongoose.model('Conversation', conversationSchema);
