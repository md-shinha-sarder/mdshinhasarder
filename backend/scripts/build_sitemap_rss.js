#!/usr/bin/env node
/**
 * scripts/build_sitemap_rss.js
 * Node.js SEO & feed builder for the Cloudflare Workers static asset bundle.
 * Runs during the production build without requiring Python.
 */
import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import { generateImageSitemap } from "./generate_image_sitemap.js";

const SITE_URL = (
  process.env.SITE_URL ||
  "https://mdshinhasarder.com"
).replace(/\/+$/, "");
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://hpnndbmyibbgrlskskyt.supabase.co";
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7";

const STATIC_ROUTES = [
  { loc: "/" },
  { loc: "/posts" },
  { loc: "/gallery" },
  { loc: "/biography" },
  { loc: "/books" },
  { loc: "/songs" },
  { loc: "/publications" },
  { loc: "/skills" },
  { loc: "/projects" },
];

const xmlEscape = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&apos;");

function canonicalPostUrl(post) {
  const dateFromUrl = post.url?.match(/\/(\d{4})\/(\d{2})\//);
  const dateFromPublished = String(post.published_at || post.published || "").match(/^(\d{4})-(\d{2})/);
  const date = dateFromUrl || dateFromPublished;
  const slug = encodeURIComponent(post.slug);
  return date ? `${SITE_URL}/${date[1]}/${date[2]}/${slug}` : `${SITE_URL}/post/${slug}`;
}

function stripHtml(value) {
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

function buildVideoSitemap(posts) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">',
  ];
  const videoPattern = /youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})|youtu\.be\/([\w-]{11})|youtube\.com\/watch\?v=([\w-]{11})/gi;

  for (const post of posts) {
    if (!post.slug || !post.content) continue;
    const videoIds = new Set();
    for (const match of post.content.matchAll(videoPattern)) {
      videoIds.add(match[1] || match[2] || match[3]);
    }
    const description = stripHtml(post.excerpt || post.content).slice(0, 500);
    for (const videoId of videoIds) {
      lines.push(
        `  <url>\n    <loc>${xmlEscape(canonicalPostUrl(post))}</loc>\n    <video:video>\n      <video:thumbnail_loc>https://i.ytimg.com/vi/${videoId}/hqdefault.jpg</video:thumbnail_loc>\n      <video:title>${xmlEscape(post.title || "Video by MD. Shinha Sarder")}</video:title>\n      <video:description>${xmlEscape(description || post.title || "Video by MD. Shinha Sarder")}</video:description>\n      <video:player_loc>https://www.youtube.com/embed/${videoId}</video:player_loc>\n    </video:video>\n  </url>`
      );
    }
  }
  lines.push("</urlset>");
  return lines.join("\n");
}

