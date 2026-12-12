import handler from "../backend/api/health.js";

export default async function healthHandler(req, res) {
  return handler(req, res);
}
