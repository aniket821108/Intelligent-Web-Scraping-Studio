export type EngineName = 'cheerio' | 'playwright';

export interface PageContext {
  url: string;
  finalUrl: string;
  hostname: string;
  html: string;
  statusCode: number;
  headers: Record<string, unknown>;
  engineUsed: EngineName;
  pageTitle: string;
  hasAccessChallenge: boolean;
  challengeReason?: string;
}
