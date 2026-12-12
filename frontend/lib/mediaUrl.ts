// Universal Media URL Resolver for MD. Shinha Sarder's Website
// Uses direct /images/ folder paths and connected-domain URLs without blob links.

import { CLOUDINARY_CONFIG, getActiveSiteOrigin } from "./cloudinary";

const SUPABASE_PROJECT_URL = "https://hpnndbmyibbgrlskskyt.supabase.co";
const STORAGE_PREFIX = `${SUPABASE_PROJECT_URL}/storage/v1/object/public/media`;
const SOURCE_MAP_STORAGE_KEY = "shinha_public_images_source_map";

const sourceToPathCache = new Map<string, string>();
let indexHydrated = false;
let indexLoadingPromise: Promise<void> | null = null;

export function normalizeRemoteImageKey(rawUrl: string): string {
  let clean = String(rawUrl || "").trim();
  if (!clean) return "";
  if (/googleusercontent\.com|blogspot\.com/i.test(clean)) {
    clean = clean.replace(/\/(s\d+[^/]*|w\d+[^/]*|h\d+[^/]*)\//i, "/s0/");
    clean = clean.replace(/=(s\d+[^/&?]*|w\d+[^/&?]*|h\d+[^/&?]*)/i, "=s0");
  } else if (/media-amazon\.com/i.test(clean)) {
    clean = clean.replace(/\._[A-Za-z0-9_,-]+_\./i, ".");
  } else if (/twimg\.com/i.test(clean)) {
    clean = clean.replace(/_(400x400|normal|bigger|mini)\./i, ".");
  }
  return clean;
}

function hydrateSourceCacheFromStorage() {
  if (indexHydrated || typeof window === "undefined") return;
  indexHydrated = true;
  try {
    const raw = localStorage.getItem(SOURCE_MAP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string" && v.startsWith("/images/")) {
            sourceToPathCache.set(k, v);
          }
        }
      }
    }

    const rawReg = localStorage.getItem("shinha_media_registry");
    if (rawReg) {
      const reg = JSON.parse(rawReg);
      if (Array.isArray(reg)) {
        for (const entry of reg) {
          if (entry?.sourceUrl && entry?.slug) {
            const fileName = entry.slug.includes(".") ? entry.slug : `${entry.slug}.jpg`;
            const path = `/images/${fileName}`;
            sourceToPathCache.set(entry.sourceUrl, path);
            sourceToPathCache.set(normalizeRemoteImageKey(entry.sourceUrl), path);
          }
        }
      }
    }
  } catch {
    // ignore storage read errors
  }
}

function persistSourceCacheToStorage() {
  if (typeof window === "undefined") return;
  try {
    const obj: Record<string, string> = {};
    for (const [k, v] of sourceToPathCache.entries()) {
      obj[k] = v;
    }
    localStorage.setItem(SOURCE_MAP_STORAGE_KEY, JSON.stringify(obj));
  } catch {
    // ignore quota limits
  }
}

export function registerSourceUrlToImagePath(sourceUrl: string, fileNameOrPath: string) {
  if (!sourceUrl || !fileNameOrPath) return;
  const cleanFile = fileNameOrPath.replace(/^\/+images\//i, "").replace(/^\/+/, "");
  if (!cleanFile) return;
  const folderPath = `/images/${cleanFile}`;
  hydrateSourceCacheFromStorage();
  sourceToPathCache.set(sourceUrl.trim(), folderPath);
  sourceToPathCache.set(normalizeRemoteImageKey(sourceUrl), folderPath);
  persistSourceCacheToStorage();
}

export function lookupPublicImagePath(url?: string | null): string | null {
  if (!url) return null;
  hydrateSourceCacheFromStorage();
  const trimmed = url.trim();
  return (
    sourceToPathCache.get(trimmed) ||
    sourceToPathCache.get(normalizeRemoteImageKey(trimmed)) ||
    null
  );
}

export async function initPublicImagesIndex(force = false): Promise<void> {
  if (typeof window === "undefined") return;
  hydrateSourceCacheFromStorage();
  if (indexLoadingPromise && !force) return indexLoadingPromise;

  indexLoadingPromise = (async () => {
    try {
      let files: any[] = [];
      try {
        const res = await fetch("/images-manifest.json");
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.files)) files = json.files;
        }
      } catch {
        // ignore static fetch failure
      }

      if (files.length === 0) {
        try {
          const apiRes = await fetch("/api/images-list");
          if (apiRes.ok) {
            const json = await apiRes.json();
            if (Array.isArray(json?.files)) files = json.files;
          }
        } catch {
          // ignore dev API failure on static hosts
        }
      }

      let updated = false;
      for (const entry of files) {
        const fileName = entry?.fileName;
        if (!fileName) continue;
        const folderPath = `/images/${fileName}`;
        if (entry.sourceUrl) {
          sourceToPathCache.set(entry.sourceUrl, folderPath);
          sourceToPathCache.set(normalizeRemoteImageKey(entry.sourceUrl), folderPath);
          updated = true;
        }
      }

      if (updated) {
        persistSourceCacheToStorage();
        window.dispatchEvent(new CustomEvent("mds:images:index"));
      }
    } catch {
      // non-blocking
    }
  })();

  return indexLoadingPromise;
}

