import { Router } from 'express';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { getDashboardOverview } from '../services/dashboardService';

const router = Router();

router.use(requireAuth);

router.get(
  '/overview',
  asyncHandler(async (_req, res) => {
    const overview = await getDashboardOverview();
    res.json(overview);
  }),
);

export default router;
