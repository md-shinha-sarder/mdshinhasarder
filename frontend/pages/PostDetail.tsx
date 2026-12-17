import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { ArrowLeft, Calendar, Facebook, Twitter, Linkedin, Link as LinkIcon, MessageCircle, Compass, Home, BookOpen, Music, FileText, ZoomIn, Maximize2, ExternalLink, X, BadgeCheck, Sparkles } from "lucide-react";
import { FaFacebookF, FaXTwitter, FaYoutube, FaSpotify, FaGithub, FaInstagram } from "react-icons/fa6";
import Navbar from "@/components/Navbar";
import SiteBackground from "@/components/SiteBackground";
import FooterSection from "@/components/FooterSection";
import ErrorBoundary from "@/components/ErrorBoundary";
import { usePosts, usePages } from "@/hooks/usePosts";
import { postPath } from "@/lib/postUrl";
import { buildSeo } from "@/lib/seo";
import { buildAlt, enhanceContentImages, toFullResolutionImageUrl } from "@/lib/imageSeo";
import { getStoredAdminPosts, getCachedAllPosts, getCachedAllPages } from "@/lib/postSync";
import { resolveMediaUrl, handleUploadedImageError } from "@/lib/mediaUrl";
import { toast } from "sonner";

const fmt = (d?: string | null) => {
  if (!d) return "";
  try {
    return new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  } catch {
    return "";
  }
};

/**
 * Strips duplicate cover/hero image from the post HTML content so the photo
 * is rendered only once ("all post photo akta hba 2 ber hba na").
 */
