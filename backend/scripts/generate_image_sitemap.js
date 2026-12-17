/**
 * scripts/generate_image_sitemap.js
 * Dynamic Google Image Search Sitemap Generation Service
 * Automatically crawls and indexes ALL image assets across the entire application:
 * - High-resolution verified portraits & studio workspace assets
 * - All published book covers (Chaptra, Google Books, Amazon, Blogger CDN)
 * - All music album artwork & YouTube HD video thumbnails
 * - All Blogger & Supabase post featured covers & in-content embedded <img> photos
 * - Entity recognition images (WikiAlpha, WikiGence)
 * Designed for Rank #1 Google Image Search indexing with full Schema 1.1 specs.
 */
import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const SITE_URL = (
  process.env.SITE_URL ||
  "https://mdshinhasarder.com"
).replace(/\/+$/, "");
const SUPABASE_URL = (
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  "https://hpnndbmyibbgrlskskyt.supabase.co"
).replace(/\/+$/, "");
const SUPABASE_KEY =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  "sb_publishable_1Cio41beIHbD61Vj7AnQMA_6kSM5pI7";
const GEO_LOCATION = "Khulna, Bangladesh";

function fetchJson(url, headers = {}) {
  return new Promise((resolve) => {
    try {
      const req = https.get(url, { headers, timeout: 8000 }, (res) => {
        let raw = "";
        res.on("data", (chunk) => { raw += chunk; });
        res.on("end", () => {
          try {
            resolve(res.statusCode === 200 ? JSON.parse(raw) : null);
          } catch {
            resolve(null);
          }
        });
      });
      req.on("error", () => resolve(null));
      req.on("timeout", () => { req.destroy(); resolve(null); });
    } catch {
      resolve(null);
    }
  });
}
function canonicalPostUrl(post) {
  const dateFromUrl = post.url?.match(/\/(\d{4})\/(\d{2})\//);
  const dateFromPublished = String(post.published || post.published_at || "").match(/^(\d{4})-(\d{2})/);
  const date = dateFromUrl || dateFromPublished;
  return date
    ? `${SITE_URL}/${date[1]}/${date[2]}/${encodeURIComponent(post.slug)}`
    : `${SITE_URL}/post/${encodeURIComponent(post.slug)}`;
}

function xmlEscape(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeRemoteImageKey(rawUrl) {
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

function loadImageResolver() {
  const sourceMap = new Map();
  const localFiles = new Set();
  const manifestPath = path.join(ROOT_DIR, "public", "images-manifest.json");
  if (fs.existsSync(manifestPath)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      for (const entry of manifest.files || []) {
        if (!entry?.fileName) continue;
        localFiles.add(entry.fileName);
        const domainLoc = `${SITE_URL}/images/${encodeURIComponent(entry.fileName)}`;
        if (entry.sourceUrl) {
          sourceMap.set(entry.sourceUrl.trim(), domainLoc);
          sourceMap.set(normalizeRemoteImageKey(entry.sourceUrl), domainLoc);
        }
      }
    } catch {
      // ignore manifest read error
    }
  }
  return {
    resolve(rawUrl) {
      if (!rawUrl) return "";
      const trimmed = String(rawUrl).trim().replace(/&amp;/g, "&");
      if (!trimmed) return "";
      if (trimmed.startsWith("/images/")) {
        return `${SITE_URL}${trimmed}`;
      }
      if (/^https?:\/\/(?:www\.)?mdshinhasarder\.com\/images\//i.test(trimmed)) {
        return trimmed.replace(/^https?:\/\/www\.mdshinhasarder\.com/i, SITE_URL);
      }
      if (trimmed === "/profile.webp" || trimmed.endsWith("/profile.webp")) {
        return localFiles.has("profile.webp") ? `${SITE_URL}/images/profile.webp` : `${SITE_URL}/profile.webp`;
      }
      if (trimmed === "/profile-photo.webp" || trimmed.endsWith("/profile-photo.webp")) {
        return localFiles.has("profile-photo.webp") ? `${SITE_URL}/images/profile-photo.webp` : `${SITE_URL}/profile-photo.webp`;
      }
      if (trimmed === "/hero-portrait.jpg" || trimmed.endsWith("/hero-portrait.jpg")) {
        return localFiles.has("hero-portrait.jpg") ? `${SITE_URL}/images/hero-portrait.jpg` : `${SITE_URL}/hero-portrait.jpg`;
      }
      if (trimmed === "/hero-bg.jpg" || trimmed.endsWith("/hero-bg.jpg")) {
        return localFiles.has("hero-bg.jpg") ? `${SITE_URL}/images/hero-bg.jpg` : `${SITE_URL}/hero-bg.jpg`;
      }
      const mapped = sourceMap.get(trimmed) || sourceMap.get(normalizeRemoteImageKey(trimmed));
      if (mapped) return mapped;
      if (trimmed.startsWith("/")) return `${SITE_URL}${trimmed}`;
      return normalizeRemoteImageKey(trimmed);
    },
    localFiles,
  };
}

function cleanUrl(url, resolver) {
  if (!url) return "";
  if (resolver) return resolver.resolve(url);
  let u = String(url).trim();
  if (u.startsWith("/")) {
    u = `${SITE_URL}${u}`;
  }
  return u.replace(/&amp;/g, "&");
}

// 1. Author Books Catalog
const BOOK_CATALOG = [
  {
    title: "From Khulna to the Cloud: A Young Creator’s Diary",
    cover: "https://books.google.com/books/content?id=7veEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "from-khulna-cloud-7veEEQAA",
    category: "Memoir & Technology",
    description: "From Khulna to the Cloud: A Young Creator’s Diary by MD. Shinha Sarder navigating tech, digital media, and entrepreneurship.",
  },
  {
    title: "Days of a Dreaming Boy – Edition 2",
    cover: "https://books.google.com/books/content?id=z_eEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "days-dreaming-boy-z_eEEQAA",
    category: "Biography & Memoir",
    description: "Inspiring journey through the life of MD. Shinha Sarder from Shirgati village, Khulna, to a visionary leader in computing.",
  },
  {
    title: "Artificial Intelligence: Shaping the Future of Humanity",
    cover: "https://books.google.com/books/content?id=fjSEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "artificial-intelligence-by-md-shinha-sarder-fjSEEQAA",
    category: "Computer Science & AI",
    description: "Comprehensive exploration of artificial intelligence, machine learning, deep learning paradigms by author MD. Shinha Sarder.",
  },
  {
    title: "Life in Lines: Poems of Hope and Heartache",
    cover: "https://books.google.com/books/content?id=e6uAEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "life-in-lines-poems-of-hope-heartache-e6uAEQAA",
    category: "Poetry & Literature",
    description: "Poetic anthology capturing emotions of resilience, nostalgia, quiet solitude, and perseverance by MD. Shinha Sarder.",
  },
  {
    title: "Whispers of Tomorrow: Reflections of a Young Mind",
    cover: "https://books.google.com/books/content?id=y3KAEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "whispers-of-tomorrow-y3KAEQAA",
    category: "Philosophy & Essays",
    description: "Philosophical musings and youthful reflections on society, technology, ambition, and personal destiny by MD. Shinha Sarder.",
  },
  {
    title: "Beyond the Screen: Lessons from Life and Tech",
    cover: "https://books.google.com/books/content?id=pqd-EQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "beyond-the-screen-pqd-EQAA",
    category: "Technology & Self-Improvement",
    description: "Practical insights and life lessons from late-night programming, digital content creation, startup building by MD. Shinha Sarder.",
  },
  {
    title: "From Village to Virtual: The Journey of MD. Shinha Sarder",
    cover: "https://m.media-amazon.com/images/I/41NRQbBcsoL._SX354_SY354_BL0_QL100__UX716_FMwebp_QL85_.jpg",
    slug: "from-village-to-virtual",
    category: "Biography & Memoir",
    description: "Biographical account of upbringing in Shirgati village, secondary schooling in Khulna, and progression into digital venture creation.",
  },
  {
    title: "ICT Fundamentals for the 21st Century Learn",
    cover: "https://m.media-amazon.com/images/I/31Fx5ANnI9L._SX354_SY354_BL0_QL100__UX716_FMwebp_QL85_.jpg",
    slug: "ict-fundamentals-21st-century",
    category: "Technology & Education",
    description: "Fundamental computational concepts covering hardware architectures, operating system operations, data communications by MD. Shinha Sarder.",
  },
  {
    title: "Social Media Learner: Simple Guide",
    cover: "https://pbs.twimg.com/profile_images/2091609328210030592/42OjWBAO_400x400.jpg",
    slug: "social-media-learner-simple-guide",
    category: "Digital Marketing",
    description: "Creator storytelling, personal branding, audience engagement metrics, and organic growth across video streaming platforms.",
  },
  {
    title: "Lifestyle of MD. Shinha Sarder",
    cover: "https://wikigence.org/images/thumb/f/f0/MD._Shinha_Sarder.png/300px-MD._Shinha_Sarder.png",
    slug: "lifestyle-of-md-shinha-sarder",
    category: "Productivity & Lifestyle",
    description: "Personal routines, daily habits, study disciplines, and productivity frameworks balancing CSE studies at NUBTK with entrepreneurial management.",
  },
  {
    title: "The Musical Journey of MD. Shinha Sarder",
    cover: "https://blogger.googleusercontent.com/img/a/AVvXsEjUVdjtfSdSBJ_caM3ppA0qOh9ASSCQA7sbOHBIzL0nS-QElPDS0WuJ6ToWG3sRjsNaxm1_fJ2u1PRGD29r4UZYh3Kj5GoXB-oSAmcI7L7MjtF8-BBX0BiOx6Lh2aRDvmmQhPAKvw4qQ8eTHE85MZlj_OfqWBBWItWP-Hl3ITk3vFhG0WXYmWaUxIbOU0SH",
    slug: "the-musical-journey-of-md-shinha-sarder",
    category: "Music & Composition",
    description: "Exploration into musical creativity, composing ambient melodies, digital synthesizers, and artistic releases on Spotify and Deezer.",
  },
  {
    title: "Mastering The Google Knowledge Panel",
    cover: "https://wikialpha.co/images/thumb/6/61/MD._Shinha_Sarder.jpg/600px-MD._Shinha_Sarder.jpg",
    slug: "mastering-google-knowledge-panel",
    category: "SEO & Digital Identity",
    description: "Authoritative handbook on entity recognition, Schema.org semantic web standards, Google Knowledge Graph verification by MD. Shinha Sarder.",
  },
  {
    title: "The Musical Artist As a Shinha",
    cover: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjQV79hudXoSC3A3-63meKOFFLT-Um2ZMI_i3U65Qo6hitbx9o1eyq9vN6HZUD7NV_dI7ndaPm6l7P4h0crBvneHt4ueHVdP4koqJOMNEoBnvmnIwH7oM4ac_2HnwOvdvrgsz2twPB1mY-c8q5eCkDVCgws_iesMFEk9fnK0o9rdhPou_wyAEsKnbEraNbb/s266/1000020228.jpg",
    slug: "the-musical-artist-as-a-shinha",
    category: "Artistic Expression",
    description: "Reflections on auditory emotion, instrumental composition, song arrangements, and expressive soundscapes in modern instrumental music.",
  },
  {
    title: "The Entrepreneur as a MD. Shinha Sarder",
    cover: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiSCdw5RbTH6ybaehBxCcypBWf4yjoNIRCJ_ypZKPjIqai6nSNvJuvItYuExsxn7PYBag0jGRAcGhZm7hFq-Af2H4RvotQ6FZboVU7xqZXGKcdTrRcNb1I8PIBFt-DodExGBlzJvGnENFykTObfQmm9AdYE4Q15M3QwdKv70dA-Te6B2GFTR4IlwvXzsP0t/w646-h180-rw/Screenshot%202025-07-02%20191141.png",
    slug: "the-entrepreneur-as-a-md-shinha-sarder",
    category: "Business & Startups",
    description: "Insights on founding IT Tech BD, managing Biostar TV World, startup strategy, tech venture leadership by MD. Shinha Sarder.",
  },
  {
    title: "Computer and Technology: Mastering Modern Tech",
    cover: "https://books.google.com/books/content?id=fjSEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "computer-and-technology",
    category: "Computer Science",
    description: "Curriculum guide for computer science students detailing practical software architecture, database management systems, and network infrastructure.",
  },
  {
    title: "Computer Science and Info-Communication",
    cover: "https://books.google.com/books/content?id=ZGSDEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "computer-science-info-communication",
    category: "Computer Science",
    description: "Introductory to intermediate principles of telecommunications, computer networks, protocol stacks, and internet systems.",
  },
  {
    title: "Graph Theory with Applications to Engineering",
    cover: "https://books.google.com/books/content?id=5kV_EQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "graph-theory-engineering",
    category: "Computer Science & Engineering",
    description: "Analytical monograph exploring structural discrete graph algorithms, spanning trees, Hamiltonian cycles, network flows by MD. Shinha Sarder.",
  },
  {
    title: "Python Programming Analysis and Review Explained by Developer MD. Shinha Sarder",
    cover: "https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjQV79hudXoSC3A3-63meKOFFLT-Um2ZMI_i3U65Qo6hitbx9o1eyq9vN6HZUD7NV_dI7ndaPm6l7P4h0crBvneHt4ueHVdP4koqJOMNEoBnvmnIwH7oM4ac_2HnwOvdvrgsz2twPB1mY-c8q5eCkDVCgws_iesMFEk9fnK0o9rdhPou_wyAEsKnbEraNbb/s266/1000020228.jpg",
    slug: "python-programming-analysis-review",
    category: "Computer Science & Python",
    description: "Technical analysis and developer review of Python in modern computing, exploring automated data pipelines and software design principles.",
  },
  {
    title: "Mastering C++ Programming Language: Professional C++ Development",
    cover: "https://books.google.com/books/content?id=fjSEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "mastering-cpp-programming-language",
    category: "Programming & Software Engineering",
    description: "Professional developer handbook exploring modern C++20/C++23 standards, memory management, pointer safety, and high-performance algorithms.",
  },
  {
    title: "The Entrepreneur Journey: Biography - MD. Shinha Sarder",
    cover: "https://m.media-amazon.com/images/I/41NRQbBcsoL._SX354_SY354_BL0_QL100__UX716_FMwebp_QL85_.jpg",
    slug: "the-entrepreneur-journey-biography",
    category: "Biography & Entrepreneurship",
    description: "Chronicles the entrepreneurial journey of MD. Shinha Sarder from Shirgati village and Khulna to founding IT Tech BD and Biostar TV World.",
  },
  {
    title: "Journey of Koyra To Khulna: A Simple Story Guide",
    cover: "https://books.google.com/books/content?id=7veEEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "journey-of-koyra-to-khulna",
    category: "Memoir & Regional History",
    description: "A personal narrative and descriptive story guide capturing the journey from coastal Koyra to the city of Khulna by MD. Shinha Sarder.",
  },
  {
    title: "Data Structure: Principles & Algorithmic Analysis",
    cover: "https://books.google.com/books/content?id=ZGSDEQAAQBAJ&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api",
    slug: "data-structure-cse-principles",
    category: "Computer Science & Engineering",
    description: "Foundational computer science reference detailing linear and non-linear data structures, trees, graphs, sorting mechanisms.",
  },
];

// 2. Songs & Musical Works Catalog
const SONG_CATALOG = [
  {
    title: "No Stars Heard Our Pain",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "dQMyeL9CDks",
    genre: "Orchestral / Ambient",
    year: "2025",
    description: "Poignant orchestral reflection capturing solitary quietude and emotional depth with strings and piano by musical artist MD. Shinha Sarder.",
  },
  {
    title: "Fading Love in Quiet Shadows",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "torYsa30kik",
    genre: "Ambient / Classical",
    year: "2025",
    description: "Introspective cinematic composition weaving ambient reverberations with gentle classical chord progressions by MD. Shinha Sarder.",
  },
  {
    title: "Lost Between Love and Pride",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "c8P76CI9ZJY",
    genre: "Cinematic Pop",
    year: "2025",
    description: "Atmospheric textures blend with dramatic piano cadences exploring personal conflict and resolution by MD. Shinha Sarder.",
  },
  {
    title: "Love Whispered but You Left",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "gbtwQC2c71c",
    genre: "Neo-Classical",
    year: "2025",
    description: "Evocative string ensembles and subtle wind harmonies depicting lingering memories by musical artist MD. Shinha Sarder.",
  },
  {
    title: "Pagol Mon Kra",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "AZmbRgxwW98",
    genre: "Folk Fusion",
    year: "2025",
    description: "Bengali folk melody traditions reimagined through acoustic modern arrangement by MD. Shinha Sarder.",
  },
  {
    title: "I Wait Where You Forgot",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "7wUxCorK2CI",
    genre: "Ambient Ballad",
    year: "2025",
    description: "Lyrical ambient soundtrack by MD. Shinha Sarder.",
  },
  {
    title: "We Spoke Through Broken Hearts",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "l3VHNH9RP6w",
    genre: "Acoustic Pop",
    year: "2025",
    description: "Gentle acoustic reflections exploring healing, resilience, and emotional truth by MD. Shinha Sarder.",
  },
  {
    title: "Our Memories Hurt in Silence",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "t7pERNb1o9E",
    genre: "Modern Classical",
    year: "2025",
    description: "Gentle acoustic guitar arpeggios layered with soft orchestral pads by MD. Shinha Sarder.",
  },
  {
    title: "Only Silence Answered My Love",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "xtz2YxkLBZE",
    genre: "Lo-Fi Instrumental",
    year: "2025",
    description: "Deep ambient meditation on quietude, distance, and unresolved affection by MD. Shinha Sarder.",
  },
  {
    title: "Love Cries Behind Closed Eyes",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "LwiUZExjuDE",
    genre: "Ambient Piano",
    year: "2025",
    description: "Soothing piano themes intertwined with ambient choral undertones by MD. Shinha Sarder.",
  },
  {
    title: "Your Silence Broke My Heart",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "DIlnDQ0qSqg",
    genre: "Acoustic / Cello",
    year: "2025",
    description: "Quiet contemplative piece with warm acoustic harmonies and poignant cello lines by MD. Shinha Sarder.",
  },
  {
    title: "Ami Chini Go Chini Tomare (I Recognize You)",
    cover: "https://i.ytimg.com/vi/URXjye9UIHk/hqdefault.jpg",
    youtubeId: "URXjye9UIHk",
    genre: "Bangla Folk Song",
    year: "2025",
    description: "Traditional Bengali song performance by MD. Shinha Sarder.",
  },
  {
    title: "Murobbi Murobbi (JKS Club Concert)",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "J8YT9F4GUGc",
    genre: "Cultural Contemporary",
    year: "2025",
    description: "Live concert performance by MD. Shinha Sarder at Shirgati, Khulna.",
  },
  {
    title: "Praneer Shahor Khulna (Beloved Khulna City)",
    cover: "https://i.ytimg.com/vi/ogzm5SsMc18/hqdefault.jpg",
    youtubeId: "ogzm5SsMc18",
    genre: "Cinematic Soundtrack",
    year: "2025",
    description: "Tribute poem and melodic composition honoring Khulna by MD. Shinha Sarder.",
  },
  {
    title: "Amader Praner Bangladesh (Aguner Moton)",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "v9utoeDkhqM",
    genre: "Acoustic Vocal",
    year: "2025",
    description: "Passionate vocal and acoustic composition by MD. Shinha Sarder.",
  },
  {
    title: "Ramadan Mubarak & Fajr Azan (Dawn Melody)",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "vgaKWl4QSuI",
    genre: "Spiritual Ambient",
    year: "2025",
    description: "Peaceful spiritual dawn composition by MD. Shinha Sarder.",
  },
  {
    title: "Fajr Azan",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "URXjye9UIHk",
    genre: "Spiritual / Ambient",
    year: "2025",
    description: "Serene spiritual soundscape inspired by the tranquil dawn call to prayer with delicate harmonic layers by MD. Shinha Sarder.",
  },
  {
    title: "Echoes in the Rain",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "dQMyeL9CDks",
    genre: "Lo-Fi / Ambient",
    year: "2025",
    description: "Raindrop textures paired with warm electric piano chords evoking rainy afternoons in Khulna by MD. Shinha Sarder.",
  },
  {
    title: "Night Drift in Khulna",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "torYsa30kik",
    genre: "Synthwave / Chill",
    year: "2025",
    description: "Nocturnal synthesizer journey reflecting neon city reflections along the Rupsha river by MD. Shinha Sarder.",
  },
  {
    title: "Shadows on the Wall",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "c8P76CI9ZJY",
    genre: "Acoustic Minimal",
    year: "2025",
    description: "Sparse fingerstyle acoustic guitar progression exploring quiet late night study spaces and introspection by MD. Shinha Sarder.",
  },
  {
    title: "Silent Horizon",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "gbtwQC2c71c",
    genre: "Post-Rock / Ambient",
    year: "2025",
    description: "Building swell of distorted guitars and ethereal synth pads depicting distant ocean horizons of the Sundarbans.",
  },
  {
    title: "Whispers in the Dark",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "dQMyeL9CDks",
    genre: "Dark Ambient",
    year: "2025",
    description: "Subtle sub-bass pulses with distant choir echoes creating suspenseful atmosphere by MD. Shinha Sarder.",
  },
  {
    title: "Tears of the Cloud",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "torYsa30kik",
    genre: "Cinematic Strings",
    year: "2025",
    description: "Grand cello solo accompanied by orchestral brass exploring dramatic emotional peaks by MD. Shinha Sarder.",
  },
  {
    title: "Midnight Solitude",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "c8P76CI9ZJY",
    genre: "Solo Piano",
    year: "2025",
    description: "Intimate upright piano recording with felt hammer noise exploring stillness after midnight programming sessions.",
  },
  {
    title: "Breathe in Stillness",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "gbtwQC2c71c",
    genre: "Meditation / Drone",
    year: "2025",
    description: "Continuous harmonic drone designed for deep focus, creative coding, and stress relief by MD. Shinha Sarder.",
  },
  {
    title: "Dreamer's Journey",
    cover: "https://cdn-images.dzcdn.net/images/artist/320f1ca7b8ad6b32616063a98a305a58/1000x1000.jpg",
    youtubeId: "URXjye9UIHk",
    genre: "Uplifting Cinematic",
    year: "2025",
    description: "Triumphant electronic orchestral fusion capturing the journey from rural roots to digital entrepreneurship.",
  },
];

// 3. Local Static Assets in public/
const LOCAL_ASSET_METADATA = [
  {
    file: "images/md-shinha-sarder-official-portrait.profile.png",
    title: "MD. Shinha Sarder — Official Portrait Photograph",
    caption: "MD. Shinha Sarder, Founder & CEO of IT Tech BD and Biostar TV World, Author, Musical Artist and Researcher in Khulna, Bangladesh.",
    landingPath: "/",
  },
  {
    file: "images/site-logo.png",
    title: "MD. Shinha Sarder — Official Brand Emblem & Site Logo",
    caption: "Official brand identity logo and digital seal of MD. Shinha Sarder verified entity.",
    landingPath: "/",
  },
  {
    file: "profile.webp",
    title: "MD. Shinha Sarder — Official Portrait Photograph",
    caption: "MD. Shinha Sarder, Founder & CEO of IT Tech BD and Biostar TV World, Author, Musical Artist and Researcher in Khulna, Bangladesh.",
    landingPath: "/",
  },
  {
    file: "profile-photo.webp",
    title: "MD. Shinha Sarder — Executive & Founder Photo",
    caption: "Official executive portrait of MD. Shinha Sarder, tech entrepreneur and visionary leader of Biostar TV World and IT Tech BD.",
    landingPath: "/biography",
  },
  {
    file: "hero-portrait.jpg",
    title: "MD. Shinha Sarder — Author, Musical Artist & Researcher",
    caption: "Editorial portrait of MD. Shinha Sarder representing creative writing, software engineering research, and digital publications.",
    landingPath: "/publications",
  },
  {
    file: "hero-bg.jpg",
    title: "MD. Shinha Sarder — Creative Studio & Digital Lab",
    caption: "Official high-tech development studio and creative workspace of MD. Shinha Sarder in Bangladesh.",
    landingPath: "/projects",
  },
  {
    file: "favicon.webp",
    title: "MD. Shinha Sarder — Official Brand Emblem & Logo",
    caption: "Official brand identity logo and digital seal of MD. Shinha Sarder verified entity.",
    landingPath: "/",
  },
  {
    file: "site-bg-circuit.svg",
    title: "MD. Shinha Sarder — Official Cyber Gold Tech Wallpaper & Studio Canvas",
    caption: "High-tech cybernetic gold circuit board wallpaper and technological backdrop designed for MD. Shinha Sarder official website.",
    landingPath: "/",
  },
  {
    file: "site-logo.ico",
    title: "MD. Shinha Sarder — Entity Verification Icon",
    caption: "Official identity favicon and verified favicon entity icon for MD. Shinha Sarder.",
    landingPath: "/",
  },
];

// 4. Core Static Site Routes (with Priorities and Update Frequencies)
const CORE_ROUTES = [
  { path: "/", priority: "1.0", changefreq: "daily" },
  { path: "/posts", priority: "0.9", changefreq: "daily" },
  { path: "/books", priority: "0.9", changefreq: "weekly" },
  { path: "/songs", priority: "0.9", changefreq: "weekly" },
  { path: "/gallery", priority: "0.9", changefreq: "daily" },
  { path: "/biography", priority: "0.9", changefreq: "monthly" },
  { path: "/projects", priority: "0.8", changefreq: "monthly" },
  { path: "/publications", priority: "0.8", changefreq: "monthly" },
  { path: "/skills", priority: "0.7", changefreq: "monthly" },
];

/**
 * Crawl posts from live Supabase DB + local sync JSON (resolving all remote URLs to /images/<fileName> when synced)
 */
async function crawlPosts(resolver) {
  const postItems = [];
  const mergedBySlug = new Map();

  try {
    const livePosts = await fetchJson(
      `${SUPABASE_URL}/rest/v1/posts?select=slug,title,excerpt,content,cover_url,published_at,created_at,updated_at&status=eq.published&order=published_at.desc&limit=1000`,
      { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, Accept: "application/json" }
    );
    if (Array.isArray(livePosts)) {
      for (const p of livePosts) {
        if (p?.slug) mergedBySlug.set(String(p.slug).toLowerCase(), p);
      }
    }
  } catch {
    // fallback to local sync JSON
  }

  const syncFile = path.join(ROOT_DIR, "public", "posts-sync.json");
  if (fs.existsSync(syncFile)) {
    try {
      const raw = fs.readFileSync(syncFile, "utf-8");
      const posts = JSON.parse(raw);
      if (Array.isArray(posts)) {
        for (const p of posts) {
          if (!p?.slug || p.status === "draft" || p.status === "archived") continue;
          const key = String(p.slug).toLowerCase();
          if (!mergedBySlug.has(key)) mergedBySlug.set(key, p);
        }
      }
    } catch (err) {
      console.error("[Image Sitemap Service] Error reading posts-sync.json:", err.message);
    }
  }

  for (const post of mergedBySlug.values()) {
    if (!post.slug || post.status === "draft" || post.status === "archived") continue;
    const postUrl = canonicalPostUrl(post);
    const postTitle = post.title || "MD. Shinha Sarder Article";
    const postImages = [];
    const seenImgs = new Set();

    // Featured Cover Image (resolved to canonical /images/... when synced)
    const rawCover = post.cover_url || post.image;
    if (rawCover && typeof rawCover === "string" && rawCover.trim()) {
      const cover = cleanUrl(rawCover, resolver);
      if (cover && !seenImgs.has(cover)) {
        seenImgs.add(cover);
        postImages.push({
          loc: cover,
          title: `${postTitle} — Featured Image | MD. Shinha Sarder`,
          caption: `${post.excerpt || postTitle}. Official article and publication by MD. Shinha Sarder.`,
          geo_location: GEO_LOCATION,
        });
      }
    }

    // Embedded Images inside Content HTML
    if (post.content && typeof post.content === "string") {
      const imgRegex = /<img\b([^>]*?)src=["']([^"']+)["']([^>]*?)>/gi;
      let match;
      let imgIndex = 1;
      while ((match = imgRegex.exec(post.content)) !== null) {
        const rawSrc = match[2];
        if (!rawSrc || rawSrc.startsWith("data:") || rawSrc.startsWith("blob:")) continue;

        // Filter out tracking pixels / blank gifs
        if (rawSrc.includes("blank.gif") || rawSrc.includes("pixel.gif") || rawSrc.includes("spacer.gif")) {
          continue;
        }

        const fullImgUrl = cleanUrl(rawSrc, resolver);
        if (!fullImgUrl || seenImgs.has(fullImgUrl)) continue;
        seenImgs.add(fullImgUrl);

        // Extract alt or title if present in tag attributes
        const fullTag = match[0];
        const altMatch = fullTag.match(/alt=["']([^"']*)["']/i);
        const titleMatch = fullTag.match(/title=["']([^"']*)["']/i);
        const explicitAlt = altMatch ? altMatch[1].trim() : "";
        const explicitTitle = titleMatch ? titleMatch[1].trim() : "";

        const imgTitle = explicitTitle || explicitAlt || `${postTitle} (Photo ${imgIndex}) — MD. Shinha Sarder`;
        const imgCaption = explicitAlt || `Editorial photo published in "${postTitle}" by MD. Shinha Sarder.`;

        postImages.push({
          loc: fullImgUrl,
          title: imgTitle,
          caption: imgCaption,
          geo_location: GEO_LOCATION,
        });
        imgIndex++;
      }

      const linkRegex = /<a\b[^>]*?href=["']([^"']+\.(?:avif|gif|jpe?g|png|svg|webp)(?:\?[^"']*)?)["'][^>]*>/gi;
      let linkMatch;
      while ((linkMatch = linkRegex.exec(post.content)) !== null) {
        const rawHref = linkMatch[1];
        if (!rawHref || rawHref.startsWith("data:") || rawHref.startsWith("blob:")) continue;
        const fullHrefUrl = cleanUrl(rawHref, resolver);
        if (!fullHrefUrl || seenImgs.has(fullHrefUrl)) continue;
        seenImgs.add(fullHrefUrl);
        postImages.push({
          loc: fullHrefUrl,
          title: `${postTitle} (Photo ${imgIndex}) — MD. Shinha Sarder`,
          caption: `Editorial photo published in "${postTitle}" by MD. Shinha Sarder.`,
          geo_location: GEO_LOCATION,
        });
        imgIndex++;
      }
    }

    if (postImages.length > 0) {
      postItems.push({
        loc: postUrl,
        images: postImages,
        lastmod: (post.updated_at || post.updated || post.published_at || post.published || new Date().toISOString()).split("T")[0],
      });
    }
  }

  return postItems;
}

/**
 * Crawl pages from live Supabase DB + public/pages-sync.json
 */
async function crawlPages(resolver) {
  const pageItems = [];
  const mergedBySlug = new Map();

  try {
    const livePages = await fetchJson(
      `${SUPABASE_URL}/rest/v1/pages?select=slug,title,content,cover_url,images,updated_at,created_at&status=eq.published&limit=200`,
      { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, Accept: "application/json" }
    );
    if (Array.isArray(livePages)) {
      for (const p of livePages) {
        if (p?.slug) mergedBySlug.set(String(p.slug).toLowerCase(), p);
      }
    }
  } catch {
    // fallback to local sync JSON
  }

  const syncFile = path.join(ROOT_DIR, "public", "pages-sync.json");
  if (fs.existsSync(syncFile)) {
    try {
      const pages = JSON.parse(fs.readFileSync(syncFile, "utf-8"));
      if (Array.isArray(pages)) {
        for (const p of pages) {
          if (!p?.slug || p.status === "draft") continue;
          const key = String(p.slug).toLowerCase();
          if (!mergedBySlug.has(key)) mergedBySlug.set(key, p);
        }
      }
    } catch (err) {
      console.warn("[Image Sitemap Service] Error reading pages-sync.json:", err.message);
    }
  }

  const pageRouteMap = {
    songs: "/songs",
    gallery: "/gallery",
    publication: "/publications",
    publications: "/publications",
    books: "/books",
    biography: "/biography",
    about: "/biography",
    home: "/",
  };

  for (const page of mergedBySlug.values()) {
    if (!page?.slug || page.status === "draft") continue;
    const slugKey = String(page.slug).toLowerCase().replace(/\.html?$/, "");
    const route = pageRouteMap[slugKey] || `/p/${encodeURIComponent(slugKey)}.html`;
    const pageUrl = `${SITE_URL}${route}`;
    const pageTitle = page.title && page.title !== "Untitled Page" ? page.title : "MD. Shinha Sarder";
    const pageImages = [];
    const seenImgs = new Set();

    const candidates = [];
    const coverImg = page.cover_url || page.image;
    if (coverImg) candidates.push(coverImg);
    if (Array.isArray(page.images)) {
      for (const img of page.images) {
        if (img) candidates.push(img);
      }
    }
    for (const m of (page.content || "").matchAll(/<img\b[^>]*?src=["']([^"']+)["'][^>]*>/gi)) {
      if (m[1]) candidates.push(m[1]);
    }
    for (const m of (page.content || "").matchAll(/<a\b[^>]*?href=["']([^"']+\.(?:avif|gif|jpe?g|png|svg|webp)(?:\?[^"']*)?)["'][^>]*>/gi)) {
      if (m[1]) candidates.push(m[1]);
    }
    let idx = 1;
    for (const rawSrc of candidates) {
      if (!rawSrc || rawSrc.startsWith("data:") || rawSrc.startsWith("blob:")) continue;
      if (rawSrc.includes("blank.gif") || rawSrc.includes("pixel.gif") || rawSrc.includes("spacer.gif")) continue;
      const resolved = cleanUrl(rawSrc, resolver);
      if (!resolved || seenImgs.has(resolved)) continue;
      seenImgs.add(resolved);
      pageImages.push({
        loc: resolved,
        title: `${pageTitle} (Photo ${idx}) — MD. Shinha Sarder`,
        caption: `Official media featured on ${pageTitle} by MD. Shinha Sarder.`,
        geo_location: GEO_LOCATION,
      });
      idx++;
    }

    if (pageImages.length > 0) {
      pageItems.push({
        loc: pageUrl,
        images: pageImages,
        lastmod: (page.updated_at || page.updated || page.published_at || page.published || new Date().toISOString()).split("T")[0],
      });
    }
  }

  return pageItems;
}

/**
 * Crawl local filesystem images in public/, deduplicating alias copies so every unique image
 * is cleanly represented on its canonical landing page and /gallery.
 */
function crawlLocalAssets() {
  const manifestPath = path.join(ROOT_DIR, "public", "images-manifest.json");
  const localImages = [];
  const knownMetadata = new Map(LOCAL_ASSET_METADATA.map((item) => [path.basename(item.file), item]));
  if (!fs.existsSync(manifestPath)) return localImages;

  const seenSourceUrls = new Set();
  const seenSizesAndCategory = new Set();

  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    // Sort so descriptive/canonical filenames (e.g. *.track-art.jpg, md-shinha-sarder-*) come before short aliases
    const files = [...(manifest.files || [])].sort((a, b) => {
      const aScore = (a.fileName?.includes("track-art") || a.fileName?.startsWith("md-shinha-sarder") ? 0 : 1);
      const bScore = (b.fileName?.includes("track-art") || b.fileName?.startsWith("md-shinha-sarder") ? 0 : 1);
      return aScore - bScore || String(a.fileName || "").localeCompare(String(b.fileName || ""));
    });

    for (const image of files) {
      if (!image.fileName || !/\.(?:webp|jpe?g|png|gif|svg)$/i.test(image.fileName)) continue;
      if (image.category === "Books & Publications" || image.category === "Music & Songs") {
        // Handled cleanly on /books and /songs below
        continue;
      }
      // Deduplicate identical sourceUrl or identical size+category aliases
      if (image.sourceUrl) {
        const normSource = normalizeRemoteImageKey(image.sourceUrl);
        if (seenSourceUrls.has(normSource)) continue;
        seenSourceUrls.add(normSource);
      }
      if (image.size && image.category) {
        const sig = `${image.category}:${image.size}`;
        if (seenSizesAndCategory.has(sig) && !knownMetadata.has(image.fileName)) continue;
        seenSizesAndCategory.add(sig);
      }

      const metadata = knownMetadata.get(image.fileName);
      const imagePath = `/images/${encodeURIComponent(image.fileName)}`;
      localImages.push({
        loc: `${SITE_URL}${imagePath}`,
        title: metadata?.title || image.title || image.fileName,
        caption: metadata?.caption || `Photo from the MD. Shinha Sarder website: ${image.title || image.fileName}.`,
        geo_location: GEO_LOCATION,
        landingPath: metadata?.landingPath || "/gallery",
      });
    }
  } catch (err) {
    console.warn("[Image Sitemap Service] Could not read images-manifest.json:", err.message);
  }

  return localImages;
}

