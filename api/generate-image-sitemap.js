import handler from "../backend/api/generate-image-sitemap.js";

export default async function generateImageSitemapHandler(req, res) {
  return handler(req, res);
}
