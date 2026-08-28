import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const adminUserSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, default: '' },
    role: { type: String, enum: ['ADMIN', 'AGENT'], default: 'AGENT' },
    active: { type: Boolean, default: true },
    lastLoginAt: Date
  },
  { timestamps: true }
);

adminUserSchema.statics.hash = (plain) => bcrypt.hash(plain, 12);
adminUserSchema.methods.verify = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

export default mongoose.model('AdminUser', adminUserSchema);
