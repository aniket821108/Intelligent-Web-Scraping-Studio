import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const EnvSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    CLIENT_URL: z.string().default('http://localhost:5173'),
    MONGODB_URI: z.string().optional(),
    MONGO_URI: z.string().optional(),
    REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
    JWT_SECRET: z
      .string()
      .min(16)
      .default('dev-only-jwt-secret-change-in-production-32chars'),
    JWT_EXPIRES_IN: z.string().default('7d'),
    SETTINGS_ENCRYPTION_KEY: z
      .string()
      .min(16)
      .default('dev-only-settings-encryption-key-32bytes'),
    GEMINI_API_KEY: z.string().optional().default(''),
    OPENAI_API_KEY: z.string().optional().default(''),
    AI_PROVIDER: z.enum(['gemini', 'openai']).default('gemini'),
    EMBEDDED_WORKER: z
      .string()
      .optional()
      .transform((v) => v !== 'false'),
    DEFAULT_CONCURRENCY: z.coerce.number().int().min(1).max(5).default(3),
    MAX_CONCURRENCY: z.coerce.number().int().min(1).max(5).default(5),
    DEFAULT_REQUEST_INTERVAL_MS: z.coerce.number().int().min(200).max(60000).default(1500),
    ALLOW_TEST_MOCK_SITE: z
      .string()
      .optional()
      .transform((v) => v === 'true'),
    MOCK_SITE_PORT: z.coerce.number().int().min(1024).max(65535).default(4175),
    SERVE_STATIC_CLIENT: z
      .string()
      .optional()
      .transform((v) => v === 'true'),
    DISABLE_PUBLIC_REGISTER: z
      .string()
      .optional()
      .transform((v) => v === 'true'),
  })
  .superRefine((raw, ctx) => {
    if (raw.NODE_ENV === 'production') {
      if (raw.JWT_SECRET.startsWith('dev-only-')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET must be explicitly set to a strong secret in production',
        });
      }
      if (raw.SETTINGS_ENCRYPTION_KEY.startsWith('dev-only-')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SETTINGS_ENCRYPTION_KEY'],
          message:
            'SETTINGS_ENCRYPTION_KEY must be explicitly set to a strong secret in production',
        });
      }
    }
  })
  .transform((raw) => ({
    ...raw,
    MONGODB_URI:
      raw.MONGODB_URI || raw.MONGO_URI || 'mongodb://127.0.0.1:27017/web_scraping_studio',
  }));

export type AppEnv = z.infer<typeof EnvSchema>;

export const env: AppEnv = EnvSchema.parse(process.env);
