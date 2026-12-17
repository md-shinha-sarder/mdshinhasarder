import type { BlogPost } from "@/hooks/usePosts";
import { postPath } from "@/lib/postUrl";
import { resolveMediaUrl } from "@/lib/mediaUrl";

export const SITE = {
  name: "MD. Shinha Sarder",
  url: "https://mdshinhasarder.com",
  twitter: "@mdshinhasarder",
  description:
    "MD. Shinha Sarder is known as the Founder & CEO of IT Tech BD and Biostar TV World who born on 5 November , 2004. He also known as an Entrepreneur, Musical Artist, Author, Researcher, YouTuber and Content Creator. Regular student at CSE in Northern University of Businesses and Technology, Khulna.",
};

const stripHtml = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

export const cleanText = (raw: string) =>
  raw
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/[•▪●■◦‣⁃]/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export const autoDescription = (post: Pick<BlogPost, "title" | "excerpt" | "content">): string => {
  const sources = [post.excerpt || "", stripHtml(post.content || "")];
  for (const raw of sources) {
    const clean = cleanText(raw);
    if (clean.length >= 60) {
      const slice = clean.slice(0, 158);
      const cut = slice.lastIndexOf(" ");
      return (cut > 90 ? slice.slice(0, cut) : slice).trim() + (clean.length > 158 ? "…" : "");
    }
  }
  return post.title ? `${post.title} — Read the full article by ${SITE.name}.`.slice(0, 158) : "";
};

export const autoTitle = (title: string): string => {
  const suffix = ` - ${SITE.name}`;
  if (!title) return SITE.name;
  return `${title}${suffix}`;
};

const toAbsoluteSeoImage = (raw?: string): string => {
  const resolved = resolveMediaUrl(raw);
  if (!resolved) return `${SITE.url}/profile.webp`;
  if (/^https?:\/\//i.test(resolved)) return resolved;
  return `${SITE.url}${resolved.startsWith("/") ? resolved : `/${resolved}`}`;
};

export const buildSeo = (post: BlogPost, isPage = false) => {
  const cleanPageSlug = String(post.slug || "").replace(/\.html?$/i, "");
  const canonical = isPage
    ? `${SITE.url}/p/${encodeURIComponent(cleanPageSlug)}.html`
    : `${SITE.url}${postPath(post)}`;
  const metaTitle = post.seo_title?.trim() || autoTitle(post.title);
  const metaDescription = post.seo_description?.trim() || autoDescription(post);
  const firstInlineImg = post.content?.match(/<img\b[^>]*?src=["']([^"']+)["']/i)?.[1] || "";
  const ogImage = toAbsoluteSeoImage(post.image || firstInlineImg);
  return {
    canonical,
    metaTitle,
    metaDescription,
    ogImage,
    ogTitle: post.title.slice(0, 110),
    ogDescription: metaDescription,
    twitterTitle: post.title.slice(0, 70),
    twitterDescription: metaDescription,
  };
};