/**
 * Main Crawler & Generator Engine
 * Merges the Main Sitemap and Image Sitemap together into a Unified Google Search Sitemap
 */
export async function generateImageSitemap(options = {}) {
  const nowIso = new Date().toISOString().split("T")[0];
  const resolver = loadImageResolver();
  const urlMap = new Map(); // loc -> { loc, images: [], lastmod, priority, changefreq, seenImgs }

  const ensureUrlEntry = (pageLoc, lastmod = nowIso, priority = "0.8", changefreq = "weekly") => {
    if (!urlMap.has(pageLoc)) {
      // Check if matches known core route
      let p = priority;
      let c = changefreq;
      for (const cr of CORE_ROUTES) {
        if (`${SITE_URL}${cr.path}` === pageLoc) {
          p = cr.priority;
          c = cr.changefreq;
          break;
        }
      }

      urlMap.set(pageLoc, {
        loc: pageLoc,
        images: [],
        lastmod,
        priority: p,
        changefreq: c,
        seenImgs: new Set(),
      });
    }
    const entry = urlMap.get(pageLoc);
    if (lastmod && (!entry.lastmod || lastmod > entry.lastmod)) {
      entry.lastmod = lastmod;
    }
    return entry;
  };

  // Pre-seed all core routes so the main sitemap pages are fully represented
  for (const r of CORE_ROUTES) {
    ensureUrlEntry(`${SITE_URL}${r.path}`, nowIso, r.priority, r.changefreq);
  }

  const addImageToUrl = (pageLoc, imgObj, lastmod = nowIso) => {
    if (!imgObj || !imgObj.loc) return;
    const entry = ensureUrlEntry(pageLoc, lastmod);
    const cleanImgLoc = cleanUrl(imgObj.loc, resolver);
    if (!cleanImgLoc || entry.seenImgs.has(cleanImgLoc)) return;
    entry.seenImgs.add(cleanImgLoc);
    entry.images.push({
      loc: cleanImgLoc,
      title: imgObj.title || "MD. Shinha Sarder Official Photograph",
      caption: imgObj.caption || "Photograph and media asset of MD. Shinha Sarder",
      geo_location: imgObj.geo_location || GEO_LOCATION,
      ...(imgObj.license ? { license: imgObj.license } : {}),
    });
  };

  // 1. Index locally hosted images on their canonical landing page (excluding /gallery so /gallery only indexes post & page photos).
  const localAssets = crawlLocalAssets();
  for (const asset of localAssets) {
    if (asset.landingPath !== "/gallery") {
      addImageToUrl(`${SITE_URL}${asset.landingPath}`, asset);
    }
  }

  // 2. Index book covers on /books only when the generated image is actually present.
  const imageDir = path.join(ROOT_DIR, "public", "images");
  if (!fs.existsSync(imageDir)) fs.mkdirSync(imageDir, { recursive: true });
  const dirFiles = fs.readdirSync(imageDir);
  let bookImageCount = 0;
  for (const book of BOOK_CATALOG) {
    const slug = book.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 60);
    const fileName = dirFiles.find((file) => file.startsWith(`${slug}.`) && /\.(?:webp|jpe?g|png)$/i.test(file));
    if (!fileName) continue;
    const bookImg = {
      loc: `${SITE_URL}/images/${encodeURIComponent(fileName)}`,
      title: `${book.title} — Book Cover by MD. Shinha Sarder`,
      caption: `${book.description} Published under ${book.category} by author MD. Shinha Sarder.`,
      geo_location: GEO_LOCATION,
    };
    addImageToUrl(`${SITE_URL}/books`, bookImg);
    bookImageCount += 1;
  }

  // 3. Index local song artwork on /songs only when it is present in the generated image folder.
  let songImageCount = 0;
  for (const song of SONG_CATALOG) {
    const slug = song.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 60);
    const fileName = `${slug}.track-art.jpg`;
    const altSlug = song.title.replace(/['’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 60);
    const resolvedName = fs.existsSync(path.join(imageDir, fileName))
      ? fileName
      : fs.existsSync(path.join(imageDir, `${altSlug}.track-art.jpg`))
        ? `${altSlug}.track-art.jpg`
        : null;
    if (!resolvedName) continue;
    const songImg = {
      loc: `${SITE_URL}/images/${encodeURIComponent(resolvedName)}`,
      title: `${song.title} — Single Artwork | MD. Shinha Sarder`,
      caption: `${song.description} (${song.year}, ${song.genre}) released by musical artist MD. Shinha Sarder on Deezer and Spotify.`,
      geo_location: GEO_LOCATION,
    };
    addImageToUrl(`${SITE_URL}/songs`, songImg);
    songImageCount += 1;
  }

  // 4. Crawl & Index All Pages Images (live Supabase + pages-sync.json) -> mapped to Page URL and /gallery
  const pageItems = await crawlPages(resolver);
  for (const pg of pageItems) {
    ensureUrlEntry(pg.loc, pg.lastmod, "0.8", "weekly");
    for (const img of pg.images) {
      addImageToUrl(pg.loc, img, pg.lastmod);
      addImageToUrl(`${SITE_URL}/gallery`, img, pg.lastmod);
    }
  }

  // 5. Crawl & Index All Post Covers + In-Content Embedded Images (live Supabase + posts-sync.json) -> mapped to Post URL and /gallery
  const postItems = await crawlPosts(resolver);
  for (const post of postItems) {
    ensureUrlEntry(post.loc, post.lastmod, "0.8", "weekly");
    for (const img of post.images) {
      addImageToUrl(post.loc, img, post.lastmod);
      addImageToUrl(`${SITE_URL}/gallery`, img, post.lastmod);
    }
  }

  // Build Unified Master XML (Main Sitemap + Image Sitemap Mixed Together)
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<?xml-stylesheet type="text/xsl" href="/sitemap.xsl"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  ];

  let totalImagesCount = 0;
  for (const [, entry] of urlMap.entries()) {
    totalImagesCount += entry.images.length;
    lines.push("  <url>");
    lines.push(`    <loc>${xmlEscape(entry.loc)}</loc>`);
    lines.push(`    <lastmod>${xmlEscape(entry.lastmod)}</lastmod>`);
    if (entry.changefreq) {
      lines.push(`    <changefreq>${xmlEscape(entry.changefreq)}</changefreq>`);
    }
    if (entry.priority) {
      lines.push(`    <priority>${xmlEscape(entry.priority)}</priority>`);
    }

    for (const img of entry.images) {
      lines.push("    <image:image>");
      lines.push(`      <image:loc>${xmlEscape(img.loc)}</image:loc>`);
      if (img.title) {
        lines.push(`      <image:title>${xmlEscape(img.title)}</image:title>`);
      }
      if (img.caption) {
        lines.push(`      <image:caption>${xmlEscape(img.caption)}</image:caption>`);
      }
      if (img.geo_location) {
        lines.push(`      <image:geo_location>${xmlEscape(img.geo_location)}</image:geo_location>`);
      }
      if (img.license) {
        lines.push(`      <image:license>${xmlEscape(img.license)}</image:license>`);
      }
      lines.push("    </image:image>");
    }
    lines.push("  </url>");
  }

  lines.push("</urlset>");
  const xmlContent = lines.join("\n");

  // Output targets: write unified image sitemap to public/, dist/, and dist/client/
  const writeTargets = [
    path.join(ROOT_DIR, "public", "image-sitemap.xml"),
    path.join(ROOT_DIR, "dist", "image-sitemap.xml"),
    path.join(ROOT_DIR, "dist", "client", "image-sitemap.xml"),
  ];

  for (const targetFile of writeTargets) {
    try {
      const parentDir = path.dirname(targetFile);
      if (fs.existsSync(parentDir)) {
        fs.writeFileSync(targetFile, xmlContent, "utf-8");
      }
    } catch (err) {
      console.warn(`[Image Sitemap Service] Could not write to ${targetFile}:`, err.message);
    }
  }

  const stats = {
    totalUrls: urlMap.size,
    totalImages: totalImagesCount,
    generatedAt: new Date().toISOString(),
    categories: {
      portraits: localAssets.length,
      books: bookImageCount,
      songs: songImageCount,
      postsWithImages: postItems.length,
    },
  };

  console.log(`[Image Sitemap Service] Successfully generated unified master sitemap (main + image mixed): ${totalImagesCount} image assets across ${urlMap.size} URLs.`);
  return { xml: xmlContent, unifiedXml: xmlContent, stats };
}

// Direct CLI Execution: node scripts/generate_image_sitemap.js
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  generateImageSitemap()
    .then(({ stats }) => {
      console.log("[Image Sitemap Service] Result:", JSON.stringify(stats, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("[Image Sitemap Service] Fatal error:", err);
      process.exit(1);
    });
}
