import ExcelJS from 'exceljs';
import fs from 'fs/promises';
import Papa from 'papaparse';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import {
  ApplicationSettingsModel,
  ExportHistoryModel,
  ExtractedRecordModel,
  ProjectModel,
  ScrapingJobModel,
  ScrapingTaskModel,
  UserModel,
  WebsiteModel,
} from '../models';
import { MockServerInstance, startMockCatalogueServer } from '../mock/mockCatalogueServer';
import { resolveAdapter } from '../scraping/adapters/AdapterRegistry';
import { fetchPageContext } from '../scraping/engines/EngineRouter';
import { closePlaywrightBrowser } from '../scraping/engines/PlaywrightEngine';
import { testSelectorAgainstHtml } from '../scraping/extractors/selectorTester';
import { sanitizeAndNormalizeMetadata } from '../scraping/validators/metadataValidator';
import {
  AiProviderAdapter,
  enrichRecordWithAiIfNeeded,
  withTransientAiRetry,
} from '../services/aiExtractionService';
import { checkRobotsTxt, confirmWebsiteAuthorization } from '../services/complianceService';
import { generateExportFile } from '../services/exportService';
import { addUrlsToProject, parseCsvForUrls, previewBulkUrls } from '../services/urlService';
import { processScrapingTask } from '../workers/scrapingWorker';

const app = createApp();
const TEST_DB_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/web_scraping_studio_test_pipeline';

let mockSite: MockServerInstance;
let originalAllowMock: boolean;
let originalMockPort: number;

beforeAll(async () => {
  mockSite = await startMockCatalogueServer(0);
  originalAllowMock = env.ALLOW_TEST_MOCK_SITE;
  originalMockPort = env.MOCK_SITE_PORT;
  env.ALLOW_TEST_MOCK_SITE = true;
  env.MOCK_SITE_PORT = mockSite.port;

  await connectDatabase(TEST_DB_URI);
  await ExtractedRecordModel.collection.dropIndexes().catch(() => undefined);
  await ExtractedRecordModel.syncIndexes();
});

afterAll(async () => {
  env.ALLOW_TEST_MOCK_SITE = originalAllowMock;
  env.MOCK_SITE_PORT = originalMockPort;
  await closePlaywrightBrowser();
  await disconnectDatabase();
  await mockSite.close();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    WebsiteModel.deleteMany({}),
    ProjectModel.deleteMany({}),
    ScrapingJobModel.deleteMany({}),
    ScrapingTaskModel.deleteMany({}),
    ExtractedRecordModel.deleteMany({}),
    ExportHistoryModel.deleteMany({}),
    ApplicationSettingsModel.deleteMany({}),
  ]);
});

