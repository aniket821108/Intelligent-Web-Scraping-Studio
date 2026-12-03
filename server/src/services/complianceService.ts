import robotsParser from 'robots-parser';
import {
  ADAPTER_CATEGORIES,
  APPROVAL_STATUSES,
  AdapterCategory,
  ApprovalStatus,
} from '@scraping-studio/shared';
import { ApplicationSettingsModel } from '../models/ApplicationSettings';
import { IWebsite, WebsiteModel } from '../models/Website';
import { ComplianceBlockError, NotFoundError } from '../utils/errors';
import { safeFetch, validateExternalUrl } from '../utils/ssrf';

const RESTRICTED_DOMAIN_RULES: Record<
  string,
  {
    adapterCategory: AdapterCategory;
    defaultApprovalStatus: ApprovalStatus;
    lockedInspectionOnly: boolean;
    reason: string;
  }
> = {
  'restricted.example.invalid': {
    adapterCategory: 'inspection_only',
    defaultApprovalStatus: 'inspection_only',
    lockedInspectionOnly: true,
    reason:
      'InspectionOnlyAdapter is kept in inspection/demo mode until domain permissions, robots.txt, and applicable terms of service have been verified.',
  },
};

export function matchesDomainOrSubdomain(hostname: string, rootDomain: string): boolean {
  const host = hostname.toLowerCase();
  const root = rootDomain.toLowerCase();
  return host === root || host.endsWith(`.${root}`);
}

export function getDomainComplianceRule(hostname: string) {
  for (const [domain, rule] of Object.entries(RESTRICTED_DOMAIN_RULES)) {
    if (matchesDomainOrSubdomain(hostname, domain)) {
      return { domain, ...rule };
    }
  }
  return null;
}

function normalizeLegacyWebsiteEnums(
  website: IWebsite,
  restrictedRule: ReturnType<typeof getDomainComplianceRule>,
): void {
  if (!ADAPTER_CATEGORIES.includes(website.adapterCategory)) {
    website.adapterCategory = restrictedRule?.adapterCategory ?? 'generic';
  }
  if (!APPROVAL_STATUSES.includes(website.approvalStatus)) {
    website.approvalStatus = restrictedRule?.defaultApprovalStatus ?? 'unverified';
  }
}

export interface RobotsCheckResult {
  robotsTxtStatus: 'allowed' | 'disallowed' | 'unavailable';
  crawlDelayMs: number;
  rawSnippet: string;
  robotsUrl: string;
}

export async function checkRobotsTxt(targetUrl: string): Promise<RobotsCheckResult> {
  const validated = await validateExternalUrl(targetUrl);
  const robotsUrl = `${validated.url.origin}/robots.txt`;

  try {
    const { response } = await safeFetch<string>(robotsUrl, { timeoutMs: 8000 });
    if (response.status >= 400 || typeof response.data !== 'string') {
      return {
        robotsTxtStatus: 'unavailable',
        crawlDelayMs: 1500,
        rawSnippet: `HTTP ${response.status} fetching robots.txt`,
        robotsUrl,
      };
    }

    const robotsText = response.data;
    const parser = robotsParser(robotsUrl, robotsText);
    const allowedSpecific = parser.isAllowed(validated.normalizedUrl, 'IntelligentScrapingStudio');
    const allowedWildcard = parser.isAllowed(validated.normalizedUrl, '*');
    const isAllowed = allowedSpecific !== false && allowedWildcard !== false;
    const crawlDelaySec =
      parser.getCrawlDelay('IntelligentScrapingStudio') ?? parser.getCrawlDelay('*') ?? 1.5;

    return {
      robotsTxtStatus: isAllowed ? 'allowed' : 'disallowed',
      crawlDelayMs: Math.max(1000, Math.round(crawlDelaySec * 1000)),
      rawSnippet: robotsText.slice(0, 4000),
      robotsUrl,
    };
  } catch {
    return {
      robotsTxtStatus: 'unavailable',
      crawlDelayMs: 1500,
      rawSnippet: 'Unable to retrieve robots.txt',
      robotsUrl,
    };
  }
}

export async function inspectAndSyncWebsite(targetUrl: string): Promise<{
  website: IWebsite;
  robots: RobotsCheckResult;
  restrictedRule: ReturnType<typeof getDomainComplianceRule>;
  canAutomate: boolean;
  blockReasons: string[];
}> {
  const validated = await validateExternalUrl(targetUrl);
  const hostname = validated.hostname;
  const restrictedRule = getDomainComplianceRule(hostname);
  const robots = await checkRobotsTxt(validated.normalizedUrl);

  let website = await WebsiteModel.findOne({ hostname });
  if (!website) {
    website = await WebsiteModel.create({
      hostname,
      baseUrl: validated.url.origin,
      adapterCategory: restrictedRule?.adapterCategory ?? 'generic',
      approvalStatus: restrictedRule?.defaultApprovalStatus ?? 'unverified',
      executionEnabled: false,
      robotsTxtStatus: robots.robotsTxtStatus,
      robotsCrawlDelayMs: robots.crawlDelayMs,
      robotsRawSnippet: robots.rawSnippet,
      rateLimitMs: Math.max(1500, robots.crawlDelayMs),
      lastCheckedAt: new Date(),
    });
  } else {
    normalizeLegacyWebsiteEnums(website, restrictedRule);
    website.robotsTxtStatus = robots.robotsTxtStatus;
    website.robotsCrawlDelayMs = robots.crawlDelayMs;
    website.robotsRawSnippet = robots.rawSnippet;
    website.rateLimitMs = Math.max(website.rateLimitMs || 1500, robots.crawlDelayMs);
    website.lastCheckedAt = new Date();
    if (restrictedRule?.lockedInspectionOnly) {
      website.adapterCategory = restrictedRule.adapterCategory;
      website.approvalStatus = 'inspection_only';
      website.executionEnabled = false;
    }
    await website.save();
  }

  const evaluation = await evaluateExecutionEligibility(website);
  return {
    website,
    robots,
    restrictedRule,
    canAutomate: evaluation.allowed,
    blockReasons: evaluation.reasons,
  };
}

