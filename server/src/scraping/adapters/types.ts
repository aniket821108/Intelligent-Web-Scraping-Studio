import { AdapterCategory, EngineType, ExtractionField, PageAnalysis } from '@scraping-studio/shared';
import { PageContext } from '../engines/types';
import { NormalizedRecordPayload } from '../validators/metadataValidator';

export interface AdapterExecutionOptions {
  allowedMockOrigin?: string;
  itemContainerSelector?: string;
}

export interface WebsiteAdapter {
  name: string;
  domain: string;
  category: AdapterCategory;
  executionEnabled: boolean;

  validateUrl(url: string): boolean;

  analyzePage(
    url: string,
    enginePreference?: EngineType,
    options?: AdapterExecutionOptions,
  ): Promise<PageAnalysis>;

  extractMetadata(
    page: PageContext,
    fields: ExtractionField[],
    options?: AdapterExecutionOptions,
  ): Promise<NormalizedRecordPayload[]>;
}