function fetchJson(url, headers = {}) {
  return new Promise((resolve) => {
    try {
      const req = https.get(url, { headers, timeout: 8000 }, (res) => {
        let raw = "";
        res.on("data", (chunk) => { raw += chunk; });
        res.on("end", () => {
          try {
            resolve(JSON.parse(raw));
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

async function getPosts() {
  // 1. Check local pre-synced posts
  try {
    const syncPath = path.resolve("public", "posts-sync.json");
    if (fs.existsSync(syncPath)) {
      const parsed = JSON.parse(fs.readFileSync(syncPath, "utf-8"));
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((p) => p.status !== "draft" && p.status !== "archived").map((p) => ({
          slug: p.slug,
          title: p.title,
          excerpt: p.excerpt,
          content: p.content,
          url: p.url,
          image: p.image,
          seo_title: p.seo_title,
          seo_description: p.seo_description,
          cover_url: p.image,
          published_at: p.published,
          created_at: p.published,
          updated_at: p.updated,
        }));
      }
    }
  } catch {}

  // 2. Supabase DB
  const supabaseUrl = `${SUPABASE_URL}/rest/v1/posts?select=slug,title,excerpt,published_at,created_at,updated_at,cover_url,content,url,seo_title,seo_description&status=eq.published&order=published_at.desc&limit=1000`;
  const res = await fetchJson(supabaseUrl, {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${SUPABASE_KEY}`,
    Accept: "application/json",
  });
  if (Array.isArray(res) && res.length > 0) {
    return res;
  }

  // 3. Edge function fallback
  const edgeRes = await fetchJson("https://ihegjzwlvthfqwredssj.supabase.co/functions/v1/fetch-posts?type=posts");
  if (edgeRes?.posts && Array.isArray(edgeRes.posts) && edgeRes.posts.length > 0) {
    return edgeRes.posts.map((p) => ({
      slug: p.slug,
      title: p.title,
      excerpt: p.excerpt,
      cover_url: p.image,
      published_at: p.published,
      created_at: p.published,
    }));
  }

  // 4. Blogger fallback
  const bloggerUrl = "https://shinhaauthor.blogspot.com/feeds/posts/default?alt=json&max-results=50";
  const bRes = await fetchJson(bloggerUrl);
  if (bRes?.feed?.entry) {
    return bRes.feed.entry.map((e) => {
      const title = e?.title?.$t || "";
      const published = e?.published?.$t || "";
      let slug = "";
      for (const l of e?.link || []) {
        if (l?.rel === "alternate") {
          const m = (l.href || "").match(/blogspot\.com\/(\d{4}\/\d{2}\/[^/?#]+(?:\.html)?)/);
          slug = m ? m[1].replace(".html", "") : (l.href || "").split("/").pop().replace(".html", "");
          break;
        }
      }
      return {
        slug,
        title,
        excerpt: (e?.summary?.$t || title).slice(0, 200),
        published_at: published,
        created_at: published,
      };
    }).filter((p) => p.slug && p.title);
  }

  return [];
}

async function main() {
  const outDir = process.argv[2] || "dist";
  const posts = await getPosts();
  const nowIso = new Date().toISOString().split("T")[0];

  // 1. Main Sitemap. Keep only indexable canonical documents (no aliases or fragments).
  const sitemapLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  for (const route of STATIC_ROUTES) {
    sitemapLines.push(`  <url><loc>${xmlEscape(`${SITE_URL}${route.loc}`)}</loc></url>`);
  }
  const seenPostUrls = new Set();
  for (const post of posts) {
    if (!post.slug) continue;
    const loc = canonicalPostUrl(post);
    if (seenPostUrls.has(loc)) continue;
    seenPostUrls.add(loc);
    const lastmod = (post.updated_at || post.published_at || nowIso).split("T")[0];
    sitemapLines.push(`  <url><loc>${xmlEscape(loc)}</loc><lastmod>${xmlEscape(lastmod)}</lastmod></url>`);
  }
  sitemapLines.push("</urlset>");
  const sitemapXml = sitemapLines.join("\n");

  // 2. Image Sitemap generated from real local assets and published content.
  let imageXml = "";
  try {
    const res = await generateImageSitemap();
    imageXml = res.xml;
  } catch (imgErr) {
    console.warn("[SEO Script] generateImageSitemap fallback:", imgErr.message);
    const sitemapLines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ];
    for (const r of STATIC_ROUTES) {
      sitemapLines.push(`  <url><loc>${xmlEscape(`${SITE_URL}${r.loc}`)}</loc></url>`);
    }
    for (const p of posts) {
      if (!p.slug) continue;
      const lastmod = (p.updated_at || p.published_at || nowIso).split("T")[0];
      sitemapLines.push(`  <url><loc>${xmlEscape(canonicalPostUrl(p))}</loc><lastmod>${xmlEscape(lastmod)}</lastmod></url>`);
    }
    sitemapLines.push("</urlset>");
    imageXml = sitemapLines.join("\n");
  }

  // 3. Empty legacy News Sitemap; this site is not currently publishing Google News items.
  const newsLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">',
  ];
  newsLines.push("</urlset>");
  const newsXml = newsLines.join("\n");

  // 4. Video Sitemap only lists actual videos embedded in published posts.
  const videoXml = buildVideoSitemap(posts);

  // 5. Sitemap Index
  const sitemapIndex = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    `  <sitemap><loc>${SITE_URL}/sitemap.xml</loc><lastmod>${nowIso}</lastmod></sitemap>`,
    `  <sitemap><loc>${SITE_URL}/image-sitemap.xml</loc><lastmod>${nowIso}</lastmod></sitemap>`,
    `  <sitemap><loc>${SITE_URL}/video-sitemap.xml</loc><lastmod>${nowIso}</lastmod></sitemap>`,
    '</sitemapindex>',
  ].join("\n");

  // 6. RSS & Atom
  const rfcDate = new Date().toUTCString();
  const rssLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>MD. Shinha Sarder</title>',
    `    <link>${SITE_URL}</link>`,
    '    <description>Founder &amp; CEO of IT Tech BD and Biostar TV World. Articles, technology insights and publications by MD. Shinha Sarder.</description>',
    '    <language>en-US</language>',
    `    <lastBuildDate>${rfcDate}</lastBuildDate>`,
    `    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml"/>`,
  ];

  for (const p of posts.slice(0, 20)) {
    const title = (p.title || "Article").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const desc = (p.excerpt || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    rssLines.push(
      `    <item>\n      <title>${title}</title>\n      <link>${xmlEscape(canonicalPostUrl(p))}</link>\n      <guid>${xmlEscape(canonicalPostUrl(p))}</guid>\n      <description>${desc}</description>\n    </item>`
    );
  }
  rssLines.push("  </channel>\n</rss>");
  const rssXml = rssLines.join("\n");

  // Atom Feed
  const atomLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    '  <title>MD. Shinha Sarder</title>',
    `  <link href="${SITE_URL}/" />`,
    `  <link href="${SITE_URL}/atom.xml" rel="self" />`,
    `  <updated>${new Date().toISOString()}</updated>`,
    '  <id>https://mdshinhasarder.com/</id>',
    '  <author><name>MD. Shinha Sarder</name></author>',
  ];
  for (const p of posts.slice(0, 15)) {
    const title = (p.title || "Article").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const desc = (p.excerpt || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const updated = (p.updated_at || p.published_at || new Date().toISOString());
    atomLines.push(
      `  <entry>\n    <title>${title}</title>\n    <link href="${xmlEscape(canonicalPostUrl(p))}" />\n    <id>${xmlEscape(canonicalPostUrl(p))}</id>\n    <updated>${updated}</updated>\n    <summary>${desc}</summary>\n  </entry>`
    );
  }
  atomLines.push('</feed>');
  const atomXml = atomLines.join("\n");

  // Write to public and outDir
  const targets = ["public", outDir];
  for (const dir of targets) {
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "sitemap.xml"), sitemapXml, "utf-8");
      fs.writeFileSync(path.join(dir, "sitemap-index.xml"), sitemapIndex, "utf-8");
      fs.writeFileSync(path.join(dir, "news-sitemap.xml"), newsXml, "utf-8");
      fs.writeFileSync(path.join(dir, "image-sitemap.xml"), imageXml, "utf-8");
      fs.writeFileSync(path.join(dir, "video-sitemap.xml"), videoXml, "utf-8");
      fs.writeFileSync(path.join(dir, "rss.xml"), rssXml, "utf-8");
      fs.writeFileSync(path.join(dir, "atom.xml"), atomXml, "utf-8");
    } catch (err) {
      console.warn(`[SEO Script] Could not write to ${dir}:`, err.message);
    }
  }
  console.log(`[SEO Script] Generated all Sitemaps (main, news, image, video, index) & Feeds (RSS, Atom) for targets: ${targets.join(", ")}`);
}

main().catch((err) => {
  console.warn("[SEO Script] Handled error:", err.message);
  process.exit(0); // Never break build
});
