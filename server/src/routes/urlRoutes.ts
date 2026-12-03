import { Router } from 'express';
import { z } from 'zod';
import { URL_TASK_STATUSES, UrlTaskStatus } from '@scraping-studio/shared';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import {
  addUrlsToProject,
  listProjectTasks,
  parseCsvForUrls,
  previewBulkUrls,
  removeProjectUrls,
} from '../services/urlService';

const router = Router();

router.use(requireAuth);

const PreviewUrlsSchema = z.object({
  projectId: z.string().min(1),
  entries: z
    .array(
      z.object({
        url: z.string().min(1),
        category: z.string().max(80).optional(),
      }),
    )
    .min(1)
    .max(500),
});

const ParseCsvSchema = z.object({
  projectId: z.string().min(1),
  csvText: z.string().min(1).max(2_000_000),
});

const DeleteUrlsSchema = z.object({
  taskIds: z.array(z.string().min(1)).min(1).max(500),
});

router.get(
  '/:projectId',
  asyncHandler(async (req, res) => {
    const statusParam = req.query.status as string | undefined;
    const status =
      statusParam && URL_TASK_STATUSES.includes(statusParam as UrlTaskStatus)
        ? (statusParam as UrlTaskStatus)
        : undefined;

    const result = await listProjectTasks(String(req.params.projectId), {
      status,
      category: req.query.category as string | undefined,
      jobId: req.query.jobId as string | undefined,
      search: req.query.search as string | undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 50,
    });
    res.json(result);
  }),
);

router.post(
  '/preview',
  validateBody(PreviewUrlsSchema),
  asyncHandler(async (req, res) => {
    const { projectId, entries } = req.body as z.infer<typeof PreviewUrlsSchema>;
    const preview = await previewBulkUrls(projectId, entries);
    res.json(preview);
  }),
);

router.post(
  '/bulk',
  validateBody(PreviewUrlsSchema),
  asyncHandler(async (req, res) => {
    const { projectId, entries } = req.body as z.infer<typeof PreviewUrlsSchema>;
    const result = await addUrlsToProject(projectId, entries);
    res.status(201).json(result);
  }),
);

router.post(
  '/parse-csv',
  validateBody(ParseCsvSchema),
  asyncHandler(async (req, res) => {
    const { projectId, csvText } = req.body as z.infer<typeof ParseCsvSchema>;
    const entries = parseCsvForUrls(csvText);
    const preview = await previewBulkUrls(projectId, entries);
    res.json({ entries, preview });
  }),
);

router.delete(
  '/:projectId',
  validateBody(DeleteUrlsSchema),
  asyncHandler(async (req, res) => {
    const result = await removeProjectUrls(
      String(req.params.projectId),
      (req.body as z.infer<typeof DeleteUrlsSchema>).taskIds,
    );
    res.json(result);
  }),
);

export default router;
