import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import {
  generateExportFile,
  getExportFileForDownload,
  listExportHistory,
} from '../services/exportService';

const router = Router();

router.use(requireAuth);

const CreateExportSchema = z.object({
  format: z.enum(['csv', 'xlsx']),
  scope: z.enum(['all', 'selected', 'filtered', 'project', 'job', 'contentType']),
  recordIds: z.array(z.string()).optional(),
  filters: z
    .object({
      projectId: z.string().optional(),
      jobId: z.string().optional(),
      contentType: z.string().optional(),
      releaseYear: z.number().int().optional(),
      language: z.string().optional(),
      search: z.string().optional(),
    })
    .optional(),
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const history = await listExportHistory();
    res.json({ history });
  }),
);

router.post(
  '/',
  validateBody(CreateExportSchema),
  asyncHandler(async (req, res) => {
    const body = req.body as z.infer<typeof CreateExportSchema>;
    const exportEntry = await generateExportFile({
      userId: req.user!.id,
      format: body.format,
      scope: body.scope,
      recordIds: body.recordIds,
      filters: body.filters,
    });
    res.status(201).json({ exportEntry });
  }),
);

router.get(
  '/:id/download',
  asyncHandler(async (req, res) => {
    const file = await getExportFileForDownload(String(req.params.id));
    res.download(file.filePath, file.fileName);
  }),
);

export default router;
