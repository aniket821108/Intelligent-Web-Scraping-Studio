import mongoose, { Document, Schema } from 'mongoose';
import {
  ENGINE_TYPES,
  EngineType,
  ExtractionField,
} from '@scraping-studio/shared';

export interface IProject extends Document {
  name: string;
  description: string;
  ownerId: mongoose.Types.ObjectId;
  websiteId: mongoose.Types.ObjectId;
  targetUrl: string;
  adapterName: string;
  enginePreference: EngineType;
  extractionFields: ExtractionField[];
  aiExtractionEnabled: boolean;
  status: 'draft' | 'active' | 'archived';
  createdAt: Date;
  updatedAt: Date;
}

const ExtractionFieldSubSchema = new Schema<ExtractionField>(
  {
    key: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    selector: { type: String, default: '', trim: true },
    xpath: { type: String, trim: true },
    attribute: { type: String, trim: true },
    multiple: { type: Boolean, default: false },
    valueType: {
      type: String,
      enum: ['string', 'number', 'string[]', 'url', 'date'],
      default: 'string',
    },
    required: { type: Boolean, default: false },
    enabled: { type: Boolean, default: true },
    sampleValue: { type: String },
  },
  { _id: false },
);

const ProjectSchema = new Schema<IProject>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },
    description: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'Users',
      required: true,
      index: true,
    },
    websiteId: {
      type: Schema.Types.ObjectId,
      ref: 'Websites',
      required: true,
      index: true,
    },
    targetUrl: {
      type: String,
      required: true,
      trim: true,
    },
    adapterName: {
      type: String,
      required: true,
      default: 'GenericWebsiteAdapter',
    },
    enginePreference: {
      type: String,
      enum: ENGINE_TYPES,
      default: 'auto',
    },
    extractionFields: {
      type: [ExtractionFieldSubSchema],
      default: [],
    },
    aiExtractionEnabled: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ['draft', 'active', 'archived'],
      default: 'active',
      index: true,
    },
  },
  { timestamps: true, collection: 'projects' },
);

ProjectSchema.index({ ownerId: 1, createdAt: -1 });

export const ProjectModel = mongoose.model<IProject>('Projects', ProjectSchema);
