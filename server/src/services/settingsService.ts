import { AIProvider } from '@scraping-studio/shared';
import { env } from '../config/env';
import { ApplicationSettingsModel, IApplicationSettings } from '../models/ApplicationSettings';
import { decryptSecret, encryptSecret, maskSecret } from '../utils/crypto';

export interface PublicSettingsView {
  defaultConcurrency: number;
  maxConcurrency: number;
  defaultRequestIntervalMs: number;
  defaultRetries: number;
  ai: {
    enabled: boolean;
    provider: AIProvider;
    model: string;
    maxTokenBudget: number;
    hasGeminiKey: boolean;
    geminiKeyMasked: string;
    hasOpenAiKey: boolean;
    openAiKeyMasked: string;
  };
  security: {
    enforceRobotsTxt: boolean;
    requireUserAuthorization: boolean;
    domainAllowlist: string[];
  };
  updatedAt: Date;
}

export async function getOrCreateSettings(): Promise<IApplicationSettings> {
  let settings = await ApplicationSettingsModel.findOne({ key: 'global' });
  if (!settings) {
    settings = await ApplicationSettingsModel.create({
      key: 'global',
      defaultConcurrency: env.DEFAULT_CONCURRENCY,
      maxConcurrency: env.MAX_CONCURRENCY,
      defaultRequestIntervalMs: env.DEFAULT_REQUEST_INTERVAL_MS,
      defaultRetries: 2,
      ai: {
        enabled: false,
        provider: env.AI_PROVIDER,
        model: env.AI_PROVIDER === 'openai' ? 'gpt-4o-mini' : 'gemini-3.8-flash',
        maxTokenBudget: 2000,
        encryptedGeminiKey: env.GEMINI_API_KEY ? encryptSecret(env.GEMINI_API_KEY) : '',
        encryptedOpenAiKey: env.OPENAI_API_KEY ? encryptSecret(env.OPENAI_API_KEY) : '',
      },
      security: {
        enforceRobotsTxt: true,
        requireUserAuthorization: true,
        domainAllowlist: [],
      },
    });
  } else if (settings.ai?.model === 'gemini-2.0-flash') {
    settings.ai.model = 'gemini-3.8-flash';
    await settings.save();
  }
  return settings;
}

export async function getPublicSettings(): Promise<PublicSettingsView> {
  const settings = await getOrCreateSettings();
  const rawGemini = settings.ai.encryptedGeminiKey
    ? decryptSecret(settings.ai.encryptedGeminiKey)
    : env.GEMINI_API_KEY;
  const rawOpenAi = settings.ai.encryptedOpenAiKey
    ? decryptSecret(settings.ai.encryptedOpenAiKey)
    : env.OPENAI_API_KEY;

  return {
    defaultConcurrency: settings.defaultConcurrency,
    maxConcurrency: settings.maxConcurrency,
    defaultRequestIntervalMs: settings.defaultRequestIntervalMs,
    defaultRetries: settings.defaultRetries,
    ai: {
      enabled: settings.ai.enabled,
      provider: settings.ai.provider,
      model: settings.ai.model,
      maxTokenBudget: settings.ai.maxTokenBudget,
      hasGeminiKey: Boolean(rawGemini),
      geminiKeyMasked: maskSecret(rawGemini),
      hasOpenAiKey: Boolean(rawOpenAi),
      openAiKeyMasked: maskSecret(rawOpenAi),
    },
    security: {
      enforceRobotsTxt: settings.security.enforceRobotsTxt,
      requireUserAuthorization: settings.security.requireUserAuthorization,
      domainAllowlist: settings.security.domainAllowlist,
    },
    updatedAt: settings.updatedAt,
  };
}

export async function updateSettings(
  userId: string,
  payload: {
    defaultConcurrency?: number;
    maxConcurrency?: number;
    defaultRequestIntervalMs?: number;
    defaultRetries?: number;
    ai?: {
      enabled?: boolean;
      provider?: AIProvider;
      model?: string;
      maxTokenBudget?: number;
      geminiApiKey?: string;
      openAiApiKey?: string;
      clearGeminiKey?: boolean;
      clearOpenAiKey?: boolean;
    };
    security?: {
      enforceRobotsTxt?: boolean;
      requireUserAuthorization?: boolean;
      domainAllowlist?: string[];
    };
  },
): Promise<PublicSettingsView> {
  const settings = await getOrCreateSettings();

  if (payload.maxConcurrency !== undefined) {
    settings.maxConcurrency = Math.min(5, Math.max(1, payload.maxConcurrency));
  }
  if (payload.defaultConcurrency !== undefined) {
    settings.defaultConcurrency = Math.min(
      settings.maxConcurrency,
      Math.max(1, payload.defaultConcurrency),
    );
  }
  if (payload.defaultRequestIntervalMs !== undefined) {
    settings.defaultRequestIntervalMs = payload.defaultRequestIntervalMs;
  }
  if (payload.defaultRetries !== undefined) {
    settings.defaultRetries = payload.defaultRetries;
  }

  if (payload.ai) {
    if (payload.ai.enabled !== undefined) settings.ai.enabled = payload.ai.enabled;
    if (payload.ai.provider !== undefined) settings.ai.provider = payload.ai.provider;
    if (payload.ai.model !== undefined) settings.ai.model = payload.ai.model;
    if (payload.ai.maxTokenBudget !== undefined) {
      settings.ai.maxTokenBudget = payload.ai.maxTokenBudget;
    }
    if (payload.ai.clearGeminiKey) {
      settings.ai.encryptedGeminiKey = '';
    } else if (payload.ai.geminiApiKey && payload.ai.geminiApiKey.trim()) {
      settings.ai.encryptedGeminiKey = encryptSecret(payload.ai.geminiApiKey.trim());
    }
    if (payload.ai.clearOpenAiKey) {
      settings.ai.encryptedOpenAiKey = '';
    } else if (payload.ai.openAiApiKey && payload.ai.openAiApiKey.trim()) {
      settings.ai.encryptedOpenAiKey = encryptSecret(payload.ai.openAiApiKey.trim());
    }
  }

  if (payload.security) {
    if (payload.security.enforceRobotsTxt !== undefined) {
      settings.security.enforceRobotsTxt = payload.security.enforceRobotsTxt;
    }
    if (payload.security.requireUserAuthorization !== undefined) {
      settings.security.requireUserAuthorization = payload.security.requireUserAuthorization;
    }
    if (payload.security.domainAllowlist !== undefined) {
      settings.security.domainAllowlist = payload.security.domainAllowlist
        .map((d) => d.trim().toLowerCase())
        .filter(Boolean);
    }
  }

  settings.updatedBy = userId as unknown as IApplicationSettings['updatedBy'];
  await settings.save();
  return getPublicSettings();
}

export async function getDecryptedAiCredentials(): Promise<{
  enabled: boolean;
  provider: AIProvider;
  model: string;
  maxTokenBudget: number;
  geminiApiKey: string;
  openAiApiKey: string;
}> {
  const settings = await getOrCreateSettings();
  return {
    enabled: settings.ai.enabled,
    provider: settings.ai.provider,
    model: settings.ai.model,
    maxTokenBudget: settings.ai.maxTokenBudget,
    geminiApiKey: settings.ai.encryptedGeminiKey
      ? decryptSecret(settings.ai.encryptedGeminiKey)
      : env.GEMINI_API_KEY,
    openAiApiKey: settings.ai.encryptedOpenAiKey
      ? decryptSecret(settings.ai.encryptedOpenAiKey)
      : env.OPENAI_API_KEY,
  };
}
