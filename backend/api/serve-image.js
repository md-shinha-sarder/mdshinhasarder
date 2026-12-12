import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_CLOUDINARY_CLOUD_NAME,
  DEFAULT_SUPABASE_KEY,
  DEFAULT_SUPABASE_URL,
  TMP_IMAGES_DIR,
  TMP_REGISTRY_PATH,
  guessMimeType,
  sanitizeImageFileName,
  setCorsHeaders,
} from "./_utils.js";

function sendImageBuffer(res, buffer, contentType) {
  setCorsHeaders(res);
  res.statusCode = 200;
  res.setHeader("Content-Type", contentType || "image/jpeg");
  res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800");
  res.setHeader("Content-Length", String(buffer.length));
  res.end(buffer);
}

function cacheImageToTmp(safeName, buffer) {
  try {
    fs.mkdirSync(TMP_IMAGES_DIR, { recursive: true });
    fs.writeFileSync(path.join(TMP_IMAGES_DIR, safeName), buffer);
  } catch {
    // non-fatal /tmp cache write error
  }
}

async function fetchRemoteImage(url, headers) {
  try {
    const response = await fetch(url, { headers });
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.startsWith("image/")) return null;
    const arrBuf = await response.arrayBuffer();
    if (!arrBuf || arrBuf.byteLength === 0) return null;
    return {
      buffer: Buffer.from(arrBuf),
      contentType,
    };
  } catch {
    return null;
  }
}

function readRegistryEntries() {
  const entries = [];
  for (const regPath of [TMP_REGISTRY_PATH, path.resolve(process.cwd(), "public", "media-registry.json")]) {
    try {
      if (fs.existsSync(regPath)) {
        const parsed = JSON.parse(fs.readFileSync(regPath, "utf-8"));
        if (Array.isArray(parsed)) entries.push(...parsed);
      }
    } catch {
      // ignore invalid JSON
    }
  }
  return entries;
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "GET" && req.method !== "HEAD") {
    setCorsHeaders(res);
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  const reqUrl = new URL(req.url || "/", "http://localhost");
  const rawFile =
    req.query?.file ||
    reqUrl.searchParams.get("file") ||
    decodeURIComponent(reqUrl.pathname.replace(/^\/images\//i, ""));

  if (!rawFile || rawFile === "/" || rawFile.includes("..")) {
    setCorsHeaders(res);
    res.statusCode = 404;
    res.setHeader("Cache-Control", "no-store");
    res.end("Image not found");
    return;
  }

  const safeName = sanitizeImageFileName(rawFile);
  const publicId = safeName.replace(/\.[^/.]+$/, "");
  const fallbackMime = guessMimeType(safeName);

  // 1. Check local public/images/ (dev & Node servers)
  try {
    const diskPath = path.resolve(process.cwd(), "public", "images", safeName);
    if (fs.existsSync(diskPath)) {
      const buffer = fs.readFileSync(diskPath);
      if (buffer.length > 0) {
        sendImageBuffer(res, buffer, fallbackMime);
        return;
      }
    }
  } catch {
    // continue fallback chain
  }

  // 2. Check Vercel warm /tmp image cache
  try {
    const tmpPath = path.join(TMP_IMAGES_DIR, safeName);
    if (fs.existsSync(tmpPath)) {
      const buffer = fs.readFileSync(tmpPath);
      if (buffer.length > 0) {
        sendImageBuffer(res, buffer, fallbackMime);
        return;
      }
    }
  } catch {
    // continue fallback chain
  }

  // 3. Check Supabase Storage public media bucket (root key = safeName)
  if (DEFAULT_SUPABASE_URL) {
    const cleanSbUrl = DEFAULT_SUPABASE_URL.replace(/\/+$/, "");
    const directStorageUrl = `${cleanSbUrl}/storage/v1/object/public/media/${encodeURIComponent(safeName)}`;
    const directSb = await fetchRemoteImage(directStorageUrl);
    if (directSb) {
      cacheImageToTmp(safeName, directSb.buffer);
      sendImageBuffer(res, directSb.buffer, directSb.contentType || fallbackMime);
      return;
    }

    // 4. Lookup Supabase public.media table for subfolder paths or backup URLs
    if (DEFAULT_SUPABASE_KEY) {
      try {
        const query = encodeURIComponent(`(path.eq.${safeName},path.ilike.%/${safeName},name.eq.${safeName})`);
        const dbRes = await fetch(`${cleanSbUrl}/rest/v1/media?or=${query}&select=path,url&limit=1`, {
          headers: {
            apikey: DEFAULT_SUPABASE_KEY,
            Authorization: `Bearer ${DEFAULT_SUPABASE_KEY}`,
          },
        });
        if (dbRes.ok) {
          const rows = await dbRes.json();
          const row = Array.isArray(rows) ? rows[0] : null;
          if (row?.path && row.path !== safeName && !row.path.startsWith("/images/")) {
            const cleanObjPath = String(row.path).replace(/^\/+/, "");
            const nestedStorageUrl = `${cleanSbUrl}/storage/v1/object/public/media/${cleanObjPath
              .split("/")
              .map(encodeURIComponent)
              .join("/")}`;
            const sbNested = await fetchRemoteImage(
              nestedStorageUrl
            );
            if (sbNested) {
              cacheImageToTmp(safeName, sbNested.buffer);
              sendImageBuffer(res, sbNested.buffer, sbNested.contentType || fallbackMime);
              return;
            }
          }
          if (
            row?.url &&
            /^https?:\/\//i.test(row.url) &&
            !row.url.includes(`/images/${safeName}`)
          ) {
            const external = await fetchRemoteImage(row.url);
            if (external) {
              cacheImageToTmp(safeName, external.buffer);
              sendImageBuffer(res, external.buffer, external.contentType || fallbackMime);
              return;
            }
          }
        }
      } catch {
        // continue fallback chain
      }
    }
  }

  // 5. Check media-registry.json (/tmp + bundled public)
  const regEntries = readRegistryEntries();
  const matchedEntry = regEntries.find(
    (entry) =>
      entry?.slug === safeName ||
      entry?.publicId === publicId ||
      entry?.name === safeName
  );
  if (matchedEntry) {
    const candidates = [matchedEntry.cloudinaryUrl, matchedEntry.sourceUrl].filter(
      (u) => typeof u === "string" && /^https?:\/\//i.test(u) && !u.includes(`/images/${safeName}`)
    );
    for (const candidate of candidates) {
      const hit = await fetchRemoteImage(candidate);
      if (hit) {
        cacheImageToTmp(safeName, hit.buffer);
        sendImageBuffer(res, hit.buffer, hit.contentType || fallbackMime);
        return;
      }
    }
  }

  // 6. Direct Cloudinary lookup by publicId (handles newly uploaded Vercel photos with zero DB config)
  const cldCandidates = [
    `https://res.cloudinary.com/${DEFAULT_CLOUDINARY_CLOUD_NAME}/image/upload/f_auto,q_auto/${encodeURIComponent(publicId)}`,
    `https://res.cloudinary.com/${DEFAULT_CLOUDINARY_CLOUD_NAME}/image/upload/${encodeURIComponent(safeName)}`,
  ];
  for (const cldUrl of cldCandidates) {
    const hit = await fetchRemoteImage(cldUrl);
    if (hit) {
      cacheImageToTmp(safeName, hit.buffer);
      sendImageBuffer(res, hit.buffer, hit.contentType || fallbackMime);
      return;
    }
  }

  setCorsHeaders(res);
  res.statusCode = 404;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify({ success: false, error: `Image not found: ${safeName}` }));
}
