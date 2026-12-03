import mongoose, { Document, Schema } from 'mongoose';
import { URL_TASK_STATUSES, UrlTaskStatus } from '@scraping-studio/shared';

export interface IScrapingTask extends Document {
  projectId: mongoose.Types.ObjectId;
  jobId?: mongoose.Types.ObjectId;
  url: string;
  normalizedUrl: string;
  category: string;
  status: UrlTaskStatus;
  attempts: number;
  engineUsed?: string;
  durationMs?: number;
  recordsExtracted: number;
  errorMessage?: string;
  errorCode?: string;
  lastAttemptAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ScrapingTaskSchema = new Schema<IScrapingTask>(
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
    url: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedUrl: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      default: 'general',
      trim: true,
      maxlength: 80,
    },
    status: {
      type: String,
      enum: URL_TASK_STATUSES,
      default: 'PENDING',
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    engineUsed: {
      type: String,
    },
    durationMs: {
      type: Number,
      min: 0,
    },
    recordsExtracted: {
      type: Number,
      default: 0,
      min: 0,
    },
    errorMessage: {
      type: String,
      maxlength: 2000,
    },
    errorCode: {
      type: String,
      maxlength: 100,
    },
    lastAttemptAt: {
      type: Date,
    },
  },
  { timestamps: true, collection: 'scrapingtasks' },
);

ScrapingTaskSchema.index({ projectId: 1, normalizedUrl: 1, jobId: 1 }, { unique: true });
ScrapingTaskSchema.index({ jobId: 1, status: 1 });

export const ScrapingTaskModel = mongoose.model<IScrapingTask>('ScrapingTasks', ScrapingTaskSchema);