function stripDuplicateCoverImage(html: string, heroImage?: string | null): string {
  if (!html) return "";
  if (!heroImage) return html;

  const extractToken = (url: string) => {
    if (!url) return "";
    const clean = url
      .replace(/https?:\/\//i, "")
      .replace(/\/s\d+(-c)?\//i, "/")
      .replace(/\/w\d+-h\d+[^/]*\//i, "/")
      .replace(/\/d\//i, "/");
    const parts = clean.split("/").filter(Boolean);
    return parts[parts.length - 1] || clean;
  };

  const heroToken = extractToken(heroImage);
  let cleaned = html;
  let firstRemoved = false;

  // 1. Remove separator divs containing matching image or leading image
  cleaned = cleaned.replace(/<div[^>]*class=["'][^"']*separator[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi, (match, inner) => {
    const imgMatch = inner.match(/<img[^>]+src=["']([^"']+)["']/i);
    const hrefMatch = inner.match(/<a[^>]+href=["']([^"']+)["']/i);
    const imgSrc = imgMatch ? imgMatch[1] : "";
    const hrefSrc = hrefMatch ? hrefMatch[1] : "";

    const imgToken = extractToken(imgSrc);
    const hrefToken = extractToken(hrefSrc);

    const isMatch =
      (imgToken && (imgToken === heroToken || heroImage.includes(imgToken) || imgSrc.includes(heroToken))) ||
      (hrefToken && (hrefToken === heroToken || heroImage.includes(hrefToken) || hrefSrc.includes(heroToken)));

    if (isMatch || !firstRemoved) {
      firstRemoved = true;
      return "";
    }
    return match;
  });

  // 2. Remove <a> wrapping <img> if matching heroImage or if leading image
  cleaned = cleaned.replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?<img[^>]+src=["']([^"']+)["'][^>]*>[\s\S]*?)<\/a>/gi, (match, href, _inner, src) => {
    const imgToken = extractToken(src);
    const hrefToken = extractToken(href);

    const isMatch =
      (imgToken && (imgToken === heroToken || heroImage.includes(imgToken) || src.includes(heroToken))) ||
      (hrefToken && (hrefToken === heroToken || heroImage.includes(hrefToken) || href.includes(heroToken)));

    if (isMatch || !firstRemoved) {
      firstRemoved = true;
      return "";
    }
    return match;
  });

  // 3. Remove standalone <img> if matching heroImage or if leading image
  cleaned = cleaned.replace(/<img[^>]+src=["']([^"']+)["'][^>]*\/?>/gi, (match, src) => {
    const imgToken = extractToken(src);
    const isMatch = imgToken && (imgToken === heroToken || heroImage.includes(imgToken) || src.includes(heroToken));
    if (isMatch || !firstRemoved) {
      firstRemoved = true;
      return "";
    }
    return match;
  });

  // 4. Strip empty leading wrappers
  cleaned = cleaned.replace(/^\s*(?:<(?:p|div|span)[^>]*>\s*(?:&nbsp;|\s)*<\/(?:p|div|span)>|<br\s*\/?>|\s)+/i, "");

  return cleaned.trim();
}

const PostDetailContent = () => {
  const params = useParams();
  const location = useLocation();

  // Extract raw slug safely from either :slug parameter or url path
  let targetSlug = (params.slug || "").replace(/\.html?$/, "");
  if (!targetSlug && location.pathname) {
    const parts = location.pathname.split("/").filter(Boolean);
    targetSlug = (parts[parts.length - 1] || "").replace(/\.html?$/, "");
  }
  try {
    targetSlug = decodeURIComponent(targetSlug).toLowerCase().trim();
  } catch {
    targetSlug = targetSlug.toLowerCase().trim();
  }

  const { posts, loading: postsLoading } = usePosts();
  const { pages, loading: pagesLoading } = usePages();
  const loading = postsLoading && pagesLoading;

  // Multi-tier slug finder: active hook posts/pages -> admin synced posts -> cached posts & pages
  const matchedEntry = useMemo(() => {
    if (!targetSlug) return { entry: null, isPage: false };

    // 1. Search hook posts and pages
    const matchInList = (list: any[]) =>
      list.find((p) => {
        if (!p) return false;
        const s = String(p.slug || "").replace(/\.html?$/, "").toLowerCase().trim();
        const id = String(p.id || "").toLowerCase().trim();
        if (s === targetSlug || id === targetSlug) return true;
        if (s.endsWith("/" + targetSlug) || targetSlug.endsWith("/" + s)) return true;
        if (p.url) {
          const uSlug = p.url.split("/").pop()?.replace(/\.html?$/, "").toLowerCase().trim();
          if (uSlug === targetSlug) return true;
        }
        return false;
      });

    const foundPost = matchInList(posts);
    if (foundPost) return { entry: foundPost, isPage: false };
    const foundPage = matchInList(pages);
    if (foundPage) return { entry: foundPage, isPage: true };

    // 2. Search stored admin posts
    const adminPosts = getStoredAdminPosts();
    const adminFound = matchInList(adminPosts);
    if (adminFound) return { entry: adminFound, isPage: false };

    // 3. Search cached all posts & cached pages
    const cachedPosts = getCachedAllPosts();
    const cachedPostFound = matchInList(cachedPosts);
    if (cachedPostFound) return { entry: cachedPostFound, isPage: false };
    const cachedPages = getCachedAllPages();
    const cachedPageFound = matchInList(cachedPages);
    if (cachedPageFound) return { entry: cachedPageFound, isPage: true };

    return { entry: null, isPage: false };
  }, [posts, pages, targetSlug]);

  const post = matchedEntry.entry;
  const isCustomPage = matchedEntry.isPage;

  const slug = targetSlug;
  const url = typeof window !== "undefined" ? window.location.href : "";
  const postTags = useMemo(() => (Array.isArray(post?.tags) ? post.tags : []), [post]);

  const related = useMemo(() => {
    return posts
      .filter((p) => p && p.slug !== slug && p.id !== post?.id)
      .slice(0, 3);
  }, [posts, slug, post]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [slug]);

  // Extract embedded YouTube video IDs for VideoObject schema safely
  const videoIds = useMemo(() => {
    if (!post?.content) return [];
    const matches = post.content.match(/(?:youtube\.com\/embed\/|youtu\.be\/|youtube\.com\/watch\?v=)([\w-]{11})/g) || [];
    return matches.map((m) => (m.match(/([\w-]{11})$/) || [])[1]).filter(Boolean) as string[];
  }, [post?.content]);

  // Collect every image URL in the post (featured + inline) resolved to absolute domain URLs
  const allImages = useMemo(() => {
    if (!post) return [];
    const contentImages = [...((post.content || "").matchAll(/<img[^>]+src=["']([^"']+)["']/gi))].map((m) => m[1]);
    const unique = new Set<string>();
    for (const raw of [post.image, ...contentImages]) {
      if (!raw) continue;
      const resolved = toFullResolutionImageUrl(resolveMediaUrl(raw));
      if (!resolved) continue;
      const abs = /^https?:\/\//i.test(resolved)
        ? resolved
        : `https://mdshinhasarder.com${resolved.startsWith("/") ? resolved : `/${resolved}`}`;
      unique.add(abs);
    }
    return Array.from(unique);
  }, [post]);

  // Ping search engines for new indexing once post is loaded
  useEffect(() => {
    if (!post || !url || typeof window === "undefined") return;
    const key = `pinged:${slug}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    fetch(`https://ihegjzwlvthfqwredssj.supabase.co/functions/v1/ping-indexing?url=${encodeURIComponent(url)}`).catch(() => {});
  }, [post, slug, url]);

  const share = {
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    twitter: `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(post?.title || "")}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
    whatsapp: `https://wa.me/?text=${encodeURIComponent((post?.title || "") + " " + url)}`,
  };

  const copy = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(url);
      toast.success("Link copied to clipboard");
    }
  };

  const seo = post ? buildSeo(post, isCustomPage) : null;
  const cleanDesc = seo?.metaDescription || "";
  const canonical = seo?.canonical || url;

  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [manifestVersion, setManifestVersion] = useState(0);

  useEffect(() => {
    const onIndexReady = () => setManifestVersion((v) => v + 1);
    window.addEventListener("mds:images:index", onIndexReady);
    return () => window.removeEventListener("mds:images:index", onIndexReady);
  }, []);

  const fullHeroImageUrl = useMemo(() => {
    void manifestVersion;
    return toFullResolutionImageUrl(resolveMediaUrl(post?.image));
  }, [post?.image, manifestVersion]);

  // Clean and deduplicate post content so cover photo is shown only once
  const cleanedContent = useMemo(() => {
    void manifestVersion;
    if (!post?.content) return "";
    const stripped = stripDuplicateCoverImage(post.content, post.image);
    return enhanceContentImages(stripped, post.title);
  }, [post?.content, post?.image, post?.title, manifestVersion]);

  if (!loading && !post) {
    return (
      <div className="relative min-h-screen bg-white text-slate-900 dark:bg-[#070e24] dark:text-slate-100 selection:bg-blue-500/30 selection:text-blue-200 transition-colors duration-300 flex flex-col">
        <Helmet>
          <title>404 — Post Not Found | MD. Shinha Sarder</title>
          <meta name="description" content="Oops! This post is lost in space. Return home or explore MD. Shinha Sarder portfolio." />
          <meta name="robots" content="noindex, follow" />
          <meta name="googlebot" content="noindex, follow" />
          <meta name="bingbot" content="noindex, follow" />
        </Helmet>

        <SiteBackground />

        <div className="relative z-10 flex flex-col min-h-screen">
          <Navbar />

          <main className="flex-1 flex flex-col items-center justify-center px-4 py-16 sm:py-24 text-center max-w-3xl mx-auto w-full">
            {/* Astronaut in Space Illustration matching uploaded photo */}
            <div className="w-full max-w-[340px] sm:max-w-[420px] mx-auto mb-6 transition-transform hover:scale-105 duration-500">
              <img
                src="/lost-in-space-404.svg"
                alt="404 — Astronaut and dog lost in space"
                className="w-full h-auto drop-shadow-md select-none pointer-events-none"
              />
            </div>

            {/* Large Bold 404 Heading */}
            <h1 className="text-6xl sm:text-7xl md:text-8xl font-extrabold text-black dark:text-white tracking-tight font-sans leading-none mb-3">
              404
            </h1>

            {/* Subtitle matching uploaded image */}
            <p className="text-xl sm:text-2xl font-medium text-slate-800 dark:text-slate-200 mb-4 tracking-normal">
              Oops! this page is lost in space
            </p>

            {/* Clean Return Home link matching image */}
            <Link
              to="/"
              className="text-base sm:text-lg font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-sky-300 underline underline-offset-4 transition-colors inline-flex items-center gap-1.5 mb-10"
            >
              <Home size={18} />
              <span>Return home</span>
            </Link>

            {/* Quick Verified Portal Directory */}
            <div className="w-full bg-slate-50 border border-slate-200 dark:bg-[#0a1533]/80 dark:border-blue-500/30 rounded-2xl p-5 sm:p-6 shadow-sm max-w-xl mx-auto text-left transition-colors">
              <div className="flex items-center justify-between mb-3 border-b border-slate-200 dark:border-blue-500/20 pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-blue-300 flex items-center gap-1.5">
                  <Compass size={14} className="text-blue-600 dark:text-blue-400" />
                  Verified Sections
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                  {location.pathname}
                </span>
              </div>
              
              <p className="text-xs text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
                The post you requested could not be located on this domain. You can browse active articles or verified sections below:
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <Link
                  to="/posts"
                  className="flex items-center gap-1.5 p-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 dark:bg-[#0f1f47] dark:border-blue-900/40 dark:hover:border-blue-500 text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-white transition-all font-medium"
                >
                  <FileText size={14} className="text-blue-600 dark:text-blue-400" />
                  <span>All Posts</span>
                </Link>

                <Link
                  to="/p/gallery.html"
                  className="flex items-center gap-1.5 p-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 dark:bg-[#0f1f47] dark:border-blue-900/40 dark:hover:border-blue-500 text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-white transition-all font-medium"
                >
                  <Home size={14} className="text-blue-600 dark:text-blue-400" />
                  <span>Gallery</span>
                </Link>

                <Link
                  to="/p/books.html"
                  className="flex items-center gap-1.5 p-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 dark:bg-[#0f1f47] dark:border-blue-900/40 dark:hover:border-blue-500 text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-white transition-all font-medium"
                >
                  <BookOpen size={14} className="text-blue-600 dark:text-blue-400" />
                  <span>Books</span>
                </Link>

                <Link
                  to="/p/songs.html"
                  className="flex items-center gap-1.5 p-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 dark:bg-[#0f1f47] dark:border-blue-900/40 dark:hover:border-blue-500 text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-white transition-all font-medium"
                >
                  <Music size={14} className="text-blue-600 dark:text-blue-400" />
                  <span>Music</span>
                </Link>

                <Link
                  to="/p/biography.html"
                  className="flex items-center gap-1.5 p-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 dark:bg-[#0f1f47] dark:border-blue-900/40 dark:hover:border-blue-500 text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-white transition-all font-medium"
                >
                  <Sparkles size={14} className="text-blue-600 dark:text-blue-400" />
                  <span>Biography</span>
                </Link>

                <Link
                  to="/p/publication.html"
                  className="flex items-center gap-1.5 p-2 rounded-xl bg-white border border-slate-200 hover:border-blue-400 dark:bg-[#0f1f47] dark:border-blue-900/40 dark:hover:border-blue-500 text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-white transition-all font-medium"
                >
                  <FileText size={14} className="text-blue-600 dark:text-blue-400" />
                  <span>Publications</span>
                </Link>
              </div>
            </div>
          </main>

          <FooterSection />
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-white text-slate-900 dark:bg-black dark:text-slate-100 selection:bg-blue-500/30 selection:text-blue-100 transition-colors duration-300">
      <SiteBackground />
      <div className="relative z-10">
        <Navbar />
        {post && seo && (
          <Helmet>
            <title>{seo.metaTitle}</title>
            <meta name="description" content={cleanDesc} />
            <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
            <meta name="googlebot" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
            <meta name="bingbot" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
            <link rel="canonical" href={canonical} />
            <meta property="og:title" content={seo.metaTitle} />
            <meta property="og:description" content={cleanDesc} />
            <meta property="og:type" content={isCustomPage ? "website" : "article"} />
            <meta property="og:url" content={canonical} />
            {seo.ogImage && <meta property="og:image" content={seo.ogImage} />}
            {seo.ogImage && <meta property="og:image:secure_url" content={seo.ogImage} />}
            <meta property="og:image:alt" content={post.title} />
            <meta property="og:locale" content="en_US" />
            <meta property="og:site_name" content="MD. Shinha Sarder" />
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:site" content="@mdshinhasarder" />
            <meta name="twitter:creator" content="@mdshinhasarder" />
            <meta name="twitter:title" content={seo.twitterTitle} />
            <meta name="twitter:description" content={cleanDesc} />
            {seo.ogImage && <meta name="twitter:image" content={seo.ogImage} />}
            <meta name="twitter:image:alt" content={post.title} />
            {!isCustomPage && post.published && <meta property="article:published_time" content={post.published} />}
            {!isCustomPage && post.updated && <meta property="article:modified_time" content={post.updated} />}
            {!isCustomPage && <meta property="article:author" content="MD. Shinha Sarder" />}
            {!isCustomPage && postTags.map((t) => (
              <meta key={t} property="article:tag" content={t} />
            ))}
            <script type="application/ld+json">
              {JSON.stringify(
                isCustomPage
                  ? {
                      "@context": "https://schema.org",
                      "@type": "WebPage",
                      name: seo.metaTitle,
                      description: cleanDesc,
                      url: canonical,
                      primaryImageOfPage: seo.ogImage
                        ? { "@type": "ImageObject", url: seo.ogImage, contentUrl: seo.ogImage }
                        : undefined,
                      author: { "@type": "Person", name: "MD. Shinha Sarder", url: "https://mdshinhasarder.com/biography" },
                      isAccessibleForFree: true,
                    }
                  : {
                      "@context": "https://schema.org",
                      "@type": "BlogPosting",
                      mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
                      headline: (post.title || "").slice(0, 110),
                      description: cleanDesc,
                image: allImages.length
                  ? allImages.map((u) => ({ "@type": "ImageObject", url: u, width: 1200, height: 800, caption: post.title }))
                  : undefined,
                datePublished: post.published,
                dateModified: post.updated || post.published,
                author: { "@type": "Person", name: "MD. Shinha Sarder", url: "https://mdshinhasarder.com/" },
                publisher: {
                  "@type": "Organization",
                  name: "MD. Shinha Sarder",
                  logo: {
                    "@type": "ImageObject",
                    url: "https://mdshinhasarder.com/images/site-logo.png",
                    width: 1200,
                    height: 1200,
                  },
                },
                isAccessibleForFree: true,
                keywords: postTags.join(", "),
              })}
            </script>
            <script type="application/ld+json">
              {JSON.stringify({
                "@context": "https://schema.org",
                "@type": "BreadcrumbList",
                itemListElement: [
                  {
                    "@type": "ListItem",
                    position: 1,
                    name: "Home",
                    item: "https://mdshinhasarder.com/",
                  },
                  {
                    "@type": "ListItem",
                    position: 2,
                    name: "Blog",
                    item: "https://mdshinhasarder.com/posts",
                  },
                  {
                    "@type": "ListItem",
                    position: 3,
                    name: post.title,
                    item: canonical,
                  },
                ],
              })}
            </script>
            {videoIds.map((vid) => (
              <script key={vid} type="application/ld+json">
                {JSON.stringify({
                  "@context": "https://schema.org",
                  "@type": "VideoObject",
                  name: post.title,
                  description: cleanDesc,
                  thumbnailUrl: [
                    `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                    `https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`,
                  ],
                  uploadDate: post.published,
                  contentUrl: `https://www.youtube.com/watch?v=${vid}`,
                  embedUrl: `https://www.youtube.com/embed/${vid}`,
                  publisher: {
                    "@type": "Organization",
                    name: "MD. Shinha Sarder",
                    logo: { "@type": "ImageObject", url: "https://mdshinhasarder.com/favicon.ico" },
                  },
                })}
              </script>
            ))}
            {allImages.slice(0, 10).map((u) => (
              <script key={u} type="application/ld+json">
                {JSON.stringify({
                  "@context": "https://schema.org",
                  "@type": "ImageObject",
                  contentUrl: u,
                  url: u,
                  width: 1200,
                  height: 800,
                  caption: post.title,
                  name: post.title,
                  description: cleanDesc,
                  author: { "@type": "Person", name: "MD. Shinha Sarder" },
                  creditText: "MD. Shinha Sarder",
                  copyrightNotice: "© 2026 MD. Shinha Sarder",
                  license: "https://mdshinhasarder.com/p/terms-and-conditions.html",
                  acquireLicensePage: "https://mdshinhasarder.com/p/terms-and-conditions.html",
                })}
              </script>
            ))}
          </Helmet>
        )}

        <article className="pt-32 pb-16">
          <div className="container mx-auto px-4 sm:px-6 max-w-4xl">
            <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
              <Link
                to="/#blog"
                className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-500 hover:text-blue-600 transition-colors"
              >
                <ArrowLeft size={15} /> Back to posts
              </Link>

              {/* Codify Breadcrumb Navigation */}
              <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                <Link to="/" className="hover:text-blue-600 transition-colors">Home</Link>
                <span>/</span>
                <Link to="/posts" className="hover:text-blue-600 transition-colors">Blog</Link>
                {postTags.length > 0 && (
                  <>
                    <span>/</span>
                    <span className="text-blue-600 font-semibold">{postTags[0]}</span>
                  </>
                )}
              </nav>
            </div>

            {loading && !post && (
              <div className="space-y-4">
                <div className="h-12 bg-card/60 animate-pulse rounded-xl" />
                <div className="h-80 bg-card/60 animate-pulse rounded-xl" />
              </div>
            )}

            {!loading && !post && (
              <div className="text-center py-20 bg-card/40 border border-blue-500/20 rounded-2xl p-8">
                <h1 className="text-2xl font-serif text-white mb-4">Post Not Found</h1>
                <p className="text-slate-400 text-sm mb-6">
                  The requested post could not be located. It might have been updated or moved.
                </p>
                <div className="flex items-center justify-center gap-4">
                  <Link
                    to="/posts"
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors"
                  >
                    Browse All Posts
                  </Link>
                  <Link
                    to="/"
                    className="px-5 py-2.5 rounded-xl border border-blue-400/30 text-blue-300 hover:bg-blue-600/20 text-sm font-medium transition-colors"
                  >
                    Go Home
                  </Link>
                </div>
              </div>
            )}

            {post && (
              <>
                {postTags.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-4">
                    {postTags.map((t) => (
                      <span
                        key={t}
                        className="text-[10px] uppercase tracking-wider text-blue-700 bg-blue-50 border border-blue-200 dark:text-blue-300 dark:bg-blue-500/15 dark:border-blue-400/20 px-2.5 py-0.5 rounded-full font-medium"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                <h1 className="text-3xl sm:text-5xl font-serif font-bold text-slate-900 dark:text-white mb-4 leading-tight">
                  {post.title}
                </h1>
                <div className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-400 mb-8">
                  <Calendar size={14} className="text-blue-500 dark:text-blue-400" /> {fmt(post.published)}
                  {post.source === "admin" && (
                    <span className="text-xs text-amber-700 bg-amber-50 border border-amber-200 dark:text-amber-300/90 dark:bg-amber-500/10 dark:border-amber-500/20 px-2 py-0.5 rounded-full">
                      Live Synced
                    </span>
                  )}
                </div>

                {post.image && fullHeroImageUrl && (
                  <div className="w-full mb-8 flex flex-col items-center">
                    <div
                      onClick={() => setPhotoModalOpen(true)}
                      className="group relative w-full cursor-zoom-in overflow-hidden rounded-2xl bg-slate-900/10 dark:bg-slate-900/40 flex items-center justify-center transition-all border border-slate-200/60 dark:border-blue-500/20 shadow-sm"
                      title="Click to view full photo in original resolution"
                    >
                      <img
                        src={fullHeroImageUrl}
                        alt={buildAlt(post.title, postTags)}
                        loading="eager"
                        decoding="async"
                        className="w-full max-w-full h-auto object-contain rounded-2xl group-hover:scale-[1.008] transition-transform duration-300"
                        onError={(e) => handleUploadedImageError(e.currentTarget, post.image)}
                      />
                    </div>
                  </div>
                )}

                <div
                  className="prose dark:prose-invert max-w-none prose-headings:font-serif prose-headings:text-slate-900 dark:prose-headings:text-white prose-a:text-blue-600 dark:prose-a:text-blue-400 prose-img:rounded-xl prose-img:max-w-full prose-img:h-auto prose-img:object-contain prose-img:mx-auto text-justify [&_p]:text-justify [&_li]:text-justify text-slate-800 dark:text-slate-200 leading-relaxed"
                  dangerouslySetInnerHTML={{ __html: cleanedContent }}
                />

                <div className="mt-12 pt-8 border-t border-slate-200 dark:border-blue-500/20">
                  <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">Share this post</p>
                  <div className="flex flex-wrap gap-3">
                    <a
                      href={share.facebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 rounded-full border border-slate-200 bg-slate-50 dark:border-blue-500/30 dark:bg-[#0c183a]/80 flex items-center justify-center text-slate-700 hover:text-blue-600 hover:border-blue-400 dark:text-slate-300 dark:hover:text-white dark:hover:border-blue-400 transition-colors shadow-sm dark:shadow-none"
                      title="Share on Facebook"
                    >
                      <Facebook size={16} />
                    </a>
                    <a
                      href={share.twitter}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 rounded-full border border-slate-200 bg-slate-50 dark:border-blue-500/30 dark:bg-[#0c183a]/80 flex items-center justify-center text-slate-700 hover:text-sky-500 hover:border-blue-400 dark:text-slate-300 dark:hover:text-white dark:hover:border-blue-400 transition-colors shadow-sm dark:shadow-none"
                      title="Share on Twitter"
                    >
                      <Twitter size={16} />
                    </a>
                    <a
                      href={share.linkedin}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 rounded-full border border-slate-200 bg-slate-50 dark:border-blue-500/30 dark:bg-[#0c183a]/80 flex items-center justify-center text-slate-700 hover:text-blue-700 hover:border-blue-400 dark:text-slate-300 dark:hover:text-white dark:hover:border-blue-400 transition-colors shadow-sm dark:shadow-none"
                      title="Share on LinkedIn"
                    >
                      <Linkedin size={16} />
                    </a>
                    <a
                      href={share.whatsapp}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 rounded-full border border-slate-200 bg-slate-50 dark:border-blue-500/30 dark:bg-[#0c183a]/80 flex items-center justify-center text-slate-700 hover:text-emerald-600 hover:border-blue-400 dark:text-slate-300 dark:hover:text-white dark:hover:border-blue-400 transition-colors shadow-sm dark:shadow-none"
                      title="Share on WhatsApp"
                    >
                      <MessageCircle size={16} />
                    </a>
                    <button
                      onClick={copy}
                      className="w-10 h-10 rounded-full border border-slate-200 bg-slate-50 dark:border-neutral-800 dark:bg-neutral-900 flex items-center justify-center text-slate-700 hover:text-blue-600 hover:border-slate-400 dark:text-neutral-300 dark:hover:text-white dark:hover:border-neutral-700 transition-colors shadow-sm dark:shadow-none"
                      title="Copy link"
                    >
                      <LinkIcon size={16} />
                    </button>
                  </div>
                </div>

                {/* CODIFY BLOGGER AUTHOR BOX (.about-author) */}
                <div className="mt-10 p-6 rounded-2xl bg-slate-50 border border-slate-200 dark:bg-[#0c183a]/80 dark:border-blue-900/40 flex flex-col sm:flex-row items-center sm:items-start gap-4 text-center sm:text-left shadow-xs">
                  <img
                    src="/profile.webp"
                    alt="MD. Shinha Sarder"
                    className="w-16 h-16 rounded-full object-cover border-2 border-blue-500/40 shrink-0 shadow-sm"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-center sm:justify-start gap-1.5 mb-1">
                      <h4 className="font-bold text-base text-slate-900 dark:text-white">MD. Shinha Sarder</h4>
                      <BadgeCheck size={16} className="text-blue-500 fill-blue-500/20" />
                    </div>
                    <p className="text-xs text-blue-600 dark:text-blue-400 font-semibold mb-2">
                      Founder &amp; CEO • Entrepreneur • Musical Artist
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-3">
                      MD. Shinha Sarder is the Founder &amp; CEO of IT Tech BD and Biostar TV World. Student at Northern University of Business &amp; Technology Khulna, active content creator, and technology monograph author.
                    </p>
                    <div className="flex items-center justify-center sm:justify-start gap-2">
                      <a href="https://www.facebook.com/md.shinha.sarder" target="_blank" rel="noreferrer" title="Facebook" className="w-7 h-7 rounded-full bg-[#1877f2] text-white flex items-center justify-center text-xs hover:scale-110 transition-transform"><FaFacebookF size={12} /></a>
                      <a href="https://x.com/mdshinhasarder" target="_blank" rel="noreferrer" title="X / Twitter" className="w-7 h-7 rounded-full bg-black text-white flex items-center justify-center text-xs hover:scale-110 transition-transform"><FaXTwitter size={12} /></a>
                      <a href="https://www.youtube.com/@MD-Shinha-Sarder" target="_blank" rel="noreferrer" title="YouTube" className="w-7 h-7 rounded-full bg-[#ff0000] text-white flex items-center justify-center text-xs hover:scale-110 transition-transform"><FaYoutube size={12} /></a>
                      <a href="https://open.spotify.com/artist/mdshinhasarder" target="_blank" rel="noreferrer" title="Spotify" className="w-7 h-7 rounded-full bg-[#1db954] text-white flex items-center justify-center text-xs hover:scale-110 transition-transform"><FaSpotify size={12} /></a>
                      <a href="https://github.com/md-shinha-sarder" target="_blank" rel="noreferrer" title="GitHub" className="w-7 h-7 rounded-full bg-[#24292e] text-white flex items-center justify-center text-xs hover:scale-110 transition-transform"><FaGithub size={12} /></a>
                    </div>
                  </div>
                </div>

                {related.length > 0 && (
                  <div className="mt-16">
                    <h3 className="font-serif text-2xl text-slate-900 dark:text-white mb-6">Related Posts</h3>
                    <div className="grid sm:grid-cols-3 gap-4">
                      {related.map((r) => {
                        const rTags = Array.isArray(r.tags) ? r.tags : [];
                        return (
                          <Link
                            key={r.id}
                            to={postPath(r)}
                            className="group bg-white rounded-xl overflow-hidden border border-slate-200 hover:border-slate-400 dark:bg-neutral-950 dark:border-neutral-800 dark:hover:border-neutral-700 transition-all shadow-sm"
                          >
                            {r.image && (
                              <div className="w-full aspect-[16/9] bg-slate-100 dark:bg-black overflow-hidden">
                                <img
                                  src={resolveMediaUrl(r.image)}
                                  alt={buildAlt(r.title, rTags)}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                  onError={(e) => handleUploadedImageError(e.currentTarget, r.image)}
                                />
                              </div>
                            )}
                            <div className="p-3">
                              <h4 className="text-sm font-serif font-semibold text-slate-900 dark:text-neutral-200 line-clamp-2 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                {r.title}
                              </h4>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </article>

        {/* Full-Screen Crystal-Clear Photo Modal */}
        {photoModalOpen && fullHeroImageUrl && (
          <div
            onClick={() => setPhotoModalOpen(false)}
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-xl flex flex-col items-center justify-center p-3 sm:p-6"
          >
            <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
              <a
                href={fullHeroImageUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/20 text-xs font-medium text-slate-200 hover:text-white hover:bg-slate-800 transition-colors shadow-lg"
                title="Open raw original image file in new tab"
              >
                <ExternalLink size={14} />
                <span>Open Raw Original</span>
              </a>
              <button
                type="button"
                onClick={() => setPhotoModalOpen(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-xl bg-slate-900/90 border border-white/20 text-white flex items-center justify-center hover:bg-blue-600 transition-colors shadow-lg"
              >
                <X size={18} />
              </button>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-[95vw] max-h-[88vh] flex flex-col items-center justify-center"
            >
              <img
                src={fullHeroImageUrl}
                alt={post?.title || "Full photo"}
                loading="eager"
                decoding="async"
                className="max-w-[95vw] max-h-[85vh] w-auto h-auto object-contain rounded-xl shadow-2xl"
              />
              {post?.title && (
                <p className="mt-2 text-xs text-slate-400 text-center font-normal max-w-xl truncate">
                  {post.title}
                </p>
              )}
            </div>
          </div>
        )}

        <FooterSection />
      </div>
    </div>
  );
};

export default function PostDetail() {
  return (
    <ErrorBoundary>
      <PostDetailContent />
    </ErrorBoundary>
  );
}
