import dotenv from 'dotenv';
dotenv.config();

const required = (key, fallback) => {
  const v = process.env[key] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing required env var: ${key}`);
  return v;
};

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '8080', 10),
  publicUrl: required('PUBLIC_URL', 'http://localhost:8080'),

  mongoUri: required('MONGODB_URI'),

  waProvider: process.env.WA_PROVIDER || 'meta',

  meta: {
    phoneNumberId: process.env.META_PHONE_NUMBER_ID || '',
    accessToken: process.env.META_ACCESS_TOKEN || '',
    verifyToken: process.env.META_VERIFY_TOKEN || 'abhicabs-verify',
    appSecret: process.env.META_APP_SECRET || '',
    graphVersion: process.env.META_GRAPH_VERSION || 'v21.0'
  },

  msg91: {
    authKey: process.env.MSG91_AUTH_KEY || '',
    integratedNumber: process.env.MSG91_INTEGRATED_NUMBER || ''
  },

  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || ''
  },

  maps: { googleKey: process.env.GOOGLE_MAPS_API_KEY || '' },

  business: {
    name: process.env.BUSINESS_NAME || 'ABHI CABS',
    gstin: process.env.BUSINESS_GSTIN || '29AABCA1234A1Z5',
    address: process.env.BUSINESS_ADDRESS || 'Bangalore, Karnataka 560001',
    supportPhone: process.env.SUPPORT_PHONE || '+919591327778',
    sacCode: '996412',
    cgstRate: 0.025,
    sgstRate: 0.025,
    surgeRate: 0.05,
    surgeWindowMinutes: 30
  },

  jwtSecret: required('JWT_SECRET', 'change-me-in-production'),
  adminOrigin: process.env.ADMIN_ORIGIN || '*',
  sessionTtlHours: parseInt(process.env.SESSION_TTL_HOURS || '6', 10),
  timezone: process.env.TZ || 'Asia/Kolkata'
};

export default env;
