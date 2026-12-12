import fs from "node:fs";
import path from "node:path";
import { TMP_MANIFEST_PATH, TMP_REGISTRY_PATH, sendJson, setCorsHeaders } from "./_utils.js";

export default function handler(req, res) {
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
    if (!process.env.VERCEL) {
      const regPath = path.resolve(process.cwd(), "public", "media-registry.json");
      try {
        fs.writeFileSync(regPath, JSON.stringify([], null, 2), "utf-8");
      } catch {
        // ignore read-only FS
      }
    }
    try {
      fs.writeFileSync(TMP_REGISTRY_PATH, JSON.stringify([], null, 2), "utf-8");
      fs.writeFileSync(TMP_MANIFEST_PATH, JSON.stringify([], null, 2), "utf-8");
    } catch {
      // ignore /tmp error
    }

    sendJson(res, 200, { success: true, message: "Sync registry cleared" });
  } catch (err) {
    sendJson(res, 500, { success: false, error: err?.message || "Clear failed" });
  }
}
