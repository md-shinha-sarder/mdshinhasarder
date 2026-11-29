#!/usr/bin/env node
/**
 * Vercel production build pipeline.
 * Builds the Vite SPA, preserves the complete public data/assets directory,
 * generates static page shells and SEO feeds.
 */
import { execSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";

process.env.NODE_ENV = "production";

function run(command, desc) {
  console.log(`\n▶ [Build Pipeline] ${desc} (${command})...`);
  execSync(command, {
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "production" },
  });
}

try {
  run("node scripts/prepare_seo_images.js", "Preparing canonical SEO images");
  run("npx vite build", "Building Vite SPA bundle");

  const distDir = path.resolve("dist");
  const publicDir = path.resolve("public");
  const indexPath = path.join(distDir, "index.html");

  if (fs.existsSync(indexPath)) {
    const indexContent = fs.readFileSync(indexPath, "utf8");

    const notFoundHtml = indexContent
      .replace(/<title>.*?<\/title>/, "<title>404 - MD. Shinha Sarder</title>")
      .replace(/<meta property="og:title" content=".*?" \/>/, '<meta property="og:title" content="404 - MD. Shinha Sarder" />');

    fs.writeFileSync(path.join(distDir, "404.html"), notFoundHtml);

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
    fs.mkdirSync(distPDir, { recursive: true });

    for (const [pageName, titleName] of Object.entries(pageTitles)) {
      const pageTitle = `${titleName} - MD. Shinha Sarder`;
      const customizedHtml = indexContent
        .replace(/<title>.*?<\/title>/, `<title>${pageTitle}</title>`)
        .replace(/<meta property="og:title" content=".*?" \/>/, `<meta property="og:title" content="${pageTitle}" />`);

      fs.writeFileSync(path.join(distPDir, pageName), customizedHtml);
    }
  }

  run("node scripts/build_sitemap_rss.js dist", "Generating sitemaps and RSS/Atom feeds");

  console.log("\n✔ [Build Pipeline] Vercel production build completed successfully.\n");
} catch (err) {
  console.error("\n✖ [Build Pipeline] Build failed:", err.message);
  process.exit(1);
}
