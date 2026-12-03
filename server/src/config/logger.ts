import winston from 'winston';
import { env } from './env';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'authorization',
  'cookie',
  'set-cookie',
  'token',
  'apikey',
  'api_key',
  'geminiapikey',
  'openaiapikey',
  'encryptedgeminikey',
  'encryptedopenaikey',
  'jwt_secret',
  'secret',
]);

export function redactSensitive<T>(input: T, seen = new WeakSet<object>()): T {
  if (input === null || input === undefined) return input;
  if (typeof input === 'string') {
    return input
      .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
      .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]')
      .replace(/AQ\.[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]')
      .replace(/sk-[A-Za-z0-9\-_]{16,}/g, '[REDACTED_KEY]') as unknown as T;
  }
  if (typeof input !== 'object') return input;
  if (input instanceof Date || input instanceof Error) {
    if (input instanceof Error) {
      return {
        name: input.name,
        message: redactSensitive(input.message),
      } as unknown as T;
    }
    return input;
  }
  if (seen.has(input as object)) return '[Circular]' as unknown as T;
  seen.add(input as object);

  if (Array.isArray(input)) {
    return input.map((item) => redactSensitive(item, seen)) as unknown as T;
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]';
    } else {
      out[key] = redactSensitive(value, seen);
    }
  }
  return out as T;
}

const redactFormat = winston.format((info) => {
  const cleaned = redactSensitive({ ...info });
  return cleaned;
});

export const logger = winston.createLogger({
  level: env.NODE_ENV === 'production' ? 'info' : 'debug',
  silent: env.NODE_ENV === 'test',
  format: winston.format.combine(
    winston.format.timestamp(),
    redactFormat(),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.printf(({ level, message, timestamp, ...meta }) => {
          const rest = Object.keys(meta).length ? ` ${JSON.stringify(meta)}` : '';
          return `${String(timestamp)} [${level}] ${String(message)}${rest}`;
        }),
      ),
    }),
  ],
});
