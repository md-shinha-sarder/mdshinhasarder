# Backend (`/backend`)

All server-side API handlers, dev middleware, SEO build generators, and edge functions live here:

- `api/` — Serverless route handlers (exposed on Vercel via root `/api/*.js` entrypoints)
- `dev-middleware.ts` — Vite local dev middleware plugin serving `/api/*` & dynamic XML sitemaps
- `scripts/` — Production build pipeline (`build.js`), image manifest prep (`prepare_seo_images.js`), sitemap & RSS/Atom generators
- `edge-functions/` — Supabase Edge Functions (`feed`, `fetch-posts`, `fetch-videos`, `ping-indexing`)