export async function evaluateExecutionEligibility(
  website: IWebsite,
): Promise<{ allowed: boolean; reasons: string[] }> {
  const reasons: string[] = [];
  const restrictedRule = getDomainComplianceRule(website.hostname);

  if (restrictedRule?.lockedInspectionOnly) {
    reasons.push(restrictedRule.reason);
  }

  const settings = await ApplicationSettingsModel.findOne({ key: 'global' });
  const enforceRobots = settings?.security?.enforceRobotsTxt ?? true;
  const requireAuth = settings?.security?.requireUserAuthorization ?? true;
  const allowlist = settings?.security?.domainAllowlist ?? [];

  if (enforceRobots && website.robotsTxtStatus === 'disallowed') {
    reasons.push(`robots.txt disallows automated access for ${website.hostname}`);
  }

  if (website.approvalStatus === 'prohibited') {
    reasons.push(`Domain ${website.hostname} is marked as prohibited`);
  } else if (website.approvalStatus !== 'approved') {
    reasons.push(
      `Domain ${website.hostname} status is "${website.approvalStatus}" (must be approved)`,
    );
  }

  if (!website.executionEnabled) {
    reasons.push(`Automated execution is disabled for ${website.hostname}`);
  }

  if (requireAuth && !website.userAuthorizationConfirmed) {
    reasons.push('User authorization & Terms of Service confirmation is required');
  }

  if (allowlist.length > 0 && !allowlist.some((d) => matchesDomainOrSubdomain(website.hostname, d))) {
    reasons.push(`Domain ${website.hostname} is not on the configured domain allowlist`);
  }

  return {
    allowed: reasons.length === 0,
    reasons,
  };
}

export async function assertDomainExecutionAllowed(targetUrl: string): Promise<IWebsite> {
  const validated = await validateExternalUrl(targetUrl);
  const restrictedRule = getDomainComplianceRule(validated.hostname);
  if (restrictedRule?.lockedInspectionOnly) {
    throw new ComplianceBlockError(restrictedRule.reason, {
      hostname: validated.hostname,
      mode: 'inspection_only',
    });
  }

  const website = await WebsiteModel.findOne({ hostname: validated.hostname });
  if (!website) {
    throw new ComplianceBlockError(
      `Domain "${validated.hostname}" has not completed compliance verification yet`,
    );
  }

  const { allowed, reasons } = await evaluateExecutionEligibility(website);
  if (!allowed) {
    throw new ComplianceBlockError(reasons.join('; '), {
      hostname: website.hostname,
      reasons,
    });
  }

  return website;
}

export async function confirmWebsiteAuthorization(
  websiteId: string,
  userId: string,
  input: {
    userAuthorizationConfirmed: boolean;
    tosChecked: boolean;
    tosNotes?: string;
    authorizationNote?: string;
    approvalStatus?: ApprovalStatus;
    adapterCategory?: AdapterCategory;
    rateLimitMs?: number;
  },
): Promise<IWebsite> {
  const website = await WebsiteModel.findById(websiteId);
  if (!website) {
    throw new NotFoundError('Website record not found');
  }

  const restrictedRule = getDomainComplianceRule(website.hostname);
  normalizeLegacyWebsiteEnums(website, restrictedRule);
  if (restrictedRule?.lockedInspectionOnly) {
    website.adapterCategory = restrictedRule.adapterCategory;
    website.approvalStatus = 'inspection_only';
    website.executionEnabled = false;
    website.tosChecked = input.tosChecked;
    website.tosNotes = input.tosNotes ?? website.tosNotes;
    await website.save();
    throw new ComplianceBlockError(restrictedRule.reason, {
      hostname: website.hostname,
      locked: true,
    });
  }

  website.tosChecked = input.tosChecked;
  if (input.tosNotes !== undefined) website.tosNotes = input.tosNotes;
  if (input.authorizationNote !== undefined) website.authorizationNote = input.authorizationNote;
  if (input.adapterCategory) website.adapterCategory = input.adapterCategory;
  if (input.rateLimitMs) {
    website.rateLimitMs = Math.max(input.rateLimitMs, website.robotsCrawlDelayMs || 1000);
  }

  website.userAuthorizationConfirmed = input.userAuthorizationConfirmed;
  if (input.userAuthorizationConfirmed && input.tosChecked) {
    website.authorizedBy = userId as unknown as IWebsite['authorizedBy'];
    website.authorizedAt = new Date();
    website.approvalStatus =
      input.approvalStatus === 'prohibited' ? 'prohibited' : input.approvalStatus ?? 'approved';
    website.executionEnabled =
      website.approvalStatus === 'approved' && website.robotsTxtStatus !== 'disallowed';
  } else {
    website.approvalStatus = input.approvalStatus ?? 'inspection_only';
    website.executionEnabled = false;
  }

  await website.save();
  return website;
}

export async function listWebsites() {
  return WebsiteModel.find().sort({ updatedAt: -1 }).lean();
}
