import { Router } from 'express';
import { z } from 'zod';
import { ADAPTER_CATEGORIES, APPROVAL_STATUSES } from '@scraping-studio/shared';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import {
  confirmWebsiteAuthorization,
  inspectAndSyncWebsite,
  listWebsites,
} from '../services/complianceService';

const router = Router();

router.use(requireAuth);

const InspectSchema = z.object({
  url: z.string().url(),
});

const AuthorizeSchema = z.object({
  userAuthorizationConfirmed: z.boolean(),
  tosChecked: z.boolean(),
  tosNotes: z.string().max(2000).optional(),
  authorizationNote: z.string().max(1000).optional(),
  approvalStatus: z.enum(APPROVAL_STATUSES).optional(),
  adapterCategory: z.enum(ADAPTER_CATEGORIES).optional(),
  rateLimitMs: z.number().int().min(500).max(60000).optional(),
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const websites = await listWebsites();
    res.json({ websites });
  }),
);

router.post(
  '/inspect',
  validateBody(InspectSchema),
  asyncHandler(async (req, res) => {
    const inspection = await inspectAndSyncWebsite(req.body.url);
    res.json(inspection);
  }),
);

router.post(
  '/:id/authorize',
  validateBody(AuthorizeSchema),
  asyncHandler(async (req, res) => {
    const website = await confirmWebsiteAuthorization(String(req.params.id), req.user!.id, req.body);
    res.json({ website });
  }),
);

export default router;
