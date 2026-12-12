import fs from "node:fs";
import path from "node:path";
import { TMP_REGISTRY_PATH, readJsonBody, sendJson, setCorsHeaders } from "./_utils.js";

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
    const item = await readJsonBody(req);
    const regPath = path.resolve(process.cwd(), "public", "media-registry.json");

    let list = [];
    try {
      if (fs.existsSync(TMP_REGISTRY_PATH)) {
        list = JSON.parse(fs.readFileSync(TMP_REGISTRY_PATH, "utf-8"));
      } else if (fs.existsSync(regPath)) {
        list = JSON.parse(fs.readFileSync(regPath, "utf-8"));
      }
    } catch {
      list = [];
    }

    if (!Array.isArray(list)) list = [];
    const cleanSlug = item.slug || item.name || "media";
    const idx = list.findIndex((x) => x.slug === cleanSlug || (item.publicId && x.publicId === item.publicId));
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...item };
    } else {
      list.unshift(item);
    }

    if (!process.env.VERCEL) {
      try {
        fs.writeFileSync(regPath, JSON.stringify(list, null, 2), "utf-8");
      } catch {
        // fallback to /tmp
      }
    }
    try {
      fs.writeFileSync(TMP_REGISTRY_PATH, JSON.stringify(list, null, 2), "utf-8");
    } catch {
      // ignore /tmp error
    }

    sendJson(res, 200, { success: true, count: list.length, item });
  } catch (err) {
    sendJson(res, 400, { success: false, error: err?.message || "Failed to register media" });
  }
}
