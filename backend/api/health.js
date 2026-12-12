import { getRequestOrigin, sendJson, setCorsHeaders } from "./_utils.js";

export default function handler(req, res) {
  if (req.method === "OPTIONS") {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  sendJson(res, 200, {
    ok: true,
    platform: process.env.VERCEL ? "vercel" : "node",
    origin: getRequestOrigin(req),
    timestamp: new Date().toISOString(),
  });
}
