# MD. Shinha Sarder

Vite + React single-page website deployed on Vercel with pre-rendered `/p/*.html` SEO pages, `/images/` static media manifest, sitemaps, RSS/Atom feeds, and cleanly separated `frontend/`, `backend/`, and `database/` folders.

## Project Structure

- `frontend/` — React UI, pages, components, hooks, styles, and media/SEO utilities
- `backend/` — Serverless API handlers (`backend/api/`), Vite dev middleware (`backend/dev-middleware.ts`), build/SEO scripts (`backend/scripts/`), and Supabase Edge Functions (`backend/edge-functions/`)
- `database/` — Supabase client & types (`database/supabase/`), SQL schemas (`database/schema/`), migrations (`database/migrations/`), and `config.toml`
- `api/` — Root Vercel Serverless entrypoints forwarding to `backend/api/*`
- `public/` — Static served files (`/images/*`, `/p/*.html`, manifests, sitemaps, feeds)

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

## Vercel Deployment

`vercel.json` is pre-configured for zero-config deployment (`framework: vite`, `buildCommand: npm run build`, `outputDirectory: dist`, and `/api/*` serverless routing).

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (and optionally `SITE_URL`, `SUPABASE_SERVICE_ROLE_KEY` for server-side uploads, plus `VITE_CLOUDINARY_CLOUD_NAME` / `VITE_CLOUDINARY_API_KEY`) in **Vercel Project Settings → Environment Variables**.
