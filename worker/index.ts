interface WorkerEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
  SITE_URL?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
}

interface AdminUser {
  id: string;
}

const DEFAULT_SITE_URL = "https://mdshinhasarder.com";
const DEFAULT_SUPABASE_URL = "https://hpnndbmyibbgrlskskyt.supabase.co";
const DEFAULT_SUPABASE_KEY = "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7";
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_SYNC_IMAGE_BYTES = 10 * 1024 * 1024;

function siteUrl(env: WorkerEnv): string {
  return (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");
}

function canonicalDomainRedirect(request: Request, env: WorkerEnv): Response | null {
  const requestUrl = new URL(request.url);
  const canonicalUrl = new URL(siteUrl(env));
  const requestHost = requestUrl.hostname.toLowerCase();
  const canonicalHost = canonicalUrl.hostname.toLowerCase();
  if (
    requestHost === canonicalHost ||
    (requestHost !== `www.${canonicalHost}` && !requestHost.endsWith(".pages.dev"))
  ) {
    return null;
  }

  requestUrl.protocol = canonicalUrl.protocol;
  requestUrl.host = canonicalUrl.host;
  return Response.redirect(requestUrl, 308);
}

function supabaseUrl(env: WorkerEnv): string {
  return (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, "");
}

function publishableKey(env: WorkerEnv): string {
  return env.SUPABASE_PUBLISHABLE_KEY || DEFAULT_SUPABASE_KEY;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "SAMEORIGIN",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    },
  });
}

function textResponse(
  body: BodyInit | null,
  status: number,
  headers: HeadersInit = {}
): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Access-Control-Allow-Origin", "*");
  responseHeaders.set("X-Content-Type-Options", "nosniff");
  responseHeaders.set("X-Frame-Options", "SAMEORIGIN");
  responseHeaders.set("Referrer-Policy", "strict-origin-when-cross-origin");
  responseHeaders.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return new Response(body, { status, headers: responseHeaders });
}

function sanitizeFileName(input: string): string {
  const lastPart = input.split("/").pop()?.split("?")[0] || "photo.jpg";
  const safe = lastPart.replace(/[^a-zA-Z0-9._-]/g, "-");
  return safe.includes(".") ? safe : `${safe}.jpg`;
}

function mimeTypeFor(fileName: string): string {
  const extension = fileName.split(".").pop()?.toLowerCase();
  switch (extension) {
    case "webp":
      return "image/webp";
    case "png":
      return "image/png";
    case "gif":
      return "image/gif";
    case "svg":
      return "image/svg+xml";
    case "ico":
      return "image/x-icon";
    default:
      return "image/jpeg";
  }
}

