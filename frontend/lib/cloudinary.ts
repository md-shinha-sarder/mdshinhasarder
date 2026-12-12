/**
 * Cloudinary Integration for MD. Shinha Sarder
 * Cloud Name: borle8go
 * API Key: 936238538312159
 * Canonical Domain: https://mdshinhasarder.com
 */

export const DEFAULT_SITE_ORIGIN = "https://mdshinhasarder.com";

export function getActiveSiteOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  if (typeof process !== "undefined" && process.env?.SITE_URL) {
    return process.env.SITE_URL.replace(/\/+$/, "");
  }
  return DEFAULT_SITE_ORIGIN;
}

export function toDomainImageLink(fileNameOrUrl: string, origin?: string): string {
  const base = (origin || getActiveSiteOrigin()).replace(/\/+$/, "");
  const clean = (fileNameOrUrl || "").trim().replace(/^\/+/, "");
  if (!clean) return `${base}/images/`;
  if (/^https?:\/\//i.test(clean)) {
    try {
      const parsed = new URL(clean);
      const last = parsed.pathname.split("/").filter(Boolean).pop() || "photo.jpg";
      return `${base}/images/${last}`;
    } catch {
      // fall through
    }
  }
  if (clean.startsWith("images/")) {
    return `${base}/${clean}`;
  }
  const fileOnly = clean.split("/").pop()?.split("?")[0] || clean;
  return `${base}/images/${fileOnly}`;
}

export const CLOUDINARY_CONFIG = {
  cloudName:
    (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_CLOUDINARY_CLOUD_NAME) ||
    "borle8go",
  apiKey:
    (typeof import.meta !== "undefined" && (import.meta as any).env?.VITE_CLOUDINARY_API_KEY) ||
    "936238538312159",
  apiSecret: (typeof process !== "undefined" && process.env?.CLOUDINARY_API_SECRET) || "",
  canonicalDomain: DEFAULT_SITE_ORIGIN,
};

export interface GeneratedImageLinks {
  fileName: string;
  websiteUrl: string;
  domainUrl: string;
  domainMediaUrl: string;
  localhostUrl: string;
  localPath: string;
  cloudinaryCdnUrl: string;
  cloudinaryAutoUrl: string;
  cloudinaryFetchUrl: string;
  cldUrl: string;
  markdownTag: string;
  htmlTag: string;
}

export function registerMediaInRegistry(item: {
  slug: string;
  publicId: string;
  cloudinaryUrl: string;
  domainUrl?: string;
  name?: string;
}) {
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("shinha_media_registry");
      const list = raw ? JSON.parse(raw) : [];
      const idx = list.findIndex((x: any) => x.slug === item.slug || x.publicId === item.publicId);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...item };
      } else {
        list.unshift(item);
      }
      localStorage.setItem("shinha_media_registry", JSON.stringify(list.slice(0, 100)));
    } catch (_err) {
      void _err;
    }

    // Also register on local server if active
    try {
      fetch("/api/register-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      }).catch(() => {});
    } catch (_err) {
      void _err;
    }
  }
}

export function extractPublicIdOrName(input: string): { publicId: string; fileName: string } {
  const cleaned = (input || "").trim();
  if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
    try {
      const u = new URL(cleaned);
      const parts = u.pathname.split("/").filter(Boolean);
      const last = parts[parts.length - 1] || "image";
      if (last.includes(".")) {
        const publicId = last.replace(/\.[^/.]+$/, "");
        return { publicId, fileName: last };
      }
      return { publicId: last, fileName: `${last}.jpg` };
    } catch (_e) {
      void _e;
    }
  }
  const publicId = cleaned.replace(/\.[^/.]+$/, "");
  const fileName = cleaned.includes(".") ? cleaned : `${cleaned}.jpg`;
  return { publicId, fileName };
}

