import * as cheerio from 'cheerio';
import { EngineType } from '@scraping-studio/shared';
import { ComplianceBlockError } from '../../utils/errors';
import { fetchWithCheerioEngine } from './CheerioEngine';
import { fetchWithPlaywrightEngine } from './PlaywrightEngine';
import { PageContext } from './types';

function looksLikeClientRenderedShell(html: string): boolean {
  const $ = cheerio.load(html);
  const hasSpaMount =
    $('#root').length > 0 || $('#app').length > 0 || $('#__next').length > 0;
  $('script, style, noscript').remove();
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  return hasSpaMount && bodyText.length < 180;
}

export async function fetchPageContext(
  targetUrl: string,
  preference: EngineType = 'auto',
  options?: { allowedMockOrigin?: string; timeoutMs?: number },
): Promise<PageContext> {
  let ctx: PageContext;

  if (preference === 'playwright') {
    ctx = await fetchWithPlaywrightEngine(targetUrl, options);
  } else if (preference === 'cheerio') {
    ctx = await fetchWithCheerioEngine(targetUrl, options);
  } else {
    ctx = await fetchWithCheerioEngine(targetUrl, options);
    if (!ctx.hasAccessChallenge && looksLikeClientRenderedShell(ctx.html)) {
      ctx = await fetchWithPlaywrightEngine(targetUrl, options);
    }
  }

  if (ctx.hasAccessChallenge) {
    throw new ComplianceBlockError(
      ctx.challengeReason ?? 'Target page presented an access restriction or challenge',
      { url: targetUrl, statusCode: ctx.statusCode },
    );
  }

  return ctx;
}
