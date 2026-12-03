import * as cheerio from 'cheerio';
import { ExternalServiceError } from '../../utils/errors';
import { safeFetch } from '../../utils/ssrf';
import { detectAccessChallenge } from './challengeDetector';
import { PageContext } from './types';

export async function fetchWithCheerioEngine(
  targetUrl: string,
  options?: { allowedMockOrigin?: string; timeoutMs?: number },
): Promise<PageContext> {
  let fetchResult;
  try {
    fetchResult = await safeFetch<string>(targetUrl, {
      allowedMockOrigin: options?.allowedMockOrigin,
      timeoutMs: options?.timeoutMs ?? 15000,
    });
  } catch (err) {
    if ((err as { statusCode?: number }).statusCode) {
      throw err;
    }
    throw new ExternalServiceError(
      `Network error fetching "${targetUrl}": ${(err as Error).message}`,
      'NETWORK_FETCH_ERROR',
    );
  }

  const { response, finalUrl, validated } = fetchResult;
  const html = typeof response.data === 'string' ? response.data : String(response.data ?? '');
  const challenge = detectAccessChallenge(
    html,
    response.status,
    response.headers as Record<string, unknown>,
  );

  const $ = cheerio.load(html);
  const pageTitle = $('title').first().text().trim();

  return {
    url: targetUrl,
    finalUrl,
    hostname: validated.hostname,
    html,
    statusCode: response.status,
    headers: response.headers as Record<string, unknown>,
    engineUsed: 'cheerio',
    pageTitle,
    hasAccessChallenge: challenge.hasAccessChallenge,
    challengeReason: challenge.reason,
  };
}
