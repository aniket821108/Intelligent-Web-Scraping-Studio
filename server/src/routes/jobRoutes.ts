import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import {
  createScrapingJob,
  getScrapingJobDetail,
  listScrapingJobs,
  pauseScrapingJob,
  resumeScrapingJob,
  retryFailedJobTasks,
  stopScrapingJob,
} from '../services/jobService';

const router = Router();

router.use(requireAuth);

const CreateJobSchema = z.object({
  projectId: z.string().min(1),
  name: z.string().max(180).optional(),
  taskIds: z.array(z.string()).optional(),
  concurrency: z.number().int().min(1).max(5).optional(),
  priority: z.number().int().min(1).max(10).optional(),
  retryAttempts: z.number().int().min(0).max(5).optional(),
  requestIntervalMs: z.number().int().min(200).max(60000).optional(),
  delayMs: z.number().int().min(0).max(86_400_000).optional(),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const jobs = await listScrapingJobs({
      projectId: req.query.projectId as string | undefined,
      status: req.query.status as string | undefined,
    });
    res.json({ jobs });
  }),
);

router.post(
  '/',
  validateBody(CreateJobSchema),
  asyncHandler(async (req, res) => {
    const job = await createScrapingJob(req.user!.id, req.body);
    res.status(201).json({ job });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const detail = await getScrapingJobDetail(String(req.params.id));
    res.json(detail);
  }),
);

router.post(
  '/:id/pause',
  asyncHandler(async (req, res) => {
    const job = await pauseScrapingJob(String(req.params.id));
    res.json({ job });
  }),
);

router.post(
  '/:id/resume',
  asyncHandler(async (req, res) => {
    const job = await resumeScrapingJob(String(req.params.id));
    res.json({ job });
  }),
);

router.post(
  '/:id/stop',
  asyncHandler(async (req, res) => {
    const job = await stopScrapingJob(String(req.params.id));
    res.json({ job });
  }),
);

router.post(
  '/:id/retry-failed',
  asyncHandler(async (req, res) => {
    const result = await retryFailedJobTasks(String(req.params.id));
    res.json(result);
  }),
);

export default router;
