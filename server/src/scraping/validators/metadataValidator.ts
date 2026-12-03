import crypto from 'crypto';
import {
  isRestrictedMediaUrl,
  MovieCatalogueMetadata,
  MovieCatalogueMetadataSchema,
} from '@scraping-studio/shared';

export interface NormalizedRecordPayload extends MovieCatalogueMetadata {
  recordFingerprint: string;
}

function parseNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && !Number.isNaN(val)) return val;
  if (typeof val === 'string') {
    const match = val.match(/\d+(?:\.\d+)?/);
    if (match) return Number(match[0]);
  }
  return undefined;
}

function parseStringArray(val: unknown): string[] | undefined {
  if (Array.isArray(val)) {
    const arr = val.map((v) => String(v).trim()).filter(Boolean);
    return arr.length > 0 ? Array.from(new Set(arr)) : undefined;
  }
  if (typeof val === 'string' && val.trim()) {
    const arr = val
      .split(/[,;|/]+/)
      .map((v) => v.trim())
      .filter(Boolean);
    return arr.length > 0 ? Array.from(new Set(arr)) : undefined;
  }
  return undefined;
}

function sanitizeImageUrl(raw: unknown, baseUrl: string): string | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const resolved = new URL(raw.trim(), baseUrl).toString();
    if (isRestrictedMediaUrl(resolved)) return undefined;
    return resolved;
  } catch {
    return undefined;
  }
}

export function sanitizeAndNormalizeMetadata(
  rawRecord: Record<string, unknown>,
  sourceUrl: string,
  sourceDomain: string,
): NormalizedRecordPayload {
  const knownKeys = new Set([
    'title',
    'contentType',
    'originalTitle',
    'description',
    'releaseYear',
    'genres',
    'language',
    'country',
    'rating',
    'duration',
    'director',
    'cast',
    'posterUrl',
    'thumbnailUrl',
    'seasons',
  ]);

  const extraMetadata: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawRecord)) {
    if (knownKeys.has(k) || v === undefined || v === null || v === '') continue;
    const strVal = String(v);
    // Strip any restricted stream/playback keys or values
    if (/stream|playback|video_url|m3u8|magnet/i.test(k) || isRestrictedMediaUrl(strVal)) {
      continue;
    }
    extraMetadata[k] = v;
  }

  const year = parseNumber(rawRecord.releaseYear);
  const rating = parseNumber(rawRecord.rating);
  const seasons = parseNumber(rawRecord.seasons);

  const normalizedTitle =
    typeof rawRecord.title === 'string' && rawRecord.title.trim()
      ? rawRecord.title.trim()
      : undefined;

  const contentType =
    typeof rawRecord.contentType === 'string' && rawRecord.contentType.trim()
      ? rawRecord.contentType.trim().toLowerCase()
      : undefined;

  const candidate: MovieCatalogueMetadata = {
    title: normalizedTitle,
    contentType,
    originalTitle:
      typeof rawRecord.originalTitle === 'string' && rawRecord.originalTitle.trim()
        ? rawRecord.originalTitle.trim()
        : undefined,
    description:
      typeof rawRecord.description === 'string' && rawRecord.description.trim()
        ? rawRecord.description.trim()
        : undefined,
    releaseYear:
      year && year >= 1888 && year <= 2100 ? Math.round(year) : undefined,
    genres: parseStringArray(rawRecord.genres),
    language:
      typeof rawRecord.language === 'string' && rawRecord.language.trim()
        ? rawRecord.language.trim()
        : undefined,
    country:
      typeof rawRecord.country === 'string' && rawRecord.country.trim()
        ? rawRecord.country.trim()
        : undefined,
    rating: rating !== undefined && rating >= 0 && rating <= 10 ? rating : undefined,
    duration:
      typeof rawRecord.duration === 'string' && rawRecord.duration.trim()
        ? rawRecord.duration.trim()
        : undefined,
    director: parseStringArray(rawRecord.director),
    cast: parseStringArray(rawRecord.cast),
    posterUrl: sanitizeImageUrl(rawRecord.posterUrl, sourceUrl),
    thumbnailUrl: sanitizeImageUrl(rawRecord.thumbnailUrl, sourceUrl),
    seasons: seasons !== undefined && seasons >= 0 ? Math.round(seasons) : undefined,
    sourceUrl,
    sourceDomain: sourceDomain.toLowerCase(),
    extractedAt: new Date().toISOString(),
    metadata: Object.keys(extraMetadata).length > 0 ? extraMetadata : undefined,
  };

  const parsed = MovieCatalogueMetadataSchema.parse(candidate);
  const fingerprintSeed = [
    parsed.sourceDomain,
    (parsed.title ?? '').toLowerCase(),
    String(parsed.releaseYear ?? ''),
    parsed.contentType ?? '',
    parsed.sourceUrl,
  ].join('|');

  const recordFingerprint = crypto
    .createHash('sha256')
    .update(fingerprintSeed)
    .digest('hex');

  return {
    ...parsed,
    recordFingerprint,
  };
}
