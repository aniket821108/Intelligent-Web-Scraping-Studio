import mongoose, { Document, Schema } from 'mongoose';
import { AI_PROVIDERS, AIProvider } from '@scraping-studio/shared';

export interface IApplicationSettings extends Document {
  key: string;
  defaultConcurrency: number;
  maxConcurrency: number;
  defaultRequestIntervalMs: number;
  defaultRetries: number;
  ai: {
    enabled: boolean;
    provider: AIProvider;
    model: string;
    maxTokenBudget: number;
    encryptedGeminiKey: string;
    encryptedOpenAiKey: string;
  };
  security: {
    enforceRobotsTxt: boolean;
    requireUserAuthorization: boolean;
    domainAllowlist: string[];
  };
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ApplicationSettingsSchema = new Schema<IApplicationSettings>(
  {
    key: { type: String, default: 'global', unique: true },
    defaultConcurrency: { type: Number, default: 3, min: 1, max: 5 },
    maxConcurrency: { type: Number, default: 5, min: 1, max: 5 },
    defaultRequestIntervalMs: { type: Number, default: 1500, min: 200, max: 60000 },
    defaultRetries: { type: Number, default: 2, min: 0, max: 5 },
    ai: {
      enabled: { type: Boolean, default: false },
      provider: { type: String, enum: AI_PROVIDERS, default: 'gemini' },
      model: { type: String, default: 'gemini-3.8-flash' },
      maxTokenBudget: { type: Number, default: 2000, min: 100, max: 32000 },
      encryptedGeminiKey: { type: String, default: '' },
      encryptedOpenAiKey: { type: String, default: '' },
    },
    security: {
      enforceRobotsTxt: { type: Boolean, default: true },
      requireUserAuthorization: { type: Boolean, default: true },
      domainAllowlist: { type: [String], default: [] },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'Users' },
  },
  { timestamps: true, collection: 'applicationsettings' },
);

export const ApplicationSettingsModel = mongoose.model<IApplicationSettings>(
  'ApplicationSettings',
  ApplicationSettingsSchema,
);
