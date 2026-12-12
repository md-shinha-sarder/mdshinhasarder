import { sendJson, setCorsHeaders } from "./_utils.js";
import { generateImageSitemap } from "../scripts/generate_image_sitemap.js";

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  try {
    const { stats, unifiedXml, xml } = await generateImageSitemap();
    if (req.query?.format === "xml") {
      setCorsHeaders(res);
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/xml; charset=utf-8");
      res.end(unifiedXml || xml);
      return;
    }

    sendJson(res, 200, {
      success: true,
      message: "Dynamic Image Sitemap successfully generated",
      stats,
    });
  } catch (err) {
    sendJson(res, 500, {
      success: false,
      error: err?.message || "Failed to generate image sitemap",
    });
  }
}
