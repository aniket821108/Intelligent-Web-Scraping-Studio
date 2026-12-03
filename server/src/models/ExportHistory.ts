import mongoose, { Document, Schema } from 'mongoose';

export interface IExportHistory extends Document {
  projectId?: mongoose.Types.ObjectId;
  jobId?: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  format: 'csv' | 'xlsx';
  scope: 'all' | 'selected' | 'filtered' | 'project' | 'job' | 'contentType';
  filtersApplied: Record<string, unknown>;
  recordCount: number;
  fileName: string;
  filePath: string;
  fileSizeBytes: number;
  createdAt: Date;
  updatedAt: Date;
}

const ExportHistorySchema = new Schema<IExportHistory>(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Projects', index: true },
    jobId: { type: Schema.Types.ObjectId, ref: 'ScrapingJobs', index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'Users', required: true, index: true },
    format: { type: String, enum: ['csv', 'xlsx'], required: true },
    scope: {
      type: String,
      enum: ['all', 'selected', 'filtered', 'project', 'job', 'contentType'],
      required: true,
    },
    filtersApplied: { type: Schema.Types.Mixed, default: {} },
    recordCount: { type: Number, required: true, min: 0 },
    fileName: { type: String, required: true },
    filePath: { type: String, required: true },
    fileSizeBytes: { type: Number, required: true, min: 0 },
  },
  { timestamps: true, collection: 'exporthistories' },
);

ExportHistorySchema.index({ createdAt: -1 });

export const ExportHistoryModel = mongoose.model<IExportHistory>(
  'ExportHistory',
  ExportHistorySchema,
);