if (typeof window !== "undefined") {
  hydrateSourceCacheFromStorage();
}

function isSiteDomainHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  const activeHost =
    typeof window !== "undefined" && window.location?.hostname
      ? window.location.hostname.toLowerCase()
      : "";
  return (
    host === "mdshinhasarder.com" ||
    host === "www.mdshinhasarder.com" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    (Boolean(activeHost) && host === activeHost) ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".run.app")
  );
}

function extractSitePath(url: string, prefix: "/images/" | "/media/" | "/cld/"): string | null {
  const clean = url.trim();
  if (clean.toLowerCase().startsWith(prefix)) {
    return clean.slice(prefix.length).split("?")[0] || null;
  }
  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      if (isSiteDomainHost(parsed.hostname) && parsed.pathname.toLowerCase().startsWith(prefix)) {
        return parsed.pathname.slice(prefix.length) || null;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return null;
}

function findUploadedRegistryEntry(slugOrUrl: string): any | null {
  if (typeof window === "undefined" || !slugOrUrl) return null;
  const clean = slugOrUrl.trim();
  const baseName = clean.split("/").pop()?.split("?")[0] || clean;
  const baseNoExt = baseName.replace(/\.[^/.]+$/, "");

  try {
    const rawItems = localStorage.getItem("shinha_media_items");
    if (rawItems) {
      const items = JSON.parse(rawItems);
      if (Array.isArray(items)) {
        const hit = items.find(
          (x: any) =>
            x.url === clean ||
            x.localUrl === clean ||
            x.path === baseName ||
            x.path === baseNoExt ||
            (x.url && x.url.endsWith(`/${baseName}`))
        );
        if (hit) return hit;
      }
    }

    const rawReg = localStorage.getItem("shinha_media_registry");
    if (rawReg) {
      const reg = JSON.parse(rawReg);
      if (Array.isArray(reg)) {
        const hit = reg.find(
          (x: any) =>
            x.domainUrl === clean ||
            x.sourceUrl === clean ||
            x.slug === baseName ||
            x.slug === baseNoExt ||
            x.publicId === baseNoExt ||
            x.name === baseName
        );
        if (hit) return hit;
      }
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

/**
 * Resolves any media URL directly to its /images/ folder path whenever available.
 * Never returns ephemeral blob: links or substitutes unrelated fallback photos.
 */
export function resolveMediaUrl(url?: string | null): string {
  if (!url) return "";
  const trimmed = url.trim();
  if (!trimmed) return "";

  // Never emit blob: URLs — resolve to mapped /images/ path if present, otherwise drop
  if (trimmed.startsWith("blob:")) {
    const entry = findUploadedRegistryEntry(trimmed);
    if (entry?.localUrl && entry.localUrl.startsWith("/images/")) return entry.localUrl;
    if (entry?.path) return `/images/${entry.path}`;
    return "";
  }

  // Handle data:image/ — prefer mapped /images/ path if saved to folder
  if (trimmed.startsWith("data:image/")) {
    return trimmed;
  }

  // Handle https://<connected-domain>/images/[filename] or /images/[filename]
  const imageFile = extractSitePath(trimmed, "/images/");
  if (imageFile) {
    const uploaded = findUploadedRegistryEntry(imageFile);
    if (uploaded && uploaded.savedToDisk === false) {
      if (uploaded.cloudinary_url && uploaded.cloudinary_url.includes("res.cloudinary.com")) {
        return uploaded.cloudinary_url;
      }
      if (uploaded.cloudinaryUrl && uploaded.cloudinaryUrl.includes("res.cloudinary.com")) {
        return uploaded.cloudinaryUrl;
      }
      if (uploaded.previewDataUrl) {
        return uploaded.previewDataUrl;
      }
    }
    return `/images/${imageFile}`;
  }

  // Handle raw filenames like "profile.webp", "site-logo.png", "hero-portrait.jpg"
  if (/^[a-zA-Z0-9_.-]+\.(?:webp|jpg|jpeg|png|svg|ico|gif)$/i.test(trimmed)) {
    return `/images/${trimmed}`;
  }

  // Auto-resolve external Blogger / Book / Song / Website URLs synced inside public/images/
  const syncedFolderPath = lookupPublicImagePath(trimmed);
  if (syncedFolderPath) {
    return syncedFolderPath;
  }

  // If already full Cloudinary URL
  if (trimmed.includes("res.cloudinary.com")) {
    return trimmed;
  }

  // Handle connected-domain or relative /media/ and /cld/ URLs
  const rawSlug = extractSitePath(trimmed, "/media/") || extractSitePath(trimmed, "/cld/");
  if (rawSlug) {
    const slug = decodeURIComponent(rawSlug).trim();
    const found = findUploadedRegistryEntry(slug);
    if (found) {
      if (found.localUrl && found.localUrl.startsWith("/images/")) return found.localUrl;
      if (found.cloudinaryUrl) return found.cloudinaryUrl;
      if (found.cloudinary_url) return found.cloudinary_url;
      if (found.previewDataUrl) return found.previewDataUrl;
    }

    if (slug.includes("/") && !slug.startsWith("cld-")) {
      return `${STORAGE_PREFIX}/${slug}`;
    }

    const publicId = slug.replace(/\.[^/.]+$/, "");
    return `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/upload/f_auto,q_auto/${slug.includes(".") ? slug : publicId}`;
  }

  return trimmed;
}

/**
 * Returns the clean direct /images/<fileName> path when an image belongs to public/images/.
 */
export function toFolderImagePath(url?: string | null): string {
  const resolved = resolveMediaUrl(url);
  if (!resolved) return "";
  if (resolved.startsWith("/images/")) return resolved;
  const matched = lookupPublicImagePath(resolved);
  return matched || resolved;
}

/**
 * Generates clean HTML <img> tag string directly using the folder path or connected domain URL.
 */
export function buildHtmlImgTag(
  pathOrUrl: string,
  alt?: string,
  useConnectedDomain = false,
  customOrigin?: string
): string {
  const resolved = toFolderImagePath(pathOrUrl);
  if (!resolved) return "";
  const origin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");
  const src = useConnectedDomain && resolved.startsWith("/") ? `${origin}${resolved}` : resolved;
  const cleanAlt = (alt || resolved.split("/").pop()?.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " ") || "Image")
    .replace(/"/g, "&quot;");
  return `<img src="${src}" alt="${cleanAlt}" loading="lazy" />`;
}

/**
 * Returns a backup URL belonging STRICTLY to the same uploaded photo
 * (its previewDataUrl or Cloudinary CDN URL) if /images/<file> fails to load.
 * Never returns another person's or unrelated photo.
 */
export function getUploadedPhotoBackupUrl(url?: string | null): string {
  if (!url) return "";
  const entry = findUploadedRegistryEntry(url);
  if (!entry) return "";
  return entry.cloudinary_url || entry.cloudinaryUrl || entry.sourceUrl || entry.previewDataUrl || "";
}

/**
 * Safe image onError handler that checks ONLY this photo's own uploaded/source backup
 * and hides the broken element if none exists (never swaps to /profile.webp or unrelated photos).
 */
export function handleUploadedImageError(
  img: HTMLImageElement,
  originalUrl?: string | null,
  onUnavailable?: () => void
) {
  if (img.dataset.backupTried === "1") {
    img.style.display = "none";
    onUnavailable?.();
    return;
  }
  img.dataset.backupTried = "1";
  const backup = getUploadedPhotoBackupUrl(originalUrl || img.getAttribute("src"));
  if (backup && backup !== img.src) {
    img.src = backup;
  } else {
    const rawFallback = originalUrl && /^https?:\/\//i.test(originalUrl) && !originalUrl.includes("/images/") ? originalUrl : "";
    if (rawFallback && rawFallback !== img.src) {
      img.src = rawFallback;
    } else {
      img.style.display = "none";
      onUnavailable?.();
    }
  }
}

/**
 * Normalizes uploaded media URLs for storage and display.
 */
export function toSiteMediaUrl(url?: string | null): string {
  if (!url) return "";
  return resolveMediaUrl(url);
}

/**
 * Converts any /images/ path, Cloudinary URL, or matched photo into a connected-domain URL.
 */
export function toWebsiteLink(url?: string | null, customOrigin?: string): string {
  if (!url) return "";
  const trimmed = url.trim();
  const origin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");

  const folder = toFolderImagePath(trimmed);
  if (folder.startsWith("/images/")) {
    return `${origin}${folder}`;
  }

  const imageFile = extractSitePath(trimmed, "/images/");
  if (imageFile) {
    return `${origin}/images/${imageFile}`;
  }

  if (trimmed.includes("res.cloudinary.com")) {
    const parts = trimmed.split("/").filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) {
      const publicId = last.replace(/\.[^/.]+$/, "");
      return `${origin}/media/${publicId}`;
    }
  }
  if (trimmed.startsWith("/")) {
    return `${origin}${trimmed}`;
  }
  return trimmed;
}
