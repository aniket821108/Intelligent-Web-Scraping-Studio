import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import {
  deleteExtractedRecords,
  getExtractedRecordById,
  listExtractedRecords,
  updateExtractedRecord,
} from '../services/recordService';

const router = Router();

router.use(requireAuth);

const UpdateRecordSchema = z.object({
  title: z.string().min(1).max(300).optional(),
  contentType: z.string().max(60).optional(),
  originalTitle: z.string().max(300).optional(),
  description: z.string().max(5000).optional(),
  releaseYear: z.number().int().min(1888).max(2100).optional(),
  genres: z.array(z.string()).optional(),
  language: z.string().max(80).optional(),
  country: z.string().max(80).optional(),
  rating: z.number().min(0).max(10).optional(),
  duration: z.string().max(60).optional(),
  director: z.array(z.string()).optional(),
  cast: z.array(z.string()).optional(),
  seasons: z.number().int().min(0).max(500).optional(),
});

const BulkDeleteSchema = z.object({
  recordIds: z.array(z.string().min(1)).min(1).max(500),
});

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const result = await listExtractedRecords({
      projectId: req.query.projectId as string | undefined,
      jobId: req.query.jobId as string | undefined,
      contentType: req.query.contentType as string | undefined,
      releaseYear: req.query.releaseYear ? Number(req.query.releaseYear) : undefined,
      language: req.query.language as string | undefined,
      search: req.query.search as string | undefined,
      sortBy: req.query.sortBy as string | undefined,
      sortOrder: req.query.sortOrder === 'asc' ? 'asc' : 'desc',
      page: req.query.page ? Number(req.query.page) : 1,
      limit: req.query.limit ? Number(req.query.limit) : 25,
    });
    res.json(result);
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const record = await getExtractedRecordById(String(req.params.id));
    res.json({ record });
  }),
);

router.patch(
  '/:id',
  validateBody(UpdateRecordSchema),
  asyncHandler(async (req, res) => {
    const record = await updateExtractedRecord(String(req.params.id), req.body);
    res.json({ record });
  }),
);

router.delete(
  '/',
  validateBody(BulkDeleteSchema),
  asyncHandler(async (req, res) => {
    const result = await deleteExtractedRecords(
      (req.body as z.infer<typeof BulkDeleteSchema>).recordIds,
    );
    res.json(result);
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await deleteExtractedRecords([String(req.params.id)]);
    res.json(result);
  }),
);

export default router;
