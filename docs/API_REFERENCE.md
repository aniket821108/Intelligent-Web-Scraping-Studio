# API Reference — Intelligent Web Scraping Studio

Base URL: `http://localhost:5000/api`
All endpoints except `/health`, `/auth/register`, and `/auth/login` require `Authorization: Bearer <token>`.

## Health & Authentication
- `GET /api/health` — Returns MongoDB & Redis connection status.
- `POST /api/auth/register` — Register user (`email`, `name`, `password`).
- `POST /api/auth/login` — Authenticate and receive JWT.
- `GET /api/auth/me` — Current user profile.

## Dashboard & Projects
- `GET /api/dashboard/overview` — Live DB metrics, job status distribution, 14-day extraction trends, recent activity, and recent projects.
- `GET /api/projects` / `POST /api/projects` / `GET /api/projects/:id` / `PATCH /api/projects/:id` / `DELETE /api/projects/:id`.

## Websites, Compliance & Analyzer
- `GET /api/websites` — List registered domains and compliance state.
- `POST /api/websites/inspect` — SSRF-safe domain check, `/robots.txt` parse, and compliance lock check.
- `POST /api/websites/:id/authorize` — Persist explicit user authorization & ToS confirmation (blocked for locked inspection-only adapters like `InspectionOnlyAdapter`).
- `GET /api/analyzer/adapters` — List available website adapters.
- `POST /api/analyzer/analyze` — Structural DOM analysis (headings, cards, lists, tables, links, images, pagination, JSON-LD, OpenGraph, Schema.org, `data-*` attributes).
- `POST /api/analyzer/test-selector` — Validate & preview CSS selector or XPath matches.
- `POST /api/analyzer/preview-extract` — Preview adapter extraction output before queuing jobs.

## Bulk URLs & Scraping Jobs
- `GET /api/urls/:projectId` — Filterable/paginated URL tasks (`PENDING`, `QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`, `SKIPPED`, `BLOCKED`).
- `POST /api/urls/preview` — Validate format, SSRF boundaries, and duplicates before submission.
- `POST /api/urls/bulk` — Insert validated URLs into `ScrapingTasks`.
- `POST /api/urls/parse-csv` — Parse CSV text via PapaParse and preview URLs.
- `DELETE /api/urls/:projectId` — Bulk remove non-processing tasks.
- `GET /api/jobs` / `POST /api/jobs` / `GET /api/jobs/:id` — Create, schedule, list, and inspect BullMQ jobs.
- `POST /api/jobs/:id/pause` / `resume` / `stop` / `retry-failed` — Live job lifecycle controls.

## Extracted Records, Exports, AI & Settings
- `GET /api/records` / `GET /api/records/:id` / `PATCH /api/records/:id` / `DELETE /api/records` / `DELETE /api/records/:id`
- `GET /api/exports` / `POST /api/exports` / `GET /api/exports/:id/download` — Generate & download CSV (PapaParse) or Excel (ExcelJS).
- `POST /api/ai/extract-preview` — Zod-validated structured extraction test on unstructured snippets.
- `GET /api/settings` / `PUT /api/settings` — Concurrency (1–5), rate intervals, security toggles, and encrypted AI keys (masked on read).
