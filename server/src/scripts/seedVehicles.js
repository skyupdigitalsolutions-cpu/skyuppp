import mongoose from 'mongoose';
import { connectDb } from '../db/connect.js';
import Vehicle from '../models/Vehicle.js';
import logger from '../utils/logger.js';

const VEHICLES = [
  // ---- CABS ----
  { code: 'DZIRE', name: 'Swift Dzire A/C 4 Seater', category: 'CABS', seats: 4, luggage: 2,
    tagline: 'Compact sedan, easy on the budget', perKmRate: 13, driverBhata: 400, sortOrder: 10,
    localPackages: { '4_40': { base: 1300, extraKmRate: 13, extraHrRate: 150 },
                     '8_80': { base: 2300, extraKmRate: 13, extraHrRate: 150 },
                     '12_120': { base: 3300, extraKmRate: 13, extraHrRate: 150 } },
    airportFlatFare: 1200 },

  { code: 'ETIOS', name: 'Toyota Etios A/C 4 Seater', category: 'CABS', seats: 4, luggage: 3,
    tagline: 'Roomier sedan with a big boot', perKmRate: 14, driverBhata: 400, sortOrder: 20,
    localPackages: { '4_40': { base: 1400, extraKmRate: 14, extraHrRate: 160 },
                     '8_80': { base: 2500, extraKmRate: 14, extraHrRate: 160 },
                     '12_120': { base: 3600, extraKmRate: 14, extraHrRate: 160 } },
    airportFlatFare: 1350 },

  { code: 'ERTIGA', name: 'Maruti Ertiga A/C 6 Seater', category: 'CABS', seats: 6, luggage: 3,
    tagline: 'Value MPV for small families', perKmRate: 16, driverBhata: 500, sortOrder: 30,
    localPackages: { '4_40': { base: 1700, extraKmRate: 16, extraHrRate: 180 },
                     '8_80': { base: 3000, extraKmRate: 16, extraHrRate: 180 },
                     '12_120': { base: 4200, extraKmRate: 16, extraHrRate: 180 } },
    airportFlatFare: 1700 },

  { code: 'INNOVA', name: 'Toyota Innova A/C 7 Seater', category: 'CABS', seats: 7, luggage: 4,
    tagline: 'The dependable long-distance workhorse', perKmRate: 18, driverBhata: 500, sortOrder: 40,
    localPackages: { '4_40': { base: 2000, extraKmRate: 18, extraHrRate: 200 },
                     '8_80': { base: 3500, extraKmRate: 18, extraHrRate: 200 },
                     '12_120': { base: 4900, extraKmRate: 18, extraHrRate: 200 } },
    airportFlatFare: 2000 },

  { code: 'CRYSTA', name: 'Innova Crysta A/C 8 Seater', category: 'CABS', seats: 8, luggage: 4,
    tagline: 'Extra comfort for longer runs', perKmRate: 21, driverBhata: 600, sortOrder: 50,
    localPackages: { '4_40': { base: 2400, extraKmRate: 21, extraHrRate: 230 },
                     '8_80': { base: 4200, extraKmRate: 21, extraHrRate: 230 },
                     '12_120': { base: 5800, extraKmRate: 21, extraHrRate: 230 } },
    airportFlatFare: 2400 },

  // ---- TEMPO & BUS ----
  { code: 'TT12', name: 'Tempo Traveller A/C 12 Seater', category: 'TEMPO_BUS', seats: 12, luggage: 8,
    tagline: 'Group travel with pushback seats', perKmRate: 26, driverBhata: 700, sortOrder: 10,
    localPackages: { '4_40': { base: 3200, extraKmRate: 26, extraHrRate: 300 },
                     '8_80': { base: 5600, extraKmRate: 26, extraHrRate: 300 },
                     '12_120': { base: 7800, extraKmRate: 26, extraHrRate: 300 } } },

  { code: 'TT17', name: 'Tempo Traveller A/C 17 Seater', category: 'TEMPO_BUS', seats: 17, luggage: 12,
    tagline: 'Popular for pilgrimages and outings', perKmRate: 30, driverBhata: 800, sortOrder: 20,
    localPackages: { '4_40': { base: 3800, extraKmRate: 30, extraHrRate: 350 },
                     '8_80': { base: 6600, extraKmRate: 30, extraHrRate: 350 },
                     '12_120': { base: 9200, extraKmRate: 30, extraHrRate: 350 } } },

  { code: 'URBANIA', name: 'Force Urbania A/C 17 Seater', category: 'TEMPO_BUS', seats: 17, luggage: 12,
    tagline: 'Newer cabin, quieter ride', perKmRate: 36, driverBhata: 900, sortOrder: 30,
    localPackages: { '4_40': { base: 4600, extraKmRate: 36, extraHrRate: 420 },
                     '8_80': { base: 8000, extraKmRate: 36, extraHrRate: 420 },
                     '12_120': { base: 11000, extraKmRate: 36, extraHrRate: 420 } } },

  { code: 'BB35', name: 'Bharat Benz A/C 35 Seater Coach', category: 'TEMPO_BUS', seats: 35, luggage: 25,
    tagline: 'Corporate offsites and weddings', perKmRate: 52, driverBhata: 1200, sortOrder: 40,
    localPackages: { '8_80': { base: 16000, extraKmRate: 52, extraHrRate: 700 },
                     '12_120': { base: 22000, extraKmRate: 52, extraHrRate: 700 } } },

  { code: 'AL49', name: 'Ashok Leyland A/C 49 Seater Coach', category: 'TEMPO_BUS', seats: 49, luggage: 35,
    tagline: 'Largest coach, big group movements', perKmRate: 62, driverBhata: 1400, sortOrder: 50,
    localPackages: { '8_80': { base: 20000, extraKmRate: 62, extraHrRate: 850 },
                     '12_120': { base: 27000, extraKmRate: 62, extraHrRate: 850 } } },

  // ---- LUXURY ----
  { code: 'HYCROSS', name: 'Toyota Hycross A/C 7 Seater', category: 'LUXURY', seats: 7, luggage: 4,
    tagline: 'Hybrid premium MPV, captain seats', perKmRate: 28, driverBhata: 800, sortOrder: 10,
    localPackages: { '4_40': { base: 3400, extraKmRate: 28, extraHrRate: 320 },
                     '8_80': { base: 5800, extraKmRate: 28, extraHrRate: 320 },
                     '12_120': { base: 8000, extraKmRate: 28, extraHrRate: 320 } },
    airportFlatFare: 3200 },

  { code: 'MAHARAJA', name: 'Urbania Premium Maharaja 13 Seater', category: 'LUXURY', seats: 13, luggage: 10,
    tagline: 'Recliner seats, VIP group transfers', perKmRate: 48, driverBhata: 1100, sortOrder: 20,
    localPackages: { '4_40': { base: 6000, extraKmRate: 48, extraHrRate: 550 },
                     '8_80': { base: 10500, extraKmRate: 48, extraHrRate: 550 },
                     '12_120': { base: 14500, extraKmRate: 48, extraHrRate: 550 } } },

  { code: 'LUX20', name: 'Luxury Mini Coach 20 Seater', category: 'LUXURY', seats: 20, luggage: 15,
    tagline: 'Weddings and corporate roadshows', perKmRate: 55, driverBhata: 1200, sortOrder: 30,
    localPackages: { '8_80': { base: 14000, extraKmRate: 55, extraHrRate: 650 },
                     '12_120': { base: 19000, extraKmRate: 55, extraHrRate: 650 } } }
];

async function run() {
  await connectDb();
  let created = 0, updated = 0;

  for (const v of VEHICLES) {
    const existing = await Vehicle.findOne({ code: v.code });
    if (existing) {
      await Vehicle.updateOne({ code: v.code }, { $set: v });
      updated++;
    } else {
      await Vehicle.create(v);
      created++;
    }
  }

  logger.info({ created, updated, total: VEHICLES.length }, 'vehicle seed complete');
  await mongoose.connection.close();
  process.exit(0);
}

run().catch((err) => {
  logger.fatal({ err: err.stack }, 'seed failed');
  process.exit(1);
});
