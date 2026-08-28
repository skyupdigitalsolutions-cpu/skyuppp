import mongoose from 'mongoose';

const vehicleSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, required: true, enum: ['CABS', 'TEMPO_BUS', 'LUXURY'], index: true },
    seats: { type: Number, required: true, min: 1, max: 60 },
    luggage: { type: Number, default: 2 },
    ac: { type: Boolean, default: true },
    tagline: { type: String, default: '' },

    // Outstation pricing
    perKmRate: { type: Number, required: true, min: 0 },
    driverBhata: { type: Number, default: 500, min: 0 },
    minKmPerDay: { type: Number, default: 250 },

    // Local package pricing: keyed 4_40 / 8_80 / 12_120
    localPackages: {
      type: Map,
      of: new mongoose.Schema({ base: Number, extraKmRate: Number, extraHrRate: Number }, { _id: false }),
      default: {}
    },

    // Airport transfer flat rate (optional, falls back to per-km)
    airportFlatFare: { type: Number, default: 0 },

    active: { type: Boolean, default: true, index: true },
    sortOrder: { type: Number, default: 100 }
  },
  { timestamps: true }
);

vehicleSchema.index({ category: 1, active: 1, sortOrder: 1 });

export default mongoose.model('Vehicle', vehicleSchema);
