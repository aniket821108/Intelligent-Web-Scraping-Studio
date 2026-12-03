import IORedis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let sharedClient: IORedis | null = null;
let redisAvailable = false;

export function createRedisConnection(url = env.REDIS_URL): IORedis {
  const usesTls = url.startsWith('rediss://');
  const client = new IORedis(url, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
    ...(usesTls ? { tls: { rejectUnauthorized: false } } : {}),
    retryStrategy(times) {
      if (env.NODE_ENV === 'test') return null;
      return Math.min(times * 500, 5000);
    },
  });

  client.on('ready', () => {
    redisAvailable = true;
    logger.info('Redis connection ready');
  });

  client.on('error', (err) => {
    redisAvailable = false;
    logger.warn('Redis connection issue', { message: err.message });
  });

  client.on('close', () => {
    redisAvailable = false;
  });

  return client;
}

export async function connectRedis(url = env.REDIS_URL): Promise<IORedis | null> {
  if (sharedClient && sharedClient.status === 'ready') {
    return sharedClient;
  }
  sharedClient = createRedisConnection(url);
  try {
    await sharedClient.connect();
    await sharedClient.ping();
    redisAvailable = true;
    return sharedClient;
  } catch (error) {
    redisAvailable = false;
    logger.warn('Redis unavailable on startup; BullMQ background queues paused until Redis starts', {
      error,
    });
    return null;
  }
}

export function getRedisClient(): IORedis | null {
  return sharedClient;
}

export async function getRedisHealth(): Promise<{ connected: boolean; status: string }> {
  if (!sharedClient) {
    return { connected: false, status: 'not_initialized' };
  }
  if (sharedClient.status !== 'ready') {
    return { connected: false, status: sharedClient.status };
  }
  try {
    await sharedClient.ping();
    redisAvailable = true;
    return { connected: true, status: 'ready' };
  } catch {
    redisAvailable = false;
    return { connected: false, status: 'unreachable' };
  }
}

export function isRedisAvailable(): boolean {
  return redisAvailable && sharedClient?.status === 'ready';
}

export async function disconnectRedis(): Promise<void> {
  if (sharedClient) {
    try {
      await sharedClient.quit();
    } catch {
      sharedClient.disconnect();
    }
    sharedClient = null;
    redisAvailable = false;
  }
}
