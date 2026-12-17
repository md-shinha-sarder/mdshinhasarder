#!/usr/bin/env node
/**
 * Production build pipeline for Cloudflare Pages and local development.
 * Runs Vite into dist/client, pre-generates Blogger-style /p/*.html static pages,
 * generates 404.html, and builds all Sitemaps and RSS/Atom Feeds.
 */
import { execSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import https from "node:https";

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
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "https://hpnndbmyibbgrlskskyt.supabase.co").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7";

function fetchJson(url, headers = {}) {
  return new Promise((resolve) => {
    try {
      const req = https.get(url, { headers, timeout: 8000 }, (res) => {
        let raw = "";
        res.on("data", (chunk) => { raw += chunk; });
        res.on("end", () => {
          try {
            resolve(res.statusCode === 200 ? JSON.parse(raw) : null);
          } catch {
            resolve(null);
          }
        });
      });
      req.on("error", () => resolve(null));
      req.on("timeout", () => { req.destroy(); resolve(null); });
    } catch {
      resolve(null);
    }
  });
}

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

function withSeoMetadata(html, { title, description, canonical, image, imageAlt = title, type = "website", robots = "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" }) {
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
    `<meta property="og:type" content="${type}" />\n    <meta property="og:locale" content="en_US" />\n    <meta property="og:image" content="${safeImage}" />\n    <meta property="og:image:secure_url" content="${safeImage}" />\n    <meta property="og:image:alt" content="${safeImageAlt}" />`
  );
  result = result.replace(/<meta\s+name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  result = result.replace(/<meta\s+name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${safeDescription}" />`);
  result = result.replace(/<meta\s+name=["']twitter:image["'][^>]*>/i, `<meta name="twitter:image" content="${safeImage}" />`);
  result = result.replace(/<meta\s+name=["']twitter:image:alt["'][^>]*>/i, `<meta name="twitter:image:alt" content="${safeImageAlt}" />`);
  if (robots) {
    result = result.replace(/<meta\s+name=["']robots["'][^>]*>/i, `<meta name="robots" content="${robots}" />`);
    result = result.replace(/<meta\s+name=["']googlebot["'][^>]*>/i, `<meta name="googlebot" content="${robots}" />`);
    result = result.replace(/<meta\s+name=["']bingbot["'][^>]*>/i, `<meta name="bingbot" content="${robots}" />`);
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

    const routeSchemas = {
      "/posts": { "@type": "Blog", name: "Posts - MD. Shinha Sarder" },
      "/gallery": { "@type": "ImageGallery", name: "Gallery - MD. Shinha Sarder" },
      "/biography": { "@type": "AboutPage", name: "Biography - MD. Shinha Sarder" },
      "/books": { "@type": "CollectionPage", name: "Books - MD. Shinha Sarder" },
      "/songs": { "@type": "CollectionPage", name: "Music - MD. Shinha Sarder" },
      "/publications": { "@type": "CollectionPage", name: "Publications - MD. Shinha Sarder" },
      "/skills": { "@type": "WebPage", name: "Skills - MD. Shinha Sarder" },
      "/projects": { "@type": "CollectionPage", name: "Projects - MD. Shinha Sarder" },
    };

    const injectRouteSchemas = (html, page, canonical) => {
      if (page.route === "/") return html;
      const schemaBase = routeSchemas[page.route] || { "@type": "WebPage", name: page.title };
      const pageSchema = {
        "@context": "https://schema.org",
        ...schemaBase,
        url: canonical,
        description: page.description,
        author: { "@type": "Person", name: "MD. Shinha Sarder", url: `${SITE_URL}/biography` },
        isAccessibleForFree: true,
      };
      const crumbName = page.title.replace(/\s*-\s*MD\. Shinha Sarder$/, "");
      const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: crumbName, item: canonical },
        ],
      };
      const scripts =
        `<script type="application/ld+json">${JSON.stringify(pageSchema).replace(/</g, "\\u003c")}</script>\n  ` +
        `<script type="application/ld+json">${JSON.stringify(breadcrumbSchema).replace(/</g, "\\u003c")}</script>`;
      return html.replace("</head>", `${scripts}\n  </head>`);
    };

    for (const page of pageMetadata) {
      const canonical = `${SITE_URL}${page.route === "/" ? "/" : page.route}`;
      const sourceHtml = page.route === "/" ? indexContent : withoutHomepageProfileSchema(indexContent);
      const html = injectRouteSchemas(
        withSeoMetadata(sourceHtml, {
          ...page,
          canonical,
          image: `${SITE_URL}/profile.webp`,
          type: page.route === "/" ? "profile" : "website",
        }),
        page,
        canonical
      );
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
      const canonical = `${SITE_URL}${alias.canonicalRoute}`;
      writeRouteHtml(
        distDir,
        alias.route,
        injectRouteSchemas(
          withSeoMetadata(withoutHomepageProfileSchema(indexContent), {
            ...page,
            canonical,
            image: `${SITE_URL}/profile.webp`,
          }),
          page,
          canonical
        )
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

    // Also pre-render custom published pages from Supabase + pages-sync.json
    const customPageMap = new Map();
    const liveCustomPages = await fetchJson(
      `${SUPABASE_URL}/rest/v1/pages?select=slug,title,content,cover_url,images,created_at,updated_at&status=eq.published&limit=200`,
      { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, Accept: "application/json" }
    );
    if (Array.isArray(liveCustomPages)) {
      for (const p of liveCustomPages) {
        if (p?.slug) customPageMap.set(String(p.slug).toLowerCase().replace(/\.html?$/, ""), p);
      }
    }
    const pagesSyncPath = path.join(publicDir, "pages-sync.json");
    if (fs.existsSync(pagesSyncPath)) {
      try {
        const syncedPages = JSON.parse(fs.readFileSync(pagesSyncPath, "utf8"));
        if (Array.isArray(syncedPages)) {
          for (const p of syncedPages) {
            if (!p?.slug || p.status === "draft") continue;
            const key = String(p.slug).toLowerCase().replace(/\.html?$/, "");
            if (!customPageMap.has(key)) customPageMap.set(key, p);
          }
        }
      } catch {
        // ignore pages-sync.json parse failure
      }
    }
    let customRenderedCount = 0;
    for (const [slugKey, page] of customPageMap.entries()) {
      const fileName = `${slugKey}.html`;
      if (Object.prototype.hasOwnProperty.call(pageTitles, fileName)) continue;
      const pageTitleText = `${page.title || slugKey} - MD. Shinha Sarder`;
      const description = plainText(page.content || page.title).slice(0, 160) || `${page.title || slugKey} by MD. Shinha Sarder.`;
      const firstImg = page.cover_url || page.image || (Array.isArray(page.images) && page.images[0]) || `${SITE_URL}/profile.webp`;
      const image = /^https?:\/\//i.test(firstImg)
        ? firstImg
        : `${SITE_URL}${firstImg.startsWith("/") ? firstImg : "/profile.webp"}`;
      const canonical = `${SITE_URL}/p/${encodeURIComponent(slugKey)}.html`;
      const pageHtml = withSeoMetadata(withoutHomepageProfileSchema(indexContent), {
        title: pageTitleText,
        description,
        canonical,
        image,
      });
      const webPageSchema = {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: pageTitleText,
        description,
        url: canonical,
        primaryImageOfPage: { "@type": "ImageObject", url: image, contentUrl: image },
        author: { "@type": "Person", name: "MD. Shinha Sarder", url: `${SITE_URL}/biography` },
      };
      const outputPageHtml = pageHtml.replace(
        "</head>",
        `<script type="application/ld+json">${JSON.stringify(webPageSchema).replace(/</g, "\\u003c")}</script>\n  </head>`
      );
      fs.writeFileSync(path.join(distPDir, fileName), outputPageHtml);
      fs.writeFileSync(path.join(publicPDir, fileName), outputPageHtml);
      customRenderedCount += 1;
    }
    console.log(`✔ Pre-rendered ${Object.keys(pageTitles).length + customRenderedCount} physical /p/*.html static files with custom SEO titles into dist/p/ & public/p/`);

    // Generate static document heads for every published post (live Supabase + posts-sync.json).
    const postMap = new Map();
    const livePosts = await fetchJson(
      `${SUPABASE_URL}/rest/v1/posts?select=slug,title,excerpt,content,cover_url,seo_title,seo_description,published_at,created_at,updated_at&status=eq.published&order=published_at.desc&limit=1000`,
      { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, Accept: "application/json" }
    );
    if (Array.isArray(livePosts)) {
      for (const p of livePosts) {
        if (p?.slug) postMap.set(String(p.slug).toLowerCase(), p);
      }
    }

    const postsPath = path.join(publicDir, "posts-sync.json");
    if (fs.existsSync(postsPath)) {
      const posts = JSON.parse(fs.readFileSync(postsPath, "utf8"));
      if (Array.isArray(posts)) {
        for (const p of posts) {
          if (!p?.slug || p.status === "draft" || p.status === "archived") continue;
          const key = String(p.slug).toLowerCase();
          if (!postMap.has(key)) postMap.set(key, p);
        }
      }
    }

    let generatedPostPages = 0;
    for (const post of postMap.values()) {
      const canonical = postCanonical(post);
      const title = post.seo_title?.trim() || `${post.title || "Article"} - MD. Shinha Sarder`;
      const description = plainText(post.seo_description || post.excerpt || post.content).slice(0, 160);
      const rawImg = post.cover_url || post.image || "";
      const image = /^https?:\/\//i.test(rawImg)
        ? rawImg
        : `${SITE_URL}${rawImg.startsWith("/") ? rawImg : "/profile.webp"}`;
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
        headline: (post.title || title).slice(0, 110),
        description,
        image: [{ "@type": "ImageObject", url: image, contentUrl: image, caption: post.title || title }],
        datePublished: post.published || post.published_at || post.created_at,
        dateModified: post.updated || post.updated_at || post.published || post.published_at || post.created_at,
        author: { "@type": "Person", name: "MD. Shinha Sarder", url: `${SITE_URL}/biography` },
        publisher: {
          "@type": "Organization",
          name: "MD. Shinha Sarder",
          logo: { "@type": "ImageObject", url: `${SITE_URL}/images/site-logo.png` },
        },
        isAccessibleForFree: true,
        mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
      };
      const breadcrumbSchema = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/posts` },
          { "@type": "ListItem", position: 3, name: post.title || title, item: canonical },
        ],
      };
      const schemaScript =
        `<script type="application/ld+json">${JSON.stringify(articleSchema).replace(/</g, "\\u003c")}</script>\n  ` +
        `<script type="application/ld+json">${JSON.stringify(breadcrumbSchema).replace(/</g, "\\u003c")}</script>`;
      const outputHtml = articleHtml.replace("</head>", `${schemaScript}\n  </head>`);
      const postPath = new URL(canonical).pathname;
      const outputPath = path.join(distDir, `${postPath.replace(/^\/+/, "")}.html`);
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, outputHtml, "utf8");
      generatedPostPages += 1;
    }
    console.log(`✔ Generated ${generatedPostPages} static SEO documents for published posts`);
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
