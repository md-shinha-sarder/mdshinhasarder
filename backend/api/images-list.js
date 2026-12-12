import { getRequestOrigin, loadManifestFiles, sendJson, setCorsHeaders } from "./_utils.js";

export default async function handler(req, res) {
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

  try {
    const origin = getRequestOrigin(req);
    const files = await loadManifestFiles(origin);
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    sendJson(res, 200, {
      success: true,
      origin,
      count: files.length,
      files,
    });
  } catch (err) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || "Failed to list images",
    });
  }
}
