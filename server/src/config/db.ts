import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

let isConnecting = false;

export async function connectDatabase(uri = env.MONGODB_URI): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) {
    return mongoose;
  }
  if (isConnecting) {
    return mongoose;
  }
  isConnecting = true;
  try {
    mongoose.set('strictQuery', true);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: process.env.NODE_ENV === 'production' ? 15000 : 5000,
    });
    logger.info('Connected to MongoDB', {
      host: mongoose.connection.host,
      dbName: mongoose.connection.name,
    });
    return mongoose;
  } catch (error) {
    logger.error('MongoDB connection failed', { error });
    throw error;
  } finally {
    isConnecting = false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
    logger.info('Disconnected from MongoDB');
  }
}

export function getDatabaseHealth(): { connected: boolean; state: string } {
  const states: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    connected: mongoose.connection.readyState === 1,
    state: states[mongoose.connection.readyState] ?? 'unknown',
  };
}
