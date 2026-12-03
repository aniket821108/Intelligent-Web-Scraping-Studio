import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import { runAiSnippetPreview } from '../services/aiExtractionService';

const router = Router();

router.use(requireAuth);

const AiTestSchema = z.object({
  snippet: z.string().min(10).max(6000),
  fields: z
    .array(z.string().min(1))
    .default(['title', 'contentType', 'releaseYear', 'genres', 'description', 'rating']),
});

router.post(
  '/extract-preview',
  validateBody(AiTestSchema),
  asyncHandler(async (req, res) => {
    const { snippet, fields } = req.body as z.infer<typeof AiTestSchema>;
    const result = await runAiSnippetPreview(snippet, fields);
    res.json(result);
  }),
);

export default router;
