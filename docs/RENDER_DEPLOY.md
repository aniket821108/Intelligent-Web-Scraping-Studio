# Deploying Frontend & Backend on Render

This repository includes a Render Blueprint ([render.yaml](../render.yaml)) and production [Dockerfile](../Dockerfile) for deploying both the React frontend and Node.js/Express/Playwright backend onto Render.

## Services Provisioned by `render.yaml`
1. **`scraping-studio-redis`** (`keyvalue`, free plan, `noeviction`) — Redis store for BullMQ queues.
2. **`scraping-studio-api`** (`web`, Docker runtime) — Express API + Socket.IO + Playwright Chromium + embedded BullMQ worker.
3. **`scraping-studio-web`** (`web`, static runtime) — React + Vite SPA served from `client/dist` with `VITE_API_URL` linked to `scraping-studio-api` and SPA rewrite `/* -> /index.html`.

---

## Step-by-Step Deployment

### 1. Prepare MongoDB Atlas
1. Create or open your cluster in [MongoDB Atlas](https://cloud.mongodb.com/).
2. Under **Network Access**, allow Render's outbound connections (or `0.0.0.0/0` for dynamic free-tier Render IPs).
3. Copy your `mongodb+srv://...` connection string (including the database name, e.g. `/web_scraping_studio`).

### 2. Deploy via Render Blueprint
1. Push your latest commits to GitHub (`main` branch).
2. In the Render Dashboard, click **New +** -> **Blueprint**.
3. Connect `aniket821108/Intelligent-Web-Scraping-Studio` and select branch `main`.
4. Render detects `render.yaml` and prompts for the `sync: false` environment variables on `scraping-studio-api`:
   - **`MONGODB_URI`**: Paste your MongoDB Atlas `mongodb+srv://...` URI.
   - **`CLIENT_URL`**: Enter your static frontend URL (initially e.g. `https://scraping-studio-web.onrender.com`; if Render appends a suffix to your static site name, update `CLIENT_URL` on `scraping-studio-api` right after deploy!).
   - **`GEMINI_API_KEY` / `OPENAI_API_KEY`** *(optional)*: Leave blank if not using optional AI extraction.
5. Click **Apply** and wait for the Docker build (`scraping-studio-api`) and static build (`scraping-studio-web`) to finish.

### 3. Verify Health & Create First Admin Account
1. Visit `https://<your-api-service>.onrender.com/api/health`:
   - Confirm `services.mongodb.connected === true` and `services.redis.connected === true`.
2. Open `https://<your-static-site>.onrender.com/login` and click **Need an account? Register**:
   - The **first user** registered in an empty database is automatically assigned the **`admin`** role.
3. *(Recommended)* Once your admin account is created, set `DISABLE_PUBLIC_REGISTER=true` in `scraping-studio-api` Environment settings to prevent public signups.

---

## Important Render Notes
- **Playwright Memory**: Render's Free Web Service provides 512 MB RAM, which is enough for Cheerio scraping and lightweight checks; for frequent Playwright Chromium scraping jobs, upgrade `scraping-studio-api` to **Starter (512MB) / Standard (2GB)** in Render.
- **Free Tier Sleep**: Render Free Web Services spin down after 15 minutes of inactivity and take ~30–60s to wake on the next request.
- **Export Persistence**: Exported `.csv`/`.xlsx` files are stored in `/app/exports`; attach a Render Disk mounted at `/app/exports` if you need older generated export files to survive service restarts.
