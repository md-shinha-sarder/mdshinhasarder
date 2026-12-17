import { supabase } from "@/integrations/supabase/client";

/**
 * Connected-Domain Media Upload & Link Engine for MD. Shinha Sarder
 * Canonical Domain: https://mdshinhasarder.com
 */

export const DEFAULT_SITE_ORIGIN = "https://mdshinhasarder.com";

export function getActiveSiteOrigin(): string {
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

export interface GeneratedImageLinks {
  fileName: string;
  websiteUrl: string;
  domainUrl: string;
  domainMediaUrl: string;
  localhostUrl: string;
  localPath: string;
  markdownTag: string;
  htmlTag: string;
}

export function registerMediaInRegistry(item: {
  slug: string;
  publicId: string;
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

    try {
      void supabase.auth
        .getSession()
        .then(({ data }) => {
          const accessToken = data.session?.access_token;
          if (!accessToken) return;
          return fetch("/api/register-media", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify(item),
          });
        })
        .catch(() => {});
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

  const domainUrl = `${activeOrigin}/images/${fileName}`;
  const localPath = `/images/${fileName}`;
  const localhostUrl = `${activeOrigin}/images/${fileName}`;

  registerMediaInRegistry({
    slug: fileName,
    publicId,
    domainUrl,
    name: altTitle,
  });
  if (fileName !== publicId) {
    registerMediaInRegistry({
      slug: publicId,
      publicId,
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
    markdownTag: `![${altTitle}](${domainUrl})`,
    htmlTag: `<img src="${domainUrl}" alt="${altTitle}" loading="lazy" />`,
  };
}

export interface DomainPhotoUploadOutcome {
  fileName: string;
  publicId: string;
  localPath: string;
  domainUrl: string;
  metadataError?: string;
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

  const { error: storageError } = await supabase.storage
    .from("media")
    .upload(uniqueFileName, file, { upsert: true, contentType: file.type });
  if (storageError) {
    throw new Error(`Photo storage upload failed: ${storageError.message}`);
  }

  const safeFileName = uniqueFileName;
  const localPath = `/images/${safeFileName}`;
  const domainUrl = toDomainImageLink(safeFileName, origin);
  let metadataError: string | undefined;
  try {
    const { error } = await supabase.from("media").insert({
      name: file.name,
      url: domainUrl,
      path: safeFileName,
      mime_type: file.type,
      size_bytes: file.size,
    });
    metadataError = error?.message;
  } catch (error) {
    metadataError = error instanceof Error ? error.message : "Unknown media-library error";
  }

  registerMediaInRegistry({
    slug: safeFileName,
    publicId: uniqueSlug,
    domainUrl,
    name: file.name,
  });

  return {
    fileName: safeFileName,
    publicId: uniqueSlug,
    localPath,
    domainUrl,
    metadataError,
    persistedToDisk: false,
    persistedToCloud: true,
  };
}
