import { env } from '../config/env';
import { logger } from '../config/logger';
import { startMockCatalogueServer } from './mockCatalogueServer';

async function run() {
  const instance = await startMockCatalogueServer(env.MOCK_SITE_PORT);
  logger.info(`Mock Movie Catalogue server running at ${instance.origin}/catalogue`);
  logger.info('Make sure ALLOW_TEST_MOCK_SITE=true is set in .env when testing against this mock origin.');
}

run().catch((err) => {
  logger.error('Failed starting mock catalogue server', { err });
  process.exit(1);
});
