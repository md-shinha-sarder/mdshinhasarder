# Welcome to your Lovable project

TODO: Document your project here

# MD. Shinha Sarder

Vite + React single-page website deployed on Vercel.

## Local development

```bash
npm ci
cp .env.example .env.local
npm run dev
```

## Production build

```bash
npm run build
npm run preview
```

The build creates `dist/`, generates static SEO pages, sitemaps, and RSS/Atom feeds.

## Vercel

Use these project settings:

- Framework preset: `Vite`
- Build command: `npm run build`
- Output directory: `dist`
- Install command: `npm ci`

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel Project Settings → Environment Variables for every required environment.

Cloudinary variables are optional unless Cloudinary-hosted images are enabled.
