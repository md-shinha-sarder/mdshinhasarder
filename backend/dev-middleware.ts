function getRequestOrigin(req: any): string {
  const protoHeader = req.headers?.["x-forwarded-proto"];
  const proto = Array.isArray(protoHeader)
    ? protoHeader[0]
    : (protoHeader || "http").split(",")[0].trim();
  const hostHeader = req.headers?.["x-forwarded-host"] || req.headers?.host || "localhost:3000";
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader.split(",")[0].trim();
  return `${proto}://${host}`;
}

async function refreshImagesManifest(
  fs: typeof import("fs"),
  path: typeof import("path"),
  origin?: string
) {
  try {
    const imagesDir = path.resolve(process.cwd(), "public", "images");
    if (!fs.existsSync(imagesDir)) return [];

    const manifestPath = path.resolve(process.cwd(), "public", "images-manifest.json");
    const existingMeta = new Map<string, any>();
    if (fs.existsSync(manifestPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
        const list = Array.isArray(parsed?.files) ? parsed.files : [];
        for (const entry of list) {
          if (entry?.fileName) existingMeta.set(entry.fileName, entry);
        }
      } catch {
        // ignore parse errors
      }
    }

    const baseOrigin = (origin || "").replace(/\/+$/, "");
    const files = fs
      .readdirSync(imagesDir)
      .filter((f) => /\.(webp|jpg|jpeg|png|svg|ico|gif)$/i.test(f))
      .sort()
      .map((fileName) => {
        const stat = fs.statSync(path.join(imagesDir, fileName));
        const prev = existingMeta.get(fileName) || {};
        return {
          fileName,
          size: stat.size,
          localPath: `/images/${fileName}`,
          ...(baseOrigin ? { domainUrl: `${baseOrigin}/images/${fileName}` } : prev.domainUrl ? { domainUrl: prev.domainUrl } : {}),
          title: prev.title || fileName.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " "),
          category: prev.category || "Tech & Articles",
          ...(prev.sourceUrl ? { sourceUrl: prev.sourceUrl } : {}),
        };
      });

    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ updatedAt: new Date().toISOString(), count: files.length, files }, null, 2),
      "utf-8"
    );
    return files;
  } catch {
    return [];
  }
}

