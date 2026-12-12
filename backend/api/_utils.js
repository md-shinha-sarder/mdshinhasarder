import fs from "node:fs";
import path from "node:path";

const DEFAULT_SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://hpnndbmyibbgrlskskyt.supabase.co";

const DEFAULT_SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7";

export const TMP_MANIFEST_PATH = "/tmp/vercel-runtime-images.json";
export const TMP_REGISTRY_PATH = "/tmp/vercel-media-registry.json";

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
  const raw = String(fileName || "photo.jpg")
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

  const mergedMap = new Map();
  for (const item of [...baseFiles, ...(Array.isArray(runtimeFiles) ? runtimeFiles : [])]) {
    if (!item?.fileName) continue;
    const localPath = item.localPath || `/images/${item.fileName}`;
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
        proxyPath: `/media/${fileName}`,
        publicUrl: `${DEFAULT_SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/public/media/${encodeURIComponent(fileName)}`,
      };
    }
  } catch {
    // non-fatal cloud upload failure
  }
  return null;
}

export async function saveImageAsset({ fileName, buffer, origin, sourceUrl, title }) {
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

  let cloudResult = null;
  if (!persistedToDisk || process.env.VERCEL) {
    cloudResult = await uploadBufferToSupabaseMedia(safeName, buffer, contentType);
  }

  const localPath = persistedToDisk
    ? `/images/${safeName}`
    : cloudResult?.proxyPath || `/images/${safeName}`;
  const domainUrl = `${origin}${localPath}`;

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

  return {
    fileName: safeName,
    localPath,
    domainUrl,
    storageUrl: cloudResult?.proxyPath || "",
    supabasePublicUrl: cloudResult?.publicUrl || "",
    persistedToDisk,
    persistedToCloud: Boolean(cloudResult),
  };
}
