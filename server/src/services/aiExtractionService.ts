import * as cheerio from 'cheerio';
import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { z } from 'zod';
import { ExtractionField } from '@scraping-studio/shared';
import { logger, redactSensitive } from '../config/logger';
import { PageContext } from '../scraping/engines/types';
import {
  NormalizedRecordPayload,
  sanitizeAndNormalizeMetadata,
} from '../scraping/validators/metadataValidator';
import { ExternalServiceError } from '../utils/errors';
import { getDecryptedAiCredentials } from './settingsService';

const AiExtractedSchema = z.object({
  title: z.string().optional(),
  contentType: z.string().optional(),
  originalTitle: z.string().optional(),
  description: z.string().optional(),
  releaseYear: z.number().int().min(1888).max(2100).optional(),
  genres: z.array(z.string()).optional(),
  language: z.string().optional(),
  country: z.string().optional(),
  rating: z.number().min(0).max(10).optional(),
  duration: z.string().optional(),
  director: z.array(z.string()).optional(),
  cast: z.array(z.string()).optional(),
  seasons: z.number().int().min(0).max(500).optional(),
});

export interface AiProviderAdapter {
  extractStructured(
    snippet: string,
    targetFields: string[],
    model: string,
    maxTokens: number,
  ): Promise<{ data: Record<string, unknown>; tokensUsed?: number }>;
}

function buildCompactTextSnippet(html: string, maxChars = 3500): string {
  const $ = cheerio.load(html);
  $('script, style, noscript, svg, nav, footer').remove();
  const mainText = ($('main, article, .content, #content').first().text() || $('body').text())
    .replace(/\s+/g, ' ')
    .trim();
  return mainText.slice(0, maxChars);
}

function parseJsonResponseSafely(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonText = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('AI response is not a JSON object');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    throw new ExternalServiceError(
      `AI returned invalid JSON: ${(err as Error).message}`,
      'AI_INVALID_JSON',
    );
  }
}

function createPrompt(snippet: string, fieldKeys: string[]): string {
  return [
    'Extract only factual catalogue metadata present in the snippet below.',
    'Do NOT invent missing values and NEVER include video stream or playback URLs.',
    `Target fields: ${fieldKeys.join(', ')}.`,
    'Respond with a single valid JSON object only.',
    '',
    'SNIPPET:',
    snippet,
  ].join('\n');
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs = 15000): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new ExternalServiceError('AI extraction timed out', 'AI_TIMEOUT')),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isTransientAiError(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? '').toLowerCase();
  const status = (err as { status?: number; statusCode?: number })?.status ??
    (err as { statusCode?: number })?.statusCode;
  return (
    status === 429 ||
    status === 503 ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('rate limit')
  );
}

export async function withTransientAiRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 2,
  baseDelayMs = 800,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries && isTransientAiError(err)) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function formatProviderError(providerLabel: string, err: unknown): ExternalServiceError {
  if (err instanceof ExternalServiceError) return err;
  const rawMsg = redactSensitive((err as Error)?.message || `${providerLabel} request failed`);
  if (isTransientAiError(err)) {
    return new ExternalServiceError(
      `${providerLabel} is temporarily overloaded or rate-limited (503/429). Retries exhausted — try again shortly or switch to another configured provider.`,
      'AI_PROVIDER_UNAVAILABLE',
    );
  }
  return new ExternalServiceError(`${providerLabel} error: ${rawMsg}`, 'AI_PROVIDER_ERROR');
}

export class GeminiAiProvider implements AiProviderAdapter {
  private readonly client: GoogleGenAI;

  constructor(apiKey: string) {
    this.client = new GoogleGenAI({ apiKey });
  }

  async extractStructured(
    snippet: string,
    targetFields: string[],
    model: string,
    maxTokens: number,
  ) {
    try {
      const response = await withTransientAiRetry(() =>
        withTimeout(
          this.client.models.generateContent({
            model,
            contents: createPrompt(snippet, targetFields),
            config: {
              responseMimeType: 'application/json',
              maxOutputTokens: maxTokens,
              temperature: 0.1,
            },
          }),
        ),
      );

      const text = response.text ?? '{}';
      return {
        data: parseJsonResponseSafely(text),
        tokensUsed: response.usageMetadata?.totalTokenCount,
      };
    } catch (err) {
      throw formatProviderError('Gemini API', err);
    }
  }
}

export class OpenAiProvider implements AiProviderAdapter {
  private readonly client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey, timeout: 15000 });
  }

  async extractStructured(
    snippet: string,
    targetFields: string[],
    model: string,
    maxTokens: number,
  ) {
    try {
      const completion = await withTransientAiRetry(() =>
        withTimeout(
          this.client.chat.completions.create({
            model,
            max_tokens: maxTokens,
            temperature: 0.1,
            response_format: { type: 'json_object' },
            messages: [
              {
                role: 'system',
                content: 'You extract structured catalogue metadata as strict JSON.',
              },
              { role: 'user', content: createPrompt(snippet, targetFields) },
            ],
          }),
        ),
      );

      const text = completion.choices[0]?.message?.content ?? '{}';
      return {
        data: parseJsonResponseSafely(text),
        tokensUsed: completion.usage?.total_tokens,
      };
    } catch (err) {
      throw formatProviderError('OpenAI API', err);
    }
  }
}

