import { Router } from 'express';
import { z } from 'zod';
import { ENGINE_TYPES, ExtractionFieldSchema } from '@scraping-studio/shared';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { validateBody } from '../middleware/validate';
import { listAdaptersMeta, resolveAdapter } from '../scraping/adapters/AdapterRegistry';
import { fetchPageContext } from '../scraping/engines/EngineRouter';
import { testSelectorAgainstHtml } from '../scraping/extractors/selectorTester';
import { assertDomainExecutionAllowed, getDomainComplianceRule } from '../services/complianceService';
import { validateExternalUrl } from '../utils/ssrf';

const router = Router();

router.use(requireAuth);

const AnalyzeSchema = z.object({
  url: z.string().url(),
  adapterName: z.string().optional(),
  enginePreference: z.enum(ENGINE_TYPES).optional(),
});

const TestSelectorSchema = z.object({
  url: z.string().url(),
  html: z.string().optional(),
  selector: z.string().max(500).optional(),
  xpath: z.string().max(500).optional(),
  attribute: z.string().max(100).optional(),
  enginePreference: z.enum(ENGINE_TYPES).optional(),
});

const PreviewExtractSchema = z.object({
  url: z.string().url(),
  adapterName: z.string().optional(),
  enginePreference: z.enum(ENGINE_TYPES).optional(),
  fields: z.array(ExtractionFieldSchema).default([]),
});

router.get(
  '/adapters',
  asyncHandler(async (_req, res) => {
    res.json({ adapters: listAdaptersMeta() });
  }),
);

router.post(
  '/analyze',
  validateBody(AnalyzeSchema),
  asyncHandler(async (req, res) => {
    const { url, adapterName, enginePreference } = req.body as z.infer<typeof AnalyzeSchema>;
    const validated = await validateExternalUrl(url);
    const restricted = getDomainComplianceRule(validated.hostname);

    const adapter = resolveAdapter(adapterName, validated.normalizedUrl);
    if (!restricted?.lockedInspectionOnly) {
      await assertDomainExecutionAllowed(validated.normalizedUrl);
    }

    const analysis = await adapter.analyzePage(validated.normalizedUrl, enginePreference);
    res.json({ analysis });
  }),
);

router.post(
  '/test-selector',
  validateBody(TestSelectorSchema),
  asyncHandler(async (req, res) => {
    const { url, html, selector, xpath, attribute, enginePreference } = req.body as z.infer<
      typeof TestSelectorSchema
    >;

    let targetHtml = html;
    let baseUrl = url;
    if (!targetHtml) {
      const validated = await validateExternalUrl(url);
      await assertDomainExecutionAllowed(validated.normalizedUrl);
      const ctx = await fetchPageContext(validated.normalizedUrl, enginePreference ?? 'auto');
      targetHtml = ctx.html;
      baseUrl = ctx.finalUrl;
    }

    const preview = testSelectorAgainstHtml(targetHtml, baseUrl, {
      selector,
      xpath,
      attribute,
    });
    res.json({ preview });
  }),
);

router.post(
  '/preview-extract',
  validateBody(PreviewExtractSchema),
  asyncHandler(async (req, res) => {
    const { url, adapterName, enginePreference, fields } = req.body as z.infer<
      typeof PreviewExtractSchema
    >;
    const validated = await validateExternalUrl(url);
    await assertDomainExecutionAllowed(validated.normalizedUrl);
    const adapter = resolveAdapter(adapterName, validated.normalizedUrl);
    const ctx = await fetchPageContext(validated.normalizedUrl, enginePreference ?? 'auto');
    const records = await adapter.extractMetadata(ctx, fields);
    res.json({
      engineUsed: ctx.engineUsed,
      count: records.length,
      records: records.slice(0, 10),
    });
  }),
);

export default router;
