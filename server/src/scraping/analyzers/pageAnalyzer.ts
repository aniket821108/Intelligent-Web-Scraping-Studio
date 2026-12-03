import * as cheerio from 'cheerio';
import {
  CardOrListInfo,
  ExtractionField,
  HeadingInfo,
  PageAnalysis,
  PaginationInfo,
  TableInfo,
} from '@scraping-studio/shared';
import { PageContext } from '../engines/types';
import {
  createExtractorContext,
  extractByCss,
  extractImages,
  extractJsonLd,
  extractLinks,
  extractOpenGraph,
  extractSchemaOrgMicrodata,
} from '../extractors/domExtractors';

function detectRepeatingCards($: cheerio.CheerioAPI): CardOrListInfo[] {
  const counts = new Map<string, { count: number; samples: string[]; children: Set<string> }>();

  $('article, div[class], li[class]').each((_idx, el) => {
    const node = $(el);
    const cls = (node.attr('class') ?? '')
      .split(/\s+/)
      .map((c) => c.trim())
      .filter((c) => c && !c.startsWith('col-') && c.length < 40);
    if (cls.length === 0) return;

    const tag = el.tagName?.toLowerCase() ?? 'div';
    const key = `${tag}.${cls.slice(0, 2).join('.')}`;
    const text = node.text().replace(/\s+/g, ' ').trim();
    if (text.length < 10) return;

    const entry = counts.get(key) ?? { count: 0, samples: [], children: new Set<string>() };
    entry.count += 1;
    if (entry.samples.length < 1) {
      entry.samples.push(text.slice(0, 140));
    }
    node.find('h1, h2, h3, h4, img, a, span, p').slice(0, 10).each((_cIdx, child) => {
      const cTag = child.tagName?.toLowerCase();
      const cCls = $(child).attr('class')?.trim().split(/\s+/)[0];
      if (cTag) entry.children.add(cCls ? `${cTag}.${cCls}` : cTag);
    });
    counts.set(key, entry);
  });

  return Array.from(counts.entries())
    .filter(([, val]) => val.count >= 3)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([selector, val]) => ({
      selector,
      itemCount: val.count,
      sampleText: val.samples[0] ?? '',
      childSelectors: Array.from(val.children).slice(0, 8),
    }));
}

function detectLists($: cheerio.CheerioAPI): CardOrListInfo[] {
  const lists: CardOrListInfo[] = [];
  $('ul, ol').each((idx, el) => {
    if (lists.length >= 8) return;
    const node = $(el);
    const items = node.children('li');
    if (items.length < 3) return;
    const cls = node.attr('class')?.trim().split(/\s+/).slice(0, 2).join('.');
    const selector = cls ? `${el.tagName.toLowerCase()}.${cls}` : `${el.tagName.toLowerCase()}:nth-of-type(${idx + 1})`;
    lists.push({
      selector,
      itemCount: items.length,
      sampleText: items.first().text().replace(/\s+/g, ' ').trim().slice(0, 120),
      childSelectors: ['li'],
    });
  });
  return lists;
}

function detectTables($: cheerio.CheerioAPI): TableInfo[] {
  const tables: TableInfo[] = [];
  $('table').each((index, el) => {
    if (tables.length >= 6) return;
    const node = $(el);
    const headers: string[] = [];
    node.find('thead th, tr:first-child th').each((_i, th) => {
      headers.push($(th).text().replace(/\s+/g, ' ').trim());
    });
    const rows: string[][] = [];
    node.find('tbody tr, tr').each((_rIdx, tr) => {
      const cells: string[] = [];
      $(tr)
        .find('td')
        .each((_cIdx, td) => {
          cells.push($(td).text().replace(/\s+/g, ' ').trim());
        });
      if (cells.length > 0) rows.push(cells);
    });
    tables.push({
      index,
      headers,
      rowCount: rows.length,
      sampleRows: rows.slice(0, 4),
    });
  });
  return tables;
}

