import fs from "node:fs";
import path from "node:path";

export const DEFAULT_SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://hpnndbmyibbgrlskskyt.supabase.co";

export const DEFAULT_SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7";

export const DEFAULT_CLOUDINARY_CLOUD_NAME =
  process.env.VITE_CLOUDINARY_CLOUD_NAME || "borle8go";

export const TMP_MANIFEST_PATH = "/tmp/vercel-runtime-images.json";
export const TMP_REGISTRY_PATH = "/tmp/vercel-media-registry.json";
export const TMP_IMAGES_DIR = "/tmp/vercel-images";

export function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export function getRequestOrigin(req) {
  const protoHeader = req.headers?.["x-forwarded-proto"];
  const proto = Array.isArray(protoHeader)
    ? protoHeader[0]
    : String(protoHeader || (process.env.VERCEL ? "https" : "http"))
        .split(",")[0]
        .trim();

  const hostHeader =
    req.headers?.["x-forwarded-host"] ||
    req.headers?.host ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL ||
    process.env.VERCEL_URL ||
    "mdshinhasarder.com";
  const host = Array.isArray(hostHeader)
    ? hostHeader[0]
    : String(hostHeader).split(",")[0].trim();

  return `${proto}://${host}`.replace(/\/+$/, "");
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === "object") {
    return req.body;
  }
  if (typeof req.body === "string" && req.body.trim()) {
    return JSON.parse(req.body);
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export function sanitizeImageFileName(fileName) {
  const raw =
    String(fileName || "photo.jpg")
      .split("/")
      .pop()
      ?.split("?")[0] || "photo.jpg";
  const safe = raw.replace(/[^a-zA-Z0-9._-]/g, "-");
  return safe.includes(".") ? safe : `${safe}.jpg`;
}

export function guessMimeType(fileName) {
  const ext = String(fileName || "").split(".").pop()?.toLowerCase() || "";
  if (ext === "webp") return "image/webp";
  if (ext === "png") return "image/png";
  if (ext === "svg") return "image/svg+xml";
  if (ext === "gif") return "image/gif";
  if (ext === "ico") return "image/x-icon";
  return "image/jpeg";
}

function readJsonSafe(filePath, fallback) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, "utf-8"));
    }
  } catch {
    // ignore invalid JSON
  }
  return fallback;
}

export async function loadManifestFiles(origin) {
  const manifestPath = path.resolve(process.cwd(), "public", "images-manifest.json");
  let parsed = readJsonSafe(manifestPath, null);

  if (!parsed && origin) {
    try {
      const remoteRes = await fetch(`${origin}/images-manifest.json`);
      if (remoteRes.ok) {
        parsed = await remoteRes.json();
      }
    } catch {
      // ignore network fallback error
    }
  }

  const baseFiles = Array.isArray(parsed?.files) ? parsed.files : [];
  const runtimeFiles = readJsonSafe(TMP_MANIFEST_PATH, []);

  // Include all uploaded media records; Vercel's deployed filesystem cannot be updated at runtime.
  const dbFiles = [];
  if (DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_KEY) {
    try {
      const pageSize = 500;
      const endpoint = `${DEFAULT_SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/media`;
      for (let offset = 0; ; offset += pageSize) {
        const query = new URLSearchParams({
          select: "name,path,url,size_bytes",
          order: "created_at.desc,path.asc",
          limit: String(pageSize),
          offset: String(offset),
        });
        const dbRes = await fetch(`${endpoint}?${query}`, {
          headers: {
            apikey: DEFAULT_SUPABASE_KEY,
            Authorization: `Bearer ${DEFAULT_SUPABASE_KEY}`,
          },
        });
        if (!dbRes.ok) {
          throw new Error(`Supabase media query failed (${dbRes.status})`);
        }

        const rows = await dbRes.json();
        if (!Array.isArray(rows)) {
          throw new Error("Supabase media query returned an invalid response");
        }

        for (const row of rows) {
          const candidate = row?.path || row?.url || row?.name;
          if (!candidate) continue;
          const fileName = sanitizeImageFileName(candidate);
          dbFiles.push({
            fileName,
            size: row.size_bytes || undefined,
            localPath: `/images/${fileName}`,
            title: row.name || fileName.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " "),
            category: "Uploaded",
          });
        }

        if (rows.length < pageSize) break;
      }
    } catch (error) {
      console.error("[images-list] Failed to load uploaded media from Supabase:", error);
    }
  }

  const mergedMap = new Map();
  for (const item of [
    ...baseFiles,
    ...dbFiles,
    ...(Array.isArray(runtimeFiles) ? runtimeFiles : []),
  ]) {
    if (!item?.fileName) continue;
    const localPath = `/images/${sanitizeImageFileName(item.fileName)}`;
    mergedMap.set(item.fileName, {
      ...item,
      localPath,
      domainUrl: `${origin}${localPath}`,
    });
  }

  return Array.from(mergedMap.values()).sort((a, b) =>
    String(a.fileName).localeCompare(String(b.fileName))
  );
}

