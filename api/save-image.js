import handler from "../backend/api/save-image.js";

export default async function saveImageHandler(req, res) {
  return handler(req, res);
}
