import {
  getRequestOrigin,
  readJsonBody,
  saveImageAsset,
  sendJson,
  setCorsHeaders,
} from "./_utils.js";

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
    const { fileName, base64, dataUrl, title, cloudinaryUrl, sourceUrl } = await readJsonBody(req);
    if (!fileName) {
      sendJson(res, 400, { success: false, error: "fileName is required" });
      return;
    }

    const rawBase64 = base64 || (dataUrl ? String(dataUrl).split(";base64,").pop() : "");
    const origin = getRequestOrigin(req);

    if (!rawBase64) {
      const safeName = String(fileName).replace(/[^a-zA-Z0-9._-]/g, "-");
      sendJson(res, 200, {
        success: true,
        fileName: safeName,
        localPath: `/images/${safeName}`,
        domainUrl: `${origin}/images/${safeName}`,
        persistedToDisk: false,
        persistedToCloud: false,
      });
      return;
    }

    const buffer = Buffer.from(rawBase64, "base64");
    const result = await saveImageAsset({
      fileName,
      buffer,
      origin,
      title,
      cloudinaryUrl,
      sourceUrl,
    });

    sendJson(res, 200, {
      success: true,
      ...result,
    });
  } catch (err) {
    sendJson(res, 400, {
      success: false,
      error: err?.message || "Failed to save image",
    });
  }
}
