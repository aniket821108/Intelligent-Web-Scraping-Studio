import mongoose, { Document, Schema } from 'mongoose';
import {
  ADAPTER_CATEGORIES,
  APPROVAL_STATUSES,
  AdapterCategory,
  ApprovalStatus,
} from '@scraping-studio/shared';

export interface IWebsite extends Document {
  hostname: string;
  baseUrl: string;
  adapterCategory: AdapterCategory;
  approvalStatus: ApprovalStatus;
  executionEnabled: boolean;
  robotsTxtStatus: 'unknown' | 'allowed' | 'disallowed' | 'unavailable';
  robotsCrawlDelayMs: number;
  robotsRawSnippet: string;
  tosChecked: boolean;
  tosNotes: string;
  userAuthorizationConfirmed: boolean;
  authorizedBy?: mongoose.Types.ObjectId;
  authorizedAt?: Date;
  authorizationNote: string;
  rateLimitMs: number;
  lastCheckedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const WebsiteSchema = new Schema<IWebsite>(
  {
    hostname: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    baseUrl: {
      type: String,
      required: true,
      trim: true,
    },
    adapterCategory: {
      type: String,
      enum: ADAPTER_CATEGORIES,
      default: 'generic',
    },
    approvalStatus: {
      type: String,
      enum: APPROVAL_STATUSES,
      default: 'unverified',
      index: true,
    },
    executionEnabled: {
      type: Boolean,
      default: false,
    },
    robotsTxtStatus: {
      type: String,
      enum: ['unknown', 'allowed', 'disallowed', 'unavailable'],
      default: 'unknown',
    },
    robotsCrawlDelayMs: {
      type: Number,
      default: 1500,
      min: 200,
    },
    robotsRawSnippet: {
      type: String,
      default: '',
      maxlength: 8000,
    },
    tosChecked: {
      type: Boolean,
      default: false,
    },
    tosNotes: {
      type: String,
      default: '',
      maxlength: 2000,
    },
    userAuthorizationConfirmed: {
      type: Boolean,
      default: false,
    },
    authorizedBy: {
      type: Schema.Types.ObjectId,
      ref: 'Users',
    },
    authorizedAt: {
      type: Date,
    },
    authorizationNote: {
      type: String,
      default: '',
      maxlength: 1000,
    },
    rateLimitMs: {
      type: Number,
      default: 1500,
      min: 500,
      max: 60000,
    },
    lastCheckedAt: {
      type: Date,
    },
  },
  { timestamps: true, collection: 'websites' },
);

export const WebsiteModel = mongoose.model<IWebsite>('Websites', WebsiteSchema);