export function generateAllImageLinks(
  nameOrUrl: string,
  title?: string,
  customOrigin?: string
): GeneratedImageLinks {
  const { publicId, fileName } = extractPublicIdOrName(nameOrUrl);
  const altTitle = title || publicId.replace(/[-_]/g, " ");
  const activeOrigin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");

  // Connected-domain Image Link under /images folder:
  const domainUrl = `${activeOrigin}/images/${fileName}`;
  const localPath = `/images/${fileName}`;
  const cldUrl = `${activeOrigin}/cld/${publicId}`;
  const localhostUrl = `${activeOrigin}/images/${fileName}`;

  const cloudinaryCdnUrl = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/upload/${publicId}`;
  const cloudinaryAutoUrl = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/upload/f_auto,q_auto/${publicId}`;
  const cloudinaryFetchUrl = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/fetch/f_auto,q_auto/${domainUrl}`;

  // Automatically record both publicId and fileName in the media registry
  registerMediaInRegistry({
    slug: fileName,
    publicId,
    cloudinaryUrl: cloudinaryAutoUrl,
    domainUrl,
    name: altTitle,
  });
  if (fileName !== publicId) {
    registerMediaInRegistry({
      slug: publicId,
      publicId,
      cloudinaryUrl: cloudinaryAutoUrl,
      domainUrl,
      name: altTitle,
    });
  }

  return {
    fileName,
    websiteUrl: domainUrl,
    domainUrl,
    domainMediaUrl: domainUrl,
    localhostUrl,
    localPath,
    cloudinaryCdnUrl,
    cloudinaryAutoUrl,
    cloudinaryFetchUrl,
    cldUrl,
    markdownTag: `![${altTitle}](${domainUrl})`,
    htmlTag: `<img src="${domainUrl}" alt="${altTitle}" loading="lazy" />`,
  };
}

async function computeSha1(str: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const enc = new TextEncoder();
    const hashBuf = await crypto.subtle.digest("SHA-1", enc.encode(str));
    const hashArr = Array.from(new Uint8Array(hashBuf));
    return hashArr.map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  return "";
}

export interface CloudinaryUploadResult {
  asset_id: string;
  public_id: string;
  version: number;
  format: string;
  width: number;
  height: number;
  bytes: number;
  url: string;
  secure_url: string;
  domain_url: string;
  media_redirect_url: string;
  localhost_url: string;
  cdn_optimized_url: string;
  fetch_url: string;
}

export async function uploadImageToCloudinary(
  file: File | Blob,
  customPublicId?: string,
  folder?: string,
  skipServerSave = false
): Promise<CloudinaryUploadResult> {
  const timestamp = Math.floor(Date.now() / 1000);
  const params: Record<string, string> = { timestamp: String(timestamp) };
  if (folder) params.folder = folder;

  let publicIdToUse = customPublicId;
  if (!publicIdToUse && (file as File).name) {
    const rawName = (file as File).name.replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "-").toLowerCase();
    if (rawName && rawName.length > 2) {
      publicIdToUse = rawName;
    }
  }
  if (publicIdToUse) params.public_id = publicIdToUse;

  const sortedKeys = Object.keys(params).sort();
  const strToSign = sortedKeys.map((k) => `${k}=${params[k]}`).join("&") + CLOUDINARY_CONFIG.apiSecret;
  const signature = await computeSha1(strToSign);

  const formData = new FormData();
  formData.append("file", file);
  formData.append("api_key", CLOUDINARY_CONFIG.apiKey);
  formData.append("timestamp", String(timestamp));
  if (folder) formData.append("folder", folder);
  if (publicIdToUse) formData.append("public_id", publicIdToUse);
  if (signature) formData.append("signature", signature);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cloudinary upload failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const returnedPublicId = data.public_id || "image";
  const cleanFilename = `${returnedPublicId.split("/").pop()}.${data.format || "webp"}`;

  // Connected-domain Image Link under /images folder:
  const currentOrigin = getActiveSiteOrigin();
  const domain_url = `${currentOrigin}/images/${cleanFilename}`;
  const media_redirect_url = domain_url;
  const localhost_url = domain_url;

  if (!skipServerSave) {
    // Save directly to /public/images/ folder via server API
    try {
      if (typeof window !== "undefined" && file instanceof Blob && file.size <= 2_800_000) {
        const reader = new FileReader();
        reader.onload = () => {
          const b64 = (reader.result || "").toString().split(";base64,").pop();
          if (b64) {
            fetch("/api/save-image", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ fileName: cleanFilename, base64: b64 }),
            }).catch(() => {});
          }
        };
        reader.readAsDataURL(file);
      }
    } catch (_e) {
      void _e;
    }
  }
  const cdn_optimized_url = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/upload/f_auto,q_auto/${returnedPublicId}`;
  const fetch_url = `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/fetch/f_auto,q_auto/${media_redirect_url}`;

  // Register uploaded asset so domain redirect works seamlessly across server and client
  registerMediaInRegistry({
    slug: returnedPublicId,
    publicId: returnedPublicId,
    cloudinaryUrl: cdn_optimized_url,
    domainUrl: media_redirect_url,
    name: cleanFilename,
  });
  registerMediaInRegistry({
    slug: cleanFilename,
    publicId: returnedPublicId,
    cloudinaryUrl: cdn_optimized_url,
    domainUrl: media_redirect_url,
    name: cleanFilename,
  });

  return {
    ...data,
    domain_url,
    media_redirect_url,
    localhost_url,
    cdn_optimized_url,
    fetch_url,
  };
}

