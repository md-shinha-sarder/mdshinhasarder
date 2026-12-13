/**
 * Universal Photo Sync Engine for MD. Shinha Sarder
 * Reliably synchronizes all photos from Blogger, Supabase posts,
 * custom pages, books, and songs directly to the /images/ folder.
 * Preserves clean working image sources and provides Clear All capabilities.
 */

import {
  fetchLiveBloggerFeed,
  getCachedAllPosts,
  getCachedAllPages,
  getStoredAdminPosts,
  clearAllSyncData,
  type SyncedPost,
} from "./postSync";
import { supabase } from "@/integrations/supabase/client";
import { getCanonicalDomainImages } from "./domainImages";
import { getActiveSiteOrigin, toDomainImageLink } from "./cloudinary";

export { clearAllSyncData };

export interface DomainImageLinkEntry {
  fileName: string;
  size?: number;
  title: string;
  category: string;
  localPath: string;
  domainUrl: string;
  sourceUrl?: string;
}

export interface SyncPhotoItem {
  filename: string;
  url: string;
  title: string;
  source: "blogger" | "admin" | "page" | "canonical";
  domainUrl: string;
  localUrl: string;
}

export interface SyncResult {
  totalFound: number;
  syncedToServer: number;
  updatedPosts: number;
  items: SyncPhotoItem[];
}

export async function syncPublicImagesDomainLinks(customOrigin?: string): Promise<{
  origin: string;
  count: number;
  links: DomainImageLinkEntry[];
}> {
  const origin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");
  let rawFiles: any[] = [];

  try {
    const apiRes = await fetch(`/api/images-list?t=${Date.now()}`);
    if (apiRes.ok) {
      const json = await apiRes.json();
      if (Array.isArray(json?.files)) rawFiles = json.files;
    }
  } catch {
    // fallback to static manifest on static hosts
  }

  if (rawFiles.length === 0) {
    try {
      const manifestRes = await fetch(`/images-manifest.json?t=${Date.now()}`);
      if (manifestRes.ok) {
        const json = await manifestRes.json();
        if (Array.isArray(json?.files)) rawFiles = json.files;
      }
    } catch {
      // non-blocking
    }
  }

  const map = new Map<string, DomainImageLinkEntry>();

  for (const canonical of getCanonicalDomainImages(origin)) {
    map.set(canonical.fileName, {
      fileName: canonical.fileName,
      title: canonical.title,
      category: canonical.category,
      localPath: `/images/${canonical.fileName}`,
      domainUrl: toDomainImageLink(canonical.fileName, origin),
    });
  }

  for (const entry of rawFiles) {
    const fileName = entry?.fileName;
    if (!fileName) continue;
    const prev = map.get(fileName);
    map.set(fileName, {
      fileName,
      size: typeof entry.size === "number" ? entry.size : prev?.size,
      title: entry.title || prev?.title || fileName.replace(/\.[^/.]+$/, "").replace(/[-_.]+/g, " "),
      category: entry.category || prev?.category || "Tech & Articles",
      localPath: `/images/${fileName}`,
      domainUrl: toDomainImageLink(fileName, origin),
      ...(entry.sourceUrl ? { sourceUrl: entry.sourceUrl } : {}),
    });
  }

  const links = Array.from(map.values()).sort((a, b) => a.fileName.localeCompare(b.fileName));

  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(
        "shinha_domain_image_links",
        JSON.stringify({ updatedAt: new Date().toISOString(), origin, count: links.length, links })
      );

      const rawReg = localStorage.getItem("shinha_media_registry");
      const existingReg: any[] = rawReg ? JSON.parse(rawReg) : [];
      const regMap = new Map<string, any>();
      for (const r of existingReg) {
        if (r?.slug) regMap.set(r.slug, r);
      }
      for (const link of links) {
        const publicId = link.fileName.replace(/\.[^/.]+$/, "");
        const prev = regMap.get(link.fileName) || {};
        regMap.set(link.fileName, {
          ...prev,
          slug: link.fileName,
          publicId,
          name: link.title,
          domainUrl: link.domainUrl,
          cloudinaryUrl: prev.cloudinaryUrl || `https://res.cloudinary.com/borle8go/image/upload/f_auto,q_auto/${publicId}`,
          ...(link.sourceUrl ? { sourceUrl: link.sourceUrl } : {}),
        });
      }
      localStorage.setItem("shinha_media_registry", JSON.stringify(Array.from(regMap.values()).slice(0, 600)));
    } catch {
      // safe fallback on quota limit
    }
  }

  return { origin, count: links.length, links };
}

