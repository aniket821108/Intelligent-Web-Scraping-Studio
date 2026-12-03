import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import dns from 'dns/promises';
import net from 'net';
import { isRestrictedMediaUrl } from '@scraping-studio/shared';
import { env } from '../config/env';
import { SecurityBlockError, ValidationError } from './errors';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

export interface ValidateUrlOptions {
  allowedMockOrigin?: string;
  skipDnsLookup?: boolean;
  dnsResolver?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
}

export interface ValidatedUrlResult {
  url: URL;
  normalizedUrl: string;
  hostname: string;
  resolvedIps: string[];
  isMockOrigin: boolean;
}

function ipv4ToLong(ip: string): number {
  const parts = ip.split('.').map(Number);
  return ((parts[0] << 24) >>> 0) + ((parts[1] << 16) >>> 0) + ((parts[2] << 8) >>> 0) + parts[3];
}

function isIpv4InCidr(ip: string, cidrBase: string, prefixLen: number): boolean {
  const ipLong = ipv4ToLong(ip);
  const baseLong = ipv4ToLong(cidrBase);
  const mask = prefixLen === 0 ? 0 : (~((1 << (32 - prefixLen)) - 1)) >>> 0;
  return (ipLong & mask) === (baseLong & mask);
}

function extractMappedIpv4(ip: string): string | null {
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) {
    const tail = lower.slice(7);
    if (net.isIPv4(tail)) {
      return tail;
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2) {
      const high = parseInt(hexParts[0], 16);
      const low = parseInt(hexParts[1], 16);
      if (!Number.isNaN(high) && !Number.isNaN(low)) {
        return `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
      }
    }
  }
  return null;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, '').split('%')[0];
  const version = net.isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const blockedRanges: Array<[string, number]> = [
      ['0.0.0.0', 8],
      ['10.0.0.0', 8],
      ['100.64.0.0', 10],
      ['127.0.0.0', 8],
      ['169.254.0.0', 16],
      ['172.16.0.0', 12],
      ['192.0.0.0', 24],
      ['192.0.2.0', 24],
      ['192.168.0.0', 16],
      ['198.18.0.0', 15],
      ['198.51.100.0', 24],
      ['203.0.113.0', 24],
      ['224.0.0.0', 4],
      ['240.0.0.0', 4],
    ];
    return blockedRanges.some(([base, prefix]) => isIpv4InCidr(ip, base, prefix));
  }

  // IPv6 checks
  const lower = ip.toLowerCase();
  if (lower === '::' || lower === '::1') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // fc00::/7 Unique local
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true; // fe80::/10 Link-local
  }
  if (lower.startsWith('ff')) return true; // Multicast

  const mappedV4 = extractMappedIpv4(lower);
  if (mappedV4) {
    return isPrivateOrReservedIp(mappedV4);
  }
  return false;
}

export function normalizeUrlString(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  parsed.hash = '';
  if (
    (parsed.protocol === 'http:' && parsed.port === '80') ||
    (parsed.protocol === 'https:' && parsed.port === '443')
  ) {
    parsed.port = '';
  }
  return parsed.toString();
}

export function getActiveMockOrigin(overrideOrigin?: string): string | undefined {
  if (overrideOrigin) return overrideOrigin;
  if (env.ALLOW_TEST_MOCK_SITE) {
    return `http://127.0.0.1:${env.MOCK_SITE_PORT}`;
  }
  return undefined;
}

export async function validateExternalUrl(
  rawUrl: string,
  options: ValidateUrlOptions = {},
): Promise<ValidatedUrlResult> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new ValidationError('URL is required');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ValidationError(`Invalid URL format: ${rawUrl}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new SecurityBlockError(`Unsupported URL protocol: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new SecurityBlockError('URLs containing embedded credentials are blocked');
  }

  if (isRestrictedMediaUrl(parsed.toString())) {
    throw new SecurityBlockError('Media stream or playback URLs are strictly prohibited');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const mockOrigin = getActiveMockOrigin(options.allowedMockOrigin);

  // Explicit isolated mock origin bypass ONLY when exact mock origin is enabled for testing
  if (mockOrigin && parsed.origin === mockOrigin) {
    return {
      url: parsed,
      normalizedUrl: normalizeUrlString(parsed.toString()),
      hostname,
      resolvedIps: ['127.0.0.1'],
      isMockOrigin: true,
    };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new SecurityBlockError(`Access to internal or localhost hostname "${hostname}" is blocked`);
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new SecurityBlockError(`Access to private or reserved IP "${hostname}" is blocked`);
    }
    return {
      url: parsed,
      normalizedUrl: normalizeUrlString(parsed.toString()),
      hostname,
      resolvedIps: [hostname],
      isMockOrigin: false,
    };
  }

  if (options.skipDnsLookup) {
    return {
      url: parsed,
      normalizedUrl: normalizeUrlString(parsed.toString()),
      hostname,
      resolvedIps: [],
      isMockOrigin: false,
    };
  }

  let addresses: Array<{ address: string; family: number }>;
  try {
    const resolver =
      options.dnsResolver ??
      ((host: string) => dns.lookup(host, { all: true, verbatim: true }));
    addresses = await resolver(hostname);
  } catch (err) {
    throw new ValidationError(`DNS resolution failed for hostname "${hostname}"`, {
      reason: (err as Error).message,
    });
  }

  if (!addresses || addresses.length === 0) {
    throw new SecurityBlockError(`Hostname "${hostname}" resolved to no IP addresses`);
  }

  const resolvedIps: string[] = [];
  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new SecurityBlockError(
        `SSRF protection blocked "${hostname}" resolving to private/reserved IP (${entry.address})`,
      );
    }
    resolvedIps.push(entry.address);
  }

  return {
    url: parsed,
    normalizedUrl: normalizeUrlString(parsed.toString()),
    hostname,
    resolvedIps,
    isMockOrigin: false,
  };
}

