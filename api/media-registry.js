import handler from "../backend/api/media-registry.js";

export default async function mediaRegistryHandler(req, res) {
  return handler(req, res);
}