function detectPagination($: cheerio.CheerioAPI, baseUrl: string): PaginationInfo {
  const selectors: string[] = [];
  const sampleUrls: string[] = [];

  const candidateSelectors = [
    '.pagination a',
    'nav[aria-label*="pagination" i] a',
    'a[rel="next"]',
    'button.load-more, [data-load-more]',
  ];

  for (const sel of candidateSelectors) {
    const matched = $(sel);
    if (matched.length > 0) {
      selectors.push(sel);
      matched.slice(0, 4).each((_i, el) => {
        const href = $(el).attr('href');
        if (href) {
          try {
            sampleUrls.push(new URL(href, baseUrl).toString());
          } catch {
            // ignore
          }
        }
      });
    }
  }

  if (selectors.length === 0) {
    return { detected: false, type: 'none', selectors: [], sampleUrls: [] };
  }

  const hasLoadMore = selectors.some((s) => s.includes('load-more'));
  const hasNext = selectors.some((s) => s.includes('rel="next"'));
  return {
    detected: true,
    type: hasLoadMore ? 'load-more' : hasNext ? 'next-prev' : 'numbered',
    selectors,
    sampleUrls: Array.from(new Set(sampleUrls)),
  };
}

function collectDataAttributes($: cheerio.CheerioAPI): string[] {
  const attrs = new Set<string>();
  $('*').each((_idx, el) => {
    if (attrs.size >= 40) return;
    const rawAttrs = (el as unknown as { attribs?: Record<string, string> }).attribs;
    if (!rawAttrs) return;
    for (const name of Object.keys(rawAttrs)) {
      if (name.startsWith('data-')) attrs.add(name);
    }
  });
  return Array.from(attrs).sort();
}

export function analyzePageContext(
  ctx: PageContext,
  candidateFields: ExtractionField[],
): PageAnalysis {
  const $ = cheerio.load(ctx.html);
  const extractorCtx = createExtractorContext(ctx.html, ctx.finalUrl);

  const headings: HeadingInfo[] = [];
  $('h1, h2, h3, h4').each((_idx, el) => {
    if (headings.length >= 30) return;
    const text = $(el).text().replace(/\s+/g, ' ').trim();
    if (text) {
      headings.push({ level: el.tagName.toLowerCase(), text: text.slice(0, 160) });
    }
  });

  const detectedFields: ExtractionField[] = candidateFields.map((field) => {
    const sample = extractByCss(extractorCtx, field.selector, {
      attribute: field.attribute,
      multiple: field.multiple,
    });
    const sampleValue = Array.isArray(sample) ? sample.join(', ') : sample;
    return {
      ...field,
      sampleValue: sampleValue ? sampleValue.slice(0, 180) : undefined,
    };
  });

  const warnings: string[] = [];
  if (ctx.hasAccessChallenge) {
    warnings.push(ctx.challengeReason ?? 'Access control challenge detected');
  }
  if (ctx.statusCode >= 400) {
    warnings.push(`Target returned HTTP ${ctx.statusCode}`);
  }

  return {
    url: ctx.url,
    hostname: ctx.hostname,
    engineUsed: ctx.engineUsed,
    pageTitle: ctx.pageTitle || $('title').first().text().trim(),
    metaDescription:
      $('meta[name="description"]').attr('content')?.trim() ||
      $('meta[property="og:description"]').attr('content')?.trim() ||
      '',
    headings,
    tables: detectTables($),
    images: extractImages($, ctx.finalUrl),
    links: extractLinks($, ctx.finalUrl),
    cards: detectRepeatingCards($),
    lists: detectLists($),
    pagination: detectPagination($, ctx.finalUrl),
    jsonLd: extractJsonLd($),
    openGraph: extractOpenGraph($),
    schemaOrg: extractSchemaOrgMicrodata($),
    dataAttributes: collectDataAttributes($),
    detectedFields,
    inspectionWarnings: warnings,
    analyzedAt: new Date().toISOString(),
  };
}