export async function readFileAsUploadDataUrl(file: File, maxBytes = 2_600_000): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      if (!file.type.startsWith("image/") || file.type === "image/svg+xml" || raw.length <= maxBytes) {
        resolve(raw);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;
        const MAX = 1600;
        if (width > MAX || height > MAX) {
          if (width > height) {
            height = Math.round((height * MAX) / width);
            width = MAX;
          } else {
            width = Math.round((width * MAX) / height);
            height = MAX;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const outMime = file.type === "image/png" ? "image/png" : "image/jpeg";
          resolve(canvas.toDataURL(outMime, 0.88));
        } else {
          resolve(raw);
        }
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.onerror = () => resolve("");
    reader.readAsDataURL(file);
  });
}

export interface DomainPhotoUploadOutcome {
  fileName: string;
  publicId: string;
  localPath: string;
  domainUrl: string;
  cdnUrl: string;
  assetId?: string;
  persistedToDisk: boolean;
  persistedToCloud: boolean;
}

export async function uploadPhotoToConnectedDomain(
  file: File,
  customOrigin?: string
): Promise<DomainPhotoUploadOutcome> {
  const origin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");
  const rawExt = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const baseClean =
    file.name
      .replace(/\.[^/.]+$/, "")
      .replace(/[^a-zA-Z0-9_-]/g, "-")
      .toLowerCase() || "photo";
  const uniqueSlug = `${baseClean}-${Date.now().toString(36).slice(-4)}`;
  const uniqueFileName = `${uniqueSlug}.${rawExt}`;

  const [payloadDataUrl, cloudinaryAttempt] = await Promise.all([
    readFileAsUploadDataUrl(file),
    uploadImageToCloudinary(file, uniqueSlug, undefined, true).catch(() => null),
  ]);

  const cdnUrl = cloudinaryAttempt?.cdn_optimized_url || cloudinaryAttempt?.secure_url || "";
  let safeFileName = uniqueFileName;
  let localPath = `/images/${uniqueFileName}`;
  let domainUrl = toDomainImageLink(uniqueFileName, origin);
  let persistedToDisk = false;
  let persistedToCloud = Boolean(cdnUrl);

  if (payloadDataUrl) {
    try {
      const saveRes = await fetch("/api/save-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: uniqueFileName,
          dataUrl: payloadDataUrl,
          title: file.name,
          cloudinaryUrl: cdnUrl || undefined,
        }),
      });
      if (saveRes.ok) {
        const json = await saveRes.json();
        if (json?.fileName) safeFileName = json.fileName;
        localPath = `/images/${safeFileName}`;
        domainUrl = toDomainImageLink(safeFileName, origin);
        persistedToDisk = Boolean(json?.persistedToDisk);
        persistedToCloud = persistedToCloud || Boolean(json?.persistedToCloud) || Boolean(json?.success);
      }
    } catch {
      // non-fatal if offline or serverless limit hit; Cloudinary & /api/serve-image keep /images/<file> working
    }
  }

  registerMediaInRegistry({
    slug: safeFileName,
    publicId: uniqueSlug,
    cloudinaryUrl: cdnUrl || domainUrl,
    domainUrl,
    name: file.name,
  });

  return {
    fileName: safeFileName,
    publicId: uniqueSlug,
    localPath,
    domainUrl,
    cdnUrl,
    assetId: cloudinaryAttempt?.asset_id,
    persistedToDisk,
    persistedToCloud,
  };
}

export interface CloudinaryTransformOptions {
  width?: number;
  height?: number;
  crop?: "fill" | "scale" | "fit" | "limit" | "thumb" | "auto";
  quality?: "auto" | "auto:best" | "auto:good" | "auto:eco" | number;
  format?: "auto" | "webp" | "avif" | "jpg" | "png";
  gravity?: "auto" | "face" | "center";
}