export async function uploadBufferToSupabaseMedia(fileName, buffer, contentType) {
  if (!DEFAULT_SUPABASE_URL || !DEFAULT_SUPABASE_KEY) return null;
  try {
    const endpoint = `${DEFAULT_SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/media/${encodeURIComponent(fileName)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        apikey: DEFAULT_SUPABASE_KEY,
        Authorization: `Bearer ${DEFAULT_SUPABASE_KEY}`,
        "Content-Type": contentType || guessMimeType(fileName),
        "x-upsert": "true",
      },
      body: buffer,
    });
    if (res.ok) {
      return {
        proxyPath: `/images/${fileName}`,
        publicUrl: `${DEFAULT_SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/public/media/${encodeURIComponent(fileName)}`,
      };
    }
  } catch {
    // non-fatal cloud upload failure
  }
  return null;
}

export async function saveImageAsset({
  fileName,
  buffer,
  origin,
  sourceUrl,
  title,
  cloudinaryUrl,
}) {
  const safeName = sanitizeImageFileName(fileName);
  const contentType = guessMimeType(safeName);
  let persistedToDisk = false;

  if (!process.env.VERCEL) {
    try {
      const targetPublic = path.resolve(process.cwd(), "public", "images", safeName);
      fs.mkdirSync(path.dirname(targetPublic), { recursive: true });
      fs.writeFileSync(targetPublic, buffer);
      persistedToDisk = true;
    } catch {
      persistedToDisk = false;
    }
  }

  // Always cache binary to /tmp/vercel-images for immediate domain /images/<file> reads
  try {
    fs.mkdirSync(TMP_IMAGES_DIR, { recursive: true });
    fs.writeFileSync(path.join(TMP_IMAGES_DIR, safeName), buffer);
  } catch {
    // ignore /tmp write failure
  }

  let cloudResult = null;
  if (!persistedToDisk || process.env.VERCEL) {
    cloudResult = await uploadBufferToSupabaseMedia(safeName, buffer, contentType);
  }

  // Unified connected-domain URL under /images/<safeName> everywhere (localhost + Vercel)
  const localPath = `/images/${safeName}`;
  const domainUrl = `${origin}${localPath}`;

  // Best-effort persist record to Supabase public.media with domainUrl
  if (DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_KEY && (!persistedToDisk || process.env.VERCEL)) {
    try {
      await fetch(`${DEFAULT_SUPABASE_URL.replace(/\/+$/, "")}/rest/v1/media`, {
        method: "POST",
        headers: {
          apikey: DEFAULT_SUPABASE_KEY,
          Authorization: `Bearer ${DEFAULT_SUPABASE_KEY}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          name: title || safeName,
          url: domainUrl,
          path: safeName,
          mime_type: contentType,
          size_bytes: buffer.length,
        }),
      });
    } catch {
      // non-fatal DB record error
    }
  }

  const entry = {
    fileName: safeName,
    size: buffer.length,
    localPath,
    domainUrl,
    title: title || safeName.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " "),
    category: "Tech & Articles",
    ...(sourceUrl ? { sourceUrl } : {}),
  };

  try {
    const tmpList = readJsonSafe(TMP_MANIFEST_PATH, []);
    const list = Array.isArray(tmpList) ? tmpList.filter((x) => x.fileName !== safeName) : [];
    list.push(entry);
    fs.writeFileSync(TMP_MANIFEST_PATH, JSON.stringify(list, null, 2), "utf-8");
  } catch {
    // ignore /tmp write failure
  }

  if (cloudinaryUrl || sourceUrl) {
    try {
      const regList = readJsonSafe(TMP_REGISTRY_PATH, []);
      const filtered = Array.isArray(regList) ? regList.filter((x) => x.slug !== safeName) : [];
      filtered.unshift({
        slug: safeName,
        publicId: safeName.replace(/\.[^/.]+$/, ""),
        domainUrl,
        ...(cloudinaryUrl ? { cloudinaryUrl } : {}),
        ...(sourceUrl ? { sourceUrl } : {}),
        name: entry.title,
      });
      fs.writeFileSync(TMP_REGISTRY_PATH, JSON.stringify(filtered.slice(0, 200), null, 2), "utf-8");
    } catch {
      // ignore /tmp registry write error
    }
  }

  return {
    fileName: safeName,
    localPath,
    domainUrl,
    storageUrl: cloudResult?.publicUrl || "",
    supabasePublicUrl: cloudResult?.publicUrl || "",
    persistedToDisk,
    persistedToCloud: Boolean(cloudResult),
  };
}
