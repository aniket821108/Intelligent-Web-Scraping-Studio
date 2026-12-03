import { Job, Worker } from 'bullmq';
import { ExtractionField, JobProgressEvent } from '@scraping-studio/shared';
import { logger } from '../config/logger';
import { createRedisConnection, isRedisAvailable } from '../config/redis';
import { ExtractedRecordModel } from '../models/ExtractedRecord';
import { ProjectModel } from '../models/Project';
import { IScrapingJob, ScrapingJobModel } from '../models/ScrapingJob';
import { ScrapingTaskModel } from '../models/ScrapingTask';
import { resolveAdapter } from '../scraping/adapters/AdapterRegistry';
import { fetchPageContext } from '../scraping/engines/EngineRouter';
import { enrichRecordWithAiIfNeeded } from '../services/aiExtractionService';
import { assertDomainExecutionAllowed } from '../services/complianceService';
import { getOrCreateSettings } from '../services/settingsService';
import { emitJobProgress, emitTaskUpdate } from '../sockets/socketServer';
import { ComplianceBlockError, SecurityBlockError } from '../utils/errors';
import { SCRAPING_QUEUE_NAME, ScrapingTaskQueuePayload } from '../queues/scrapingQueue';

const domainNextAllowedAt = new Map<string, number>();

