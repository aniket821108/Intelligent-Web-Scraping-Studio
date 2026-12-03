# Intelligent Web Scraping Studio

A full-stack, compliance-first web scraping management studio built with **React, TypeScript, Vite, Tailwind CSS, Node.js, Express, MongoDB, Mongoose, Redis, BullMQ, Socket.IO, Playwright, Cheerio, ExcelJS, and PapaParse**.

## Core Capabilities
- **Compliance-First Scraping Gate**: Checks `robots.txt` (`robots-parser`), tracks crawl delays, enforces explicit user authorization and Terms of Service attestation, detects CAPTCHA/Cloudflare/login walls without bypassing them, and filters out restricted video/media stream endpoints (`.m3u8`, `.mpd`, `.mp4`, `/stream/`, `/playback`).
- **Modular Website Adapters**: Includes `GenericWebsiteAdapter`, `MovieCatalogueAdapter`, `CustomWebsiteAdapter`, and `InspectionOnlyAdapter` (configured via JSON files under `server/src/config/adapters/`, with `InspectionOnlyAdapter` locked in inspection/demo mode for restricted or unverified domains).
- **Dual Extraction Engines**: Uses **Cheerio** for static HTML and automatically falls back to **Playwright** Chromium for JavaScript-rendered pages, supporting CSS selectors, XPath, attributes, JSON-LD, Open Graph, and Schema.org microdata.
- **Bulk URL Manager & BullMQ Queues**: Manual, multi-line paste, and CSV import (`PapaParse`) with duplicate detection, SSRF validation, per-domain rate limiting, controlled concurrency (`1–5`, default `3`), priority scheduling, retries, and crash recovery.
- **Real-Time Socket.IO Monitor**: Streams live job progress, per-URL task statuses, duration, and worker logs with **Pause**, **Resume**, **Stop**, and **Retry Failed** controls.
- **Results, Exports & Optional AI**: Full searchable/filterable data table with detail inspection & inline editing, formatted Excel (`.xlsx` via `ExcelJS`) and CSV exports with `ExportHistory`, plus optional Zod-validated Gemini/OpenAI extraction for unstructured pages.
- **SSRF & Secret Protection**: Blocks private IPs, localhost, cloud metadata endpoints, credentialed URLs, DNS rebinding, and SSRF redirects; encrypts AI keys with AES-256-GCM and redacts secrets from Winston logs.

## Architecture
```text
├── client/          # React 18 + Vite + Tailwind dark studio UI (11 sidebar routes)
├── server/          # Express API, Mongoose models, adapters, engines, BullMQ worker, Socket.IO, mock server
├── shared/          # Shared TypeScript types, Zod schemas, enums, restricted media filters
├── scripts/         # Local dev helper scripts
├── docs/            # Architecture, Compliance, API Reference, Windows 11 setup guides
├── tests/           # Playwright End-to-End tests
├── docker-compose.yml
└── .env.example
```

## Quick Start (Windows 11)

1. **Install dependencies & Playwright Chromium**:
   ```powershell
   npm install
   npm run playwright:install
   ```

2. **Create `.env` from `.env.example`**:
   ```powershell
   Copy-Item .env.example .env
   ```

3. **Start MongoDB & Redis** (Docker Compose):
   ```powershell
   npm run infra:up
   ```
   *(If MongoDB is already running as a Windows service, start Redis via Docker Compose or WSL2/Memurai.)*

4. **Seed initial admin account & compliance defaults**:
   ```powershell
   npm run seed
   ```
   Seeded local login: `admin@scrapingstudio.local` / `StudioAdmin!2026`

5. **Run the development stack** (`shared` watch + `server` API/worker + `client` Vite):
   ```powershell
   npm run dev
   ```
   - Studio UI: `http://localhost:5173`
   - Backend API: `http://localhost:5000`

   Optional standalone worker (`EMBEDDED_WORKER=false` in `.env`):
   ```powershell
   npm run dev:worker
   ```

## Mock Movie Catalogue & Testing
To test the complete scraping pipeline locally without relying on external restricted domains:
```powershell
# Start standalone mock catalogue website (requires ALLOW_TEST_MOCK_SITE=true in .env)
npm run mock:site

# Run unit & integration test suites (server + client)
npm test

# Run Playwright End-to-End tests
npm run test:e2e
```

## Documentation
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Compliance & Security](docs/COMPLIANCE.md)
- [Windows 11 Setup Guide](docs/WINDOWS_SETUP.md)
- [Render Deployment Guide](docs/RENDER_DEPLOY.md)
- [API Reference](docs/API_REFERENCE.md)
