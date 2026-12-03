import * as cheerio from 'cheerio';
import { DOMParser } from '@xmldom/xmldom';
import * as xpath from 'xpath';
import { isRestrictedMediaUrl } from '@scraping-studio/shared';

export interface ExtractorContext {
  $: cheerio.CheerioAPI;
  baseUrl: string;
}

export function createExtractorContext(html: string, baseUrl: string): ExtractorContext {
  return {
    $: cheerio.load(html),
    baseUrl,
  };
}

function resolveSafeUrl(raw: string, baseUrl: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const resolved = new URL(trimmed, baseUrl).toString();
    if (isRestrictedMediaUrl(resolved)) return '';
    return resolved;
  } catch {
    return '';
  }
}

export function extractByCss(
  ctx: ExtractorContext,
  selectorExpr: string,
  options?: { attribute?: string; multiple?: boolean; rootElement?: cheerio.Cheerio<any> },
): string | string[] | undefined {
  if (!selectorExpr.trim()) return undefined;
  const { $, baseUrl } = ctx;
  const scope = options?.rootElement;

  const candidates = selectorExpr.split(',').map((s) => s.trim()).filter(Boolean);
  for (const candidate of candidates) {
    let cssSelector = candidate;
    let inlineAttr = options?.attribute;

    const attrMatch = candidate.match(/::attr\(([^)]+)\)$/);
    if (attrMatch) {
      cssSelector = candidate.slice(0, attrMatch.index).trim();
      inlineAttr = attrMatch[1].trim();
    }

    if (!cssSelector) continue;

    let matched: cheerio.Cheerio<any>;
    try {
      matched = scope ? scope.find(cssSelector) : $(cssSelector);
    } catch {
      continue;
    }

    if (matched.length === 0) continue;

    if (options?.multiple) {
      const values: string[] = [];
      matched.each((_idx, el) => {
        const node = $(el);
        const val = inlineAttr ? node.attr(inlineAttr) ?? '' : node.text();
        const cleaned = val.replace(/\s+/g, ' ').trim();
        if (cleaned) {
          const finalVal =
            inlineAttr === 'src' || inlineAttr === 'href'
              ? resolveSafeUrl(cleaned, baseUrl)
              : cleaned;
          if (finalVal && !values.includes(finalVal)) {
            values.push(finalVal);
          }
        }
      });
      if (values.length > 0) return values;
    } else {
      const first = matched.first();
      const rawVal = inlineAttr ? first.attr(inlineAttr) ?? '' : first.text();
      const cleaned = rawVal.replace(/\s+/g, ' ').trim();
      if (cleaned) {
        if (inlineAttr === 'src' || inlineAttr === 'href') {
          const resolved = resolveSafeUrl(cleaned, baseUrl);
          if (resolved) return resolved;
        } else {
          return cleaned;
        }
      }
    }
  }

  return undefined;
}

export function extractByXPath(
  html: string,
  xpathExpr: string,
  multiple = false,
): string | string[] | undefined {
  if (!xpathExpr.trim()) return undefined;
  try {
    const $ = cheerio.load(html);
    const normalizedXml = $.xml();
    const parser = new DOMParser({
      onError: () => undefined,
    });
    const doc = parser.parseFromString(normalizedXml, 'text/xml');
    const nodes = xpath.select(xpathExpr, doc as unknown as Node) as unknown;
    if (!Array.isArray(nodes)) {
      const scalar = String(nodes ?? '').trim();
      return scalar || undefined;
    }
    const values = nodes
      .map((n: any) => (n?.nodeValue ?? n?.textContent ?? '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (values.length === 0) return undefined;
    return multiple ? values : values[0];
  } catch {
    return undefined;
  }
}

export function extractJsonLd($: cheerio.CheerioAPI): Record<string, unknown>[] {
  const items: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_idx, el) => {
    const raw = $(el).html();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object') items.push(item as Record<string, unknown>);
        }
      } else if (parsed && typeof parsed === 'object') {
        items.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  });
  return items;
}

export function extractOpenGraph($: cheerio.CheerioAPI): Record<string, string> {
  const og: Record<string, string> = {};
  $('meta[property^="og:"], meta[name^="og:"]').each((_idx, el) => {
    const prop = $(el).attr('property') || $(el).attr('name');
    const content = $(el).attr('content');
    if (prop && content) {
      og[prop] = content.trim();
    }
  });
  return og;
}

export function extractSchemaOrgMicrodata($: cheerio.CheerioAPI): Record<string, unknown>[] {
  const results: Record<string, unknown>[] = [];
  $('[itemscope][itemtype]').each((_idx, el) => {
    const root = $(el);
    const itemType = root.attr('itemtype') || '';
    const props: Record<string, unknown> = { '@type': itemType };
    root.find('[itemprop]').each((_pIdx, pEl) => {
      const propEl = $(pEl);
      const name = propEl.attr('itemprop');
      if (!name) return;
      const val =
        propEl.attr('content') ||
        propEl.attr('src') ||
        propEl.attr('href') ||
        propEl.text().replace(/\s+/g, ' ').trim();
      if (val) {
        props[name] = val;
      }
    });
    results.push(props);
  });
  return results;
}

export function extractLinks($: cheerio.CheerioAPI, baseUrl: string) {
  const baseHost = new URL(baseUrl).hostname;
  const links: Array<{ href: string; text: string; isInternal: boolean }> = [];
  const seen = new Set<string>();

  $('a[href]').each((_idx, el) => {
    if (links.length >= 60) return;
    const rawHref = $(el).attr('href')?.trim() ?? '';
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
    const resolved = resolveSafeUrl(rawHref, baseUrl);
    if (!resolved || seen.has(resolved)) return;
    seen.add(resolved);
    try {
      const host = new URL(resolved).hostname;
      links.push({
        href: resolved,
        text: $(el).text().replace(/\s+/g, ' ').trim().slice(0, 120),
        isInternal: host === baseHost,
      });
    } catch {
      // ignore invalid URL
    }
  });
  return links;
}

export function extractImages($: cheerio.CheerioAPI, baseUrl: string) {
  const images: Array<{ src: string; alt: string; selectorHint: string }> = [];
  const seen = new Set<string>();

  $('img').each((_idx, el) => {
    if (images.length >= 40) return;
    const node = $(el);
    const rawSrc = node.attr('src') || node.attr('data-src') || '';
    const src = resolveSafeUrl(rawSrc, baseUrl);
    if (!src || seen.has(src)) return;
    seen.add(src);
    const cls = node.attr('class')?.trim().split(/\s+/).slice(0, 2).join('.');
    images.push({
      src,
      alt: (node.attr('alt') ?? '').trim().slice(0, 120),
      selectorHint: cls ? `img.${cls}` : 'img',
    });
  });

  return images;
}
