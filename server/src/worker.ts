import { connectDatabase, disconnectDatabase } from './config/db';
import { logger } from './config/logger';
import { connectRedis, disconnectRedis } from './config/redis';
import { closePlaywrightBrowser } from './scraping/engines/PlaywrightEngine';
import { recoverInterruptedJobs } from './services/jobService';
import { startScrapingWorker, stopScrapingWorker } from './workers/scrapingWorker';

async function startStandaloneWorker() {
  await connectDatabase();
  const redis = await connectRedis();
  if (!redis) {
    logger.error('Cannot start standalone worker without Redis connection.');
    process.exit(1);
  }

  await startScrapingWorker();
  await recoverInterruptedJobs();
  logger.info('Standalone BullMQ scraping worker is running');

  const shutdown = async () => {
    await stopScrapingWorker();
    await closePlaywrightBrowser();
    await disconnectRedis();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startStandaloneWorker().catch((error) => {
  logger.error('Worker bootstrap failed', { error });
  process.exit(1);
});