function arrayBufferFrom(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function filePath(fileName: string): string {
  return `/images/${fileName}`;
}

function imageHeaders(contentType: string): Headers {
  return new Headers({
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
}

function withHeaders(response: Response, headers: Headers): Response {
  const merged = new Headers(response.headers);
  headers.forEach((value, key) => merged.set(key, value));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

async function readJson(request: Request, limitBytes = 2 * 1024 * 1024): Promise<Record<string, any>> {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > limitBytes) throw new Error("Request body is too large");
  const body = await request.arrayBuffer();
  if (body.byteLength > limitBytes) throw new Error("Request body is too large");
  const parsed = JSON.parse(new TextDecoder().decode(body) || "{}");
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Request body must be a JSON object");
  }
  return parsed;
}

async function requireAdmin(request: Request, env: WorkerEnv): Promise<AdminUser | Response> {
  const authorization = request.headers.get("authorization") || "";
  const accessToken = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return jsonResponse({ success: false, error: "Admin sign-in is required" }, 401);

  const projectUrl = supabaseUrl(env);
  const key = publishableKey(env);
  const userResponse = await fetch(`${projectUrl}/auth/v1/user`, {
    headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
  });
  if (!userResponse.ok) {
    return jsonResponse({ success: false, error: "Your session is invalid or expired" }, 401);
  }

  const user = (await userResponse.json()) as AdminUser;
  if (!user?.id) return jsonResponse({ success: false, error: "Unable to verify your account" }, 401);

  const roleResponse = await fetch(
    `${projectUrl}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(user.id)}&role=eq.admin&select=user_id&limit=1`,
    {
      headers: {
        apikey: key,
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!roleResponse.ok) {
    return jsonResponse({ success: false, error: "Unable to verify admin permissions" }, 503);
  }
  const roles = (await roleResponse.json()) as Array<{ user_id: string }>;
  if (!roles.length) return jsonResponse({ success: false, error: "Admin access is required" }, 403);
  return user;
}

function supabaseHeaders(env: WorkerEnv, accessToken?: string): Headers {
  const headers = new Headers({
    apikey: publishableKey(env),
    Authorization: `Bearer ${accessToken || publishableKey(env)}`,
  });
  return headers;
}

async function upsertMediaRecord(
  env: WorkerEnv,
  accessToken: string,
  record: { name: string; path: string; url: string; mime_type: string; size_bytes?: number }
): Promise<void> {
  const baseUrl = `${supabaseUrl(env)}/rest/v1/media`;
  const headers = supabaseHeaders(env, accessToken);
  const existingResponse = await fetch(
    `${baseUrl}?path=eq.${encodeURIComponent(record.path)}&select=id&limit=1`,
    { headers }
  );
  if (!existingResponse.ok) {
    throw new Error(`Could not check media metadata (${existingResponse.status})`);
  }
  const existingRows = (await existingResponse.json()) as Array<{ id: string }>;
  const request = existingRows[0]
    ? new Request(`${baseUrl}?id=eq.${encodeURIComponent(existingRows[0].id)}`, {
        method: "PATCH",
        headers: new Headers([...headers, ["Content-Type", "application/json"]]),
        body: JSON.stringify(record),
      })
    : new Request(baseUrl, {
        method: "POST",
        headers: new Headers([...headers, ["Content-Type", "application/json"]]),
        body: JSON.stringify(record),
      });
  const response = await fetch(request);
  if (!response.ok) throw new Error(`Could not save media metadata (${response.status})`);
}

async function uploadToStorage(
  env: WorkerEnv,
  accessToken: string,
  fileName: string,
  bytes: Uint8Array,
  contentType: string
): Promise<void> {
  const response = await fetch(
    `${supabaseUrl(env)}/storage/v1/object/media/${encodeURIComponent(fileName)}`,
    {
      method: "POST",
      headers: {
        apikey: publishableKey(env),
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": contentType,
        "x-upsert": "true",
      },
      body: arrayBufferFrom(bytes),
    }
  );
  if (!response.ok) throw new Error(`Supabase Storage upload failed (${response.status})`);
}

async function fetchStaticAsset(request: Request, env: WorkerEnv, pathname?: string): Promise<Response> {
  const assetUrl = new URL(request.url);
  if (pathname) assetUrl.pathname = pathname;
  return env.ASSETS.fetch(new Request(assetUrl, { method: request.method, headers: request.headers }));
}

async function loadStaticJson<T>(request: Request, env: WorkerEnv, path: string): Promise<T | null> {
  const response = await fetchStaticAsset(request, env, path);
  const contentType = response.headers.get("content-type") || "";
  if (!response.ok || !contentType.includes("json")) return null;
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

interface ManifestFile {
  fileName: string;
  size?: number;
  title?: string;
  category?: string;
  sourceUrl?: string;
  [key: string]: unknown;
}

async function listImages(request: Request, env: WorkerEnv): Promise<Response> {
  const origin = siteUrl(env);
  const manifest = await loadStaticJson<{ files?: ManifestFile[] }>(request, env, "/images-manifest.json");
  const files = Array.isArray(manifest?.files) ? manifest.files : [];
  const projectUrl = `${supabaseUrl(env)}/rest/v1/media`;
  const headers = supabaseHeaders(env);
  const uploaded: ManifestFile[] = [];

  for (let offset = 0; ; offset += 500) {
    const query = new URLSearchParams({
      select: "*",
      order: "created_at.desc",
      limit: "500",
      offset: String(offset),
    });
    const response = await fetch(`${projectUrl}?${query}`, { headers });
    if (!response.ok) {
      return jsonResponse({ success: false, error: `Supabase media query failed (${response.status})` }, 502);
    }
    const rows = (await response.json()) as Array<Record<string, any>>;
    if (!Array.isArray(rows)) {
      return jsonResponse({ success: false, error: "Supabase media query returned invalid data" }, 502);
    }
    for (const row of rows) {
      const candidate = row.path || row.filename || row.url || row.name;
      if (!candidate) continue;
      const name = sanitizeFileName(String(candidate));
      uploaded.push({
        fileName: name,
        size: Number(row.size_bytes) || undefined,
        localPath: filePath(name),
        title: row.name || row.filename || name.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " "),
        category: "Uploaded",
      });
    }
    if (rows.length < 500) break;
  }

  const merged = new Map<string, ManifestFile>();
  for (const entry of [...files, ...uploaded]) {
    if (!entry?.fileName) continue;
    const name = sanitizeFileName(entry.fileName);
    merged.set(name, {
      ...entry,
      fileName: name,
      localPath: filePath(name),
      domainUrl: `${origin}${filePath(name)}`,
    });
  }
  const result = Array.from(merged.values()).sort((a, b) => a.fileName.localeCompare(b.fileName));
  return jsonResponse({ success: true, origin, count: result.length, files: result });
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function saveImage(request: Request, env: WorkerEnv): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const accessToken = request.headers.get("authorization")!.replace(/^Bearer\s+/i, "");
  const body = await readJson(request, 70 * 1024 * 1024);
  if (!body.fileName) return jsonResponse({ success: false, error: "fileName is required" }, 400);

  const fileName = sanitizeFileName(String(body.fileName));
  const dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : "";
  const base64 = typeof body.base64 === "string" ? body.base64 : dataUrl.split(";base64,").pop() || "";
  if (!base64) {
    return jsonResponse({
      success: true,
      fileName,
      localPath: filePath(fileName),
      domainUrl: `${siteUrl(env)}${filePath(fileName)}`,
      persistedToDisk: false,
      persistedToCloud: false,
    });
  }

  const bytes = decodeBase64(base64);
  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) {
    return jsonResponse({ success: false, error: "Image must be between 1 byte and 50 MB" }, 413);
  }
  const contentType = typeof body.contentType === "string" && body.contentType.startsWith("image/")
    ? body.contentType
    : mimeTypeFor(fileName);
  await uploadToStorage(env, accessToken, fileName, bytes, contentType);
  const domainUrl = `${siteUrl(env)}${filePath(fileName)}`;
  await upsertMediaRecord(env, accessToken, {
    name: String(body.title || fileName),
    path: fileName,
    url: domainUrl,
    mime_type: contentType,
    size_bytes: bytes.byteLength,
  });
  return jsonResponse({
    success: true,
    fileName,
    localPath: filePath(fileName),
    domainUrl,
    storageUrl: "",
    persistedToDisk: false,
    persistedToCloud: true,
  });
}

function isPublicHttpUrl(value: string): URL | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return null;
  const octets = host.split(".").map(Number);
  if (octets.length === 4 && octets.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)) {
    const [a, b] = octets;
    if (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) return null;
  }
  if (host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) return null;
  return url;
}

async function fetchRemoteImage(source: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  let currentUrl = isPublicHttpUrl(source);
  for (let redirects = 0; currentUrl && redirects <= 4; redirects += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12_000);
    let response: Response;
    try {
      response = await fetch(currentUrl, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; MDShinhaSarder/1.0)" },
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      currentUrl = location ? isPublicHttpUrl(new URL(location, currentUrl).toString()) : null;
      continue;
    }
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") || "";
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (!contentType.startsWith("image/") || contentLength > MAX_SYNC_IMAGE_BYTES) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_SYNC_IMAGE_BYTES) return null;
    return { bytes, contentType: contentType.split(";")[0] };
  }
  return null;
}

