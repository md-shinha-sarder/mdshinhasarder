#!/usr/bin/env node
/**
 * scripts/prepare_seo_images.js
 * Creates the public/images directory and populates it with all SEO-optimized images
 * matching the canonical format:
 *   https://mdshinhasarder.com/images/${captionName}.${imageFileName}.${ext}
 * Also downloads/copies all book covers, track artworks, and verified portraits
 * so they are physically hosted on https://mdshinhasarder.com/images/ for Google Image Search.
 */
import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import http from "node:http";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const IMAGES_DIR = path.join(PUBLIC_DIR, "images");
const DIST_IMAGES_DIR = path.join(ROOT_DIR, "dist", "images");

// Ensure directories exist
fs.mkdirSync(IMAGES_DIR, { recursive: true });
if (fs.existsSync(path.join(ROOT_DIR, "dist"))) {
  fs.mkdirSync(DIST_IMAGES_DIR, { recursive: true });
}

function slugify(text) {
  if (!text) return "image";
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 60);
}

function toFullResBlogger(url) {
  let clean = String(url || "").trim();
  if (/googleusercontent\.com|blogspot\.com/i.test(clean)) {
    clean = clean.replace(/\/(s\d+[^/]*|w\d+[^/]*|h\d+[^/]*)\//i, "/s0/");
    clean = clean.replace(/=(s\d+[^/&?]*|w\d+[^/&?]*|h\d+[^/&?]*)/i, "=s0");
  }
  return clean;
}

function getExtFromUrl(url) {
  const m = String(url || "").match(/\.(webp|jpg|jpeg|png|svg|ico|gif)(?:[?#]|$)/i);
  return m ? m[1].toLowerCase() : "jpg";
}

function downloadImage(url, destPath, redirects = 0) {
  return new Promise((resolve) => {
    if (redirects > 4 || !url || !/^https?:\/\//i.test(url)) {
      return resolve(false);
    }
    if (fs.existsSync(destPath) && fs.statSync(destPath).size > 500) {
      return resolve(true);
    }
    const client = url.startsWith("https") ? https : http;
    const req = client.get(url, { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 8000 }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const nextUrl = new URL(res.headers.location, url).toString();
        return downloadImage(nextUrl, destPath, redirects + 1).then(resolve);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return resolve(false);
      }
      const tmpPath = `${destPath}.tmp`;
      const stream = fs.createWriteStream(tmpPath);
      res.pipe(stream);
      stream.on("finish", () => {
        stream.close(() => {
          try {
            if (fs.existsSync(tmpPath) && fs.statSync(tmpPath).size > 200) {
              fs.renameSync(tmpPath, destPath);
              resolve(true);
            } else {
              if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
              resolve(false);
            }
          } catch {
            resolve(false);
          }
        });
      });
      stream.on("error", () => {
        try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
        resolve(false);
      });
    });
    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function runWithConcurrency(tasks, concurrency = 8) {
  const results = [];
  let index = 0;
  async function worker() {
    while (index < tasks.length) {
      const i = index++;
      results[i] = await tasks[i]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return results;
}

async function prepareImages() {
  const siteOrigin = process.env.SITE_URL || "https://mdshinhasarder.com";
  console.log(`▶ [SEO Images] Preparing and saving all photos into public/images/ (origin: ${siteOrigin})...`);

  const metaByFile = new Map();

  // 1. Copy local portraits & assets with SEO caption names
  const localAssets = [
    { file: "site-logo.png", caption: "md-shinha-sarder-official-logo", ext: "png", title: "Official Site Logo", category: "Logos & Emblems" },
    { file: "profile.png", caption: "md-shinha-sarder-official-portrait", ext: "png", title: "MD. Shinha Sarder Official Portrait PNG", category: "Identity & Profile" },
    { file: "profile-photo.png", caption: "md-shinha-sarder-executive-founder", ext: "png", title: "MD. Shinha Sarder Executive Founder PNG", category: "Identity & Profile" },
    { file: "profile.webp", caption: "md-shinha-sarder-official-portrait", ext: "webp", title: "MD. Shinha Sarder Official Portrait", category: "Identity & Profile" },
    { file: "profile-photo.webp", caption: "md-shinha-sarder-executive-founder", ext: "webp", title: "MD. Shinha Sarder Executive Founder", category: "Identity & Profile" },
    { file: "hero-portrait.jpg", caption: "md-shinha-sarder-author-researcher", ext: "jpg", title: "MD. Shinha Sarder Author & Researcher", category: "Identity & Profile" },
    { file: "hero-bg.jpg", caption: "md-shinha-sarder-creative-tech-studio", ext: "jpg", title: "Creative Tech Studio Background", category: "Identity & Profile" },
    { file: "favicon.webp", caption: "md-shinha-sarder-brand-emblem", ext: "webp", title: "Brand Emblem Favicon", category: "Logos & Emblems" },
    { file: "site-logo.ico", caption: "md-shinha-sarder-official-logo", ext: "ico", title: "Official Site Icon", category: "Logos & Emblems" },
  ];

  for (const asset of localAssets) {
    const srcPath = path.join(PUBLIC_DIR, asset.file);
    if (fs.existsSync(srcPath)) {
      fs.copyFileSync(srcPath, path.join(IMAGES_DIR, asset.file));
      metaByFile.set(asset.file, { title: asset.title, category: asset.category });
      const captionFileName = `${asset.caption}.${asset.file}`;
      fs.copyFileSync(srcPath, path.join(IMAGES_DIR, captionFileName));
      metaByFile.set(captionFileName, { title: asset.title, category: asset.category });
      const shortCaptionFileName = `${asset.caption}.${asset.ext}`;
      fs.copyFileSync(srcPath, path.join(IMAGES_DIR, shortCaptionFileName));
      metaByFile.set(shortCaptionFileName, { title: asset.title, category: asset.category });
    }
  }

  // 2. Books Covers
  const books = [
    { title: "From Khulna to the Cloud A Young Creators Diary", file: "from-khulna-cloud", url: "https://books.google.com/books/content?id=7veEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Days of a Dreaming Boy Edition 2", file: "days-dreaming-boy", url: "https://books.google.com/books/content?id=z_eEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Artificial Intelligence Shaping the Future of Humanity", file: "artificial-intelligence", url: "https://books.google.com/books/content?id=fjSEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Life in Lines Poems of Hope and Heartache", file: "life-in-lines", url: "https://books.google.com/books/content?id=e6uAEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Whispers of Tomorrow Reflections of a Young Mind", file: "whispers-of-tomorrow", url: "https://books.google.com/books/content?id=y3KAEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Beyond the Screen Lessons from Life and Tech", file: "beyond-the-screen", url: "https://books.google.com/books/content?id=pqd-EQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "From Village to Virtual The Journey of MD Shinha Sarder", file: "from-village-to-virtual", url: "https://m.media-amazon.com/images/I/41NRQbBcsoL._SX354_SY354_BL0_QL100__UX716_FMwebp_QL85_.jpg" },
    { title: "ICT Fundamentals for the 21st Century Learn", file: "ict-fundamentals", url: "https://m.media-amazon.com/images/I/31Fx5ANnI9L._SX354_SY354_BL0_QL100__UX716_FMwebp_QL85_.jpg" },
    { title: "Social Media Learner Simple Guide", file: "social-media-learner", url: "https://pbs.twimg.com/profile_images/2091609328210030592/42OjWBAO_400x400.jpg" },
    { title: "Lifestyle of MD Shinha Sarder", file: "lifestyle-of-md-shinha-sarder", url: "https://wikigence.org/images/thumb/f/f0/MD._Shinha_Sarder.png/300px-MD._Shinha_Sarder.png" },
    { title: "Mastering The Google Knowledge Panel", file: "mastering-google-knowledge-panel", url: "https://wikialpha.co/images/thumb/6/61/MD._Shinha_Sarder.jpg/600px-MD._Shinha_Sarder.jpg" },
    { title: "Computer and Technology Mastering Modern Tech", file: "computer-and-technology", url: "https://books.google.com/books/content?id=fjSEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Computer Science and Info Communication", file: "computer-science-info-communication", url: "https://books.google.com/books/content?id=ZGSDEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Graph Theory with Applications to Engineering", file: "graph-theory-engineering", url: "https://books.google.com/books/content?id=5kV_EQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Mastering C Plus Plus Programming Language", file: "mastering-cpp-programming", url: "https://books.google.com/books/content?id=fjSEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "The Entrepreneur Journey Biography MD Shinha Sarder", file: "entrepreneur-journey-biography", url: "https://m.media-amazon.com/images/I/41NRQbBcsoL._SX354_SY354_BL0_QL100__UX716_FMwebp_QL85_.jpg" },
    { title: "Journey of Koyra To Khulna A Simple Story Guide", file: "journey-of-koyra-to-khulna", url: "https://books.google.com/books/content?id=7veEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
    { title: "Data Structure Principles and Algorithmic Analysis", file: "data-structure-principles", url: "https://books.google.com/books/content?id=ZGSDEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api" },
  ];

  await runWithConcurrency(
    books.map((b) => async () => {
      const slug = slugify(b.title);
      const captionPath = path.join(IMAGES_DIR, `${slug}.${b.file}.jpg`);
      const shortPath = path.join(IMAGES_DIR, `${slug}.jpg`);
      const directPath = path.join(IMAGES_DIR, `${b.file}.jpg`);

      metaByFile.set(`${slug}.${b.file}.jpg`, { title: b.title, category: "Books & Publications", sourceUrl: b.url });
      metaByFile.set(`${slug}.jpg`, { title: b.title, category: "Books & Publications", sourceUrl: b.url });
      metaByFile.set(`${b.file}.jpg`, { title: b.title, category: "Books & Publications", sourceUrl: b.url });

      const ok = await downloadImage(b.url, shortPath);
      if (ok) {
        try {
          fs.copyFileSync(shortPath, captionPath);
          fs.copyFileSync(shortPath, directPath);
        } catch {}
      } else {
        const fallbackSrc = path.join(PUBLIC_DIR, "hero-portrait.jpg");
        if (fs.existsSync(fallbackSrc) && !fs.existsSync(shortPath)) {
          try {
            fs.copyFileSync(fallbackSrc, shortPath);
            fs.copyFileSync(fallbackSrc, captionPath);
            fs.copyFileSync(fallbackSrc, directPath);
          } catch {}
        }
      }
    }),
    6
  );

  // 3. Songs & Deezer Covers
  const deezerCoverUrl = "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg";
  const songBaseDest = path.join(IMAGES_DIR, "md-shinha-sarder-musical-artist.deezer.jpg");
  await downloadImage(deezerCoverUrl, songBaseDest);
  metaByFile.set("md-shinha-sarder-musical-artist.deezer.jpg", {
    title: "Deezer Musical Artist Verified",
    category: "Logos & Emblems",
    sourceUrl: deezerCoverUrl,
  });

  const songs = [
    "No Stars Heard Our Pain",
    "Fading Love in Quiet Shadows",
    "Lost Between Love and Pride",
    "Love Whispered but You Left",
    "Pagol Mon Kra",
    "I Wait Where You Forgot",
    "We Spoke Through Broken Hearts",
    "Our Memories Hurt in Silence",
    "Only Silence Answered My Love",
    "Love Cries Behind Closed Eyes",
    "Your Silence Broke My Heart",
    "Ami Chini Go Chini Tomare (I Recognize You)",
    "Murobbi Murobbi (JKS Club Concert)",
    "Praneer Shahor Khulna (Beloved Khulna City)",
    "Amader Praner Bangladesh (Aguner Moton)",
    "Ramadan Mubarak & Fajr Azan (Dawn Melody)",
    "Fajr Azan",
    "Echoes in the Rain",
    "Night Drift in Khulna",
    "Shadows on the Wall",
    "Silent Horizon",
    "Whispers in the Dark",
    "Tears of the Cloud",
    "Midnight Solitude",
    "Breathe in Stillness",
    "Dreamer's Journey",
    "Dreamers Journey",
  ];

  for (const s of songs) {
    const slug = slugify(s);
    const captionName = `${slug}.track-art.jpg`;
    const shortName = `${slug}.jpg`;
    metaByFile.set(captionName, { title: `${s} (Track Art)`, category: "Music & Songs", sourceUrl: deezerCoverUrl });
    metaByFile.set(shortName, { title: s, category: "Music & Songs", sourceUrl: deezerCoverUrl });
    if (fs.existsSync(songBaseDest)) {
      try {
        fs.copyFileSync(songBaseDest, path.join(IMAGES_DIR, captionName));
        fs.copyFileSync(songBaseDest, path.join(IMAGES_DIR, shortName));
      } catch {}
    }
  }

  // 4. Collect & download all remote photos from posts-sync.json & pages-sync.json into public/images/
  const syncTasks = [];
  const seenRemoteUrls = new Set();

  for (const jsonName of ["posts-sync.json", "pages-sync.json"]) {
    const jsonPath = path.join(PUBLIC_DIR, jsonName);
    if (!fs.existsSync(jsonPath)) continue;
    try {
      const items = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
      if (!Array.isArray(items)) continue;
      const isPage = jsonName.startsWith("pages");
      for (const item of items) {
        const baseSlug = slugify(item.slug || item.title || "photo");
        const candidates = [];
        if (item.image) candidates.push(item.image);
        const re = /<img[^>]+src=["']([^"']+)["']/gi;
        let match;
        while ((match = re.exec(item.content || "")) !== null) {
          if (match[1]) candidates.push(match[1]);
        }

        let imgIndex = 0;
        for (const rawUrl of candidates) {
          const fullUrl = toFullResBlogger(rawUrl);
          if (!/^https?:\/\//i.test(fullUrl) || seenRemoteUrls.has(fullUrl)) continue;
          seenRemoteUrls.add(fullUrl);
          imgIndex += 1;

          const ext = getExtFromUrl(fullUrl);
          const prefix = isPage ? `page-${baseSlug}` : baseSlug;
          const fileName = imgIndex === 1 ? `${prefix}.${ext}` : `${prefix}-${imgIndex}.${ext}`;
          const destPath = path.join(IMAGES_DIR, fileName);

          metaByFile.set(fileName, {
            title: item.title || fileName,
            category: "Tech & Articles",
            sourceUrl: fullUrl,
          });

          syncTasks.push(async () => {
            await downloadImage(fullUrl, destPath);
          });
        }
      }
    } catch (err) {
      console.warn(`[SEO Images] Could not parse ${jsonName}:`, err.message);
    }
  }

  // 4b. Also include any uploaded photos registered in Supabase public.media table
  try {
    const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "https://hpnndbmyibbgrlskskyt.supabase.co").replace(/\/+$/, "");
    const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7";
    const mediaRows = await new Promise((resolve) => {
      const req = https.get(
        `${supabaseUrl}/rest/v1/media?select=name,path,url,mime_type&order=created_at.desc&limit=500`,
        { headers: { apikey: supabaseKey, Authorization: `Bearer ${supabaseKey}`, Accept: "application/json" }, timeout: 6000 },
        (res) => {
          let raw = "";
          res.on("data", (c) => { raw += c; });
          res.on("end", () => {
            try {
              const parsed = JSON.parse(raw);
              resolve(Array.isArray(parsed) ? parsed : []);
            } catch {
              resolve([]);
            }
          });
        }
      );
      req.on("error", () => resolve([]));
      req.on("timeout", () => { req.destroy(); resolve([]); });
    });

    for (const row of mediaRows) {
      const rawName = String(row.path || row.name || "").split("/").pop()?.split("?")[0] || "";
      if (!rawName || !/\.(webp|jpg|jpeg|png|svg|ico|gif)$/i.test(rawName)) continue;
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "-");
      const destPath = path.join(IMAGES_DIR, safeName);
      const storageUrl = `${supabaseUrl}/storage/v1/object/public/media/${encodeURIComponent(safeName)}`;
      const remoteCandidate = /^https?:\/\//i.test(String(row.url || "")) && !String(row.url).includes("/images/")
        ? String(row.url)
        : storageUrl;

      if (!metaByFile.has(safeName)) {
        metaByFile.set(safeName, {
          title: row.name || safeName.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " "),
          category: "Site Media",
          sourceUrl: remoteCandidate,
        });
      }
      if (!fs.existsSync(destPath) || fs.statSync(destPath).size <= 500) {
        syncTasks.push(async () => {
          const ok = await downloadImage(storageUrl, destPath);
          if (!ok && remoteCandidate !== storageUrl) {
            await downloadImage(remoteCandidate, destPath);
          }
        });
      }
    }
  } catch {
    // non-blocking when offline
  }

  if (syncTasks.length > 0) {
    console.log(`▶ [SEO Images] Syncing ${syncTasks.length} post/page/media photos into public/images/...`);
    await runWithConcurrency(syncTasks, 8);
  }

  // 5. Write public/images-manifest.json & public/domain-image-links.json indexing all files inside public/images/
  const allReadyFiles = fs
    .readdirSync(IMAGES_DIR)
    .filter((f) => /\.(webp|jpg|jpeg|png|svg|ico|gif)$/i.test(f))
    .sort();

  const manifestEntries = allReadyFiles.map((fileName) => {
    const stat = fs.statSync(path.join(IMAGES_DIR, fileName));
    const meta = metaByFile.get(fileName) || {};
    const localPath = `/images/${fileName}`;
    return {
      fileName,
      size: stat.size,
      localPath,
      domainUrl: `${siteOrigin}${localPath}`,
      title: meta.title || fileName.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " "),
      category: meta.category || "Tech & Articles",
      ...(meta.sourceUrl ? { sourceUrl: meta.sourceUrl } : {}),
    };
  });

  const updatedAt = new Date().toISOString();
  const manifestPath = path.join(PUBLIC_DIR, "images-manifest.json");
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        updatedAt,
        origin: siteOrigin,
        count: manifestEntries.length,
        files: manifestEntries,
      },
      null,
      2
    ),
    "utf-8"
  );

  const linksPath = path.join(PUBLIC_DIR, "domain-image-links.json");
  fs.writeFileSync(
    linksPath,
    JSON.stringify(
      {
        updatedAt,
        origin: siteOrigin,
        count: manifestEntries.length,
        links: manifestEntries.map((entry) => ({
          fileName: entry.fileName,
          localPath: entry.localPath,
          domainUrl: entry.domainUrl,
          title: entry.title,
        })),
      },
      null,
      2
    ),
    "utf-8"
  );

  // 6. Sync everything into dist/images if dist exists
  if (fs.existsSync(path.join(ROOT_DIR, "dist"))) {
    fs.mkdirSync(DIST_IMAGES_DIR, { recursive: true });
    for (const f of allReadyFiles) {
      fs.copyFileSync(path.join(IMAGES_DIR, f), path.join(DIST_IMAGES_DIR, f));
    }
    fs.copyFileSync(manifestPath, path.join(ROOT_DIR, "dist", "images-manifest.json"));
    fs.copyFileSync(linksPath, path.join(ROOT_DIR, "dist", "domain-image-links.json"));
    console.log(`✔ Synced ${allReadyFiles.length} images + manifests into dist/images/`);

    const publicMediaDir = path.join(PUBLIC_DIR, "media");
    const distMediaDir = path.join(ROOT_DIR, "dist", "media");
    if (fs.existsSync(publicMediaDir)) {
      fs.cpSync(publicMediaDir, distMediaDir, { recursive: true });
      console.log("✔ Synced public/media/ into dist/media/");
    }
  }

  console.log(`✔ [SEO Images] Saved & indexed ${allReadyFiles.length} image files in public/images/`);
}

prepareImages().catch((e) => console.warn("[SEO Images] Warning:", e.message));