/**
 * Builds standard Cloudinary transformation string
 */
export function buildTransformString(options?: CloudinaryTransformOptions): string {
  const parts: string[] = [];

  const format = options?.format || "auto";
  const quality = options?.quality || "auto";
  parts.push(`f_${format}`, `q_${quality}`);

  if (options?.crop) {
    parts.push(`c_${options.crop}`);
  }
  if (options?.width) {
    parts.push(`w_${options.width}`);
  }
  if (options?.height) {
    parts.push(`h_${options.height}`);
  }
  if (options?.gravity) {
    parts.push(`g_${options.gravity}`);
  }

  return parts.join(",");
}

/**
 * Returns a direct Cloudinary delivery URL for an uploaded public ID
 * Example: https://res.cloudinary.com/borle8go/image/upload/f_auto,q_auto/cld-sample-5
 */
export function getCloudinaryUploadUrl(
  publicId: string,
  options?: CloudinaryTransformOptions
): string {
  const cleanId = publicId.replace(/^\/+/, "");
  const transforms = buildTransformString(options);
  return `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/upload/${transforms}/${cleanId}`;
}

/**
 * Returns an auto-optimizing Cloudinary fetch delivery URL for any remote or domain image
 * Example: https://res.cloudinary.com/borle8go/image/fetch/f_auto,q_auto/https://mdshinhasarder.com/images/...
 */
export function getCloudinaryFetchUrl(
  sourceUrl: string,
  options?: CloudinaryTransformOptions
): string {
  if (!sourceUrl) return "";
  let absoluteUrl = sourceUrl.trim();

  // If relative path like /images/profile.webp, expand to connected domain
  if (absoluteUrl.startsWith("/")) {
    absoluteUrl = `${getActiveSiteOrigin()}${absoluteUrl}`;
  }

  // If already a Cloudinary fetch URL, return it
  if (absoluteUrl.includes(`res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/fetch/`)) {
    return absoluteUrl;
  }

  const transforms = buildTransformString(options);
  return `https://res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/fetch/${transforms}/${encodeURI(absoluteUrl)}`;
}

/**
 * Transforms any image to an optimized Cloudinary URL while preserving canonical SEO domain mapping
 */
export function toCloudinaryImageUrl(
  src?: string | null,
  options?: CloudinaryTransformOptions
): string {
  if (!src) return "";
  const trimmed = src.trim();

  // If public ID (doesn't start with http or /)
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://") && !trimmed.startsWith("/")) {
    return getCloudinaryUploadUrl(trimmed, options);
  }

  // If it's already an upload URL on our cloud
  if (trimmed.includes(`res.cloudinary.com/${CLOUDINARY_CONFIG.cloudName}/image/upload/`)) {
    return trimmed;
  }

  // For domain URLs or remote images, use Cloudinary fetch proxy
  return getCloudinaryFetchUrl(trimmed, options);
}

/**
 * Pre-defined canonical Cloudinary mappings for MD. Shinha Sarder website assets
 */
export const CANONICAL_CLOUDINARY_ASSETS = {
  profile: {
    domainUrl: "https://mdshinhasarder.com/profile.webp",
    localPath: "/images/md-shinha-sarder-official-portrait.profile.webp",
    publicId: "md-shinha-sarder-official-portrait",
    title: "MD. Shinha Sarder - Official Portrait",
  },
  heroPortrait: {
    domainUrl: "https://mdshinhasarder.com/hero-portrait.jpg",
    localPath: "/images/hero-portrait.jpg",
    publicId: "md-shinha-sarder-author-researcher",
    title: "MD. Shinha Sarder - Author & Researcher",
  },
  heroBg: {
    domainUrl: "https://mdshinhasarder.com/hero-bg.jpg",
    localPath: "/images/hero-bg.jpg",
    publicId: "md-shinha-sarder-creative-tech-studio",
    title: "Creative Tech Studio Background",
  },
  favicon: {
    domainUrl: "https://mdshinhasarder.com/favicon.webp",
    localPath: "/images/favicon.webp",
    publicId: "md-shinha-sarder-brand-emblem",
    title: "Brand Emblem Favicon",
  },
  sample5: {
    domainUrl: "https://res.cloudinary.com/borle8go/image/upload/cld-sample-5",
    localPath: "/images/md-shinha-sarder-official-portrait.profile.webp",
    publicId: "cld-sample-5",
    title: "Cloudinary Sample Asset 5",
  },
};
