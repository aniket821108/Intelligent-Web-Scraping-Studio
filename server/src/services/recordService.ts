import mongoose from 'mongoose';
import { ExtractedRecordModel } from '../models/ExtractedRecord';
import { NotFoundError } from '../utils/errors';

export interface RecordQueryFilters {
  projectId?: string;
  jobId?: string;
  contentType?: string;
  releaseYear?: number;
  language?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export function buildRecordFilterQuery(filters: RecordQueryFilters): Record<string, unknown> {
  const query: Record<string, unknown> = {};
  if (filters.projectId && mongoose.isValidObjectId(filters.projectId)) {
    query.projectId = filters.projectId;
  }
  if (filters.jobId && mongoose.isValidObjectId(filters.jobId)) {
    query.jobId = filters.jobId;
  }
  if (filters.contentType) {
    query.contentType = filters.contentType.toLowerCase();
  }
  if (filters.releaseYear) {
    query.releaseYear = filters.releaseYear;
  }
  if (filters.language) {
    query.language = {
      $regex: filters.language.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      $options: 'i',
    };
  }
  if (filters.search) {
    const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    query.$or = [
      { title: { $regex: escaped, $options: 'i' } },
      { originalTitle: { $regex: escaped, $options: 'i' } },
      { description: { $regex: escaped, $options: 'i' } },
      { genres: { $regex: escaped, $options: 'i' } },
      { sourceDomain: { $regex: escaped, $options: 'i' } },
    ];
  }
  return query;
}

export async function listExtractedRecords(filters: RecordQueryFilters) {
  const query = buildRecordFilterQuery(filters);
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(200, Math.max(1, filters.limit ?? 25));
  const skip = (page - 1) * limit;

  const allowedSorts = new Set([
    'extractedAt',
    'title',
    'releaseYear',
    'rating',
    'contentType',
    'createdAt',
  ]);
  const sortField =
    filters.sortBy && allowedSorts.has(filters.sortBy) ? filters.sortBy : 'extractedAt';
  const sortDir = filters.sortOrder === 'asc' ? 1 : -1;

  const [records, total] = await Promise.all([
    ExtractedRecordModel.find(query)
      .sort({ [sortField]: sortDir })
      .skip(skip)
      .limit(limit)
      .lean(),
    ExtractedRecordModel.countDocuments(query),
  ]);

  return {
    records,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getExtractedRecordById(recordId: string) {
  if (!mongoose.isValidObjectId(recordId)) {
    throw new NotFoundError('Invalid record ID');
  }
  const record = await ExtractedRecordModel.findById(recordId).lean();
  if (!record) throw new NotFoundError('Record not found');
  return record;
}

export async function updateExtractedRecord(
  recordId: string,
  updates: {
    title?: string;
    contentType?: string;
    originalTitle?: string;
    description?: string;
    releaseYear?: number;
    genres?: string[];
    language?: string;
    country?: string;
    rating?: number;
    duration?: string;
    director?: string[];
    cast?: string[];
    seasons?: number;
  },
) {
  const record = await ExtractedRecordModel.findByIdAndUpdate(
    recordId,
    { $set: updates },
    { new: true, runValidators: true },
  ).lean();
  if (!record) throw new NotFoundError('Record not found');
  return record;
}

export async function deleteExtractedRecords(recordIds: string[]) {
  const res = await ExtractedRecordModel.deleteMany({ _id: { $in: recordIds } });
  return { deletedCount: res.deletedCount ?? 0 };
}
