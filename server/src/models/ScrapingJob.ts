import mongoose, { Document, Schema } from 'mongoose';
import { JOB_STATUSES, JobStatus } from '@scraping-studio/shared';

export interface IScrapingJob extends Document {
  projectId: mongoose.Types.ObjectId;
  websiteId: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  name: string;
  status: JobStatus;
  priority: number;
  concurrency: number;
  retryAttempts: number;
  requestIntervalMs: number;
  totalUrls: number;
  completedUrls: number;
  failedUrls: number;
  skippedUrls: number;
  blockedUrls: number;
  extractedCount: number;
  currentUrl?: string;
  startedAt?: Date;
  completedAt?: Date;
  pausedAt?: Date;
  errorSummary?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ScrapingJobSchema = new Schema<IScrapingJob>(
  {
    projectId: {
      type: Schema.Types.ObjectId,
      ref: 'Projects',
      required: true,
      index: true,
    },
    websiteId: {
      type: Schema.Types.ObjectId,
      ref: 'Websites',
      required: true,
      index: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'Users',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    status: {
      type: String,
      enum: JOB_STATUSES,
      default: 'queued',
      index: true,
    },
    priority: {
      type: Number,
      default: 5,
      min: 1,
      max: 10,
    },
    concurrency: {
      type: Number,
      default: 3,
      min: 1,
      max: 5,
    },
    retryAttempts: {
      type: Number,
      default: 2,
      min: 0,
      max: 5,
    },
    requestIntervalMs: {
      type: Number,
      default: 1500,
      min: 200,
      max: 60000,
    },
    totalUrls: { type: Number, default: 0, min: 0 },
    completedUrls: { type: Number, default: 0, min: 0 },
    failedUrls: { type: Number, default: 0, min: 0 },
    skippedUrls: { type: Number, default: 0, min: 0 },
    blockedUrls: { type: Number, default: 0, min: 0 },
    extractedCount: { type: Number, default: 0, min: 0 },
    currentUrl: { type: String },
    startedAt: { type: Date },
    completedAt: { type: Date },
    pausedAt: { type: Date },
    errorSummary: { type: String, maxlength: 2000 },
  },
  { timestamps: true, collection: 'scrapingjobs' },
);

ScrapingJobSchema.index({ createdAt: -1 });
ScrapingJobSchema.index({ projectId: 1, status: 1 });

export const ScrapingJobModel = mongoose.model<IScrapingJob>('ScrapingJobs', ScrapingJobSchema);
