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

const SITE_URL = (process.env.SITE_URL || "https://mdshinhasarder.com").replace(/\/+$/, "");

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function plainText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function postCanonical(post) {
  const dateFromUrl = post.url?.match(/\/(\d{4})\/(\d{2})\//);
  const dateFromPublished = String(post.published || post.published_at || "").match(/^(\d{4})-(\d{2})/);
  const date = dateFromUrl || dateFromPublished;
  return date
    ? `${SITE_URL}/${date[1]}/${date[2]}/${encodeURIComponent(post.slug)}`
    : `${SITE_URL}/post/${encodeURIComponent(post.slug)}`;
}

function withSeoMetadata(html, { title, description, canonical, image, imageAlt = title, type = "website", robots }) {
  const safeTitle = escapeHtml(title);
  const safeDescription = escapeHtml(description);
  const safeImage = escapeHtml(image);
  const safeImageAlt = escapeHtml(imageAlt);
  const safeCanonical = escapeHtml(canonical);
  let result = html.replace(/<title>.*?<\/title>/i, `<title>${safeTitle}</title>`);
  result = result.replace(/<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${safeDescription}" />`);
  if (canonical) {
    result = result.replace(/<link\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${safeCanonical}" />`);
  }
  result = result.replace(/<meta\s+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`);
  result = result.replace(/<meta\s+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${safeDescription}" />`);
  if (canonical) {
    result = result.replace(/<meta\s+property=["']og:url["'][^>]*>/i, `<meta property="og:url" content="${safeCanonical}" />`);
  } else {
    result = result.replace(/<meta\s+property=["']og:url["'][^>]*>\s*/i, "");
  }
  result = result.replace(/<meta\s+property=["']og:type["'][^>]*>/i, `<meta property="og:type" content="${type}" />`);
  result = result.replace(/<meta\s+property=["']og:image(?::[^"']+)?["'][^>]*>\s*/gi, "");
  result = result.replace(
    /<meta\s+property=["']og:type["'][^>]*>/i,
    `<meta property="og:type" content="${type}" />\n    <meta property="og:image" content="${safeImage}" />\n    <meta property="og:image:alt" content="${safeImageAlt}" />`
  );
  result = result.replace(/<meta\s+name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  result = result.replace(/<meta\s+name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${safeDescription}" />`);
  result = result.replace(/<meta\s+name=["']twitter:image["'][^>]*>/i, `<meta name="twitter:image" content="${safeImage}" />`);
  result = result.replace(/<meta\s+name=["']twitter:image:alt["'][^>]*>/i, `<meta name="twitter:image:alt" content="${safeImageAlt}" />`);
  if (robots) {
    result = result.replace(/<meta\s+name=["']robots["'][^>]*>/i, `<meta name="robots" content="${robots}" />`);
  }
  return result;
}

function writeRouteHtml(distDir, route, html) {
  const normalizedRoute = route.replace(/^\/+|\/+$/g, "");
  const outputPath = path.join(distDir, normalizedRoute ? `${normalizedRoute}.html` : "index.html");
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, html, "utf8");
}

function withoutHomepageProfileSchema(html) {
  const result = html.replace(
    /[ \t]*<script\s+type=["']application\/ld\+json["']>([\s\S]*?)<\/script>/gi,
    (script, json) => {
      try {
        return JSON.parse(json)["@type"] === "ProfilePage" ? "" : script;
      } catch {
        return script;
      }
    }
  );
  return result.replace(/\n[ \t]+\n/g, "\n\n");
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
    const pageMetadata = [
      { route: "/", title: "MD. Shinha Sarder", description: "Official website of MD. Shinha Sarder, featuring his biography, articles, books, music, projects, and photo gallery." },
      { route: "/posts", title: "Posts - MD. Shinha Sarder", description: "Read articles and updates by MD. Shinha Sarder on technology, creative work, music, and research." },
      { route: "/gallery", title: "Gallery - MD. Shinha Sarder", description: "Photos and visual work from MD. Shinha Sarder, including projects, publications, music, and events." },
      { route: "/biography", title: "Biography - MD. Shinha Sarder", description: "Biography and background of MD. Shinha Sarder, including his education, work, and creative interests." },
      { route: "/books", title: "Books - MD. Shinha Sarder", description: "Explore books and publications by author MD. Shinha Sarder." },
      { route: "/songs", title: "Music - MD. Shinha Sarder", description: "Listen to music and view official video releases by MD. Shinha Sarder." },
      { route: "/publications", title: "Publications - MD. Shinha Sarder", description: "Research and creative publications by MD. Shinha Sarder." },
      { route: "/skills", title: "Skills - MD. Shinha Sarder", description: "Explore the skills and areas of work of MD. Shinha Sarder." },
      { route: "/projects", title: "Projects - MD. Shinha Sarder", description: "Projects and technology work by MD. Shinha Sarder." },
    ];

    // A. Generate dist/404.html and public/404.html
    const notFoundHtml = withSeoMetadata(withoutHomepageProfileSchema(indexContent), {
      title: "404 - Page Not Found | MD. Shinha Sarder",
      description: "The page you requested could not be found.",
      image: `${SITE_URL}/profile.webp`,
      robots: "noindex, follow",
    });

    fs.writeFileSync(path.join(distDir, "404.html"), notFoundHtml);
    fs.writeFileSync(path.join(publicDir, "404.html"), notFoundHtml);
    console.log("✔ Created dist/404.html & public/404.html");

    for (const page of pageMetadata) {
      const canonical = `${SITE_URL}${page.route === "/" ? "/" : page.route}`;
      const sourceHtml = page.route === "/" ? indexContent : withoutHomepageProfileSchema(indexContent);
      const html = withSeoMetadata(sourceHtml, {
        ...page,
        canonical,
        image: `${SITE_URL}/profile.webp`,
      });
      writeRouteHtml(distDir, page.route, html);
    }

    const routeAliases = [
      { route: "/about", canonicalRoute: "/biography" },
      { route: "/blog", canonicalRoute: "/posts" },
      { route: "/music", canonicalRoute: "/songs" },
      { route: "/publication", canonicalRoute: "/publications" },
    ];
    for (const alias of routeAliases) {
      const page = pageMetadata.find((item) => item.route === alias.canonicalRoute);
      if (!page) continue;
      writeRouteHtml(
        distDir,
        alias.route,
        withSeoMetadata(withoutHomepageProfileSchema(indexContent), {
          ...page,
          canonical: `${SITE_URL}${alias.canonicalRoute}`,
          image: `${SITE_URL}/profile.webp`,
        })
      );
    }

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
      const canonicalRoute = titleName === "Blog" ? "/posts" : `/${titleName.toLowerCase()}`;
      const page = pageMetadata.find((item) => item.route === canonicalRoute);
      const customizedHtml = withSeoMetadata(withoutHomepageProfileSchema(indexContent), {
        title: pageTitle,
        description: page?.description || `${titleName} by MD. Shinha Sarder.`,
        canonical: `${SITE_URL}${canonicalRoute}`,
        image: `${SITE_URL}/profile.webp`,
      });

      fs.writeFileSync(path.join(distPDir, pageName), customizedHtml);
      fs.writeFileSync(path.join(publicPDir, pageName), customizedHtml);
    }
    console.log(`✔ Pre-rendered ${Object.keys(pageTitles).length} physical /p/*.html static files with custom SEO titles into dist/p/ & public/p/`);

    // Generate static document heads for every published post. React still renders
    // the page, while crawlers and link previews receive its metadata immediately.
    const postsPath = path.join(publicDir, "posts-sync.json");
    if (fs.existsSync(postsPath)) {
      const posts = JSON.parse(fs.readFileSync(postsPath, "utf8"));
      if (Array.isArray(posts)) {
        let generatedPostPages = 0;
        for (const post of posts) {
          if (!post?.slug || post.status === "draft") continue;
          const canonical = postCanonical(post);
          const title = post.seo_title?.trim() || `${post.title || "Article"} | MD. Shinha Sarder`;
          const description = plainText(post.seo_description || post.excerpt || post.content).slice(0, 160);
          const image = /^https?:\/\//i.test(post.image || "")
            ? post.image
            : `${SITE_URL}${post.image?.startsWith("/") ? post.image : "/profile.webp"}`;
          const articleHtml = withSeoMetadata(withoutHomepageProfileSchema(indexContent), {
            title,
            description,
            canonical,
            image,
            type: "article",
          });
          const articleSchema = {
            "@context": "https://schema.org",
            "@type": "BlogPosting",
            headline: post.title || title,
            description,
            image,
            datePublished: post.published || post.published_at,
            dateModified: post.updated || post.updated_at || post.published || post.published_at,
            author: { "@type": "Person", name: "MD. Shinha Sarder", url: `${SITE_URL}/biography` },
            mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
          };
          const schemaScript = `<script type="application/ld+json">${JSON.stringify(articleSchema).replace(/</g, "\\u003c")}</script>`;
          const outputHtml = articleHtml.replace("</head>", `${schemaScript}\n  </head>`);
          const postPath = new URL(canonical).pathname;
          const outputPath = path.join(distDir, `${postPath.replace(/^\/+/, "")}.html`);
          fs.mkdirSync(path.dirname(outputPath), { recursive: true });
          fs.writeFileSync(outputPath, outputHtml, "utf8");
          generatedPostPages += 1;
        }
        console.log(`✔ Generated ${generatedPostPages} static SEO documents for published posts`);
      }
    }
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
