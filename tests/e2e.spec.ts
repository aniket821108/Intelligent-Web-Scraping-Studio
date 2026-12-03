import { expect, test } from '@playwright/test';
import http from 'http';
import { createApp } from '../server/src/app';
import { connectDatabase, disconnectDatabase } from '../server/src/config/db';
import { env } from '../server/src/config/env';
import {
  MockServerInstance,
  startMockCatalogueServer,
} from '../server/src/mock/mockCatalogueServer';
import {
  ProjectModel,
  ScrapingJobModel,
  ScrapingTaskModel,
  UserModel,
  WebsiteModel,
} from '../server/src/models';
import { initSocketServer } from '../server/src/sockets/socketServer';

let apiServer: http.Server | null = null;
let mockSite: MockServerInstance | null = null;
let baseUrl = '';

test.describe('Intelligent Web Scraping Studio E2E', () => {
  test.beforeAll(async () => {
    mockSite = await startMockCatalogueServer(0);
    env.ALLOW_TEST_MOCK_SITE = true;
    env.MOCK_SITE_PORT = mockSite.port;
    env.SERVE_STATIC_CLIENT = true;

    await connectDatabase(
      process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/web_scraping_studio_e2e',
    );
    await Promise.all([
      UserModel.deleteMany({}),
      WebsiteModel.deleteMany({}),
      ProjectModel.deleteMany({}),
      ScrapingJobModel.deleteMany({}),
      ScrapingTaskModel.deleteMany({}),
    ]);

    const app = createApp();
    apiServer = http.createServer(app);
    initSocketServer(apiServer);
    await new Promise<void>((resolve) => apiServer!.listen(0, '127.0.0.1', resolve));
    const apiPort = (apiServer.address() as { port: number }).port;
    baseUrl = `http://127.0.0.1:${apiPort}`;
    env.CLIENT_URL = baseUrl;
  });

  test.afterAll(async () => {
    if (apiServer) {
      await new Promise<void>((resolve) => apiServer!.close(() => resolve()));
    }
    await disconnectDatabase();
    if (mockSite) {
      await mockSite.close();
    }
  });

  test('registers user, inspects & authorizes mock site, analyzes DOM, creates project, and manages URLs', async ({
    page,
  }) => {
    await page.goto(`${baseUrl}/login`);
    await page.getByRole('button', { name: /Need an account\? Register/i }).click();
    await page.fill('#name', 'E2E Architect');
    await page.fill('#email', 'e2e@studio.test');
    await page.fill('#password', 'StrongPass123!');
    await page.getByRole('button', { name: /Create Account/i }).click();

    await expect(page.getByRole('heading', { name: 'Studio Overview' })).toBeVisible();

    // Navigate to New Scraping Project
    await page.getByRole('link', { name: 'New Scraping Project' }).click();
    await page.fill('#projectName', 'E2E Mock Catalogue');
    await page.fill('#targetUrl', `${mockSite!.origin}/catalogue`);
    await page.getByRole('button', { name: /Check Compliance/i }).click();

    await expect(page.getByText('127.0.0.1', { exact: true }).first()).toBeVisible();

    // Confirm ToS & authorization checkboxes
    const checkboxes = page.locator('input[type="checkbox"]');
    await checkboxes.nth(0).check();
    await checkboxes.nth(1).check();
    await page.getByRole('button', { name: /Save Domain Authorization/i }).click();

    await page.getByRole('button', { name: /Proceed to Step 2: Analyze Page/i }).click();
    await expect(page.getByText('Step 2: Website Structure Analysis')).toBeVisible();

    await page.getByRole('button', { name: /Continue to Step 3: Field Mapping/i }).click();
    await page.getByRole('button', { name: /Preview Extracted Values/i }).click();
    await expect(page.getByText(/Live Extraction Preview/i)).toBeVisible();

    await page.getByRole('button', { name: /Save Scraping Project/i }).click();
    await expect(page.getByRole('heading', { name: 'URL Manager' })).toBeVisible();

    // Add single URL in URL Manager
    await page.fill(
      'input[placeholder="https://example.com/movies/page-1"]',
      `${mockSite!.origin}/movie/solaris-drift`,
    );
    await page.getByRole('button', { name: /Add URL/i }).click();
    await expect(page.getByText(`${mockSite!.origin}/movie/solaris-drift`)).toBeVisible();
  });
});
