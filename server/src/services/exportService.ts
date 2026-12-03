import ExcelJS from 'exceljs';
import fs from 'fs/promises';
import mongoose from 'mongoose';
import Papa from 'papaparse';
import path from 'path';
import { ExportHistoryModel } from '../models/ExportHistory';
import { ExtractedRecordModel, IExtractedRecord } from '../models/ExtractedRecord';
import { NotFoundError, ValidationError } from '../utils/errors';
import { buildRecordFilterQuery, RecordQueryFilters } from './recordService';

const EXPORT_DIR = path.resolve(process.cwd(), 'exports');

export interface CreateExportInput {
  userId: string;
  format: 'csv' | 'xlsx';
  scope: 'all' | 'selected' | 'filtered' | 'project' | 'job' | 'contentType';
  recordIds?: string[];
  filters?: RecordQueryFilters;
}

function serializeRecordRow(rec: IExtractedRecord) {
  return {
    title: rec.title ?? '',
    contentType: rec.contentType ?? '',
    originalTitle: rec.originalTitle ?? '',
    releaseYear: rec.releaseYear ?? '',
    genres: Array.isArray(rec.genres) ? rec.genres.join(', ') : '',
    language: rec.language ?? '',
    country: rec.country ?? '',
    rating: rec.rating ?? '',
    duration: rec.duration ?? '',
    director: Array.isArray(rec.director) ? rec.director.join(', ') : '',
    cast: Array.isArray(rec.cast) ? rec.cast.join(', ') : '',
    seasons: rec.seasons ?? '',
    description: rec.description ?? '',
    posterUrl: rec.posterUrl ?? '',
    sourceDomain: rec.sourceDomain,
    sourceUrl: rec.sourceUrl,
    extractedAt: rec.extractedAt ? new Date(rec.extractedAt) : new Date(),
  };
}

export async function generateExportFile(input: CreateExportInput) {
  await fs.mkdir(EXPORT_DIR, { recursive: true });

  let query: Record<string, unknown> = {};
  if (input.scope === 'selected') {
    if (!input.recordIds || input.recordIds.length === 0) {
      throw new ValidationError('Select at least one record for selected export');
    }
    query = { _id: { $in: input.recordIds } };
  } else if (input.scope !== 'all') {
    query = buildRecordFilterQuery(input.filters ?? {});
  }

  const records = (await ExtractedRecordModel.find(query)
    .sort({ extractedAt: -1 })
    .lean()) as unknown as IExtractedRecord[];

  const rows = records.map(serializeRecordRow);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `catalogue-export-${stamp}.${input.format}`;
  const filePath = path.join(EXPORT_DIR, fileName);

  if (input.format === 'csv') {
    const csvRows = rows.map((r) => ({
      ...r,
      extractedAt: r.extractedAt.toISOString(),
    }));
    const csvContent = Papa.unparse(csvRows);
    await fs.writeFile(filePath, csvContent, 'utf8');
  } else {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Intelligent Web Scraping Studio';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('Extracted Catalogue');

    sheet.columns = [
      { header: 'Title', key: 'title', width: 28 },
      { header: 'Type', key: 'contentType', width: 14 },
      { header: 'Original Title', key: 'originalTitle', width: 24 },
      { header: 'Year', key: 'releaseYear', width: 10 },
      { header: 'Genres', key: 'genres', width: 26 },
      { header: 'Language', key: 'language', width: 14 },
      { header: 'Country', key: 'country', width: 14 },
      { header: 'Rating', key: 'rating', width: 10 },
      { header: 'Duration', key: 'duration', width: 14 },
      { header: 'Director', key: 'director', width: 24 },
      { header: 'Cast', key: 'cast', width: 32 },
      { header: 'Seasons', key: 'seasons', width: 10 },
      { header: 'Description', key: 'description', width: 42 },
      { header: 'Poster URL', key: 'posterUrl', width: 34 },
      { header: 'Source Domain', key: 'sourceDomain', width: 22 },
      { header: 'Source URL', key: 'sourceUrl', width: 40 },
      {
        header: 'Extracted At',
        key: 'extractedAt',
        width: 22,
        style: { numFmt: 'yyyy-mm-dd hh:mm:ss' },
      },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF312E81' },
    };
    headerRow.height = 24;

    for (const row of rows) {
      sheet.addRow(row);
    }

    sheet.autoFilter = {
      from: 'A1',
      to: 'Q1',
    };
    sheet.views = [{ state: 'frozen', ySplit: 1 }];

    await workbook.xlsx.writeFile(filePath);
  }

  const stat = await fs.stat(filePath);
  const history = await ExportHistoryModel.create({
    projectId:
      input.filters?.projectId && mongoose.isValidObjectId(input.filters.projectId)
        ? input.filters.projectId
        : undefined,
    jobId:
      input.filters?.jobId && mongoose.isValidObjectId(input.filters.jobId)
        ? input.filters.jobId
        : undefined,
    userId: input.userId,
    format: input.format,
    scope: input.scope,
    filtersApplied: input.filters ?? {},
    recordCount: rows.length,
    fileName,
    filePath,
    fileSizeBytes: stat.size,
  });

  return history;
}

export async function listExportHistory() {
  return ExportHistoryModel.find()
    .populate('projectId', 'name')
    .populate('jobId', 'name')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
}

export async function getExportFileForDownload(exportId: string) {
  if (!mongoose.isValidObjectId(exportId)) {
    throw new NotFoundError('Invalid export ID');
  }
  const entry = await ExportHistoryModel.findById(exportId).lean();
  if (!entry) {
    throw new NotFoundError('Export record not found');
  }
  const safePath = path.resolve(entry.filePath);
  if (!safePath.startsWith(EXPORT_DIR)) {
    throw new ValidationError('Invalid export path');
  }
  return {
    fileName: entry.fileName,
    filePath: safePath,
    format: entry.format,
  };
}
