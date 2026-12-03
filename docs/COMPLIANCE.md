# Compliance & Security Architecture

## Compliance Policy
1. **Domain Authorization Gate**:
   - Automated scraping is blocked until `robots.txt` is inspected, applicable Terms of Service are reviewed, and the operator explicitly confirms authorization for that domain.
2. **Inspection-Only Adapter Compliance Lock**:
   - `InspectionOnlyAdapter` (`server/src/config/adapters/inspection_only.json`) is hard-locked to `inspection_only` (`executionEnabled: false`).
   - `AdapterRegistry` prevents `GenericWebsiteAdapter` or `CustomWebsiteAdapter` from overriding domain-specific compliance locks.
3. **No Access Control Bypass**:
   - `challengeDetector.ts` detects Cloudflare challenge headers/HTML, CAPTCHA widgets (`g-recaptcha`, `h-captcha`, `cf-turnstile`), login walls, and paywalls and immediately halts (`BLOCKED`) without attempting any bypass.
4. **Metadata-Only Policy**:
   - `PlaywrightEngine` aborts media resource requests and `isRestrictedMediaUrl` + `metadataValidator.ts` strip `.m3u8`, `.mpd`, `.mp4`, `.mkv`, `.webm`, `/stream/`, `/playback`, `/hls/`, `/dash/`, and `magnet:` URLs.

## Security & SSRF Protections
- **SSRF & DNS Rebinding Guard (`server/src/utils/ssrf.ts`)**:
  - Blocks `http`/`https` credentials, non-HTTP schemes, `localhost`, `*.local`, `*.internal`, cloud metadata hosts (`169.254.169.254`, `metadata.google.internal`), IPv4 loopback/private/link-local/CGNAT ranges, and IPv6 `::1`, `fc00::/7`, `fe80::/10`, and IPv4-mapped IPv6 (`::ffff:...`).
  - Performs DNS resolution before socket connection and revalidates every HTTP redirect destination (`maxRedirects: 0` manual hop loop).
  - Playwright sub-requests are intercepted with `page.route('**/*', ...)` and validated against the same SSRF guard.
- **API & Secret Security**:
  - `helmet`, strict `cors`, `express-rate-limit`, Zod request validation, MongoDB `$` / `.` key sanitization, bcryptjs password hashing, JWT authentication, and AES-256-GCM encryption for stored AI API keys with Winston log redaction.
