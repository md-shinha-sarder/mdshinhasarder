// Image SEO helpers: descriptive alt text, canonical domain URLs, and proper sizing/loading attributes.

export const SITE_DOMAIN = "https://mdshinhasarder.com";
const BRAND = "MD. Shinha Sarder";

export function slugify(text?: string | null): string {
  if (!text) return "image";
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 60);
}

import { toCloudinaryImageUrl, getCloudinaryFetchUrl, CLOUDINARY_CONFIG, getActiveSiteOrigin } from "./cloudinary";
import { resolveMediaUrl, toFolderImagePath } from "./mediaUrl";

/**
 * Transforms any image URL to the canonical SEO format on the connected domain (/images/...)
 * Pattern: {activeOrigin}/images/{captionSlug}.{imageFileName}.{ext}
 */
export function toDomainImageUrl(
  src?: string | null,
  caption?: string | null,
  customOrigin?: string
): string {
  const origin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");
  if (!src) return `${origin}/profile.webp`;

  const trimmed = src.trim();

  // If already profile.webp
  if (trimmed.endsWith("/profile.webp") || trimmed === "profile.webp") {
    return `${origin}/profile.webp`;
  }

  // If already a site /images/ URL on connected domain, canonical domain, or relative /images/ path
  if (trimmed.startsWith("/images/")) {
    return `${origin}${trimmed}`;
  }
  const imgMatch = trimmed.match(/^https?:\/\/(?:www\.)?mdshinhasarder\.com\/images\/(.+)$/i);
  if (imgMatch) {
    return `${origin}/images/${imgMatch[1]}`;
  }
  if (trimmed.startsWith(`${origin}/images/`) || trimmed.startsWith(`${origin}/`)) {
    return trimmed;
  }

  // Detect extension
  const extMatch = trimmed.match(/\.(webp|jpg|jpeg|png|svg|ico)(?:[?#]|$)/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : "jpg";

  // Extract base filename from path
  const lastSegment = trimmed.split("/").pop()?.split("?")[0] || "image";
  const rawBase = lastSegment.replace(/\.[^/.]+$/, "");
  const cleanBase = slugify(rawBase) || "asset";

  if (caption && caption.trim()) {
    const captionSlug = slugify(caption);
    return `${origin}/images/${captionSlug}.${cleanBase}.${ext}`;
  }

  return `${origin}/images/${cleanBase}.${ext}`;
}

export { toCloudinaryImageUrl, getCloudinaryFetchUrl, CLOUDINARY_CONFIG };


export function buildAlt(title?: string | null, extra?: string | string[] | null): string {
  const t = (title || "").trim();
  const tags = Array.isArray(extra) ? extra.filter(Boolean).join(", ") : (extra || "");
  const parts = [t, tags, BRAND].filter(Boolean);
  // De-duplicate words while preserving order; cap length for SEO.
  const seen = new Set<string>();
  const words: string[] = [];
  for (const w of parts.join(" - ").split(/\s+/)) {
    const k = w.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!k || seen.has(k)) continue;
    seen.add(k);
    words.push(w);
  }
  return words.join(" ").slice(0, 125);
}

/**
 * Upgrades any image URL (Blogger, Google User Content, Amazon, Twitter, Wiki)
 * to its 100% original, uncompressed, crystal-clear full-resolution upload.
 */
export function toFullResolutionImageUrl(url?: string | null): string {
  if (!url) return "";
  let clean = url.trim();

  // 1. Google / Blogger User Content
  // Handles /s72-w...-h...-c/, /s320/, /s1600/, /w680/, etc.
  if (/googleusercontent\.com|blogspot\.com/i.test(clean)) {
    clean = clean.replace(/\/(s\d+[^/]*|w\d+[^/]*|h\d+[^/]*)\//i, "/s0/");
    // Handles parameter style /img/a/...=s72-w240-h320-c or =w240-h320
    clean = clean.replace(/=(s\d+[^/&?]*|w\d+[^/&?]*|h\d+[^/&?]*)/i, "=s0");
  }
  // 2. Amazon Media (strip ._SX..._)
  else if (/media-amazon\.com/i.test(clean)) {
    clean = clean.replace(/\._[A-Za-z0-9_,-]+_\./i, ".");
  }
  // 3. Twitter / X Media (strip _400x400)
  else if (/twimg\.com/i.test(clean)) {
    clean = clean.replace(/_(400x400|normal|bigger|mini)\./i, ".");
  }
  // 4. Wiki Thumbnails
  else if (clean.includes("/thumb/")) {
    clean = clean.replace(/\/thumb(\/[^/]+\/[^/]+\/[^/]+)\/[^/]+$/i, "$1");
  }

  return clean;
}

/**
 * Automatically rewrites all <img> src URLs inside HTML content to direct /images/<fileName>
 * folder paths (or connected domain URLs), and strips ephemeral blob: links.
 */
export function rewriteHtmlImagesToFolderPath(
  html: string,
  useConnectedDomain = false,
  customOrigin?: string
): string {
  if (!html) return html;
  const origin = (customOrigin || getActiveSiteOrigin()).replace(/\/+$/, "");

  const toTargetSrc = (rawSrc: string): string => {
    const trimmed = (rawSrc || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("blob:")) return "";
    const resolved = toFolderImagePath(resolveMediaUrl(trimmed));
    if (!resolved) return "";
    if (useConnectedDomain && resolved.startsWith("/images/")) {
      return `${origin}${resolved}`;
    }
    return resolved;
  };

  let out = html.replace(
    /<img\b([^>]*?)\bsrc\s*=\s*(["'])([^"']+)\2([^>]*?)\/?>(?!\s*<\/img>)/gi,
    (full, before: string, quote: string, src: string, after: string) => {
      const nextSrc = toTargetSrc(src);
      if (!nextSrc) return "";
      const fullRes = nextSrc.startsWith("/") ? nextSrc : toFullResolutionImageUrl(nextSrc);
      return `<img${before}src=${quote}${escapeAttr(fullRes)}${quote}${after} />`;
    }
  );

  // Also rewrite wrapping <a href="..."> pointing directly to image files synced in /images/
  out = out.replace(
    /<a\b([^>]*?)\bhref\s*=\s*(["'])(https?:\/\/[^"']+(?:\.(?:webp|jpg|jpeg|png|gif)|googleusercontent\.com\/img\/[^"']+))\2([^>]*)>/gi,
    (full, before: string, quote: string, href: string, after: string) => {
      const matched = toFolderImagePath(href);
      if (matched && matched.startsWith("/images/")) {
        const finalHref = useConnectedDomain ? `${origin}${matched}` : matched;
        return `<a${before}href=${quote}${escapeAttr(finalHref)}${quote}${after}>`;
      }
      return full;
    }
  );

  return out;
}

/**
 * Rewrites <img> and <a> tags inside post HTML so photos use direct /images/ folder paths
 * (or full original resolution for unsynced remote photos), stripping tiny width/height
 * constraints and adding clean SEO alt attributes.
 */
export function enhanceContentImages(html: string, title?: string | null): string {
  if (!html) return html;
  let i = 0;

  // 1. Rewrite <img> and image links to /images/ folder paths automatically
  let processed = rewriteHtmlImagesToFolderPath(html, false);

  // 2. Upgrade remaining remote <a> links wrapping images to full original resolution (/s0/ or =s0)
  processed = processed
    .replace(/<a\b([^>]*?href=["'])(https?:\/\/[^"']*?)\/(s\d+[^/]*|w\d+[^/]*|h\d+[^/]*)\/([^"']+["'][^>]*>)/gi, '$1$2/s0/$4')
    .replace(/<a\b([^>]*?href=["'])(https?:\/\/[^"']*?)=(s\d+[^/&"']*|w\d+[^/&"']*|h\d+[^/&"']*)([^"']*["'][^>]*>)/gi, '$1$2=s0$4');

  // 3. Ensure every <img> tag has full resolution / folder path, responsive styling & SEO alt
  processed = processed.replace(/<img\b([^>]*?)\/?>(?!\s*<\/img>)/gi, (_m, attrs: string) => {
    i += 1;
    let out = attrs.trim();

    // If src is blob:, remove it cleanly
    if (/\bsrc=["']blob:/i.test(out)) return "";

    // Upgrade any remaining remote Google/Blogger image src to /s0/ or =s0
    out = out
      .replace(/(src=["']https?:\/\/[^"']*?)\/(s\d+[^/]*|w\d+[^/]*|h\d+[^/]*)\//gi, '$1/s0/')
      .replace(/(src=["']https?:\/\/[^"']*?)=(s\d+[^/&"']*|w\d+[^/&"']*|h\d+[^/&"']*)/gi, '$1=s0');

    // Strip hardcoded Blogger thumbnail attributes that compress images
    out = out.replace(/\b(width|height)\s*=\s*["']\d+["']/gi, '');

    const hasAlt = /\balt\s*=/i.test(out);
    const hasLoading = /\bloading\s*=/i.test(out);
    const hasDecoding = /\bdecoding\s*=/i.test(out);
    const hasPriority = /\bfetchpriority\s*=/i.test(out);

    if (!hasAlt) out += ` alt="${escapeAttr(buildAlt(title, `photo ${i}`))}"`;
    else out = out.replace(/\balt\s*=\s*(["'])\s*\1/i, ` alt="${escapeAttr(buildAlt(title, `photo ${i}`))}"`);
    if (!hasLoading) out += ` loading="lazy"`;
    if (!hasDecoding) out += ` decoding="async"`;
    if (!hasPriority) out += ` fetchpriority="low"`;

    return `<img ${out.trim()} class="w-full max-w-full h-auto object-contain rounded-xl my-4 mx-auto" />`;
  });

  return processed;
}

function escapeAttr(s: string) {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
