import { Queue } from 'bullmq';
import { getRedisClient, isRedisAvailable } from '../config/redis';
import { logger } from '../config/logger';
import { ExternalServiceError } from '../utils/errors';

export const SCRAPING_QUEUE_NAME = 'scraping-tasks';

export interface ScrapingTaskQueuePayload {
  taskId: string;
  jobId: string;
  projectId: string;
}

let scrapingQueue: Queue<ScrapingTaskQueuePayload> | null = null;

export function getScrapingQueue(): Queue<ScrapingTaskQueuePayload> {
  if (!isRedisAvailable() || !getRedisClient()) {
    throw new ExternalServiceError(
      'Redis is not connected. Start Redis (e.g. "docker compose up -d redis") to process BullMQ background jobs.',
      'REDIS_UNAVAILABLE',
    );
  }

  if (!scrapingQueue) {
    scrapingQueue = new Queue<ScrapingTaskQueuePayload>(SCRAPING_QUEUE_NAME, {
      connection: getRedisClient()!,
      defaultJobOptions: {
        removeOnComplete: { age: 3600, count: 500 },
        removeOnFail: { age: 86400, count: 1000 },
      },
    });
  }
  return scrapingQueue;
}

export async function enqueueScrapingTask(
  payload: ScrapingTaskQueuePayload,
  options: { priority: number; retryAttempts: number; delayMs?: number },
): Promise<void> {
  const queue = getScrapingQueue();
  await queue.add('process-url', payload, {
    jobId: `task-${payload.taskId}`,
    priority: Math.max(1, Math.min(10, 11 - options.priority)),
    attempts: Math.max(1, options.retryAttempts + 1),
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
    delay: options.delayMs ?? 0,
  });
}

export async function removeQueuedTasksForJob(taskIds: string[]): Promise<void> {
  if (!isRedisAvailable() || !scrapingQueue) return;
  for (const taskId of taskIds) {
    try {
      const bullJob = await scrapingQueue.getJob(`task-${taskId}`);
      if (bullJob) {
        const state = await bullJob.getState();
        if (state === 'waiting' || state === 'delayed' || state === 'prioritized') {
          await bullJob.remove();
        }
      }
    } catch (err) {
      logger.warn('Failed removing queued BullMQ task', { taskId, err });
    }
  }
}

export async function closeScrapingQueue(): Promise<void> {
  if (scrapingQueue) {
    await scrapingQueue.close();
    scrapingQueue = null;
  }
}
