# MD. Shinha Sarder

Vite + React website deployed to **Cloudflare Pages**. The build preserves the existing public site, `/p/*.html` SEO pages, `/images/` URLs, sitemaps, RSS/Atom feeds, and canonical domain `https://mdshinhasarder.com`.

## Project structure

- `frontend/` — React UI, pages, components, hooks, styles, and media/SEO utilities
- `worker/` — API and media routes bundled as Cloudflare Pages Advanced Mode `_worker.js`
- `backend/scripts/` — Build-time image manifest, sitemap, RSS/Atom, and SEO page generation
- `backend/edge-functions/` — Supabase Edge Functions
- `database/` — Supabase client, types, schemas, and migrations
- `public/` — Static assets, image manifests, SEO pages, and feeds

## Local development

Use Node.js 22.19 or newer:

```bash
npm ci
cp .env.example .env.local
npm run dev
```

`npm run dev` builds the Pages output and starts the app with Wrangler Pages Dev at `http://localhost:8788`. This runs the actual Pages Advanced Mode Worker locally, including API routes and static assets.

## Build and preview

```bash
npm run build
npm run preview
```

The Pages build output is `dist/client`. It includes the static website, generated SEO files, and the bundled `_worker.js` Pages Advanced Mode Worker. The Worker uses Pages' built-in `ASSETS` binding for static files; uploaded images and metadata remain durably stored in Supabase.

The production build writes route-specific metadata for public pages and published posts, plus canonical post URLs, image/video sitemaps, and RSS/Atom feeds. The Pages Worker refreshes the main, image, and video sitemaps from currently published Supabase posts/pages and uploaded media whenever crawlers request them; shared-cache headers allow a five-minute freshness window. Submit `https://mdshinhasarder.com/sitemap-index.xml` in Google Search Console after deployment; verify the domain there using its DNS TXT record. Search engines determine crawling, indexing, and rankings independently, so no code or hosting configuration can guarantee a #1 position.

## First-time Cloudflare Pages setup

1. Authenticate with `npx wrangler login` and confirm the account using `npx wrangler whoami`.
2. Create the Pages project once: `npx wrangler pages project create mdshinhasarder --production-branch main`. This repository uses GitHub Actions with Wrangler direct upload; do not connect the same project to Cloudflare Git integration. If a Pages project already exists for this site, use its exact name instead and update the deploy command/workflow to match.
3. Add both `mdshinhasarder.com` and `www.mdshinhasarder.com` under **Workers & Pages → mdshinhasarder → Custom domains**. Their DNS zone must be active in the same Cloudflare account. The Pages Worker redirects `www` and `*.pages.dev` requests to `https://mdshinhasarder.com`, preserving the path and query string.
4. For GitHub Actions deployment, add repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Pushes to `main` run `npm run build` and deploy `dist/client` to Pages; other changes do not publish production.
5. Apply `database/migrations/20261212203300_admin_media_storage_upload.sql` in Supabase so authenticated admins can upload to the public `media` bucket.

The repository's `wrangler.jsonc` is the Pages configuration source of truth. It sets the Pages output directory, compatibility date, canonical site URL, and public Supabase configuration. Do not put a Supabase service-role key in the browser or Pages variables. Admin media writes verify the Supabase session and admin role before using the caller's token.

Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `SITE_URL=https://mdshinhasarder.com` in `.env.local` for local builds. Uploaded photos use canonical URLs such as `https://mdshinhasarder.com/images/<filename>` and are stored in Supabase Storage; `/api/images-list` combines static manifest images and uploaded-media metadata for the admin media picker and post/page editors.