async function syncPhotos(request: Request, env: WorkerEnv): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const accessToken = request.headers.get("authorization")!.replace(/^Bearer\s+/i, "");
  const body = await readJson(request);
  if (!Array.isArray(body.photos)) {
    return jsonResponse({ success: false, error: "photos array is required" }, 400);
  }
  if (body.photos.length > 25) {
    return jsonResponse({ success: false, error: "A maximum of 25 photos can be synced per request" }, 400);
  }

  const origin = siteUrl(env);
  const synced: Array<{ filename: string; localPath: string; domainUrl: string; downloaded: boolean }> = [];
  const failures: string[] = [];
  for (const item of body.photos) {
    if (!item || typeof item.url !== "string" || !item.url) continue;
    const fileName = sanitizeFileName(String(item.filename || item.name || item.url));
    const path = filePath(fileName);
    let downloaded = false;

    try {
      let existingAsset: Response | null = null;
      if (item.url.startsWith("/images/")) {
        existingAsset = await fetchStaticAsset(request, env, path);
      } else {
        try {
          const parsed = new URL(item.url);
          if (parsed.origin === origin && parsed.pathname.startsWith("/images/")) {
            existingAsset = await fetchStaticAsset(request, env, path);
          }
        } catch {
          // Non-URL sources are handled as failures below.
        }
      }

      const existingType = existingAsset?.headers.get("content-type") || "";
      if (existingAsset?.ok && existingType.startsWith("image/")) {
        downloaded = true;
      } else {
        const remote = await fetchRemoteImage(item.url);
        if (!remote) throw new Error("Source did not return a valid image");
        await uploadToStorage(env, accessToken, fileName, remote.bytes, remote.contentType);
        await upsertMediaRecord(env, accessToken, {
          name: String(item.title || fileName),
          path: fileName,
          url: `${origin}${path}`,
          mime_type: remote.contentType,
          size_bytes: remote.bytes.byteLength,
        });
        downloaded = true;
      }
    } catch (error) {
      failures.push(`${fileName}: ${error instanceof Error ? error.message : "sync failed"}`);
    }

    synced.push({
      filename: fileName,
      localPath: path,
      domainUrl: `${origin}${path}`,
      downloaded,
    });
  }

  return jsonResponse({
    success: failures.length === 0,
    count: synced.filter((item) => item.downloaded).length,
    synced,
    ...(failures.length ? { errors: failures } : {}),
  }, failures.length === synced.length && synced.length > 0 ? 502 : 200);
}

