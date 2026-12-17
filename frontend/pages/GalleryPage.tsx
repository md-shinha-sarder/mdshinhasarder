import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import Navbar from "@/components/Navbar";
import SiteBackground from "@/components/SiteBackground";
import FooterSection from "@/components/FooterSection";
import {
  Images,
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  Share2,
  Check,
} from "lucide-react";
import { usePosts, usePages } from "@/hooks/usePosts";
import { handleUploadedImageError, resolveMediaUrl } from "@/lib/mediaUrl";
import { toDomainImageUrl } from "@/lib/imageSeo";
import {
  getCachedAllPosts,
  getCachedAllPages,
  getStoredAdminPosts,
  getStoredAdminPages,
  getDeletedPostKeys,
} from "@/lib/postSync";

interface GalleryItem {
  id: string;
  src: string;
  canonicalUrl: string;
  title: string;
  category: "Posts Photos" | "Pages Photos";
  caption: string;
  sourceUrl?: string;
}

export const GalleryPage = () => {
  const { posts } = usePosts();
  const { pages } = usePages();

  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  // Aggregate ONLY photos featured in ALL published posts and ALL published pages
  const allGalleryItems = useMemo(() => {
    const seen = new Set<string>();
    const seenTokens = new Set<string>();
    const items: GalleryItem[] = [];

    const upgradeUrl = (u: string) => {
      if (!u) return "";
      return u.replace(/\/s\d+(-c)?\//, "/s0/").replace(/\/w\d+-h\d+[^/]*\//, "/s0/");
    };

    const extractToken = (url: string) => {
      const clean = url.replace(/https?:\/\//i, "").replace(/\/s\d+(-c)?\//i, "/").replace(/\/w\d+-h\d+[^/]*\//i, "/");
      const parts = clean.split("/").filter(Boolean);
      return parts[parts.length - 1] || clean;
    };

    const addPhoto = (
      src: string,
      title: string,
      category: GalleryItem["category"],
      caption: string,
      sourceUrl?: string
    ) => {
      if (!src || src.trim() === "") return;
      if (/^(?:data|blob):/i.test(src.trim()) || /(?:blank|pixel|spacer)\.gif/i.test(src)) return;
      const cleanSrc = resolveMediaUrl(upgradeUrl(src.trim()));
      const token = extractToken(cleanSrc);
      if (!cleanSrc || seen.has(cleanSrc) || seenTokens.has(token)) return;
      seen.add(cleanSrc);
      seenTokens.add(token);

      const canonicalUrl = toDomainImageUrl(cleanSrc, `${title} ${caption}`);

      items.push({
        id: `img-${items.length + 1}-${token.slice(-12).replace(/[^a-zA-Z0-9]/g, "")}`,
        src: cleanSrc,
        canonicalUrl,
        title,
        category,
        caption,
        sourceUrl,
      });
    };

    const deletedKeys = getDeletedPostKeys();
    const isPublishedActive = (entry: { id?: string; slug?: string; status?: string }) => {
      if (entry.status === "draft") return false;
      const s = (entry.slug || "").toLowerCase().trim();
      const id = (entry.id || "").toLowerCase().trim();
      return !(s && deletedKeys.has(s)) && !(id && deletedKeys.has(id));
    };

    // 1. Photos from ALL published Posts (live hook + admin + cached)
    const combinedPosts = [...posts];
    const adminPosts = getStoredAdminPosts();
    const cachedPosts = getCachedAllPosts();
    for (const p of [...adminPosts, ...cachedPosts]) {
      if (!combinedPosts.some((cp) => cp.slug === p.slug || cp.id === p.id)) {
        combinedPosts.push(p);
      }
    }

    for (const post of combinedPosts) {
      if (!isPublishedActive(post)) continue;
      if (post.image) {
        addPhoto(
          post.image,
          post.title || "Blog Post Photo",
          "Posts Photos",
          `Cover photo from post: ${post.title}`,
          post.slug ? `/post/${post.slug}` : undefined
        );
      }
      if (post.content) {
        const reImg = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
        let match;
        while ((match = reImg.exec(post.content)) !== null) {
          addPhoto(
            match[1],
            post.title ? `${post.title}` : "Post Photo",
            "Posts Photos",
            `Photo embedded in published post: ${post.title}`,
            post.slug ? `/post/${post.slug}` : undefined
          );
        }
        const reLink = /<a[^>]+href=["'](https?:\/\/[^"']*(?:blogger\.googleusercontent\.com\/img\/b\/[^"']+|\.(?:jpg|jpeg|png|webp))|\/images\/[^"']+)["']/gi;
        let lMatch;
        while ((lMatch = reLink.exec(post.content)) !== null) {
          addPhoto(
            lMatch[1],
            post.title ? `${post.title}` : "Post Photo",
            "Posts Photos",
            `High-resolution photo from post: ${post.title}`,
            post.slug ? `/post/${post.slug}` : undefined
          );
        }
      }
    }

    // 2. Photos from ALL published Pages (live hook + admin + cached)
    const combinedPages = [...pages];
    const adminPages = getStoredAdminPages();
    const cachedPages = getCachedAllPages();
    for (const pg of [...adminPages, ...cachedPages]) {
      if (!combinedPages.some((cpg) => cpg.slug === pg.slug || cpg.id === pg.id)) {
        combinedPages.push(pg);
      }
    }

    for (const page of combinedPages) {
      if (!isPublishedActive(page)) continue;
      const pageLabel = page.title && page.title !== "Untitled Page" ? page.title : "Page Photo";
      const pageRoute = page.slug ? `/p/${page.slug}.html` : undefined;
      if (page.image) {
        addPhoto(
          page.image,
          pageLabel,
          "Pages Photos",
          `Image featured in page: ${pageLabel}`,
          pageRoute
        );
      }
      if (Array.isArray(page.images)) {
        for (const extraImg of page.images) {
          if (extraImg) {
            addPhoto(
              extraImg,
              pageLabel,
              "Pages Photos",
              `Gallery image from page: ${pageLabel}`,
              pageRoute
            );
          }
        }
      }
      if (page.content) {
        const reImg = /<img[^>]+src=["']([^"']+)["'][^>]*>/gi;
        let match;
        while ((match = reImg.exec(page.content)) !== null) {
          addPhoto(
            match[1],
            pageLabel,
            "Pages Photos",
            `Photo embedded in published page: ${pageLabel}`,
            pageRoute
          );
        }
        const reLink = /<a[^>]+href=["'](https?:\/\/[^"']*(?:blogger\.googleusercontent\.com\/img\/b\/[^"']+|\.(?:jpg|jpeg|png|webp))|\/images\/[^"']+)["']/gi;
        let lMatch;
        while ((lMatch = reLink.exec(page.content)) !== null) {
          addPhoto(
            lMatch[1],
            pageLabel,
            "Pages Photos",
            `High-resolution photo from page: ${pageLabel}`,
            pageRoute
          );
        }
      }
    }

    return items;
  }, [posts, pages]);

  const categories: (GalleryItem["category"] | "All")[] = [
    "All",
    "Posts Photos",
    "Pages Photos",
  ];

  const filteredItems = useMemo(() => {
    if (selectedCategory === "All") return allGalleryItems;
    return allGalleryItems.filter((item) => item.category === selectedCategory);
  }, [allGalleryItems, selectedCategory]);

  const openLightbox = (index: number) => {
    setLightboxIndex(index);
  };

  const closeLightbox = () => {
    setLightboxIndex(null);
  };

  const nextLightbox = () => {
    if (lightboxIndex !== null) {
      setLightboxIndex((lightboxIndex + 1) % filteredItems.length);
    }
  };

  const prevLightbox = () => {
    if (lightboxIndex !== null) {
      setLightboxIndex(
        (lightboxIndex - 1 + filteredItems.length) % filteredItems.length
      );
    }
  };

  const copyShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-black dark:text-slate-100 selection:bg-blue-500/30 selection:text-blue-200 transition-colors duration-300">
      <Helmet>
        <title>Gallery - MD. Shinha Sarder</title>
        <meta
          name="description"
          content="Official photo gallery featuring all images published across posts and pages by MD. Shinha Sarder."
        />
        <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
        <link rel="canonical" href="https://mdshinhasarder.com/gallery" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="MD. Shinha Sarder" />
        <meta property="og:locale" content="en_US" />
        <meta property="og:title" content="Gallery - MD. Shinha Sarder" />
        <meta
          property="og:description"
          content="Official photo gallery featuring all images published across posts and pages by MD. Shinha Sarder."
        />
        <meta property="og:image" content={allGalleryItems[0]?.canonicalUrl || "https://mdshinhasarder.com/profile.webp"} />
        <meta property="og:image:alt" content="MD. Shinha Sarder Photo Gallery" />
        <meta property="og:url" content="https://mdshinhasarder.com/gallery" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:site" content="@mdshinhasarder" />
        <meta name="twitter:creator" content="@mdshinhasarder" />
        <meta name="twitter:title" content="Gallery - MD. Shinha Sarder" />
        <meta
          name="twitter:description"
          content="Official photo gallery featuring all images published across posts and pages by MD. Shinha Sarder."
        />
        <meta name="twitter:image" content={allGalleryItems[0]?.canonicalUrl || "https://mdshinhasarder.com/profile.webp"} />
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ImageGallery",
            name: "Gallery - MD. Shinha Sarder",
            url: "https://mdshinhasarder.com/gallery",
            description: "Official photo gallery featuring all images published across posts and pages by MD. Shinha Sarder.",
            author: { "@type": "Person", name: "MD. Shinha Sarder", url: "https://mdshinhasarder.com/biography" },
            associatedMedia: allGalleryItems.slice(0, 50).map((item) => ({
              "@type": "ImageObject",
              contentUrl: item.canonicalUrl,
              url: item.canonicalUrl,
              name: item.title,
              caption: item.caption,
              author: { "@type": "Person", name: "MD. Shinha Sarder" },
              creditText: "MD. Shinha Sarder",
              copyrightNotice: "© 2026 MD. Shinha Sarder",
              license: "https://mdshinhasarder.com/p/terms-and-conditions.html",
              acquireLicensePage: "https://mdshinhasarder.com/p/terms-and-conditions.html",
            })),
          })}
        </script>
        <script type="application/ld+json">
          {JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              { "@type": "ListItem", position: 1, name: "Home", item: "https://mdshinhasarder.com/" },
              { "@type": "ListItem", position: 2, name: "Gallery", item: "https://mdshinhasarder.com/gallery" },
            ],
          })}
        </script>
      </Helmet>

      <SiteBackground />

      <div className="relative z-10 flex flex-col min-h-screen">
        <Navbar />

        <main className="flex-1 max-w-6xl mx-auto px-4 py-8 sm:py-12 w-full">
          {/* Clean Page Title Header */}
          <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-neutral-800 pb-5">
            <div>
              <div className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-neutral-400">
                <Link to="/" className="hover:text-blue-600 dark:hover:text-sky-400 transition-colors">Home</Link>
                <span>/</span>
                <span className="text-slate-900 dark:text-white font-semibold">Gallery</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                Gallery
              </h1>
            </div>

            <button
              onClick={copyShare}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-xs font-medium text-slate-700 dark:text-neutral-200 transition-colors"
            >
              {copied ? <Check size={14} className="text-emerald-500" /> : <Share2 size={14} />}
              <span>{copied ? "Link Copied!" : "Share Gallery"}</span>
            </button>
          </div>

          {/* Category Filter Buttons */}
          <div className="flex items-center gap-2 overflow-x-auto pb-4 mb-6 scrollbar-none">
            {categories.map((cat) => {
              const count =
                cat === "All"
                  ? allGalleryItems.length
                  : allGalleryItems.filter((i) => i.category === cat).length;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap flex items-center gap-1.5 ${
                    selectedCategory === cat
                      ? "bg-blue-600 text-white shadow-md shadow-blue-600/30"
                      : "bg-slate-100 text-slate-700 hover:text-slate-900 border border-slate-200 hover:border-slate-300 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:text-white dark:border-neutral-800"
                  }`}
                >
                  <span>{cat}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                    selectedCategory === cat ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700 dark:bg-neutral-800 dark:text-neutral-300"
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Photos Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mb-12">
            {filteredItems.map((item, index) => (
              <div
                key={item.id}
                onClick={() => openLightbox(index)}
                className="group relative rounded-2xl overflow-hidden bg-white border border-slate-200 hover:border-blue-500 dark:bg-neutral-950 dark:border-neutral-800 dark:hover:border-neutral-600 shadow-sm cursor-pointer transition-all duration-300 hover:-translate-y-0.5"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-black relative">
                  <img
                    src={item.src}
                    alt={item.title}
                    loading="lazy"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    onError={(e) => handleUploadedImageError(e.currentTarget, item.src)}
                  />
                  <div className="absolute top-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity bg-black/60 backdrop-blur-md p-1.5 rounded-lg text-white pointer-events-none">
                    <ZoomIn size={14} />
                  </div>
                </div>

                <div className="p-3 bg-white dark:bg-neutral-950 border-t border-slate-100 dark:border-neutral-800">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[10px] font-semibold text-blue-600 dark:text-sky-400 uppercase tracking-wider">
                      {item.category}
                    </span>
                  </div>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-white truncate group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-colors">
                    {item.title}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-neutral-400 truncate mt-0.5">
                    {item.caption}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Lightbox Modal */}
          {lightboxIndex !== null && filteredItems[lightboxIndex] && (
            <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col items-center justify-center p-4">
              <button
                type="button"
                onClick={closeLightbox}
                className="absolute top-5 right-5 p-2 rounded-full bg-neutral-900 text-neutral-300 hover:text-white border border-neutral-700 transition-colors z-10"
                aria-label="Close lightbox"
              >
                <X size={20} />
              </button>

              <button
                type="button"
                onClick={prevLightbox}
                className="absolute left-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-neutral-900/80 text-white hover:bg-neutral-800 border border-neutral-700 transition-colors z-10"
                aria-label="Previous image"
              >
                <ChevronLeft size={24} />
              </button>

              <button
                type="button"
                onClick={nextLightbox}
                className="absolute right-4 top-1/2 -translate-y-1/2 p-3 rounded-full bg-neutral-900/80 text-white hover:bg-neutral-800 border border-neutral-700 transition-colors z-10"
                aria-label="Next image"
              >
                <ChevronRight size={24} />
              </button>

              <div className="max-w-4xl w-full flex flex-col items-center">
                <div className="relative max-h-[70vh] w-auto rounded-2xl overflow-hidden border border-neutral-800 shadow-2xl bg-black">
                  <img
                    src={filteredItems[lightboxIndex].src}
                    alt={filteredItems[lightboxIndex].title}
                    className="max-h-[70vh] w-auto object-contain"
                  />
                </div>

                <div className="mt-4 text-center max-w-xl">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-neutral-900 text-sky-400 border border-neutral-800 inline-block mb-1">
                    {filteredItems[lightboxIndex].category}
                  </span>
                  <h2 className="text-base font-bold text-white">
                    {filteredItems[lightboxIndex].title}
                  </h2>
                  <p className="text-xs text-neutral-300 mt-1 leading-relaxed">
                    {filteredItems[lightboxIndex].caption}
                  </p>
                </div>
              </div>
            </div>
          )}
        </main>

        <FooterSection />
      </div>
    </div>
  );
};

export default GalleryPage;