function domExtractionIsSufficient(
  records: NormalizedRecordPayload[],
  fields: ExtractionField[],
): boolean {
  if (records.length === 0) return false;
  if (records.length > 1) return true; // Multi-card DOM extraction succeeded
  const rec = records[0] as unknown as Record<string, unknown>;
  const importantKeys = fields.filter((f) => f.enabled).map((f) => f.key);
  if (importantKeys.length === 0) return Boolean(rec.title);
  const populated = importantKeys.filter((k) => {
    const val = rec[k];
    return val !== undefined && val !== null && (!Array.isArray(val) || val.length > 0);
  });
  return populated.length >= Math.max(2, Math.ceil(importantKeys.length * 0.5));
}

export async function enrichRecordWithAiIfNeeded(
  pageCtx: PageContext,
  domRecords: NormalizedRecordPayload[],
  fields: ExtractionField[],
  providerOverride?: AiProviderAdapter,
): Promise<{ records: NormalizedRecordPayload[]; aiUsed: boolean; tokensUsed?: number }> {
  if (domExtractionIsSufficient(domRecords, fields)) {
    return { records: domRecords, aiUsed: false };
  }

  const creds = await getDecryptedAiCredentials();
  if (!creds.enabled && !providerOverride) {
    return { records: domRecords, aiUsed: false };
  }

  let provider: AiProviderAdapter | undefined = providerOverride;
  if (!provider) {
    if (creds.provider === 'gemini') {
      if (!creds.geminiApiKey) return { records: domRecords, aiUsed: false };
      provider = new GeminiAiProvider(creds.geminiApiKey);
    } else {
      if (!creds.openAiApiKey) return { records: domRecords, aiUsed: false };
      provider = new OpenAiProvider(creds.openAiApiKey);
    }
  }

  const snippet = buildCompactTextSnippet(pageCtx.html, 3500);
  if (!snippet) {
    return { records: domRecords, aiUsed: false };
  }

  const targetKeys = fields.filter((f) => f.enabled).map((f) => f.key);
  try {
    const aiResult = await provider.extractStructured(
      snippet,
      targetKeys.length > 0
        ? targetKeys
        : ['title', 'contentType', 'releaseYear', 'genres', 'description', 'rating'],
      creds.model,
      creds.maxTokenBudget,
    );

    const validatedAi = AiExtractedSchema.parse(aiResult.data);
    const baseRecord: Record<string, unknown> = domRecords[0]
      ? { ...domRecords[0] }
      : {};
    for (const [k, v] of Object.entries(validatedAi)) {
      if (v !== undefined && (baseRecord[k] === undefined || baseRecord[k] === '')) {
        baseRecord[k] = v;
      }
    }

    const normalized = sanitizeAndNormalizeMetadata(
      baseRecord,
      pageCtx.finalUrl,
      pageCtx.hostname,
    );
    return {
      records: [normalized, ...domRecords.slice(1)],
      aiUsed: true,
      tokensUsed: aiResult.tokensUsed,
    };
  } catch (err) {
    logger.warn('AI fallback extraction failed; preserving DOM extraction output', {
      error: (err as Error).message,
    });
    return { records: domRecords, aiUsed: false };
  }
}

export async function runAiSnippetPreview(
  snippet: string,
  targetFields: string[],
  providerOverride?: AiProviderAdapter,
) {
  const creds = await getDecryptedAiCredentials();
  if (!creds.enabled && !providerOverride) {
    throw new ExternalServiceError(
      'AI extraction is disabled in AI Configuration',
      'AI_DISABLED',
    );
  }

  let provider = providerOverride;
  if (!provider) {
    if (creds.provider === 'gemini') {
      if (!creds.geminiApiKey) {
        throw new ExternalServiceError('Gemini API key is not configured', 'AI_KEY_MISSING');
      }
      provider = new GeminiAiProvider(creds.geminiApiKey);
    } else {
      if (!creds.openAiApiKey) {
        throw new ExternalServiceError('OpenAI API key is not configured', 'AI_KEY_MISSING');
      }
      provider = new OpenAiProvider(creds.openAiApiKey);
    }
  }

  const raw = await provider.extractStructured(
    snippet.slice(0, 3500),
    targetFields,
    creds.model,
    creds.maxTokenBudget,
  );
  const validated = AiExtractedSchema.parse(raw.data);
  return {
    provider: creds.provider,
    model: creds.model,
    tokensUsed: raw.tokensUsed ?? 0,
    extracted: validated,
  };
}
