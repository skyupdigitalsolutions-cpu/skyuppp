import mongoose from 'mongoose';

export const BOOKING_STATUSES = [
  'PENDING', 'CONFIRMED', 'ALLOCATED', 'EN_ROUTE',
  'ONGOING', 'COMPLETED', 'CANCELLED', 'EXPIRED'
];

const fareSchema = new mongoose.Schema(
  {
    baseFare: { type: Number, default: 0 },
    surgeFee: { type: Number, default: 0 },
    subTotal: { type: Number, default: 0 },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    distanceKm: { type: Number, default: 0 },
    driverBhata: { type: Number, default: 0 },
    surgeApplied: { type: Boolean, default: false },
    breakdownNote: { type: String, default: '' }
  },
  { _id: false }
);

const bookingSchema = new mongoose.Schema(
  {
    bookingId: { type: String, required: true, unique: true, index: true },
    source: { type: String, default: 'WHATSAPP', enum: ['WHATSAPP', 'WEB', 'PHONE', 'ADMIN'] },
    waId: { type: String, index: true },

    tripType: { type: String, required: true, enum: ['ONE_WAY', 'ROUND_TRIP', 'LOCAL', 'AIRPORT'] },

    pickup: { type: String, required: true },
    drop: { type: String, default: '' },
    viaStops: { type: [String], default: [] },

    pickupDate: { type: String, required: true }, // YYYY-MM-DD
    pickupTime: { type: String, required: true }, // HH:mm
    pickupAt: { type: Date, required: true, index: true },
    returnDate: { type: String, default: '' },
    returnTime: { type: String, default: '' },
    returnAt: { type: Date },

    localPackage: { type: String, default: '' }, // 4_40 | 8_80 | 12_120
    airportDirection: { type: String, default: '' }, // TO_AIRPORT | FROM_AIRPORT
    airportCode: { type: String, default: '' },
    flightNumber: { type: String, default: '' },

    passengers: { type: Number, default: 1, min: 1, max: 49 },

    vehicle: {
      vehicleId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vehicle' },
      code: String,
      name: String,
      category: String,
      seats: Number
    },

    invoiceType: { type: String, enum: ['RETAIL', 'CORPORATE'], default: 'RETAIL' },
    customer: {
      name: { type: String, required: true },
      phone: { type: String, required: true },
      email: { type: String, default: '' },
      companyName: { type: String, default: '' },
      gstin: { type: String, default: '' },
      specialInstructions: { type: String, default: '' }
    },

    fare: { type: fareSchema, default: () => ({}) },

    paymentMode: { type: String, enum: ['ONLINE', 'CASH'], default: 'ONLINE' },
    paymentStatus: {
      type: String,
      enum: ['UNPAID', 'PENDING', 'PAID', 'FAILED', 'REFUND_PENDING', 'REFUNDED'],
      default: 'UNPAID',
      index: true
    },

    razorpay: {
      paymentLinkId: { type: String, default: '' },
      shortUrl: { type: String, default: '' },
      paymentId: { type: String, default: '' },
      orderId: { type: String, default: '' },
      refundId: { type: String, default: '' },
      amountPaid: { type: Number, default: 0 },
      paidAt: { type: Date }
    },

    invoiceNo: { type: String, default: '' },
    invoiceIssuedAt: { type: Date },

    status: { type: String, enum: BOOKING_STATUSES, default: 'PENDING', index: true },
    statusHistory: [
      { status: String, at: { type: Date, default: Date.now }, by: String, note: String }
    ],

    cancellation: {
      cancelledAt: Date,
      cancelledBy: String,
      reason: String,
      feeAmount: { type: Number, default: 0 },
      refundAmount: { type: Number, default: 0 }
    },

    reminderSentAt: { type: Date },

    driver: {
      name: String,
      phone: String,
      vehicleNumber: String,
      allocatedAt: Date
    }
  },
  { timestamps: true }
);

bookingSchema.index({ 'razorpay.paymentId': 1 }, { unique: true, sparse: true });
bookingSchema.index({ status: 1, pickupAt: 1 });
bookingSchema.index({ createdAt: -1 });

bookingSchema.methods.setStatus = function (status, by = 'system', note = '') {
  if (this.status === status) return this;
  this.status = status;
  this.statusHistory.push({ status, by, note, at: new Date() });
  return this;
};

export default mongoose.model('Booking', bookingSchema);