export interface SafeFetchOptions extends ValidateUrlOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  headers?: Record<string, string>;
  method?: 'GET' | 'HEAD';
  maxContentLength?: number;
}

export interface SafeFetchResult<T = string> {
  response: AxiosResponse<T>;
  finalUrl: string;
  redirectChain: string[];
  validated: ValidatedUrlResult;
}

export async function safeFetch<T = string>(
  targetUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult<T>> {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 15000;
  const maxContentLength = options.maxContentLength ?? 5 * 1024 * 1024;
  const redirectChain: string[] = [];

  let currentUrl = targetUrl;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const validated = await validateExternalUrl(currentUrl, options);

    const axiosConfig: AxiosRequestConfig = {
      url: validated.url.toString(),
      method: options.method ?? 'GET',
      timeout: timeoutMs,
      maxRedirects: 0,
      maxContentLength,
      maxBodyLength: maxContentLength,
      validateStatus: () => true,
      headers: {
        'User-Agent':
          'IntelligentScrapingStudio/1.0 (+https://localhost/compliance-inspection)',
        Accept: 'text/html,application/xhtml+xml,application/xml,text/plain;q=0.9,*/*;q=0.8',
        ...options.headers,
      },
    };

    const response = await axios.request<T>(axiosConfig);

    if (response.status >= 300 && response.status < 400 && response.headers.location) {
      if (hop === maxRedirects) {
        throw new SecurityBlockError('Maximum redirect hops exceeded');
      }
      const nextUrl = new URL(String(response.headers.location), validated.url).toString();
      redirectChain.push(nextUrl);
      currentUrl = nextUrl;
      continue;
    }

    return {
      response,
      finalUrl: validated.url.toString(),
      redirectChain,
      validated,
    };
  }

  throw new SecurityBlockError('Unexpected redirect loop termination');
}
