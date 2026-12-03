import mongoose from 'mongoose';
import { ProjectModel } from '../models/Project';
import { ScrapingJobModel } from '../models/ScrapingJob';
import { ScrapingTaskModel } from '../models/ScrapingTask';
import { enqueueScrapingTask, removeQueuedTasksForJob } from '../queues/scrapingQueue';
import { NotFoundError, ValidationError } from '../utils/errors';
import { buildAndEmitJobProgress } from '../workers/scrapingWorker';
import { assertDomainExecutionAllowed } from './complianceService';
import { getOrCreateSettings } from './settingsService';

export async function createScrapingJob(
  userId: string,
  input: {
    projectId: string;
    name?: string;
    taskIds?: string[];
    concurrency?: number;
    priority?: number;
    retryAttempts?: number;
    requestIntervalMs?: number;
    delayMs?: number;
  },
) {
  const project = await ProjectModel.findById(input.projectId);
  if (!project) {
    throw new NotFoundError('Project not found');
  }

  // Enforce compliance before creating any automated scraping job
  const website = await assertDomainExecutionAllowed(project.targetUrl);
  const settings = await getOrCreateSettings();

  const taskFilter: Record<string, unknown> = {
    projectId: project._id,
    status: 'PENDING',
    jobId: { $exists: false },
  };
  if (input.taskIds && input.taskIds.length > 0) {
    taskFilter._id = { $in: input.taskIds };
  }

  const pendingTasks = await ScrapingTaskModel.find(taskFilter);
  if (pendingTasks.length === 0) {
    throw new ValidationError(
      'No pending URLs found for this project. Add URLs in the URL Manager first.',
    );
  }

  const concurrency = Math.max(
    1,
    Math.min(settings.maxConcurrency || 5, input.concurrency ?? settings.defaultConcurrency ?? 3),
  );
  const retryAttempts = Math.max(
    0,
    Math.min(5, input.retryAttempts ?? settings.defaultRetries ?? 2),
  );
  const requestIntervalMs = Math.max(
    website.robotsCrawlDelayMs || 1000,
    input.requestIntervalMs ?? settings.defaultRequestIntervalMs ?? 1500,
  );
  const priority = Math.max(1, Math.min(10, input.priority ?? 5));

  const job = await ScrapingJobModel.create({
    projectId: project._id,
    websiteId: website._id,
    createdBy: userId,
    name: input.name?.trim() || `${project.name} — Batch ${new Date().toLocaleTimeString()}`,
    status: 'queued',
    priority,
    concurrency,
    retryAttempts,
    requestIntervalMs,
    totalUrls: pendingTasks.length,
  });

  const taskIds = pendingTasks.map((t) => t._id);
  await ScrapingTaskModel.updateMany(
    { _id: { $in: taskIds } },
    { $set: { jobId: job._id, status: 'QUEUED' } },
  );

  try {
    for (const task of pendingTasks) {
      await enqueueScrapingTask(
        {
          taskId: String(task._id),
          jobId: String(job._id),
          projectId: String(project._id),
        },
        {
          priority,
          retryAttempts,
          delayMs: input.delayMs,
        },
      );
    }
  } catch (err) {
    // Rollback task queue status cleanly if Redis/BullMQ enqueue failed
    await ScrapingTaskModel.updateMany(
      { _id: { $in: taskIds } },
      { $unset: { jobId: '' }, $set: { status: 'PENDING' } },
    );
    await ScrapingJobModel.deleteOne({ _id: job._id });
    throw err;
  }

  await buildAndEmitJobProgress(String(job._id));
  return ScrapingJobModel.findById(job._id)
    .populate('projectId', 'name targetUrl adapterName')
    .populate('websiteId', 'hostname approvalStatus')
    .lean();
}

export async function listScrapingJobs(filters?: { projectId?: string; status?: string }) {
  const query: Record<string, unknown> = {};
  if (filters?.projectId && mongoose.isValidObjectId(filters.projectId)) {
    query.projectId = filters.projectId;
  }
  if (filters?.status) {
    query.status = filters.status;
  }

  return ScrapingJobModel.find(query)
    .populate('projectId', 'name targetUrl adapterName')
    .populate('websiteId', 'hostname approvalStatus')
    .sort({ createdAt: -1 })
    .lean();
}

export async function getScrapingJobDetail(jobId: string) {
  if (!mongoose.isValidObjectId(jobId)) {
    throw new NotFoundError('Invalid job identifier');
  }
  const job = await ScrapingJobModel.findById(jobId)
    .populate('projectId', 'name targetUrl adapterName enginePreference')
    .populate('websiteId', 'hostname approvalStatus')
    .lean();
  if (!job) {
    throw new NotFoundError('Scraping job not found');
  }
  const tasks = await ScrapingTaskModel.find({ jobId }).sort({ createdAt: 1 }).lean();
  return { job, tasks };
}

