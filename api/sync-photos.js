import handler from "../backend/api/sync-photos.js";

export default async function syncPhotosHandler(req, res) {
  return handler(req, res);
}