describe('Full Scraping Pipeline against Local Mock Movie Catalogue', () => {
  it('checks robots.txt, enforces domain authorization, and blocks disallowed/challenge pages', async () => {
    const allowedRobots = await checkRobotsTxt(`${mockSite.origin}/catalogue`);
    expect(allowedRobots.robotsTxtStatus).toBe('allowed');
    expect(allowedRobots.crawlDelayMs).toBeGreaterThanOrEqual(1000);

    const disallowedRobots = await checkRobotsTxt(`${mockSite.origin}/private-admin/secret`);
    expect(disallowedRobots.robotsTxtStatus).toBe('disallowed');

    // Adapter selection & inspection-only compliance lock
    expect(() =>
      resolveAdapter('GenericWebsiteAdapter', 'https://restricted.example.invalid/catalogue'),
    ).toThrow(/InspectionOnlyAdapter compliance lock/i);
    const inspectionAdapter = resolveAdapter(
      'InspectionOnlyAdapter',
      'https://restricted.example.invalid/catalogue',
    );
    expect(inspectionAdapter.executionEnabled).toBe(false);
    const inspectionReport = await inspectionAdapter.analyzePage(
      'https://restricted.example.invalid/catalogue',
    );
    expect(inspectionReport.pageTitle).toContain('Inspection');

    // Access challenge detection (must never bypass)
    await expect(fetchPageContext(`${mockSite.origin}/challenge-demo`, 'cheerio')).rejects.toThrow(
      /challenge/i,
    );
  });

  it('analyzes DOM, validates CSS/XPath selectors, extracts via Cheerio & Playwright, and strips stream URLs', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'pipeline@studio.test',
      name: 'Pipeline Tester',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const userId = reg.body.user.id as string;

    // Step 1: Inspect & authorize mock catalogue domain
    const inspectRes = await request(app)
      .post('/api/websites/inspect')
      .set('Authorization', `Bearer ${token}`)
      .send({ url: `${mockSite.origin}/catalogue` });
    expect(inspectRes.status).toBe(200);
    expect(inspectRes.body.canAutomate).toBe(false);

    const websiteId = inspectRes.body.website._id as string;
    await confirmWebsiteAuthorization(websiteId, userId, {
      userAuthorizationConfirmed: true,
      tosChecked: true,
      approvalStatus: 'approved',
      adapterCategory: 'movie_catalogue',
    });

    // Step 2: Analyze page via API
    const analyzeRes = await request(app)
      .post('/api/analyzer/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({
        url: `${mockSite.origin}/catalogue`,
        adapterName: 'MovieCatalogueAdapter',
      });
    expect(analyzeRes.status).toBe(200);
    expect(analyzeRes.body.analysis.cards.length).toBeGreaterThan(0);
    expect(analyzeRes.body.analysis.tables.length).toBe(1);
    expect(analyzeRes.body.analysis.pagination.detected).toBe(true);

    // Selector tester (CSS + XPath + invalid selector)
    const detailCtx = await fetchPageContext(`${mockSite.origin}/movie/solaris-drift`, 'cheerio');
    const cssPreview = testSelectorAgainstHtml(detailCtx.html, detailCtx.finalUrl, {
      selector: '.movie-title',
    });
    expect(cssPreview.valid).toBe(true);
    expect(cssPreview.sampleValues[0]).toBe('Solaris Drift');

    const xpathPreview = testSelectorAgainstHtml(detailCtx.html, detailCtx.finalUrl, {
      xpath: '//span[@data-field="releaseYear"]/text()',
    });
    expect(xpathPreview.valid).toBe(true);
    expect(xpathPreview.sampleValues[0]).toBe('2024');

    const badCss = testSelectorAgainstHtml(detailCtx.html, detailCtx.finalUrl, {
      selector: 'div[unclosed',
    });
    expect(badCss.matchCount).toBe(0);

    // Playwright SPA fallback in EngineRouter ('auto' detects #root shell)
    const spaCtx = await fetchPageContext(`${mockSite.origin}/spa-catalogue`, 'auto');
    expect(spaCtx.engineUsed).toBe('playwright');
    const movieAdapter = resolveAdapter('MovieCatalogueAdapter', `${mockSite.origin}/spa-catalogue`);
    const spaRecords = await movieAdapter.extractMetadata(spaCtx, []);
    expect(spaRecords.length).toBe(2);
    expect(spaRecords[0].title).toBe('Solaris Drift');
    expect(spaRecords[1].title).toBe('Echoes of Kyoto');

    // Restricted media/stream stripping validator
    const cleaned = sanitizeAndNormalizeMetadata(
      {
        title: 'Test Movie',
        streamUrl: `${mockSite.origin}/stream/master.m3u8`,
        posterUrl: `${mockSite.origin}/posters/solaris-drift.jpg`,
      },
      `${mockSite.origin}/movie/solaris-drift`,
      '127.0.0.1',
    );
    expect(cleaned.metadata?.streamUrl).toBeUndefined();
    expect(cleaned.posterUrl).toContain('solaris-drift.jpg');
  });

  it('runs bulk URL management, worker task processing, deduplication, AI fallback, and CSV/Excel exports', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'worker@studio.test',
      name: 'Worker Tester',
      password: 'Password123!',
    });
    const token = reg.body.token as string;
    const userId = reg.body.user.id as string;

    // Inspect and authorize mock site
    const inspectRes = await request(app)
      .post('/api/websites/inspect')
      .set('Authorization', `Bearer ${token}`)
      .send({ url: `${mockSite.origin}/catalogue` });
    const websiteId = inspectRes.body.website._id as string;
    await confirmWebsiteAuthorization(websiteId, userId, {
      userAuthorizationConfirmed: true,
      tosChecked: true,
      approvalStatus: 'approved',
      rateLimitMs: 500,
    });

    // Create project via API
    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Mock Movie Pipeline',
        targetUrl: `${mockSite.origin}/catalogue`,
        adapterName: 'MovieCatalogueAdapter',
        enginePreference: 'auto',
      });
    expect(projRes.status).toBe(201);
    const projectId = projRes.body.project._id as string;

    // Bulk URL validation, CSV parsing, and duplicate detection
    const csvRows = parseCsvForUrls(
      `url,category\n${mockSite.origin}/movie/solaris-drift,movie\n${mockSite.origin}/movie/echoes-of-kyoto,series\n${mockSite.origin}/movie/solaris-drift,dup`,
    );
    const preview = await previewBulkUrls(projectId, csvRows);
    expect(preview.summary.valid).toBe(2);
    expect(preview.summary.duplicates).toBe(1);

    const added = await addUrlsToProject(projectId, [
      ...csvRows,
      { url: 'http://169.254.169.254/latest/meta-data', category: 'ssrf' },
    ]);
    expect(added.insertedCount).toBe(2);
    expect(added.invalidCount).toBe(1);

    // Create job record & run worker processor directly against tasks
    const job = await ScrapingJobModel.create({
      projectId,
      websiteId,
      createdBy: userId,
      name: 'Mock Worker Run',
      status: 'queued',
      totalUrls: added.inserted.length,
      requestIntervalMs: 250,
    });

    for (const task of added.inserted) {
      task.jobId = job._id;
      task.status = 'QUEUED';
      await task.save();

      const res = await processScrapingTask({
        taskId: String(task._id),
        jobId: String(job._id),
        projectId,
      });
      expect(res.status).toBe('COMPLETED');
      expect(res.extracted).toBe(1);
    }

    // Re-running same task url checks deduplication (total records remains 2)
    const recordCount = await ExtractedRecordModel.countDocuments({ projectId });
    expect(recordCount).toBe(2);

    // Test AI extraction fallback with mock provider
    const unstructuredCtx = await fetchPageContext(
      `${mockSite.origin}/unstructured-movie`,
      'cheerio',
    );
    const mockAiProvider: AiProviderAdapter = {
      async extractStructured() {
        return {
          data: {
            title: 'Midnight Telemetry',
            contentType: 'movie',
            releaseYear: 2024,
            genres: ['Sci-Fi', 'Thriller'],
            language: 'English',
            rating: 8.2,
          },
          tokensUsed: 140,
        };
      },
    };
    const aiEnriched = await enrichRecordWithAiIfNeeded(
      unstructuredCtx,
      [],
      [],
      mockAiProvider,
    );
    expect(aiEnriched.aiUsed).toBe(true);
    expect(aiEnriched.records[0].title).toBe('Midnight Telemetry');
    expect(aiEnriched.records[0].releaseYear).toBe(2024);

    // Test transient 503 retry helper recovers on second attempt
    let attempts = 0;
    const recovered = await withTransientAiRetry(
      async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('503 Service Unavailable');
        return 'ok';
      },
      2,
      10,
    );
    expect(recovered).toBe('ok');
    expect(attempts).toBe(2);

    // Test CSV and ExcelJS export generation + verification
    const csvExport = await generateExportFile({
      userId,
      format: 'csv',
      scope: 'project',
      filters: { projectId },
    });
    const csvContent = await fs.readFile(csvExport.filePath, 'utf8');
    const parsedCsv = Papa.parse<Record<string, string>>(csvContent, { header: true });
    expect(parsedCsv.data.length).toBe(2);

    const xlsxExport = await generateExportFile({
      userId,
      format: 'xlsx',
      scope: 'project',
      filters: { projectId },
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(xlsxExport.filePath);
    const ws = wb.getWorksheet('Extracted Catalogue');
    expect(ws).toBeDefined();
    expect(ws!.rowCount).toBe(3); // 1 header + 2 records

    // Verify API records & overview metrics
    const recordsRes = await request(app)
      .get('/api/records')
      .set('Authorization', `Bearer ${token}`);
    expect(recordsRes.status).toBe(200);
    expect(recordsRes.body.total).toBe(2);

    const overviewRes = await request(app)
      .get('/api/dashboard/overview')
      .set('Authorization', `Bearer ${token}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.metrics.totalProjects).toBe(1);
    expect(overviewRes.body.metrics.successfullyProcessedUrls).toBe(2);
    expect(overviewRes.body.metrics.totalRecordsExtracted).toBe(2);
  });
});
