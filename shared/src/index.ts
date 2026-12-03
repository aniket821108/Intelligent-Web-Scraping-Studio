import { z } from 'zod';

export const URL_TASK_STATUSES = [
  'PENDING',
  'QUEUED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'SKIPPED',
  'BLOCKED',
] as const;

export type UrlTaskStatus = (typeof URL_TASK_STATUSES)[number];

export const JOB_STATUSES = [
  'queued',
  'running',
  'paused',
  'completed',
  'failed',
  'cancelled',
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export const ADAPTER_CATEGORIES = [
  'generic',
  'movie_catalogue',
  'custom',
  'inspection_only',
] as const;

export type AdapterCategory = (typeof ADAPTER_CATEGORIES)[number];

export const APPROVAL_STATUSES = [
  'unverified',
  'inspection_only',
  'approved',
  'prohibited',
] as const;

export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const ENGINE_TYPES = ['auto', 'cheerio', 'playwright'] as const;
export type EngineType = (typeof ENGINE_TYPES)[number];

export const CONTENT_TYPES = [
  'movie',
  'series',
  'animation',
  'documentary',
  'other',
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const AI_PROVIDERS = ['gemini', 'openai'] as const;
export type AIProvider = (typeof AI_PROVIDERS)[number];

export const ExtractionFieldSchema = z.object({
  key: z.string().min(1).max(64).regex(/^[a-zA-Z][a-zA-Z0-9_]*$/),
  label: z.string().min(1).max(100),
  selector: z.string().max(500).default(''),
  xpath: z.string().max(500).optional(),
  attribute: z.string().max(100).optional(),
  multiple: z.boolean().default(false),
  valueType: z.enum(['string', 'number', 'string[]', 'url', 'date']).default('string'),
  required: z.boolean().default(false),
  enabled: z.boolean().default(true),
  sampleValue: z.string().optional(),
});

export type ExtractionField = z.infer<typeof ExtractionFieldSchema>;

export interface HeadingInfo {
  level: string;
  text: string;
}

export interface TableInfo {
  index: number;
  headers: string[];
  rowCount: number;
  sampleRows: string[][];
}

export interface ImageInfo {
  src: string;
  alt: string;
  selectorHint: string;
}

export interface LinkInfo {
  href: string;
  text: string;
  isInternal: boolean;
}

export interface CardOrListInfo {
  selector: string;
  itemCount: number;
  sampleText: string;
  childSelectors: string[];
}

export interface PaginationInfo {
  detected: boolean;
  type: 'numbered' | 'next-prev' | 'load-more' | 'none';
  selectors: string[];
  sampleUrls: string[];
}

export interface PageAnalysis {
  url: string;
  hostname: string;
  engineUsed: 'cheerio' | 'playwright';
  pageTitle: string;
  metaDescription: string;
  headings: HeadingInfo[];
  tables: TableInfo[];
  images: ImageInfo[];
  links: LinkInfo[];
  cards: CardOrListInfo[];
  lists: CardOrListInfo[];
  pagination: PaginationInfo;
  jsonLd: Record<string, unknown>[];
  openGraph: Record<string, string>;
  schemaOrg: Record<string, unknown>[];
  dataAttributes: string[];
  detectedFields: ExtractionField[];
  inspectionWarnings: string[];
  analyzedAt: string;
}

export const MovieCatalogueMetadataSchema = z.object({
  title: z.string().min(1).optional(),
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
  posterUrl: z.string().url().optional().or(z.literal('')),
  thumbnailUrl: z.string().url().optional().or(z.literal('')),
  seasons: z.number().int().min(0).max(500).optional(),
  sourceUrl: z.string().url(),
  sourceDomain: z.string().min(1),
  extractedAt: z.string().or(z.date()).optional(),
  metadata: z.record(z.unknown()).optional(),
});

export type MovieCatalogueMetadata = z.infer<typeof MovieCatalogueMetadataSchema>;

export interface JobProgressEvent {
  jobId: string;
  projectId: string;
  jobName: string;
  status: JobStatus;
  totalUrls: number;
  completedUrls: number;
  failedUrls: number;
  skippedUrls: number;
  blockedUrls: number;
  pendingUrls: number;
  extractedCount: number;
  currentUrl?: string;
  progressPercent: number;
  durationMs: number;
  startedAt?: string;
  completedAt?: string;
}

export interface TaskUpdateEvent {
  jobId: string;
  taskId: string;
  url: string;
  status: UrlTaskStatus;
  engineUsed?: string;
  durationMs?: number;
  recordsExtracted?: number;
  errorMessage?: string;
  updatedAt: string;
}

export const RESTRICTED_MEDIA_PATTERNS = [
  /\.m3u8(\?|$)/i,
  /\.mpd(\?|$)/i,
  /\.mp4(\?|$)/i,
  /\.mkv(\?|$)/i,
  /\.webm(\?|$)/i,
  /\.ts(\?|$)/i,
  /\/stream\//i,
  /\/playback/i,
  /\/hls\//i,
  /\/dash\//i,
  /^magnet:/i,
];

export function isRestrictedMediaUrl(value: string): boolean {
  const trimmed = value.trim();
  return RESTRICTED_MEDIA_PATTERNS.some((pattern) => pattern.test(trimmed));
}
