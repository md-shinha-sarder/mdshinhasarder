#!/usr/bin/env node
/**
 * Production build pipeline for Cloudflare Pages and local development.
 * Runs Vite into dist/client, pre-generates Blogger-style /p/*.html static pages,
 * generates 404.html, and builds all Sitemaps and RSS/Atom Feeds.
 */
import { execSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

process.env.NODE_ENV = "production";

function run(command, desc) {
  console.log(`\n▶ [Build Pipeline] ${desc} (${command})...`);
  execSync(command, {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "production",
    },
  });
}

try {
  // 0. Prepare and host all SEO canonical images on mdshinhasarder.com/images/
  run("node backend/scripts/prepare_seo_images.js", "Preparing canonical SEO images on mdshinhasarder.com/images");

  // 1. Build the Pages static asset directory
  run("npm run build:vite", "Building Vite SPA bundle");

  // 2. Pre-generate physical static /p/*.html files and 404.html
  const distDir = path.resolve("dist", "client");
  const publicDir = path.resolve("public");
  const indexPath = path.join(distDir, "index.html");

  if (fs.existsSync(indexPath)) {
    const indexContent = fs.readFileSync(indexPath, "utf8");

    // A. Generate dist/404.html and public/404.html
    const notFoundHtml = indexContent
      .replace(/<title>.*?<\/title>/, "<title>404 - MD. Shinha Sarder</title>")
      .replace(/<meta property="og:title" content=".*?" \/>/, '<meta property="og:title" content="404 - MD. Shinha Sarder" />')
      .replace(/<meta name="twitter:title" content=".*?" \/>/, '<meta name="twitter:title" content="404 - MD. Shinha Sarder" />');

    fs.writeFileSync(path.join(distDir, "404.html"), notFoundHtml);
    fs.writeFileSync(path.join(publicDir, "404.html"), notFoundHtml);
    console.log("✔ Created dist/404.html & public/404.html");

    // B. Generate physical static files for /p/*.html with exact SEO Titles
    const pageTitles = {
      "gallery.html": "Gallery",
      "biography.html": "Biography",
      "about.html": "Biography",
      "skills.html": "Skills",
      "projects.html": "Projects",
      "publication.html": "Publications",
      "publications.html": "Publications",
      "books.html": "Books",
      "songs.html": "Songs",
      "music.html": "Songs",
      "posts.html": "Blog",
      "blog.html": "Blog",
    };

    const distPDir = path.join(distDir, "p");
    const publicPDir = path.join(publicDir, "p");
    fs.mkdirSync(distPDir, { recursive: true });
    fs.mkdirSync(publicPDir, { recursive: true });

    for (const [pageName, titleName] of Object.entries(pageTitles)) {
      const pageTitle = `${titleName} - MD. Shinha Sarder`;
      const customizedHtml = indexContent
        .replace(/<title>.*?<\/title>/, `<title>${pageTitle}</title>`)
        .replace(/<meta property="og:title" content=".*?" \/>/, `<meta property="og:title" content="${pageTitle}" />`)
        .replace(/<meta name="twitter:title" content=".*?" \/>/, `<meta name="twitter:title" content="${pageTitle}" />`);

      fs.writeFileSync(path.join(distPDir, pageName), customizedHtml);
      fs.writeFileSync(path.join(publicPDir, pageName), customizedHtml);
    }
    console.log(`✔ Pre-rendered ${Object.keys(pageTitles).length} physical /p/*.html static files with custom SEO titles into dist/p/ & public/p/`);
  }

  // 3. Generate SEO Sitemaps and Feeds (into both public/ and dist/)
  run("node backend/scripts/build_sitemap_rss.js dist/client", "Generating SEO Sitemaps and RSS/Atom feeds");

  // Pages Advanced Mode requires its module Worker beside the static assets.
  run(
    "npx esbuild worker/index.ts --bundle --format=esm --target=es2022 --outfile=dist/client/_worker.js",
    "Bundling Cloudflare Pages Advanced Mode Worker"
  );

  console.log("\n✔ [Build Pipeline] Cloudflare Pages production build completed successfully!\n");
} catch (err) {
  console.error("\n✖ [Build Pipeline] Build failed:", err.message);
  process.exit(1);
}
