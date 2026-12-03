import mongoose, { Document, Schema } from 'mongoose';

export interface IExtractedRecord extends Document {
  projectId: mongoose.Types.ObjectId;
  jobId?: mongoose.Types.ObjectId;
  taskId?: mongoose.Types.ObjectId;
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
  posterUrl?: string;
  thumbnailUrl?: string;
  seasons?: number;
  sourceUrl: string;
  sourceDomain: string;
  recordFingerprint: string;
  extractionMethod: 'dom' | 'dom+ai';
  extractedAt: Date;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const ExtractedRecordSchema = new Schema<IExtractedRecord>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Projects',
      required: true,
      index: true,
    },
    jobId: {
      type: Schema.Types.ObjectId,
      ref: 'ScrapingJobs',
      index: true,
    },
    taskId: {
      type: Schema.Types.ObjectId,
      ref: 'ScrapingTasks',
    },
    title: { type: String, trim: true, index: true },
    contentType: { type: String, trim: true, lowercase: true, index: true },
    originalTitle: { type: String, trim: true },
    description: { type: String, trim: true },
    releaseYear: { type: Number, index: true },
    genres: { type: [String], default: [] },
    language: { type: String, trim: true },
    country: { type: String, trim: true },
    rating: { type: Number },
    duration: { type: String, trim: true },
    director: { type: [String], default: [] },
    cast: { type: [String], default: [] },
    posterUrl: { type: String, trim: true },
    thumbnailUrl: { type: String, trim: true },
    seasons: { type: Number },
    sourceUrl: { type: String, required: true, trim: true, index: true },
    sourceDomain: { type: String, required: true, trim: true, lowercase: true },
    recordFingerprint: { type: String, required: true },
    extractionMethod: {
      type: String,
      enum: ['dom', 'dom+ai'],
      default: 'dom',
    },
    extractedAt: { type: Date, default: Date.now, index: true },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: 'extractedrecords' },
);

ExtractedRecordSchema.index({ projectId: 1, recordFingerprint: 1 }, { unique: true });
ExtractedRecordSchema.index(
  { title: 'text', description: 'text', originalTitle: 'text' },
  { language_override: 'mongoTextLangOverride' },
);

export const ExtractedRecordModel = mongoose.model<IExtractedRecord>(
  'ExtractedRecords',
  ExtractedRecordSchema,
);
