# System Architecture — Intelligent Web Scraping Studio

## Monorepo Layout
- `shared/`: Shared TypeScript contracts, enums (`URL_TASK_STATUSES`, `JOB_STATUSES`, `ADAPTER_CATEGORIES`, `APPROVAL_STATUSES`), Zod schemas (`ExtractionFieldSchema`, `MovieCatalogueMetadataSchema`), and restricted media URL filtering (`isRestrictedMediaUrl`).
- `server/`: Express + TypeScript REST API, Mongoose models (`Users`, `Projects`, `Websites`, `ScrapingJobs`, `ScrapingTasks`, `ExtractedRecords`, `ExportHistory`, `ApplicationSettings`), BullMQ queues/workers, Cheerio & Playwright engines, modular adapters, Socket.IO real-time telemetry, AES-256-GCM API key encryption, SSRF/DNS revalidation, ExcelJS/PapaParse export engine, and the local Mock Movie Catalogue server.
- `client/`: React 18 + Vite + Tailwind CSS + Shadcn-inspired dark UI studio with TanStack Query, Zustand, React Hook Form + Zod, Socket.IO client, and all 11 studio workspace views.

## Pipeline Flow
1. **URL & Domain Compliance Gate (`ComplianceService`)**:
   - Validates URL format & SSRF safety (`validateExternalUrl` + `dns.lookup` IP checks).
   - Fetches and evaluates `/robots.txt` via `robots-parser` and records `crawl-delay`.
   - Enforces domain-specific locks (e.g., `InspectionOnlyAdapter` locked in `inspection_only` mode).
   - Requires explicit user Terms of Service and authorization confirmation before enabling automated scraping.
2. **Structural Page Analysis (`PageAnalyzer`)**:
   - Uses `EngineRouter` (`CheerioEngine` for static HTML, `PlaywrightEngine` for JS-rendered pages).
   - Extracts headings, tables, repeating card containers, lists, images, links, pagination, JSON-LD, Open Graph, Schema.org microdata, and `data-*` attributes.
3. **Queue & Worker Execution (`BullMQ` + `Redis`)**:
   - Stages URLs in `ScrapingTasks` (`PENDING` -> `QUEUED` -> `PROCESSING` -> `COMPLETED` / `FAILED` / `SKIPPED` / `BLOCKED`).
   - Enforces configurable worker concurrency (`1–5`, default `3`), exponential backoff retries, per-domain rate intervals, pause/resume/stop controls, and restart recovery.
4. **Real-Time Monitoring (`Socket.IO`)**:
   - Authenticated WebSocket channels (`job:<jobId>`) stream `job:progress` and `task:update` events directly from worker state transitions.
5. **Deduplication, AI Fallback & Exports**:
   - Computes SHA-256 `recordFingerprint` per record with compound unique index `(projectId, recordFingerprint)`.
   - Optional Gemini / OpenAI structured JSON enrichment runs only when enabled and DOM fields are insufficient, sending compact text snippets only.
   - Generates CSV (`PapaParse`) and formatted `.xlsx` (`ExcelJS`) reports tracked in `ExportHistory`.
