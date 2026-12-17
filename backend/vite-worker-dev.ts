import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin, ViteDevServer } from "vite";

const MIME_BY_EXT: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".xsl": "application/xslt+xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
};

function mimeForFile(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_BY_EXT[ext] || "application/octet-stream";
}

function resolvePublicFile(publicDir: string, pathname: string): string | null {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const clean = decoded.replace(/^\/+/, "");
  if (!clean || clean.includes("..")) return null;
  const candidate = path.resolve(publicDir, clean);
  if (!candidate.startsWith(publicDir + path.sep) && candidate !== publicDir) return null;
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  return null;
}

async function readIncomingBody(req: IncomingMessage): Promise<Buffer | undefined> {
  const method = (req.method || "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return chunks.length ? Buffer.concat(chunks) : undefined;
}

function toWebHeaders(rawHeaders: IncomingMessage["headers"]): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

async function writeWebResponse(res: ServerResponse, webResponse: Response): Promise<void> {
  res.statusCode = webResponse.status;
  webResponse.headers.forEach((value, key) => {
    if (key.toLowerCase() === "transfer-encoding") return;
    res.setHeader(key, value);
  });
  if (!webResponse.body) {
    res.end();
    return;
  }
  const buffer = Buffer.from(await webResponse.arrayBuffer());
  res.end(buffer);
}

const WORKER_ROUTES = new Set([
  "/sitemap-index.xml",
  "/sitemap.xml",
  "/image-sitemap.xml",
  "/video-sitemap.xml",
  "/rss.xml",
  "/atom.xml",
]);

export function cloudflareWorkerDevPlugin(): Plugin {
  return {
    name: "cloudflare-worker-dev-bridge",
    apply: "serve",
    configureServer(server: ViteDevServer) {
      const rootDir = server.config.root || process.cwd();
      const publicDir = path.resolve(rootDir, "public");

      const createAssetsBinding = () => ({
        async fetch(assetReq: Request): Promise<Response> {
          const url = new URL(assetReq.url);
          const matchedFile = resolvePublicFile(publicDir, url.pathname);
          if (matchedFile) {
            const bytes = fs.readFileSync(matchedFile);
            return new Response(assetReq.method === "HEAD" ? null : bytes, {
              status: 200,
              headers: { "Content-Type": mimeForFile(matchedFile) },
            });
          }
          return new Response("Not Found", { status: 404 });
        },
      });

      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || "/";
        const host = req.headers.host || "localhost:3000";
        const requestUrl = new URL(rawUrl, `http://${host}`);
        const { pathname } = requestUrl;

        const isWorkerPath =
          pathname.startsWith("/api/") ||
          pathname.startsWith("/images/") ||
          pathname.startsWith("/media/") ||
          pathname.startsWith("/cld/") ||
          WORKER_ROUTES.has(pathname);

        if (!isWorkerPath) {
          return next();
        }

        try {
          const mod = await server.ssrLoadModule("/worker/index.ts");
          const worker = mod.default as {
            fetch(request: Request, env: Record<string, unknown>): Promise<Response>;
          };

          const body = await readIncomingBody(req);
          const webReq = new Request(requestUrl.toString(), {
            method: req.method || "GET",
            headers: toWebHeaders(req.headers),
            body: body ? new Uint8Array(body) : undefined,
          });

          const env = {
            ASSETS: createAssetsBinding(),
            SITE_URL: process.env.SITE_URL || "https://mdshinhasarder.com",
            SUPABASE_URL:
              process.env.VITE_SUPABASE_URL ||
              process.env.SUPABASE_URL ||
              "https://hpnndbmyibbgrlskskyt.supabase.co",
            SUPABASE_PUBLISHABLE_KEY:
              process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
              process.env.SUPABASE_PUBLISHABLE_KEY ||
              "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7",
          };

          const webRes = await worker.fetch(webReq, env);
          await writeWebResponse(res, webRes);
        } catch (err) {
          console.error("[vite-worker-dev] Error handling request:", err);
          next(err);
        }
      });
    },
  };
}
