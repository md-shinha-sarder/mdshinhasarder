import fs from "node:fs";
import path from "node:path";
import {
  TMP_REGISTRY_PATH,
  getRequestOrigin,
  readJsonBody,
  sanitizeImageFileName,
  saveImageAsset,
  sendJson,
  setCorsHeaders,
} from "./_utils.js";

function readRegistry() {
  const regPath = path.resolve(process.cwd(), "public", "media-registry.json");
  let base = [];
  let tmp = [];
  try {
    if (fs.existsSync(regPath)) {
      base = JSON.parse(fs.readFileSync(regPath, "utf-8"));
    }
  } catch {
    base = [];
  }
  try {
    if (fs.existsSync(TMP_REGISTRY_PATH)) {
      tmp = JSON.parse(fs.readFileSync(TMP_REGISTRY_PATH, "utf-8"));
    }
  } catch {
    tmp = [];
  }
  return [...(Array.isArray(base) ? base : []), ...(Array.isArray(tmp) ? tmp : [])];
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { success: false, error: "Method not allowed" });
    return;
  }

  try {
    const { photos, targetOrigin } = await readJsonBody(req);
    if (!Array.isArray(photos)) {
      sendJson(res, 400, { success: false, error: "photos array is required" });
      return;
    }

    const origin = (targetOrigin || getRequestOrigin(req)).replace(/\/+$/, "");
    const registry = readRegistry();
    const regMap = new Map(registry.map((r) => [r.slug, r]));
    const synced = [];

    for (const item of photos) {
      if (!item || !item.url) continue;
      const safeFilename = sanitizeImageFileName(item.filename || item.name || item.url);
      const existingStaticPath = path.resolve(process.cwd(), "public", "images", safeFilename);

      let localPath = `/images/${safeFilename}`;
      let downloaded = false;

      if (fs.existsSync(existingStaticPath) && fs.statSync(existingStaticPath).size > 100) {
        downloaded = true;
      } else if (/^https?:\/\//i.test(item.url)) {
        try {
          const fetchRes = await fetch(item.url, { headers: { "User-Agent": "Mozilla/5.0" } });
          if (fetchRes.ok) {
            const arrBuf = await fetchRes.arrayBuffer();
            const buffer = Buffer.from(arrBuf);
            const saved = await saveImageAsset({
              fileName: safeFilename,
              buffer,
              origin,
              sourceUrl: item.url,
              title: item.title || safeFilename,
            });
            localPath = saved.localPath;
            downloaded = saved.persistedToDisk || saved.persistedToCloud;
          }
        } catch {
          // non-fatal individual photo sync failure
        }
      }

      const domainUrl = `${origin}${localPath}`;
      const regEntry = {
        slug: safeFilename,
        publicId: safeFilename.replace(/\.[^/.]+$/, ""),
        name: item.title || safeFilename,
        localPath,
        domainUrl,
        sourceUrl: item.url,
        syncedAt: new Date().toISOString(),
      };
      regMap.set(safeFilename, { ...(regMap.get(safeFilename) || {}), ...regEntry });
      synced.push({ filename: safeFilename, localPath, domainUrl, downloaded });
    }

    const nextReg = Array.from(regMap.values());
    try {
      fs.writeFileSync(TMP_REGISTRY_PATH, JSON.stringify(nextReg, null, 2), "utf-8");
    } catch {
      // ignore /tmp write issues
    }

    sendJson(res, 200, {
      success: true,
      count: synced.length,
      synced,
    });
  } catch (err) {
    sendJson(res, 400, {
      success: false,
      error: err?.message || "Failed to sync photos",
    });
  }
}
