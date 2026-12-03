import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { connectRedis, disconnectRedis, isRedisAvailable } from '../config/redis';
import {
  ProjectModel,
  ScrapingJobModel,
  ScrapingTaskModel,
  UserModel,
  WebsiteModel,
} from '../models';
import { closeScrapingQueue } from '../queues/scrapingQueue';
import { createScrapingJob, pauseScrapingJob, stopScrapingJob } from '../services/jobService';

const TEST_DB_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/web_scraping_studio_test_queue';

describe('Queue Processing & Redis Resilience', () => {
  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
  });

  afterAll(async () => {
    await closeScrapingQueue();
    await disconnectRedis();
    await disconnectDatabase();
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      WebsiteModel.deleteMany({}),
      ProjectModel.deleteMany({}),
      ScrapingJobModel.deleteMany({}),
      ScrapingTaskModel.deleteMany({}),
    ]);
  });

  it('handles Redis unavailability cleanly and rolls back task queue state without orphaned jobs', async () => {
    // Attempt connection with unreachable port so Redis is guaranteed offline
    await connectRedis('redis://127.0.0.1:6399').catch(() => null);
    expect(isRedisAvailable()).toBe(false);

    const user = await UserModel.create({
      email: 'queue@test.local',
      name: 'Queue Tester',
      passwordHash: 'hashed',
    });

    const site = await WebsiteModel.create({
      hostname: 'example.com',
      baseUrl: 'https://example.com',
      approvalStatus: 'approved',
      executionEnabled: true,
      userAuthorizationConfirmed: true,
      robotsTxtStatus: 'allowed',
    });

    const project = await ProjectModel.create({
      name: 'Queue Test Project',
      ownerId: user._id,
      websiteId: site._id,
      targetUrl: 'https://example.com/catalogue',
      adapterName: 'MovieCatalogueAdapter',
    });

    const task = await ScrapingTaskModel.create({
      projectId: project._id,
      url: 'https://example.com/movie/1',
      normalizedUrl: 'https://example.com/movie/1',
      status: 'PENDING',
    });

    await expect(
      createScrapingJob(String(user._id), { projectId: String(project._id) }),
    ).rejects.toThrow(/Redis is not connected/i);

    // Ensure task rolled back cleanly to PENDING with no orphaned job
    const refreshed = await ScrapingTaskModel.findById(task._id);
    expect(refreshed?.status).toBe('PENDING');
    expect(refreshed?.jobId).toBeUndefined();
    expect(await ScrapingJobModel.countDocuments()).toBe(0);
  });

  it('supports pause and stop transitions on job state', async () => {
    const user = await UserModel.create({
      email: 'ctrl@test.local',
      name: 'Control Tester',
      passwordHash: 'hashed',
    });
    const site = await WebsiteModel.create({
      hostname: 'example.org',
      baseUrl: 'https://example.org',
      approvalStatus: 'approved',
      executionEnabled: true,
      userAuthorizationConfirmed: true,
      robotsTxtStatus: 'allowed',
    });
    const project = await ProjectModel.create({
      name: 'Control Project',
      ownerId: user._id,
      websiteId: site._id,
      targetUrl: 'https://example.org/catalogue',
    });
    const job = await ScrapingJobModel.create({
      projectId: project._id,
      websiteId: site._id,
      createdBy: user._id,
      name: 'Control Job',
      status: 'running',
      totalUrls: 1,
    });
    await ScrapingTaskModel.create({
      projectId: project._id,
      jobId: job._id,
      url: 'https://example.org/item/1',
      normalizedUrl: 'https://example.org/item/1',
      status: 'QUEUED',
    });

    const paused = await pauseScrapingJob(String(job._id));
    expect(paused.status).toBe('paused');

    const stopped = await stopScrapingJob(String(job._id));
    expect(stopped.status).toBe('cancelled');

    const skippedTask = await ScrapingTaskModel.findOne({ jobId: job._id });
    expect(skippedTask?.status).toBe('SKIPPED');
  });
});
