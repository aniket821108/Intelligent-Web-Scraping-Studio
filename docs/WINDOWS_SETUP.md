# Windows 11 Setup & Operations Guide

## Prerequisites
- **Node.js** `>= 20.x` (tested on `v22.20.0`) & **npm** `>= 10.x`
- **MongoDB** 7.0+ (local Windows service or Docker Compose)
- **Redis** 7.0+ (Docker Compose, WSL2 `redis-server`, or Memurai)
- **Docker Desktop** (recommended for starting MongoDB and Redis cleanly)

## Step-by-Step Setup (Windows 11 PowerShell)

1. **Install dependencies**:
   ```powershell
   npm install
   ```

2. **Install Playwright Chromium browser**:
   ```powershell
   npm run playwright:install
   ```

3. **Configure environment variables**:
   ```powershell
   Copy-Item .env.example .env
   ```
   Edit `.env` to set strong random secrets for `JWT_SECRET` and `SETTINGS_ENCRYPTION_KEY`. Leave `GEMINI_API_KEY` and `OPENAI_API_KEY` empty unless you want to enable optional AI extraction.

4. **Start MongoDB and Redis**:
   Using Docker Compose (recommended):
   ```powershell
   npm run infra:up
   ```
   Or verify local Windows services if MongoDB is installed natively:
   ```powershell
   Get-Service MongoDB
   ```

5. **Seed initial admin user, settings, and compliance lock**:
   ```powershell
   npm run seed
   ```
   Default seeded login (for local development only):
   - Email: `admin@scrapingstudio.local`
   - Password: `StudioAdmin!2026`

6. **Run the development stack**:
   ```powershell
   npm run dev
   ```
   - Frontend Studio: `http://localhost:5173`
   - Backend API: `http://localhost:5000`

   To run the BullMQ background worker in a separate process (set `EMBEDDED_WORKER=false` in `.env`):
   ```powershell
   npm run dev:worker
   ```

7. **Test against the built-in Mock Movie Catalogue**:
   Ensure `ALLOW_TEST_MOCK_SITE=true` in `.env`, then launch the mock server:
   ```powershell
   npm run mock:site
   ```
   Inspect & authorize `http://127.0.0.1:4175/catalogue` inside **New Scraping Project** without touching any external restricted site.

8. **Run automated tests**:
   ```powershell
   npm test
   npm run test:e2e
   ```
