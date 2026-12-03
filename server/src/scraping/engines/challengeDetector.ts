export interface ChallengeCheckResult {
  hasAccessChallenge: boolean;
  reason?: string;
}

const CHALLENGE_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  {
    pattern: /just a moment\.\.\.|cf-browser-verification|cf_chl_opt|challenge-platform/i,
    reason: 'Cloudflare anti-bot verification challenge detected (must not bypass)',
  },
  {
    pattern: /g-recaptcha|h-captcha|cf-turnstile|captcha-delivery|arkoselabs/i,
    reason: 'CAPTCHA verification challenge detected (must not bypass)',
  },
  {
    pattern: /access denied|attention required!\s*\|\s*cloudflare/i,
    reason: 'Access control / WAF challenge page detected',
  },
  {
    pattern: /subscribe to continue reading|members-only content|paywall/i,
    reason: 'Paywall or gated authentication wall detected',
  },
];

export function detectAccessChallenge(html: string, statusCode: number, headers?: Record<string, unknown>): ChallengeCheckResult {
  if (headers) {
    const cfMitigated = String(headers['cf-mitigated'] ?? '').toLowerCase();
    if (cfMitigated.includes('challenge')) {
      return {
        hasAccessChallenge: true,
        reason: 'Cloudflare cf-mitigated challenge header received (must not bypass)',
      };
    }
  }

  if (statusCode === 403 || statusCode === 429 || statusCode === 503) {
    for (const entry of CHALLENGE_PATTERNS) {
      if (entry.pattern.test(html)) {
        return { hasAccessChallenge: true, reason: entry.reason };
      }
    }
  }

  for (const entry of CHALLENGE_PATTERNS) {
    if (entry.pattern.test(html.slice(0, 25000))) {
      return { hasAccessChallenge: true, reason: entry.reason };
    }
  }

  return { hasAccessChallenge: false };
}
