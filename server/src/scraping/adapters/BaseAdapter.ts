import * as cheerio from 'cheerio';
import {
  AdapterCategory,
  EngineType,
  ExtractionField,
  PageAnalysis,
} from '@scraping-studio/shared';
import { getDomainComplianceRule } from '../../services/complianceService';
import { ComplianceBlockError } from '../../utils/errors';
import { analyzePageContext } from '../analyzers/pageAnalyzer';
import { fetchPageContext } from '../engines/EngineRouter';
import { PageContext } from '../engines/types';
import {
  createExtractorContext,
  extractByCss,
  extractByXPath,
  extractJsonLd,
  extractOpenGraph,
} from '../extractors/domExtractors';
import {
  NormalizedRecordPayload,
  sanitizeAndNormalizeMetadata,
} from '../validators/metadataValidator';
import { AdapterExecutionOptions, WebsiteAdapter } from './types';

export interface AdapterConfigJson {
  name: string;
  domain?: string;
  category: AdapterCategory;
  executionEnabled: boolean;
  defaultEngine: EngineType;
  itemContainerSelector?: string;
  defaultFields: ExtractionField[];
}

export abstract class BaseWebsiteAdapter implements WebsiteAdapter {
  public readonly name: string;
  public readonly domain: string;
  public readonly category: AdapterCategory;
  public readonly executionEnabled: boolean;
  protected readonly config: AdapterConfigJson;

  constructor(config: AdapterConfigJson) {
    this.config = config;
    this.name = config.name;
    this.domain = config.domain ?? '*';
    this.category = config.category;
    this.executionEnabled = config.executionEnabled;
  }

  validateUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      const restricted = getDomainComplianceRule(parsed.hostname);
      if (restricted?.lockedInspectionOnly && this.category !== restricted.adapterCategory) {
        return false;
      }
      if (this.domain !== '*') {
        const host = parsed.hostname.toLowerCase();
        return host === this.domain || host.endsWith(`.${this.domain}`);
      }
      return true;
    } catch {
      return false;
    }
  }

  async analyzePage(
    url: string,
    enginePreference?: EngineType,
    options?: AdapterExecutionOptions,
  ): Promise<PageAnalysis> {
    if (!this.validateUrl(url)) {
      throw new ComplianceBlockError(
        `Adapter ${this.name} cannot analyze restricted or mismatched URL "${url}"`,
      );
    }
    const ctx = await fetchPageContext(
      url,
      enginePreference ?? this.config.defaultEngine,
      { allowedMockOrigin: options?.allowedMockOrigin },
    );
    return analyzePageContext(ctx, this.config.defaultFields);
  }

  async extractMetadata(
    page: PageContext,
    fields: ExtractionField[],
    options?: AdapterExecutionOptions,
  ): Promise<NormalizedRecordPayload[]> {
    const restricted = getDomainComplianceRule(page.hostname);
    if (restricted?.lockedInspectionOnly) {
      throw new ComplianceBlockError(restricted.reason);
    }

    const activeFields = (fields.length > 0 ? fields : this.config.defaultFields).filter(
      (f) => f.enabled,
    );
    const ctx = createExtractorContext(page.html, page.finalUrl);
    const containerSel = options?.itemContainerSelector ?? this.config.itemContainerSelector;

    const records: NormalizedRecordPayload[] = [];
    const containers = containerSel ? ctx.$(containerSel) : null;

    if (containers && containers.length > 1) {
      containers.each((_idx, el) => {
        const card = ctx.$(el);
        const raw: Record<string, unknown> = {};
        for (const field of activeFields) {
          const val = field.selector
            ? extractByCss(ctx, field.selector, {
                attribute: field.attribute,
                multiple: field.multiple,
                rootElement: card,
              })
            : undefined;
          if (val !== undefined) raw[field.key] = val;
        }
        const detailHref = card.find('a[href]').first().attr('href');
        let itemSourceUrl = page.finalUrl;
        if (detailHref) {
          try {
            itemSourceUrl = new URL(detailHref, page.finalUrl).toString();
          } catch {
            itemSourceUrl = page.finalUrl;
          }
        }
        if (Object.keys(raw).length > 0) {
          records.push(sanitizeAndNormalizeMetadata(raw, itemSourceUrl, page.hostname));
        }
      });
      if (records.length > 0) return records;
    }

    // Single-page extraction with JSON-LD + OpenGraph enrichment
    const raw: Record<string, unknown> = {};
    for (const field of activeFields) {
      let val = field.selector
        ? extractByCss(ctx, field.selector, {
            attribute: field.attribute,
            multiple: field.multiple,
          })
        : undefined;
      if (val === undefined && field.xpath) {
        val = extractByXPath(page.html, field.xpath, field.multiple);
      }
      if (val !== undefined) {
        raw[field.key] = val;
      }
    }

    const og = extractOpenGraph(ctx.$);
    const jsonLdList = extractJsonLd(ctx.$);
    const movieLd = jsonLdList.find((item) =>
      /Movie|TVSeries|CreativeWork|VideoObject/i.test(String(item['@type'] ?? '')),
    );

    if (!raw.title) {
      raw.title = (movieLd?.name as string | undefined) || og['og:title'] || page.pageTitle;
    }
    if (!raw.description) {
      raw.description =
        (movieLd?.description as string | undefined) || og['og:description'];
    }
    if (!raw.posterUrl && og['og:image']) {
      raw.posterUrl = og['og:image'];
    }
    if (!raw.genres && Array.isArray(movieLd?.genre)) {
      raw.genres = movieLd.genre;
    }

    if (Object.keys(raw).length > 0) {
      records.push(sanitizeAndNormalizeMetadata(raw, page.finalUrl, page.hostname));
    }
    return records;
  }
}