async function serveImage(request: Request, env: WorkerEnv, requestedName: string): Promise<Response> {
  let decodedName: string;
  try {
    decodedName = decodeURIComponent(requestedName);
  } catch {
    return textResponse("Image not found", 404, { "Cache-Control": "no-store" });
  }
  if (!decodedName || decodedName.includes("..") || decodedName.includes("\\")) {
    return textResponse("Image not found", 404, { "Cache-Control": "no-store" });
  }

  const fileName = sanitizeFileName(decodedName);
  const staticResponse = await fetchStaticAsset(request, env, filePath(fileName));
  const staticType = staticResponse.headers.get("content-type") || "";
  if (staticResponse.ok && staticType.startsWith("image/")) {
    return withHeaders(staticResponse, imageHeaders(staticType));
  }

  const objectUrl = `${supabaseUrl(env)}/storage/v1/object/public/media/${encodeURIComponent(fileName)}`;
  const storageResponse = await fetch(objectUrl);
  if (storageResponse.ok && (storageResponse.headers.get("content-type") || "").startsWith("image/")) {
    const contentType = storageResponse.headers.get("content-type") || mimeTypeFor(fileName);
    return withHeaders(storageResponse, imageHeaders(contentType));
  }

  const headers = supabaseHeaders(env);
  const query = new URLSearchParams({
    path: `eq.${fileName}`,
    select: "url",
    limit: "1",
  });
  const metadataResponse = await fetch(`${supabaseUrl(env)}/rest/v1/media?${query}`, { headers });
  if (metadataResponse.ok) {
    const rows = (await metadataResponse.json()) as Array<{ url?: string }>;
    const sourceUrl = rows[0]?.url;
    if (sourceUrl && /^https?:\/\//i.test(sourceUrl) && !sourceUrl.includes(`${siteUrl(env)}${filePath(fileName)}`)) {
      const fallback = await fetchRemoteImage(sourceUrl);
      if (fallback) {
        return new Response(request.method === "HEAD" ? null : arrayBufferFrom(fallback.bytes), {
          status: 200,
          headers: imageHeaders(fallback.contentType || mimeTypeFor(fileName)),
        });
      }
    }
  }

  return jsonResponse({ success: false, error: `Image not found: ${fileName}` }, 404);
}