export async function pauseScrapingJob(jobId: string) {
  const job = await ScrapingJobModel.findById(jobId);
  if (!job) throw new NotFoundError('Scraping job not found');
  if (job.status === 'completed' || job.status === 'cancelled') {
    throw new ValidationError(`Cannot pause job in "${job.status}" state`);
  }
  job.status = 'paused';
  job.pausedAt = new Date();
  await job.save();

  const tasks = await ScrapingTaskModel.find({ jobId, status: 'QUEUED' }, { _id: 1 });
  await removeQueuedTasksForJob(tasks.map((t) => String(t._id)));
  await buildAndEmitJobProgress(jobId);
  return job;
}

export async function resumeScrapingJob(jobId: string) {
  const job = await ScrapingJobModel.findById(jobId);
  if (!job) throw new NotFoundError('Scraping job not found');
  if (job.status !== 'paused') {
    throw new ValidationError('Only paused jobs can be resumed');
  }

  const project = await ProjectModel.findById(job.projectId);
  if (!project) throw new NotFoundError('Associated project not found');
  await assertDomainExecutionAllowed(project.targetUrl);

  job.status = 'running';
  job.pausedAt = undefined;
  await job.save();

  const remaining = await ScrapingTaskModel.find({
    jobId,
    status: { $in: ['QUEUED', 'PENDING'] },
  });
  for (const task of remaining) {
    task.status = 'QUEUED';
    await task.save();
    await enqueueScrapingTask(
      {
        taskId: String(task._id),
        jobId: String(job._id),
        projectId: String(job.projectId),
      },
      {
        priority: job.priority,
        retryAttempts: job.retryAttempts,
      },
    );
  }

  await buildAndEmitJobProgress(jobId);
  return job;
}

export async function stopScrapingJob(jobId: string) {
  const job = await ScrapingJobModel.findById(jobId);
  if (!job) throw new NotFoundError('Scraping job not found');
  job.status = 'cancelled';
  job.completedAt = new Date();
  job.currentUrl = undefined;
  await job.save();

  const pendingOrQueued = await ScrapingTaskModel.find(
    { jobId, status: { $in: ['QUEUED', 'PENDING'] } },
    { _id: 1 },
  );
  await removeQueuedTasksForJob(pendingOrQueued.map((t) => String(t._id)));

  await ScrapingTaskModel.updateMany(
    { jobId, status: { $in: ['QUEUED', 'PENDING'] } },
    { $set: { status: 'SKIPPED' } },
  );
  await buildAndEmitJobProgress(jobId);
  return job;
}

export async function retryFailedJobTasks(jobId: string) {
  const job = await ScrapingJobModel.findById(jobId);
  if (!job) throw new NotFoundError('Scraping job not found');

  const project = await ProjectModel.findById(job.projectId);
  if (!project) throw new NotFoundError('Project not found');
  await assertDomainExecutionAllowed(project.targetUrl);

  const failedTasks = await ScrapingTaskModel.find({ jobId, status: 'FAILED' });
  if (failedTasks.length === 0) {
    throw new ValidationError('No failed tasks available to retry for this job');
  }

  job.status = 'running';
  job.completedAt = undefined;
  await job.save();

  for (const task of failedTasks) {
    task.status = 'QUEUED';
    task.errorMessage = undefined;
    task.errorCode = undefined;
    await task.save();
    await enqueueScrapingTask(
      {
        taskId: String(task._id),
        jobId: String(job._id),
        projectId: String(job.projectId),
      },
      {
        priority: job.priority,
        retryAttempts: job.retryAttempts,
      },
    );
  }

  await buildAndEmitJobProgress(jobId);
  return { retriedCount: failedTasks.length, job };
}

export async function recoverInterruptedJobs() {
  const activeJobs = await ScrapingJobModel.find({
    status: { $in: ['running', 'queued'] },
  });
  for (const job of activeJobs) {
    const stuckProcessing = await ScrapingTaskModel.find({
      jobId: job._id,
      status: 'PROCESSING',
    });
    for (const task of stuckProcessing) {
      task.status = 'QUEUED';
      await task.save();
      await enqueueScrapingTask(
        {
          taskId: String(task._id),
          jobId: String(job._id),
          projectId: String(job.projectId),
        },
        {
          priority: job.priority,
          retryAttempts: job.retryAttempts,
        },
      );
    }
  }
}
