import http from 'http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { ApplicationSettingsModel } from '../models/ApplicationSettings';
import { ProjectModel } from '../models/Project';
import { UserModel } from '../models/User';
import { WebsiteModel } from '../models/Website';
import { decryptSecret, encryptSecret, maskSecret } from '../utils/crypto';
import { isPrivateOrReservedIp, safeFetch, validateExternalUrl } from '../utils/ssrf';

const app = createApp();
const TEST_DB_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/web_scraping_studio_test_p2';

beforeAll(async () => {
  await connectDatabase(TEST_DB_URI);
});

afterAll(async () => {
  await disconnectDatabase();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    ProjectModel.deleteMany({}),
    WebsiteModel.deleteMany({}),
    ApplicationSettingsModel.deleteMany({}),
  ]);
});

describe('Phase 2: SSRF, Security, Compliance & Core API', () => {
  it('blocks private IPv4, IPv6, metadata endpoints, and IPv4-mapped IPv6 addresses', async () => {
    expect(isPrivateOrReservedIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('10.20.0.5')).toBe(true);
    expect(isPrivateOrReservedIp('172.16.5.4')).toBe(true);
    expect(isPrivateOrReservedIp('192.168.1.10')).toBe(true);
    expect(isPrivateOrReservedIp('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedIp('::1')).toBe(true);
    expect(isPrivateOrReservedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedIp('8.8.8.8')).toBe(false);

    await expect(validateExternalUrl('http://localhost:5000')).rejects.toThrow();
    await expect(validateExternalUrl('http://127.0.0.1:27017')).rejects.toThrow();
    await expect(validateExternalUrl('http://169.254.169.254/latest/meta-data')).rejects.toThrow();
    await expect(validateExternalUrl('file:///etc/passwd')).rejects.toThrow();
    await expect(validateExternalUrl('https://user:pass@example.com')).rejects.toThrow();
    await expect(validateExternalUrl('https://example.com/video/master.m3u8')).rejects.toThrow();
  });

  it('blocks DNS rebinding or hostnames resolving to private IPs', async () => {
    await expect(
      validateExternalUrl('https://public-looking.example.com/catalogue', {
        dnsResolver: async () => [{ address: '10.0.0.42', family: 4 }],
      }),
    ).rejects.toThrow(/private\/reserved IP/i);
  });

  it('revalidates redirect destinations to prevent redirect SSRF', async () => {
    const redirectServer = http.createServer((_req, res) => {
      res.writeHead(302, { Location: 'http://169.254.169.254/latest/meta-data/' });
      res.end();
    });
    await new Promise<void>((resolve) => redirectServer.listen(0, '127.0.0.1', resolve));
    const port = (redirectServer.address() as { port: number }).port;
    const mockOrigin = `http://127.0.0.1:${port}`;

    try {
      await expect(
        safeFetch(`${mockOrigin}/start`, { allowedMockOrigin: mockOrigin }),
      ).rejects.toThrow(/blocked/i);
    } finally {
      await new Promise<void>((resolve) => redirectServer.close(() => resolve()));
    }
  });

  it('encrypts, decrypts, and masks secrets cleanly', () => {
    const cipher = encryptSecret('AIzaSyExampleSecretValue12345');
    expect(cipher).not.toContain('AIzaSy');
    expect(decryptSecret(cipher)).toBe('AIzaSyExampleSecretValue12345');
    expect(maskSecret('AIzaSyExampleSecretValue12345')).toBe('••••••••••••');
    expect(maskSecret('AIzaSyExampleSecretValue12345')).not.toContain('AIza');
    expect(maskSecret('AIzaSyExampleSecretValue12345')).not.toContain('2345');
  });

  it('registers, authenticates, manages settings without exposing API keys, and locks restricted inspection-only domains', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      email: 'architect@studio.test',
      name: 'Architect',
      password: 'StrongPassword123!',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTruthy();

    const token = regRes.body.token as string;

    // Update settings with sensitive API key and validate masking
    const putSettings = await request(app)
      .put('/api/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        defaultConcurrency: 3,
        maxConcurrency: 5,
        ai: {
          enabled: true,
          provider: 'gemini',
          model: 'gemini-3.8-flash',
          maxTokenBudget: 2500,
          geminiApiKey: 'AIzaTestSecretKey987654',
        },
      });
    expect(putSettings.status).toBe(200);
    expect(putSettings.body.settings.ai.hasGeminiKey).toBe(true);
    expect(putSettings.body.settings.ai.geminiKeyMasked).toBe('••••••••••••');
    expect(JSON.stringify(putSettings.body)).not.toContain('AIza');
    expect(JSON.stringify(putSettings.body)).not.toContain('7654');
    expect(JSON.stringify(putSettings.body)).not.toContain('AIzaTestSecretKey987654');

    // Create restricted inspection-only website record and confirm authorization stays locked
    const restrictedSite = await WebsiteModel.create({
      hostname: 'restricted.example.invalid',
      baseUrl: 'https://restricted.example.invalid',
      adapterCategory: 'inspection_only',
      approvalStatus: 'inspection_only',
      executionEnabled: false,
    });

    const authAttempt = await request(app)
      .post(`/api/websites/${restrictedSite._id}/authorize`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        userAuthorizationConfirmed: true,
        tosChecked: true,
        approvalStatus: 'approved',
      });
    expect(authAttempt.status).toBe(403);
    expect(authAttempt.body.error.code).toBe('COMPLIANCE_BLOCKED');

    // Dashboard overview returns live DB metrics
    const overviewRes = await request(app)
      .get('/api/dashboard/overview')
      .set('Authorization', `Bearer ${token}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.metrics.totalProjects).toBe(0);

    // Legacy DB Website records with removed adapterCategory (e.g. 'netmirror') heal cleanly on authorize
    const legacyInsert = await WebsiteModel.collection.insertOne({
      hostname: 'legacy-site.example.com',
      baseUrl: 'https://legacy-site.example.com',
      adapterCategory: 'netmirror',
      approvalStatus: 'unverified',
      executionEnabled: false,
      robotsTxtStatus: 'allowed',
      robotsCrawlDelayMs: 1500,
      robotsRawSnippet: '',
      tosChecked: false,
      tosNotes: '',
      userAuthorizationConfirmed: false,
      authorizationNote: '',
      rateLimitMs: 1500,
    });
    const healRes = await request(app)
      .post(`/api/websites/${legacyInsert.insertedId.toString()}/authorize`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        userAuthorizationConfirmed: true,
        tosChecked: true,
        authorizationNote: 'Migrating legacy site',
      });
    expect(healRes.status).toBe(200);
    expect(healRes.body.website.adapterCategory).toBe('generic');

    // Optional DISABLE_PUBLIC_REGISTER locks additional signups once an admin exists
    const prevDisableReg = env.DISABLE_PUBLIC_REGISTER;
    env.DISABLE_PUBLIC_REGISTER = true;
    try {
      const blockedReg = await request(app).post('/api/auth/register').send({
        email: 'extra@studio.test',
        name: 'Extra',
        password: 'StrongPassword123!',
      });
      expect(blockedReg.status).toBe(403);
    } finally {
      env.DISABLE_PUBLIC_REGISTER = prevDisableReg;
    }
  });
});