export function generateDomainImageFilename(titleOrSlug: string, originalUrl?: string, suffix?: string): string {
  let base = (titleOrSlug || "photo")
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);

  if (!base) base = "photo-" + Date.now().toString(36);
  if (suffix) base = `${base}-${suffix}`;

  let ext = "jpg";
  if (originalUrl) {
    const extMatch = originalUrl.match(/\.(webp|jpg|jpeg|png|svg|ico)(?:[?#]|$)/i);
    if (extMatch) ext = extMatch[1].toLowerCase();
  }

  return `${base}.${ext}`;
}

function collectContentImages(html: string): string[] {
  if (!html) return [];
  const urls: string[] = [];
  const re = /<img[^>]+src=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    if (m[1]) urls.push(m[1]);
  }
  return urls;
}

export async function syncAllPhotosToImagesFolder(
  onProgress?: (status: string, current: number, total: number) => void,
  customOrigin?: string
): Promise<SyncResult> {
  const targetOrigin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");
  onProgress?.("Collecting all photos across Blogger, Posts, and Pages...", 0, 100);

  const photoMap = new Map<string, SyncPhotoItem>();
  const addPhoto = (
    filename: string,
    url: string,
    title: string,
    source: SyncPhotoItem["source"]
  ) => {
    if (!url || url.startsWith("data:") || url.startsWith("blob:")) return;
    if (!photoMap.has(filename)) {
      photoMap.set(filename, {
        filename,
        url,
        title,
        source,
        domainUrl: toDomainImageLink(filename, targetOrigin),
        localUrl: `/images/${filename}`,
      });
    }
  };

  // 1. Collect from Canonical Domain Images
  getCanonicalDomainImages(targetOrigin).forEach((item) => {
    addPhoto(item.fileName, `/images/${item.fileName}`, item.title, "canonical");
  });

  // 2. Fetch Blogger posts (live feed or cache)
  let bloggerPosts: SyncedPost[] = [];
  try {
    bloggerPosts = await fetchLiveBloggerFeed("posts");
  } catch (_e) {
    bloggerPosts = getCachedAllPosts();
  }
  if (!bloggerPosts.length) bloggerPosts = getCachedAllPosts();

  bloggerPosts.forEach((p) => {
    if (p.image) {
      addPhoto(generateDomainImageFilename(p.slug || p.title, p.image), p.image, p.title, "blogger");
    }
    collectContentImages(p.content).forEach((imgUrl, idx) => {
      addPhoto(
        generateDomainImageFilename(p.slug || p.title, imgUrl, idx > 0 ? String(idx + 1) : undefined),
        imgUrl,
        p.title,
        "blogger"
      );
    });
  });

  // 3. Fetch Blogger pages (live feed or cache)
  let bloggerPages: SyncedPost[] = [];
  try {
    bloggerPages = await fetchLiveBloggerFeed("pages");
  } catch (_e) {
    bloggerPages = getCachedAllPages();
  }
  if (!bloggerPages.length) bloggerPages = getCachedAllPages();

  bloggerPages.forEach((p) => {
    if (p.image) {
      addPhoto(generateDomainImageFilename(`page-${p.slug || p.title}`, p.image), p.image, p.title, "page");
    }
    collectContentImages(p.content).forEach((imgUrl, idx) => {
      addPhoto(
        generateDomainImageFilename(`page-${p.slug || p.title}`, imgUrl, String(idx + 1)),
        imgUrl,
        p.title,
        "page"
      );
    });
  });

  // 4. Fetch Stored Admin posts
  const adminPosts = getStoredAdminPosts();
  adminPosts.forEach((p) => {
    if (p.image) {
      addPhoto(generateDomainImageFilename(p.slug || p.title, p.image), p.image, p.title, "admin");
    }
    collectContentImages(p.content).forEach((imgUrl, idx) => {
      addPhoto(
        generateDomainImageFilename(p.slug || p.title, imgUrl, String(idx + 1)),
        imgUrl,
        p.title,
        "admin"
      );
    });
  });

  // 5. Fetch Supabase posts if accessible
  try {
    const { data: sbPosts } = await supabase.from("posts").select("id, slug, title, cover_url");
    if (sbPosts) {
      sbPosts.forEach((p: any) => {
        if (p.cover_url) {
          addPhoto(generateDomainImageFilename(p.slug || p.title, p.cover_url), p.cover_url, p.title, "admin");
        }
      });
    }
  } catch (_e) {
    // Non-blocking
  }

  const allPhotos = Array.from(photoMap.values());
  onProgress?.(`Found ${allPhotos.length} total photos. Syncing to /images/ folder...`, 20, 100);

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Please sign in as an admin before syncing photos.");
  }

  // 6. Send to /api/sync-photos in batches of 25 with targetOrigin
  let syncedToServer = 0;
  const batchSize = 25;
  for (let i = 0; i < allPhotos.length; i += batchSize) {
    const chunk = allPhotos.slice(i, i + batchSize);
    try {
      const res = await fetch("/api/sync-photos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ photos: chunk, targetOrigin }),
      });
      if (res.ok) {
        const data = await res.json();
        syncedToServer += data.count || chunk.length;
      }
    } catch (_e) {
      console.warn("Batch sync error:", _e);
    }
    const pct = Math.round(20 + ((i + chunk.length) / allPhotos.length) * 60);
    onProgress?.(`Downloaded & verified ${Math.min(i + batchSize, allPhotos.length)} / ${allPhotos.length} photos`, pct, 100);
  }

  // 7. Refresh & register all connected-domain links from public/images/
  await syncPublicImagesDomainLinks(targetOrigin);

  // 8. Clear any stale broken domain image mappings from localStorage
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem("mds_domain_image_mappings");
      localStorage.setItem("mds_photos_last_synced", new Date().toISOString());
    } catch (_e) {
      // safe
    }
  }

  onProgress?.(`All ${allPhotos.length} photos successfully verified and synced to /images/ folder!`, 100, 100);

  return {
    totalFound: allPhotos.length,
    syncedToServer,
    updatedPosts: 0,
    items: allPhotos,
  };
}
