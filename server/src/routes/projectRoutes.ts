import { Router } from 'express';
import { z } from 'zod';
import { ENGINE_TYPES, ExtractionFieldSchema } from '@scraping-studio/shared';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import {
  createProject,
  deleteProject,
  getProjectById,
  listProjects,
  updateProject,
} from '../services/projectService';

const router = Router();

router.use(requireAuth);

const CreateProjectSchema = z.object({
  name: z.string().min(2).max(150),
  description: z.string().max(2000).optional(),
  targetUrl: z.string().url(),
  adapterName: z.string().max(100).optional(),
  enginePreference: z.enum(ENGINE_TYPES).optional(),
  extractionFields: z.array(ExtractionFieldSchema).optional(),
  aiExtractionEnabled: z.boolean().optional(),
});

const UpdateProjectSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  description: z.string().max(2000).optional(),
  adapterName: z.string().max(100).optional(),
  enginePreference: z.enum(ENGINE_TYPES).optional(),
  extractionFields: z.array(ExtractionFieldSchema).optional(),
  aiExtractionEnabled: z.boolean().optional(),
  status: z.enum(['draft', 'active', 'archived']).optional(),
});

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const projects = await listProjects();
    res.json({ projects });
  }),
);

router.post(
  '/',
  validateBody(CreateProjectSchema),
  asyncHandler(async (req, res) => {
    const project = await createProject(req.user!.id, req.body);
    res.status(201).json({ project });
  }),
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const project = await getProjectById(String(req.params.id));
    res.json({ project });
  }),
);

router.patch(
  '/:id',
  validateBody(UpdateProjectSchema),
  asyncHandler(async (req, res) => {
    const project = await updateProject(String(req.params.id), req.body);
    res.json({ project });
  }),
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const result = await deleteProject(String(req.params.id));
    res.json(result);
  }),
);

export default router;
