import {
  AdapterCategory,
  EngineType,
  ExtractionField,
  PageAnalysis,
} from '@scraping-studio/shared';
import inspectionConfig from '../../config/adapters/inspection_only.json';
import { ComplianceBlockError } from '../../utils/errors';
import { PageContext } from '../engines/types';
import { NormalizedRecordPayload } from '../validators/metadataValidator';
import { AdapterExecutionOptions, WebsiteAdapter } from './types';

export class InspectionOnlyAdapter implements WebsiteAdapter {
  public readonly name = inspectionConfig.name;
  public readonly domain = inspectionConfig.domain;
  public readonly category: AdapterCategory = 'inspection_only';
  public readonly executionEnabled = Boolean(inspectionConfig.executionEnabled);

  validateUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  async analyzePage(
    url: string,
    _enginePreference?: EngineType,
    _options?: AdapterExecutionOptions,
  ): Promise<PageAnalysis> {
    let hostname = '';
    try {
      hostname = new URL(url).hostname.toLowerCase();
    } catch {
      hostname = 'unknown';
    }

    if (!this.executionEnabled) {
      return {
        url,
        hostname,
        engineUsed: 'playwright',
        pageTitle: `${hostname} (Inspection / Demo Mode Only)`,
        metaDescription: inspectionConfig.complianceNotice,
        headings: [],
        tables: [],
        images: [],
        links: [],
        cards: [],
        lists: [],
        pagination: { detected: false, type: 'none', selectors: [], sampleUrls: [] },
        jsonLd: [],
        openGraph: {},
        schemaOrg: [],
        dataAttributes: [],
        detectedFields: inspectionConfig.defaultFields as ExtractionField[],
        inspectionWarnings: [inspectionConfig.complianceNotice],
        analyzedAt: new Date().toISOString(),
      };
    }

    throw new ComplianceBlockError(inspectionConfig.complianceNotice);
  }

  async extractMetadata(
    _page: PageContext,
    _fields: ExtractionField[],
    _options?: AdapterExecutionOptions,
  ): Promise<NormalizedRecordPayload[]> {
    throw new ComplianceBlockError(inspectionConfig.complianceNotice, {
      adapter: this.name,
      inspectionOnly: true,
    });
  }
}
