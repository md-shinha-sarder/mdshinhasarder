# Backend (`/backend`)

Build-time SEO generators and Supabase Edge Functions live here. Runtime APIs are implemented in `worker/index.ts` for Cloudflare Workers.

- `scripts/` — Production build pipeline (`build.js`), image manifest prep (`prepare_seo_images.js`), sitemap & RSS/Atom generators
- `edge-functions/` — Supabase Edge Functions (`feed`, `fetch-posts`, `fetch-videos`, `ping-indexing`)
