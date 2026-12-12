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

Connect this GitHub repository to a Vercel project with the repository root as the project root and `main` as the production branch. `vercel.json` configures Vite, `npm ci`, the production build (`npm run build`), the `dist` output directory, and `/api/*` serverless routing. Vercel will publish each successful push to `main`; other branches create preview deployments.

Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `SITE_URL=https://mdshinhasarder.com` in **Vercel Project Settings → Environment Variables**, then redeploy. Admin photo uploads are stored in the public Supabase `media` bucket and served through the site's `/images/<filename>` URL. The media library automatically combines every stored upload with the static image manifest and makes those `/images/` paths selectable in post/page cover fields, page galleries, and the post/page content editor. Apply `database/migrations/20261212203300_admin_media_storage_upload.sql` to the Supabase project so only authenticated admins can manage media.
