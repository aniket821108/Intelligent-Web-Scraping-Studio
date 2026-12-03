import { chromium, Browser } from 'playwright';
import { isRestrictedMediaUrl } from '@scraping-studio/shared';
import { logger } from '../../config/logger';
import { ExternalServiceError, SecurityBlockError } from '../../utils/errors';
import { validateExternalUrl } from '../../utils/ssrf';
import { detectAccessChallenge } from './challengeDetector';
import { PageContext } from './types';

let sharedBrowser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (sharedBrowser && sharedBrowser.isConnected()) {
    return sharedBrowser;
  }
  try {
    sharedBrowser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    return sharedBrowser;
  } catch (err) {
    throw new ExternalServiceError(
      `Failed to launch Playwright Chromium browser: ${(err as Error).message}`,
      'BROWSER_LAUNCH_ERROR',
    );
  }
}

export async function closePlaywrightBrowser(): Promise<void> {
  if (sharedBrowser) {
    await sharedBrowser.close();
    sharedBrowser = null;
  }
}

export async function fetchWithPlaywrightEngine(
  targetUrl: string,
  options?: { allowedMockOrigin?: string; timeoutMs?: number },
): Promise<PageContext> {
  const initialValidated = await validateExternalUrl(targetUrl, {
    allowedMockOrigin: options?.allowedMockOrigin,
  });

  const browser = await getBrowser();
  const context = await browser.newContext({
    userAgent: 'IntelligentScrapingStudio/1.0 (+compliance-verified)',
    javaScriptEnabled: true,
  });
  const page = await context.newPage();
  const timeoutMs = options?.timeoutMs ?? 25000;

  try {
    await page.route('**/*', async (route) => {
      const reqUrl = route.request().url();
      const resourceType = route.request().resourceType();

      if (resourceType === 'media' || isRestrictedMediaUrl(reqUrl)) {
        return route.abort('blockedbyclient');
      }

      if (reqUrl.startsWith('http://') || reqUrl.startsWith('https://')) {
        try {
          await validateExternalUrl(reqUrl, {
            allowedMockOrigin: options?.allowedMockOrigin,
          });
        } catch (err) {
          logger.warn('Playwright sub-request blocked by SSRF guard', {
            reqUrl,
            reason: (err as Error).message,
          });
          return route.abort('blockedbyclient');
        }
      } else if (!reqUrl.startsWith('data:') && !reqUrl.startsWith('about:') && !reqUrl.startsWith('blob:')) {
        return route.abort('blockedbyclient');
      }

      return route.continue();
    });

    const response = await page.goto(initialValidated.normalizedUrl, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    });

    await page
      .waitForLoadState('networkidle', { timeout: 4000 })
      .catch(() => undefined);

    const finalUrl = page.url();
    const finalValidated = await validateExternalUrl(finalUrl, {
      allowedMockOrigin: options?.allowedMockOrigin,
    });

    const html = await page.content();
    const statusCode = response?.status() ?? 200;
    const headers = (response?.headers() ?? {}) as Record<string, unknown>;
    const challenge = detectAccessChallenge(html, statusCode, headers);
    const pageTitle = await page.title();

    return {
      url: targetUrl,
      finalUrl: finalValidated.normalizedUrl,
      hostname: finalValidated.hostname,
      html,
      statusCode,
      headers,
      engineUsed: 'playwright',
      pageTitle,
      hasAccessChallenge: challenge.hasAccessChallenge,
      challengeReason: challenge.reason,
    };
  } catch (err) {
    if (err instanceof SecurityBlockError || err instanceof ExternalServiceError) {
      throw err;
    }
    throw new ExternalServiceError(
      `Playwright navigation failed for "${targetUrl}": ${(err as Error).message}`,
      'PLAYWRIGHT_ERROR',
    );
  } finally {
    await page.close().catch(() => undefined);
    await context.close().catch(() => undefined);
  }
}