export function backendApiDevPlugin() {
  return {
    name: "backend-api-dev-plugin",
    configureServer(server: any) {
      server.middlewares.use(async (req: any, res: any, next: any) => {
        const url = req.url?.split("?")[0];
        if (url === "/sitemap.xml" || url === "/image-sitemap.xml") {
          try {
            const { generateImageSitemap } = await import("./scripts/generate_image_sitemap.js");
            const { unifiedXml, xml } = await generateImageSitemap();
            res.setHeader("Content-Type", "application/xml; charset=utf-8");
            res.setHeader("X-Sitemap-Type", "Google Unified Master Sitemap (URLs + Images Mixed)");
            res.end(unifiedXml || xml);
            return;
          } catch (e: any) {
            console.error("[Dynamic Unified Sitemap Dev Middleware Error]:", e);
            next();
          }
          return;
        }
        if (url === "/api/generate-image-sitemap" || url === "/api/image-sitemap/regenerate") {
          try {
            const { generateImageSitemap } = await import("./scripts/generate_image_sitemap.js");
            const { stats } = await generateImageSitemap();
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ success: true, message: "Dynamic Image Sitemap successfully generated", stats }));
            return;
          } catch (e: any) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ success: false, error: e.message }));
            return;
          }
        }

        if (url === "/api/images-list" && req.method === "GET") {
          const fs = await import("fs");
          const path = await import("path");
          const origin = getRequestOrigin(req);
          await refreshImagesManifest(fs, path, origin);
          const { loadManifestFiles } = await import("./api/_utils.js");
          const files = await loadManifestFiles(origin);
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ success: true, origin, count: files.length, files }));
          return;
        }

        if (url === "/api/serve-image" && (req.method === "GET" || req.method === "HEAD")) {
          try {
            const { default: serveHandler } = await import("./api/serve-image.js");
            await serveHandler(req, res);
            return;
          } catch (err: any) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ success: false, error: err?.message || "Failed to serve image" }));
            return;
          }
        }

        if (url && url.startsWith("/images/") && (req.method === "GET" || req.method === "HEAD")) {
          try {
            const { default: serveHandler } = await import("./api/serve-image.js");
            await serveHandler(req, res);
            return;
          } catch {
            // continue to next middleware if handler fails
          }
        }

        if (url === "/api/save-image" && req.method === "POST") {
          let body = "";
          req.on("data", (chunk: any) => { body += chunk; });
          req.on("end", async () => {
            try {
              const { fileName, base64, dataUrl, title } = JSON.parse(body);
              if (!fileName) throw new Error("fileName is required");
              const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "-");
              const rawBase64 = base64 || (dataUrl ? dataUrl.split(";base64,").pop() : "");
              const origin = getRequestOrigin(req);
              if (rawBase64) {
                const fs = await import("fs");
                const path = await import("path");
                const buffer = Buffer.from(rawBase64, "base64");
                const targetPublic = path.resolve(process.cwd(), "public", "images", safeName);
                fs.mkdirSync(path.dirname(targetPublic), { recursive: true });
                fs.writeFileSync(targetPublic, buffer);
                await refreshImagesManifest(fs, path, origin);
              }
              const localPath = `/images/${safeName}`;
              const domainUrl = `${origin}${localPath}`;
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(
                JSON.stringify({
                  success: true,
                  fileName: safeName,
                  title: title || safeName,
                  localPath,
                  domainUrl,
                  persistedToDisk: Boolean(rawBase64),
                  persistedToCloud: false,
                })
              );
            } catch (err: any) {
              res.statusCode = 400;
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        if (url === "/api/clear-all" && req.method === "POST") {
          try {
            const fs = await import("fs");
            const path = await import("path");
            const regPath = path.resolve(process.cwd(), "public", "media-registry.json");
            fs.writeFileSync(regPath, JSON.stringify([], null, 2), "utf-8");
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ success: true, message: "Sync registry cleared" }));
          } catch (e: any) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ success: false, error: e.message }));
          }
          return;
        }

        if (url === "/api/sync-photos" && req.method === "POST") {
          let body = "";
          req.on("data", (chunk: any) => { body += chunk; });
          req.on("end", async () => {
            try {
              const { photos, targetOrigin } = JSON.parse(body || "{}");
              if (!Array.isArray(photos)) throw new Error("photos array is required");
              const fs = await import("fs");
              const path = await import("path");
              const imagesDir = path.resolve(process.cwd(), "public", "images");
              fs.mkdirSync(imagesDir, { recursive: true });

              const regPath = path.resolve(process.cwd(), "public", "media-registry.json");
              let regList: any[] = [];
              if (fs.existsSync(regPath)) {
                try { regList = JSON.parse(fs.readFileSync(regPath, "utf-8")); } catch (_e) { void _e; }
              }

              const origin = (targetOrigin || getRequestOrigin(req)).replace(/\/+$/, "");
              const synced: any[] = [];
              for (const item of photos) {
                if (!item || !item.url) continue;
                const cleanName = (item.filename || item.name || path.basename(item.url.split("?")[0]))
                  .replace(/[^a-zA-Z0-9._-]/g, "-");
                const safeFilename = cleanName.includes(".") ? cleanName : `${cleanName}.jpg`;
                const targetPublic = path.join(imagesDir, safeFilename);

                let downloaded = false;
                if (!fs.existsSync(targetPublic) || fs.statSync(targetPublic).size < 100) {
                  if (item.url && (item.url.startsWith("http://") || item.url.startsWith("https://"))) {
                    try {
                      const fetchRes = await fetch(item.url, { headers: { "User-Agent": "Mozilla/5.0" } });
                      if (fetchRes.ok) {
                        const arrBuf = await fetchRes.arrayBuffer();
                        fs.writeFileSync(targetPublic, Buffer.from(arrBuf));
                        downloaded = true;
                      }
                    } catch (_e) { void _e; }
                  }
                } else {
                  downloaded = true;
                }

                const domainUrl = `${origin}/images/${safeFilename}`;
                const regEntry = {
                  slug: safeFilename,
                  publicId: safeFilename.replace(/\.[^/.]+$/, ""),
                  name: item.title || safeFilename,
                  domainUrl,
                  sourceUrl: item.url,
                  syncedAt: new Date().toISOString(),
                };
                const idx = regList.findIndex((r) => r.slug === safeFilename);
                if (idx >= 0) regList[idx] = { ...regList[idx], ...regEntry };
                else regList.push(regEntry);

                synced.push({ filename: safeFilename, domainUrl, downloaded });
              }

              fs.writeFileSync(regPath, JSON.stringify(regList, null, 2), "utf-8");
              await refreshImagesManifest(fs, path, origin);
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(JSON.stringify({ success: true, count: synced.length, synced }));
            } catch (err: any) {
              res.statusCode = 400;
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        if (url === "/api/media-registry" && req.method === "GET") {
          const fs = await import("fs");
          const path = await import("path");
          const regPath = path.resolve(process.cwd(), "public", "media-registry.json");
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(fs.existsSync(regPath) ? fs.readFileSync(regPath, "utf-8") : "[]");
          return;
        }

        if (url === "/api/register-media" && req.method === "POST") {
          let body = "";
          req.on("data", (chunk: any) => { body += chunk; });
          req.on("end", async () => {
            try {
              const item = JSON.parse(body);
              const fs = await import("fs");
              const path = await import("path");
              const regPath = path.resolve(process.cwd(), "public", "media-registry.json");
              let list: any[] = [];
              if (fs.existsSync(regPath)) {
                try { list = JSON.parse(fs.readFileSync(regPath, "utf-8")); } catch (_e) { void _e; }
              }
              const cleanSlug = item.slug || item.name || "media";
              const idx = list.findIndex((x) => x.slug === cleanSlug || x.publicId === item.publicId);
              if (idx >= 0) list[idx] = { ...list[idx], ...item };
              else list.unshift(item);
              fs.writeFileSync(regPath, JSON.stringify(list, null, 2), "utf-8");
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(JSON.stringify({ success: true, count: list.length, item }));
            } catch (err: any) {
              res.statusCode = 400;
              res.setHeader("Content-Type", "application/json; charset=utf-8");
              res.end(JSON.stringify({ success: false, error: err.message }));
            }
          });
          return;
        }

        next();
      });
    },
  };
}
