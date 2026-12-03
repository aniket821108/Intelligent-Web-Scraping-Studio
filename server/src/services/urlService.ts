import mongoose from 'mongoose';
import Papa from 'papaparse';
import { UrlTaskStatus } from '@scraping-studio/shared';
import { ProjectModel } from '../models/Project';
import { ScrapingTaskModel } from '../models/ScrapingTask';
import { NotFoundError, ValidationError } from '../utils/errors';
import { normalizeUrlString, validateExternalUrl } from '../utils/ssrf';

export interface UrlPreviewItem {
  rawUrl: string;
  normalizedUrl?: string;
  category: string;
  valid: boolean;
  isDuplicate: boolean;
  error?: string;
}

export async function previewBulkUrls(
  projectId: string,
  entries: Array<{ url: string; category?: string }>,
): Promise<{
  items: UrlPreviewItem[];
  summary: { total: number; valid: number; invalid: number; duplicates: number };
}> {
  if (!mongoose.isValidObjectId(projectId)) {
    throw new NotFoundError('Invalid project ID');
  }
  const project = await ProjectModel.findById(projectId);
  if (!project) {
    throw new NotFoundError('Project not found');
  }

  const existingTasks = await ScrapingTaskModel.find(
    { projectId, jobId: { $exists: false } },
    { normalizedUrl: 1 },
  ).lean();
  const existingSet = new Set(existingTasks.map((t) => t.normalizedUrl));
  const batchSet = new Set<string>();

  const items: UrlPreviewItem[] = [];

  for (const entry of entries) {
    const rawUrl = entry.url.trim();
    const category = entry.category?.trim() || 'general';
    if (!rawUrl) continue;

    try {
      const validated = await validateExternalUrl(rawUrl, { skipDnsLookup: true });
      const normalized = validated.normalizedUrl;
      const isDuplicate = existingSet.has(normalized) || batchSet.has(normalized);
      batchSet.add(normalized);

      items.push({
        rawUrl,
        normalizedUrl: normalized,
        category,
        valid: true,
        isDuplicate,
      });
    } catch (err) {
      items.push({
        rawUrl,
        category,
        valid: false,
        isDuplicate: false,
        error: (err as Error).message,
      });
    }
  }

  return {
    items,
    summary: {
      total: items.length,
      valid: items.filter((i) => i.valid && !i.isDuplicate).length,
      invalid: items.filter((i) => !i.valid).length,
      duplicates: items.filter((i) => i.isDuplicate).length,
    },
  };
}

export async function addUrlsToProject(
  projectId: string,
  entries: Array<{ url: string; category?: string }>,
) {
  const preview = await previewBulkUrls(projectId, entries);
  const toInsert = preview.items.filter((i) => i.valid && !i.isDuplicate && i.normalizedUrl);

  const inserted = [];
  for (const item of toInsert) {
    try {
      const doc = await ScrapingTaskModel.create({
        projectId,
        url: item.rawUrl,
        normalizedUrl: item.normalizedUrl!,
        category: item.category,
        status: 'PENDING',
      });
      inserted.push(doc);
    } catch {
      // Ignore concurrent duplicate insert
    }
  }

  // Record blocked/invalid URLs explicitly if needed or return rejection details
  const rejected = preview.items.filter((i) => !i.valid || i.isDuplicate);

  return {
    insertedCount: inserted.length,
    duplicateCount: preview.summary.duplicates,
    invalidCount: preview.summary.invalid,
    inserted,
    rejected,
  };
}

export function parseCsvForUrls(csvText: string): Array<{ url: string; category?: string }> {
  const parsed = Papa.parse<Record<string, string> | string[]>(csvText, {
    header: true,
    skipEmptyLines: true,
  });

  if (parsed.errors.length > 0 && parsed.data.length === 0) {
    // Retry without header
    const noHeader = Papa.parse<string[]>(csvText, {
      header: false,
      skipEmptyLines: true,
    });
    return noHeader.data
      .map((row) => ({
        url: String(row[0] ?? '').trim(),
        category: row[1] ? String(row[1]).trim() : 'csv',
      }))
      .filter((r) => r.url);
  }

  const rows = parsed.data as Array<Record<string, string>>;
  const entries: Array<{ url: string; category?: string }> = [];
  for (const row of rows) {
    const keys = Object.keys(row);
    const urlKey = keys.find((k) => /url|link|href|target/i.test(k)) ?? keys[0];
    const catKey = keys.find((k) => /cat|type|group|tag/i.test(k));
    const rawUrl = urlKey ? String(row[urlKey] ?? '').trim() : '';
    if (!rawUrl) continue;
    entries.push({
      url: rawUrl,
      category: catKey ? String(row[catKey] ?? '').trim() || 'csv' : 'csv',
    });
  }

  if (entries.length === 0) {
    throw new ValidationError('CSV file contained no valid URL rows');
  }
  return entries;
}

export async function listProjectTasks(
  projectId: string,
  filters: {
    status?: UrlTaskStatus;
    category?: string;
    jobId?: string;
    search?: string;
    page?: number;
    limit?: number;
  },
) {
  const query: Record<string, unknown> = { projectId };
  if (filters.status) query.status = filters.status;
  if (filters.category) query.category = filters.category;
  if (filters.jobId) query.jobId = filters.jobId;
  if (filters.search) {
    query.url = { $regex: filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  }

  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(200, Math.max(1, filters.limit ?? 50));
  const skip = (page - 1) * limit;

  const [tasks, total, statusAgg] = await Promise.all([
    ScrapingTaskModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    ScrapingTaskModel.countDocuments(query),
    ScrapingTaskModel.aggregate([
      { $match: { projectId: new mongoose.Types.ObjectId(projectId) } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ]);

  const statusCounts: Record<string, number> = {};
  for (const row of statusAgg) {
    statusCounts[String(row._id)] = row.count as number;
  }

  return {
    tasks,
    total,
    page,
    limit,
    statusCounts,
  };
}

export async function removeProjectUrls(projectId: string, taskIds: string[]) {
  const res = await ScrapingTaskModel.deleteMany({
    projectId,
    _id: { $in: taskIds },
    status: { $ne: 'PROCESSING' },
  });
  return { deletedCount: res.deletedCount ?? 0 };
}

export function tryNormalizeUrl(raw: string): string | null {
  try {
    return normalizeUrlString(raw);
  } catch {
    return null;
  }
}
