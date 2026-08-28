import mongoose from 'mongoose';
import env from '../config/env.js';
import logger from '../utils/logger.js';

mongoose.set('strictQuery', true);

export async function connectDb() {
  mongoose.connection.on('connected', () => logger.info('mongo connected'));
  mongoose.connection.on('error', (e) => logger.error({ err: e }, 'mongo error'));
  mongoose.connection.on('disconnected', () => logger.warn('mongo disconnected'));

  await mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
    retryWrites: true
  });
  return mongoose.connection;
}

export async function disconnectDb() {
  await mongoose.connection.close(false);
}