async function respectDomainRateLimit(hostname: string, intervalMs: number): Promise<void> {
  const now = Date.now();
  const nextAllowed = domainNextAllowedAt.get(hostname) ?? 0;
  const waitMs = Math.max(0, nextAllowed - now);
  domainNextAllowedAt.set(hostname, Math.max(now, nextAllowed) + intervalMs);
  if (waitMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
}

export async function buildAndEmitJobProgress(jobId: string): Promise<JobProgressEvent | null> {
  const job = await ScrapingJobModel.findById(jobId);
  if (!job) return null;

  const [completed, failed, skipped, blocked, total, extractedCount] = await Promise.all([
    ScrapingTaskModel.countDocuments({ jobId, status: 'COMPLETED' }),
    ScrapingTaskModel.countDocuments({ jobId, status: 'FAILED' }),
    ScrapingTaskModel.countDocuments({ jobId, status: 'SKIPPED' }),
    ScrapingTaskModel.countDocuments({ jobId, status: 'BLOCKED' }),
    ScrapingTaskModel.countDocuments({ jobId }),
    ExtractedRecordModel.countDocuments({ jobId }),
  ]);

  const finishedCount = completed + failed + skipped + blocked;
  const pendingUrls = Math.max(0, total - finishedCount);

  job.totalUrls = total;
  job.completedUrls = completed;
  job.failedUrls = failed;
  job.skippedUrls = skipped;
  job.blockedUrls = blocked;
  job.extractedCount = extractedCount;

  if (
    pendingUrls === 0 &&
    total > 0 &&
    job.status !== 'cancelled' &&
    job.status !== 'paused'
  ) {
    job.status = failed > 0 && completed === 0 ? 'failed' : 'completed';
    job.completedAt = job.completedAt ?? new Date();
    job.currentUrl = undefined;
  }

  await job.save();

  const startMs = job.startedAt ? job.startedAt.getTime() : job.createdAt.getTime();
  const endMs = job.completedAt ? job.completedAt.getTime() : Date.now();

  const event: JobProgressEvent = {
    jobId: String(job._id),
    projectId: String(job.projectId),
    jobName: job.name,
    status: job.status,
    totalUrls: total,
    completedUrls: completed,
    failedUrls: failed,
    skippedUrls: skipped,
    blockedUrls: blocked,
    pendingUrls,
    extractedCount,
    currentUrl: job.currentUrl,
    progressPercent: total > 0 ? Math.round((finishedCount / total) * 100) : 0,
    durationMs: Math.max(0, endMs - startMs),
    startedAt: job.startedAt?.toISOString(),
    completedAt: job.completedAt?.toISOString(),
  };

  emitJobProgress(event);
  return event;
}

export async function processScrapingTask(
  payload: ScrapingTaskQueuePayload,
  attemptNumber = 1,
): Promise<{ status: string; extracted: number }> {
  const { taskId, jobId, projectId } = payload;

  const [job, project, task] = await Promise.all([
    ScrapingJobModel.findById(jobId),
    ProjectModel.findById(projectId),
    ScrapingTaskModel.findById(taskId),
  ]);

  if (!job || !project || !task) {
    return { status: 'SKIPPED', extracted: 0 };
  }

  if (job.status === 'cancelled') {
    if (task.status !== 'SKIPPED' && task.status !== 'COMPLETED') {
      task.status = 'SKIPPED';
      await task.save();
    }
    await buildAndEmitJobProgress(jobId);
    return { status: 'SKIPPED', extracted: 0 };
  }

  if (job.status === 'paused') {
    return { status: 'PAUSED', extracted: 0 };
  }

  const startedAt = Date.now();
  task.status = 'PROCESSING';
  task.attempts = attemptNumber;
  task.lastAttemptAt = new Date();
  await task.save();

  job.status = 'running';
  job.startedAt = job.startedAt ?? new Date();
  job.currentUrl = task.url;
  await job.save();

  emitTaskUpdate({
    jobId,
    taskId,
    url: task.url,
    status: 'PROCESSING',
    updatedAt: new Date().toISOString(),
  });
  await buildAndEmitJobProgress(jobId);

  try {
    const website = await assertDomainExecutionAllowed(task.url);
    const intervalMs = Math.max(
      job.requestIntervalMs || 1500,
      website.rateLimitMs || 1500,
      website.robotsCrawlDelayMs || 1000,
    );
    await respectDomainRateLimit(website.hostname, intervalMs);

    // Re-check job state after rate limit wait in case user paused or stopped
    const refreshedJob = await ScrapingJobModel.findById(jobId);
    if (refreshedJob?.status === 'cancelled') {
      task.status = 'SKIPPED';
      await task.save();
      await buildAndEmitJobProgress(jobId);
      return { status: 'SKIPPED', extracted: 0 };
    }
    if (refreshedJob?.status === 'paused') {
      task.status = 'QUEUED';
      await task.save();
      await buildAndEmitJobProgress(jobId);
      return { status: 'PAUSED', extracted: 0 };
    }

    const adapter = resolveAdapter(project.adapterName, task.url);
    const pageCtx = await fetchPageContext(task.url, project.enginePreference);
    let records = await adapter.extractMetadata(
      pageCtx,
      project.extractionFields as ExtractionField[],
    );

    let method: 'dom' | 'dom+ai' = 'dom';
    if (project.aiExtractionEnabled) {
      const enriched = await enrichRecordWithAiIfNeeded(
        pageCtx,
        records,
        project.extractionFields as ExtractionField[],
      );
      records = enriched.records;
      if (enriched.aiUsed) method = 'dom+ai';
    }

    let insertedCount = 0;
    for (const rec of records) {
      try {
        const res = await ExtractedRecordModel.updateOne(
          { projectId: project._id, recordFingerprint: rec.recordFingerprint },
          {
            $setOnInsert: {
              ...rec,
              projectId: project._id,
              jobId: job._id,
              taskId: task._id,
              extractionMethod: method,
              extractedAt: new Date(),
            },
          },
          { upsert: true },
        );
        if (res.upsertedCount > 0 || res.matchedCount > 0) {
          insertedCount += 1;
        }
      } catch (dbErr) {
        logger.warn('Duplicate or write error storing record', {
          message: (dbErr as Error).message,
        });
        throw dbErr;
      }
    }

    task.status = 'COMPLETED';
    task.engineUsed = pageCtx.engineUsed;
    task.durationMs = Date.now() - startedAt;
    task.recordsExtracted = insertedCount;
    task.errorMessage = undefined;
    task.errorCode = undefined;
    await task.save();

    emitTaskUpdate({
      jobId,
      taskId,
      url: task.url,
      status: 'COMPLETED',
      engineUsed: pageCtx.engineUsed,
      durationMs: task.durationMs,
      recordsExtracted: insertedCount,
      updatedAt: new Date().toISOString(),
    });
    await buildAndEmitJobProgress(jobId);

    return { status: 'COMPLETED', extracted: insertedCount };
  } catch (err) {
    const error = err as Error & { code?: string };
    const isBlocked = err instanceof ComplianceBlockError || err instanceof SecurityBlockError;

    task.durationMs = Date.now() - startedAt;
    task.errorMessage = error.message;
    task.errorCode = error.code ?? 'EXTRACTION_ERROR';

    if (isBlocked) {
      task.status = 'BLOCKED';
      await task.save();
      emitTaskUpdate({
        jobId,
        taskId,
        url: task.url,
        status: 'BLOCKED',
        durationMs: task.durationMs,
        errorMessage: error.message,
        updatedAt: new Date().toISOString(),
      });
      await buildAndEmitJobProgress(jobId);
      return { status: 'BLOCKED', extracted: 0 };
    }

    const maxAttempts = (job.retryAttempts ?? 2) + 1;
    if (attemptNumber >= maxAttempts) {
      task.status = 'FAILED';
    } else {
      task.status = 'QUEUED';
    }
    await task.save();

    emitTaskUpdate({
      jobId,
      taskId,
      url: task.url,
      status: task.status,
      durationMs: task.durationMs,
      errorMessage: error.message,
      updatedAt: new Date().toISOString(),
    });
    await buildAndEmitJobProgress(jobId);

    if (attemptNumber < maxAttempts) {
      throw err; // Let BullMQ handle retry with backoff
    }
    return { status: 'FAILED', extracted: 0 };
  }
}

let activeWorker: Worker<ScrapingTaskQueuePayload> | null = null;

export async function startScrapingWorker(): Promise<Worker<ScrapingTaskQueuePayload> | null> {
  if (!isRedisAvailable()) {
    logger.warn('Skipping BullMQ worker startup because Redis is unavailable');
    return null;
  }
  if (activeWorker) return activeWorker;

  const settings = await getOrCreateSettings();
  const concurrency = Math.max(1, Math.min(5, settings.defaultConcurrency || 3));

  const connection = createRedisConnection();
  await connection.connect();

  activeWorker = new Worker<ScrapingTaskQueuePayload>(
    SCRAPING_QUEUE_NAME,
    async (bullJob: Job<ScrapingTaskQueuePayload>) => {
      return processScrapingTask(bullJob.data, bullJob.attemptsMade + 1);
    },
    {
      connection,
      concurrency,
    },
  );

  activeWorker.on('failed', (bullJob, err) => {
    logger.warn('BullMQ task execution attempt failed', {
      bullJobId: bullJob?.id,
      reason: err.message,
    });
  });

  logger.info('BullMQ scraping worker started', { concurrency });
  return activeWorker;
}

export async function updateWorkerConcurrency(concurrency: number): Promise<void> {
  if (activeWorker) {
    activeWorker.concurrency = Math.max(1, Math.min(5, concurrency));
  }
}

export async function stopScrapingWorker(): Promise<void> {
  if (activeWorker) {
    await activeWorker.close();
    activeWorker = null;
  }
}