async function registerMedia(request: Request, env: WorkerEnv): Promise<Response> {
  const admin = await requireAdmin(request, env);
  if (admin instanceof Response) return admin;
  const accessToken = request.headers.get("authorization")!.replace(/^Bearer\s+/i, "");
  const item = await readJson(request);
  const fileName = sanitizeFileName(String(item.slug || item.name || "media"));
  const domainUrl = `${siteUrl(env)}${filePath(fileName)}`;
  const cloudinaryUrl = typeof item.cloudinaryUrl === "string" ? item.cloudinaryUrl : "";
  await upsertMediaRecord(env, accessToken, {
    name: String(item.name || fileName),
    path: fileName,
    url: cloudinaryUrl.startsWith("https://") ? cloudinaryUrl : domainUrl,
    mime_type: mimeTypeFor(fileName),
  });
  return jsonResponse({ success: true, count: 1, item });
}

async function mediaRegistry(request: Request, env: WorkerEnv): Promise<Response> {
  const registry = await loadStaticJson<unknown[]>(request, env, "/media-registry.json");
  return jsonResponse(Array.isArray(registry) ? registry : []);
}

async function generateImageSitemap(request: Request, env: WorkerEnv): Promise<Response> {
  const imageSitemap = await fetchStaticAsset(request, env, "/image-sitemap.xml");
  const contentType = imageSitemap.headers.get("content-type") || "";
  if (!imageSitemap.ok || !contentType.includes("xml")) {
    return jsonResponse({ success: false, error: "Image sitemap is generated during the production build" }, 503);
  }
  if (new URL(request.url).searchParams.get("format") === "xml") {
    return withHeaders(imageSitemap, new Headers({
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
    }));
  }
  const manifest = await loadStaticJson<{ files?: ManifestFile[] }>(request, env, "/images-manifest.json");
  const totalImages = Array.isArray(manifest?.files) ? manifest.files.length : 0;
  return jsonResponse({
    success: true,
    message: "Image sitemap is available and refreshed during the production build",
    stats: { totalImages, totalUrls: 0, lastUpdated: new Date().toISOString() },
  });
}

async function handleApi(request: Request, env: WorkerEnv): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      },
    });
  }

  try {
    if (pathname === "/api/health" && request.method === "GET") {
      return jsonResponse({ ok: true, platform: "cloudflare-workers", origin: siteUrl(env), timestamp: new Date().toISOString() });
    }
    if (pathname === "/api/images-list" && request.method === "GET") return listImages(request, env);
    if ((pathname === "/api/serve-image" || pathname.startsWith("/images/")) && (request.method === "GET" || request.method === "HEAD")) {
      const file = pathname === "/api/serve-image"
        ? new URL(request.url).searchParams.get("file") || ""
        : pathname.slice("/images/".length);
      return serveImage(request, env, file);
    }
    if (pathname === "/api/save-image" && request.method === "POST") return saveImage(request, env);
    if (pathname === "/api/sync-photos" && request.method === "POST") return syncPhotos(request, env);
    if (pathname === "/api/register-media" && request.method === "POST") return registerMedia(request, env);
    if (pathname === "/api/media-registry" && request.method === "GET") return mediaRegistry(request, env);
    if (pathname === "/api/clear-all" && request.method === "POST") {
      return jsonResponse({ success: true, message: "Browser sync mappings cleared; uploaded media remains available" });
    }
    if (
      (pathname === "/api/generate-image-sitemap" || pathname === "/api/image-sitemap/regenerate") &&
      (request.method === "GET" || request.method === "POST")
    ) return generateImageSitemap(request, env);
    return jsonResponse({ success: false, error: "API route not found" }, 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed";
    const status = message.includes("Request body") ? 400 : 500;
    return jsonResponse({ success: false, error: message }, status);
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const redirect = canonicalDomainRedirect(request, env);
    if (redirect) return redirect;

    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/") || pathname.startsWith("/images/")) {
      return handleApi(request, env);
    }
    if (pathname.startsWith("/media/")) {
      const objectPath = pathname.slice("/media/".length).split("/").map(encodeURIComponent).join("/");
      return fetch(new Request(
        `${supabaseUrl(env)}/storage/v1/object/public/media/${objectPath}`,
        { method: request.method, headers: request.headers }
      ));
    }
    if (pathname.startsWith("/cld/")) {
      const publicId = pathname.slice("/cld/".length).split("/").map(encodeURIComponent).join("/");
      return Response.redirect(
        `https://res.cloudinary.com/borle8go/image/upload/f_auto,q_auto/${publicId}`,
        302
      );
    }
    return env.ASSETS.fetch(request);
  },
};
