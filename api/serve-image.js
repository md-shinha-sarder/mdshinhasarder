import handler from "../backend/api/serve-image.js";

export default async function serveImageHandler(req, res) {
  return handler(req, res);
}
