import { Router } from 'express';
import { z } from 'zod';
import { AI_PROVIDERS } from '@scraping-studio/shared';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import { getPublicSettings, updateSettings } from '../services/settingsService';
import { updateWorkerConcurrency } from '../workers/scrapingWorker';

const router = Router();

router.use(requireAuth);

const UpdateSettingsSchema = z.object({
  defaultConcurrency: z.number().int().min(1).max(5).optional(),
  maxConcurrency: z.number().int().min(1).max(5).optional(),
  defaultRequestIntervalMs: z.number().int().min(200).max(60000).optional(),
  defaultRetries: z.number().int().min(0).max(5).optional(),
  ai: z
    .object({
      enabled: z.boolean().optional(),
      provider: z.enum(AI_PROVIDERS).optional(),
      model: z.string().min(1).max(100).optional(),
      maxTokenBudget: z.number().int().min(100).max(32000).optional(),
      geminiApiKey: z.string().max(300).optional(),
      openAiApiKey: z.string().max(300).optional(),
      clearGeminiKey: z.boolean().optional(),
      clearOpenAiKey: z.boolean().optional(),
    })
    .optional(),
  security: z
    .object({
      enforceRobotsTxt: z.boolean().optional(),
      requireUserAuthorization: z.boolean().optional(),
      domainAllowlist: z.array(z.string().max(255)).optional(),
    })
    .optional(),
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const settings = await getPublicSettings();
    res.json({ settings });
  }),
);

router.put(
  '/',
  validateBody(UpdateSettingsSchema),
  asyncHandler(async (req, res) => {
    const settings = await updateSettings(req.user!.id, req.body);
    await updateWorkerConcurrency(settings.defaultConcurrency);
    res.json({ settings });
  }),
);

export default router;
