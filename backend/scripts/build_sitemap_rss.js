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
  { loc: "/", priority: "1.0", changefreq: "daily" },
  { loc: "/posts", priority: "0.9", changefreq: "daily" },
  { loc: "/gallery", priority: "0.9", changefreq: "daily" },
  { loc: "/biography", priority: "0.9", changefreq: "monthly" },
  { loc: "/books", priority: "0.9", changefreq: "weekly" },
  { loc: "/songs", priority: "0.9", changefreq: "weekly" },
  { loc: "/publications", priority: "0.8", changefreq: "monthly" },
  { loc: "/skills", priority: "0.7", changefreq: "monthly" },
  { loc: "/projects", priority: "0.8", changefreq: "monthly" },
];

const OFFICIAL_SONG_VIDEOS = [
  { id: "dQMyeL9CDks", title: "No Stars Heard Our Pain — MD. Shinha Sarder", description: "Official music video: No Stars Heard Our Pain (Orchestral / Ambient) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "torYsa30kik", title: "Fading Love in Quiet Shadows — MD. Shinha Sarder", description: "Official music video: Fading Love in Quiet Shadows (Ambient / Classical) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "c8P76CI9ZJY", title: "Lost Between Love and Pride — MD. Shinha Sarder", description: "Official music video: Lost Between Love and Pride (Cinematic Pop) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "gbtwQC2c71c", title: "Love Whispered but You Left — MD. Shinha Sarder", description: "Official music video: Love Whispered but You Left (Neo-Classical) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "AZmbRgxwW98", title: "Pagol Mon Kra — MD. Shinha Sarder", description: "Official music video: Pagol Mon Kra (Folk Fusion) by MD. Shinha Sarder.", published: "2025-08-05T00:00:00Z" },
  { id: "7wUxCorK2CI", title: "I Wait Where You Forgot — MD. Shinha Sarder", description: "Official music video: I Wait Where You Forgot (Ambient Ballad) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "l3VHNH9RP6w", title: "We Spoke Through Broken Hearts — MD. Shinha Sarder", description: "Official music video: We Spoke Through Broken Hearts (Acoustic Pop) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "t7pERNb1o9E", title: "Our Memories Hurt in Silence — MD. Shinha Sarder", description: "Official music video: Our Memories Hurt in Silence (Modern Classical) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "xtz2YxkLBZE", title: "Only Silence Answered My Love — MD. Shinha Sarder", description: "Official music video: Only Silence Answered My Love (Lo-Fi Instrumental) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "LwiUZExjuDE", title: "Love Cries Behind Closed Eyes — MD. Shinha Sarder", description: "Official music video: Love Cries Behind Closed Eyes (Ambient Piano) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "DIlnDQ0qSqg", title: "Your Silence Broke My Heart — MD. Shinha Sarder", description: "Official music video: Your Silence Broke My Heart (Acoustic / Cello) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "URXjye9UIHk", title: "Ami Chini Go Chini Tomare (I Recognize You) — MD. Shinha Sarder", description: "Official performance video: Ami Chini Go Chini Tomare (Bangla Folk Song) by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "J8YT9F4GUGc", title: "Murobbi Murobbi (JKS Club Concert) — MD. Shinha Sarder", description: "Live concert performance by MD. Shinha Sarder at Shirgati, Khulna.", published: "2025-08-01T00:00:00Z" },
  { id: "ogzm5SsMc18", title: "Praneer Shahor Khulna (Beloved Khulna City) — MD. Shinha Sarder", description: "Tribute poem and melodic composition honoring Khulna by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "v9utoeDkhqM", title: "Amader Praner Bangladesh (Aguner Moton) — MD. Shinha Sarder", description: "Acoustic vocal composition by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
  { id: "vgaKWl4QSuI", title: "Ramadan Mubarak & Fajr Azan (Dawn Melody) — MD. Shinha Sarder", description: "Spiritual ambient dawn composition by MD. Shinha Sarder.", published: "2025-08-01T00:00:00Z" },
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

function buildVideoSitemap(posts, pages = []) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">',
  ];
  const videoPattern = /youtube(?:-nocookie)?\.com\/(?:embed|shorts)\/([\w-]{11})|youtu\.be\/([\w-]{11})|youtube\.com\/watch\?v=([\w-]{11})/gi;
  const seenPairs = new Set();

  const pushVideoEntry = (locUrl, videoId, title, description, pubDate) => {
    const key = `${locUrl}::${videoId}`;
    if (!videoId || seenPairs.has(key)) return;
    seenPairs.add(key);
    const safePub = pubDate && !Number.isNaN(Date.parse(pubDate))
      ? new Date(pubDate).toISOString()
      : "2025-08-01T00:00:00.000Z";
    lines.push(
      `  <url>\n    <loc>${xmlEscape(locUrl)}</loc>\n    <video:video>\n      <video:thumbnail_loc>https://i.ytimg.com/vi/${videoId}/hqdefault.jpg</video:thumbnail_loc>\n      <video:title>${xmlEscape(title || "Video by MD. Shinha Sarder")}</video:title>\n      <video:description>${xmlEscape(description || title || "Official video by MD. Shinha Sarder")}</video:description>\n      <video:player_loc>https://www.youtube.com/embed/${videoId}</video:player_loc>\n      <video:publication_date>${xmlEscape(safePub)}</video:publication_date>\n      <video:family_friendly>yes</video:family_friendly>\n      <video:uploader info="${xmlEscape(`${SITE_URL}/biography`)}">MD. Shinha Sarder</video:uploader>\n    </video:video>\n  </url>`
    );
  };

  for (const song of OFFICIAL_SONG_VIDEOS) {
    pushVideoEntry(`${SITE_URL}/songs`, song.id, song.title, song.description, song.published);
  }

  for (const post of posts) {
    if (!post.slug || !post.content) continue;
    const postLoc = canonicalPostUrl(post);
    const description = stripHtml(post.excerpt || post.content).slice(0, 500);
    for (const match of post.content.matchAll(videoPattern)) {
      const videoId = match[1] || match[2] || match[3];
      pushVideoEntry(postLoc, videoId, post.title, description, post.published_at || post.published);
    }
  }

  const pageRouteMap = {
    songs: "/songs",
    gallery: "/gallery",
    publication: "/publications",
    publications: "/publications",
    books: "/books",
    biography: "/biography",
    about: "/biography",
    home: "/",
  };
  for (const page of pages) {
    if (!page?.slug || !page?.content) continue;
    const slugKey = String(page.slug).toLowerCase().replace(/\.html?$/, "");
    const route = pageRouteMap[slugKey] || `/p/${encodeURIComponent(slugKey)}.html`;
    const pageLoc = `${SITE_URL}${route}`;
    const description = stripHtml(page.excerpt || page.content).slice(0, 500);
    for (const match of page.content.matchAll(videoPattern)) {
      const videoId = match[1] || match[2] || match[3];
      pushVideoEntry(pageLoc, videoId, page.title, description, page.published_at || page.published);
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
  const bySlug = new Map();

  // 1. Live Supabase DB posts (highest priority for newly published articles)
  try {
    const supabaseUrl = `${SUPABASE_URL}/rest/v1/posts?select=slug,title,excerpt,published_at,created_at,updated_at,cover_url,content,seo_title,seo_description&status=eq.published&order=published_at.desc&limit=1000`;
    const res = await fetchJson(supabaseUrl, {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Accept: "application/json",
    });
    if (Array.isArray(res)) {
      for (const p of res) {
        if (p?.slug) bySlug.set(String(p.slug).toLowerCase(), p);
      }
    }
  } catch {}

  // 2. Local pre-synced posts
  try {
    const syncPath = path.resolve("public", "posts-sync.json");
    if (fs.existsSync(syncPath)) {
      const parsed = JSON.parse(fs.readFileSync(syncPath, "utf-8"));
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (!p?.slug || p.status === "draft" || p.status === "archived") continue;
          const key = String(p.slug).toLowerCase();
          if (!bySlug.has(key)) {
            bySlug.set(key, {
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
            });
          }
        }
      }
    }
  } catch {}

  if (bySlug.size > 0) {
    return Array.from(bySlug.values());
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

async function getPages() {
  const bySlug = new Map();
  try {
    const res = await fetchJson(`${SUPABASE_URL}/rest/v1/pages?select=slug,title,content,cover_url,updated_at,created_at&status=eq.published&limit=200`, {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      Accept: "application/json",
    });
    if (Array.isArray(res)) {
      for (const p of res) {
        if (p?.slug) bySlug.set(String(p.slug).toLowerCase(), p);
      }
    }
  } catch {}
  try {
    const syncPath = path.resolve("public", "pages-sync.json");
    if (fs.existsSync(syncPath)) {
      const parsed = JSON.parse(fs.readFileSync(syncPath, "utf-8"));
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (!p?.slug || p.status === "draft") continue;
          const key = String(p.slug).toLowerCase();
          if (!bySlug.has(key)) bySlug.set(key, p);
        }
      }
    }
  } catch {}
  return Array.from(bySlug.values());
}

async function main() {
  const outDir = process.argv[2] || "dist";
  const [posts, pages] = await Promise.all([getPosts(), getPages()]);
  const nowIso = new Date().toISOString().split("T")[0];

  // 1. Main Sitemap. Keep only indexable canonical documents (no aliases or fragments).
  const sitemapLines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  const seenUrls = new Set();
  for (const route of STATIC_ROUTES) {
    const loc = `${SITE_URL}${route.loc}`;
    seenUrls.add(loc);
    sitemapLines.push(
      `  <url><loc>${xmlEscape(loc)}</loc><lastmod>${nowIso}</lastmod><changefreq>${route.changefreq}</changefreq><priority>${route.priority}</priority></url>`
    );
  }
  const corePageAliases = new Set(["songs", "gallery", "publication", "publications", "books", "biography", "about", "home", "posts", "blog", "skills", "projects"]);
  for (const page of pages) {
    const slugKey = String(page.slug || "").toLowerCase().replace(/\.html?$/, "");
    if (!slugKey || corePageAliases.has(slugKey)) continue;
    const loc = `${SITE_URL}/p/${encodeURIComponent(slugKey)}.html`;
    if (seenUrls.has(loc)) continue;
    seenUrls.add(loc);
    const lastmod = (page.updated_at || page.updated || page.published || nowIso).split("T")[0];
    sitemapLines.push(`  <url><loc>${xmlEscape(loc)}</loc><lastmod>${xmlEscape(lastmod)}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`);
  }
  for (const post of posts) {
    if (!post.slug) continue;
    const loc = canonicalPostUrl(post);
    if (seenUrls.has(loc)) continue;
    seenUrls.add(loc);
    const lastmod = (post.updated_at || post.published_at || nowIso).split("T")[0];
    sitemapLines.push(`  <url><loc>${xmlEscape(loc)}</loc><lastmod>${xmlEscape(lastmod)}</lastmod><changefreq>monthly</changefreq><priority>0.8</priority></url>`);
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

  // 4. Video Sitemap lists embedded post/page videos AND official music videos on /songs.
  const videoXml = buildVideoSitemap(posts, pages);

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
    const title = xmlEscape(p.title || "Article");
    const desc = xmlEscape(stripHtml(p.seo_description || p.excerpt || p.content || p.title || "").slice(0, 320));
    const link = xmlEscape(canonicalPostUrl(p));
    const pub = p.published_at || p.published || p.created_at;
    const pubTag = pub && !Number.isNaN(Date.parse(pub)) ? `\n      <pubDate>${xmlEscape(new Date(pub).toUTCString())}</pubDate>` : "";
    rssLines.push(
      `    <item>\n      <title>${title}</title>\n      <link>${link}</link>\n      <guid>${link}</guid>${pubTag}\n      <description>${desc}</description>\n    </item>`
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
    const title = xmlEscape(p.title || "Article");
    const desc = xmlEscape(stripHtml(p.seo_description || p.excerpt || p.content || p.title || "").slice(0, 320));
    const updatedRaw = p.updated_at || p.published_at || p.published || p.created_at || new Date().toISOString();
    const updated = !Number.isNaN(Date.parse(updatedRaw)) ? new Date(updatedRaw).toISOString() : new Date().toISOString();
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
