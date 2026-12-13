# MD. Shinha Sarder

Vite + React single-page website deployed to Cloudflare Workers. The build preserves the existing `/p/*.html` SEO pages, `/images/` media URLs, sitemaps, RSS/Atom feeds, and the canonical `https://mdshinhasarder.com` domain.

## Project structure

- `frontend/` — React UI, pages, components, hooks, styles, and media/SEO utilities
- `worker/` — Cloudflare Worker API routes and route tests
- `backend/scripts/` — Build-time image manifest, sitemap, RSS/Atom, and SEO page generation
- `backend/edge-functions/` — Supabase Edge Functions
- `database/` — Supabase client, types, schemas, and migrations
- `public/` — Static assets, image manifests, SEO pages, and feeds

## Local development

Use Node.js 22.19 or newer and npm:

```bash
npm ci
cp .env.example .env.local
npm run dev
```

`npm run dev` starts Vite with the Cloudflare Vite plugin. The Worker APIs run in the local Workers runtime with hot reload. `npm run dev:worker` is an explicit alias.

## Build and preview

```bash
npm run build
npm run preview
```

The production build places the static site in `dist/client` and the Worker bundle plus generated Wrangler configuration in `dist/worker`. Use `npm run deploy:dry-run` to validate the deployment bundle without publishing it.

## Cloudflare deployment

1. Install Wrangler dependencies with `npm ci`.
2. Authenticate once from a terminal with `npx wrangler login`.
3. Check that the selected Cloudflare account is available with `npx wrangler whoami`.
4. Deploy with `npm run deploy`.
5. In Cloudflare, attach `mdshinhasarder.com` as a Worker Custom Domain. The domain’s DNS zone must be active in the same Cloudflare account.

For automatic deployments from GitHub, add repository secrets named `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The workflow deploys `main` and can also be started manually.

`wrangler.jsonc` contains only the public Supabase URL/key and canonical site URL. Do not put a Supabase service-role key in the browser or Wrangler vars. Admin-only Worker writes verify the Supabase session and `user_roles` admin permission, then write using the caller’s session token.

Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `SITE_URL=https://mdshinhasarder.com` in `.env.local` for local development and in the build environment for CI. Apply `database/migrations/20261212203300_admin_media_storage_upload.sql` in Supabase so authenticated admins can upload to the public `media` bucket.

Uploaded images are stored durably in Supabase Storage and served through canonical URLs such as `https://mdshinhasarder.com/images/<filename>`. `/api/images-list` combines the generated static manifest with uploaded media metadata, so the media picker and post/page editors continue to list them.
