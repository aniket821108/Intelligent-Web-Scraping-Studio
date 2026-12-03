import http from 'http';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/db';
import { env } from './config/env';
import { logger } from './config/logger';
import { connectRedis, disconnectRedis, isRedisAvailable } from './config/redis';
import { MockServerInstance, startMockCatalogueServer } from './mock/mockCatalogueServer';
import { closeScrapingQueue } from './queues/scrapingQueue';
import { closePlaywrightBrowser } from './scraping/engines/PlaywrightEngine';
import { recoverInterruptedJobs } from './services/jobService';
import { initSocketServer } from './sockets/socketServer';
import { startScrapingWorker, stopScrapingWorker } from './workers/scrapingWorker';

async function bootstrap() {
  await connectDatabase();
  await connectRedis();

  let mockServer: MockServerInstance | null = null;
  if (env.NODE_ENV === 'development' && env.ALLOW_TEST_MOCK_SITE) {
    try {
      mockServer = await startMockCatalogueServer(env.MOCK_SITE_PORT);
      logger.info(`Mock Movie Catalogue listening at ${mockServer.origin}/catalogue`);
    } catch (err) {
      logger.debug('Mock Movie Catalogue skipped (port already bound)', {
        port: env.MOCK_SITE_PORT,
        reason: (err as Error).message,
      });
    }
  }

  const app = createApp();
  const server = http.createServer(app);
  initSocketServer(server);

  if (env.EMBEDDED_WORKER && isRedisAvailable()) {
    await startScrapingWorker();
    await recoverInterruptedJobs();
  }

  server.listen(env.PORT, '0.0.0.0', () => {
    logger.info(`Scraping Studio API listening on http://0.0.0.0:${env.PORT}`, {
      env: env.NODE_ENV,
      embeddedWorker: env.EMBEDDED_WORKER && isRedisAvailable(),
    });
  });

  const shutdown = async () => {
    logger.info('Shutting down Scraping Studio API gracefully');
    server.close();
    if (mockServer) {
      await mockServer.close();
    }
    await stopScrapingWorker();
    await closeScrapingQueue();
    await closePlaywrightBrowser();
    await disconnectRedis();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  const errDetail = error instanceof Error ? error.stack || error.message : String(error);
  process.stderr.write(`Fatal startup error: ${errDetail}\n`);
  logger.error('Failed to start server', { error });
  setTimeout(() => process.exit(1), 50);
});
