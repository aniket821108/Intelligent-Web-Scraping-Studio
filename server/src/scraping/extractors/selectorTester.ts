import * as cheerio from 'cheerio';
import { createExtractorContext, extractByCss, extractByXPath } from './domExtractors';

export interface SelectorPreviewResult {
  valid: boolean;
  matchCount: number;
  sampleValues: string[];
  error?: string;
}

export function testSelectorAgainstHtml(
  html: string,
  baseUrl: string,
  input: { selector?: string; xpath?: string; attribute?: string },
): SelectorPreviewResult {
  if (input.xpath && input.xpath.trim()) {
    try {
      const res = extractByXPath(html, input.xpath, true);
      const values = Array.isArray(res) ? res : res ? [res] : [];
      return {
        valid: true,
        matchCount: values.length,
        sampleValues: values.slice(0, 8),
      };
    } catch (err) {
      return {
        valid: false,
        matchCount: 0,
        sampleValues: [],
        error: (err as Error).message,
      };
    }
  }

  const selector = input.selector?.trim() ?? '';
  if (!selector) {
    return { valid: false, matchCount: 0, sampleValues: [], error: 'Selector cannot be empty' };
  }

  try {
    const $ = cheerio.load(html);
    const cleanCss = selector.replace(/::attr\([^)]+\)$/, '').trim();
    const matched = $(cleanCss);
    const ctx = createExtractorContext(html, baseUrl);
    const extracted = extractByCss(ctx, selector, {
      attribute: input.attribute,
      multiple: true,
    });
    const values = Array.isArray(extracted) ? extracted : extracted ? [extracted] : [];
    return {
      valid: true,
      matchCount: matched.length,
      sampleValues: values.slice(0, 8),
    };
  } catch (err) {
    return {
      valid: false,
      matchCount: 0,
      sampleValues: [],
      error: (err as Error).message,
    };
  }
}
