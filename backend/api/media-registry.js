import fs from "node:fs";
import path from "node:path";
import { TMP_REGISTRY_PATH, sendJson, setCorsHeaders } from "./_utils.js";

export default function handler(req, res) {
  if (req.method === "OPTIONS") {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "GET") {
    sendJson(res, 405, { success: false, error: "Method not allowed" });
    return;
  }

  let base = [];
  let tmp = [];
  try {
    const regPath = path.resolve(process.cwd(), "public", "media-registry.json");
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

  const merged = new Map();
  for (const entry of [...(Array.isArray(base) ? base : []), ...(Array.isArray(tmp) ? tmp : [])]) {
    const key = entry?.slug || entry?.publicId;
    if (key) merged.set(key, entry);
  }

  sendJson(res, 200, Array.from(merged.values()));
}
