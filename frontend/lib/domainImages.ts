/**
 * Directory of all canonical domain images for MD. Shinha Sarder
 * Domain: https://mdshinhasarder.com
 * Cloudinary: https://res.cloudinary.com/borle8go/
 */

import { CLOUDINARY_CONFIG, getActiveSiteOrigin } from "./cloudinary";

export interface DomainImageItem {
  id: string;
  name: string;
  title: string;
  category: "Identity & Profile" | "Books & Publications" | "Music & Songs" | "Tech & Articles" | "Logos & Emblems";
  fileName: string;
  domainUrl: string;
  localPath: string;
  cloudinaryUrl: string;
  cloudinaryFetchUrl: string;
}

const CLOUD_NAME = CLOUDINARY_CONFIG.cloudName || "borle8go";

const CANONICAL_IMAGE_DEFS: Array<{
  id: string;
  fileName: string;
  title: string;
  category: DomainImageItem["category"];
}> = [
  // Identity & Profile
  { id: "profile-portrait", fileName: "md-shinha-sarder-official-portrait.profile.webp", title: "MD. Shinha Sarder - Official Portrait", category: "Identity & Profile" },
  { id: "profile-clean", fileName: "profile.webp", title: "MD. Shinha Sarder Profile (Clean Canonical)", category: "Identity & Profile" },
  { id: "uploaded-czajweotfpsqbp8nwb9n", fileName: "czajweotfpsqbp8nwb9n.jpg", title: "Uploaded Photo (czajweotfpsqbp8nwb9n.jpg)", category: "Identity & Profile" },
  { id: "hero-portrait", fileName: "hero-portrait.jpg", title: "MD. Shinha Sarder - Author & Researcher", category: "Identity & Profile" },
  { id: "founder-ceo", fileName: "md-shinha-sarder-executive-founder.profile-photo.webp", title: "MD. Shinha Sarder - Executive Founder", category: "Identity & Profile" },
  { id: "hero-bg", fileName: "hero-bg.jpg", title: "Creative Tech Studio Background", category: "Identity & Profile" },
  { id: "profile-header", fileName: "md-shinha-sarder-profile-header.webp", title: "Profile Header Official", category: "Identity & Profile" },
  { id: "coding-journey", fileName: "md-shinha-sarder-highlights-the-journey-from-coding-to-success.png", title: "Coding to Success Through IT Company", category: "Tech & Articles" },

  // Logos & Emblems
  { id: "site-logo-png", fileName: "site-logo.png", title: "Official Site Logo (High Res)", category: "Logos & Emblems" },
  { id: "brand-emblem", fileName: "md-shinha-sarder-brand-emblem.webp", title: "Brand Emblem Verified", category: "Logos & Emblems" },
  { id: "favicon-webp", fileName: "favicon.webp", title: "Favicon WebP Vector-Clear", category: "Logos & Emblems" },
  { id: "deezer-logo", fileName: "md-shinha-sarder-musical-artist.deezer.jpg", title: "Deezer Musical Artist Verified", category: "Logos & Emblems" },

  // Books
  { id: "book-ai", fileName: "artificial-intelligence-shaping-the-future-of-humanity.jpg", title: "Artificial Intelligence: Shaping the Future of Humanity", category: "Books & Publications" },
  { id: "book-beyond", fileName: "beyond-the-screen-lessons-from-life-and-tech.jpg", title: "Beyond the Screen: Lessons from Life and Tech", category: "Books & Publications" },
  { id: "book-comp-tech", fileName: "computer-and-technology-mastering-modern-tech.jpg", title: "Computer and Technology: Mastering Modern Tech", category: "Books & Publications" },
  { id: "book-cs", fileName: "computer-science-and-info-communication.jpg", title: "Computer Science & Info Communication", category: "Books & Publications" },
  { id: "book-ds", fileName: "data-structure-principles-and-algorithmic-analysis.jpg", title: "Data Structure Principles and Algorithmic Analysis", category: "Books & Publications" },
  { id: "book-dreaming-boy", fileName: "days-of-a-dreaming-boy-edition-2.jpg", title: "Days of a Dreaming Boy (Edition 2)", category: "Books & Publications" },
  { id: "book-khulna-cloud", fileName: "from-khulna-to-the-cloud-a-young-creators-diary.jpg", title: "From Khulna to the Cloud: Creator's Diary", category: "Books & Publications" },
  { id: "book-village-virtual", fileName: "from-village-to-virtual-the-journey-of-md-shinha-sarder.jpg", title: "From Village to Virtual: The Journey of MD. Shinha Sarder", category: "Books & Publications" },
  { id: "book-graph-theory", fileName: "graph-theory-with-applications-to-engineering.jpg", title: "Graph Theory with Applications to Engineering", category: "Books & Publications" },
  { id: "book-ict", fileName: "ict-fundamentals-for-the-21st-century-learn.jpg", title: "ICT Fundamentals for the 21st Century Learner", category: "Books & Publications" },
  { id: "book-koyra", fileName: "journey-of-koyra-to-khulna-a-simple-story-guide.jpg", title: "Journey of Koyra to Khulna: A Simple Story Guide", category: "Books & Publications" },
  { id: "book-life-lines", fileName: "life-in-lines-poems-of-hope-and-heartache.jpg", title: "Life in Lines: Poems of Hope and Heartache", category: "Books & Publications" },
  { id: "book-cpp", fileName: "mastering-c-plus-plus-programming-language.jpg", title: "Mastering C++ Programming Language", category: "Books & Publications" },
  { id: "book-knowledge-panel", fileName: "mastering-the-google-knowledge-panel.jpg", title: "Mastering the Google Knowledge Panel", category: "Books & Publications" },
  { id: "book-entrepreneur", fileName: "the-entrepreneur-journey-biography-md-shinha-sarder.jpg", title: "The Entrepreneur Journey Biography", category: "Books & Publications" },
  { id: "book-whispers", fileName: "whispers-of-tomorrow-reflections-of-a-young-mind.jpg", title: "Whispers of Tomorrow: Reflections of a Young Mind", category: "Books & Publications" },

  // Music & Songs
  { id: "song-breathe", fileName: "breathe-in-stillness.track-art.jpg", title: "Breathe in Stillness (Track Art)", category: "Music & Songs" },
  { id: "song-dreamers", fileName: "dreamers-journey.track-art.jpg", title: "Dreamer's Journey (Track Art)", category: "Music & Songs" },
  { id: "song-echoes", fileName: "echoes-in-the-rain.track-art.jpg", title: "Echoes in the Rain (Track Art)", category: "Music & Songs" },
  { id: "song-fading", fileName: "fading-love-in-quiet-shadows.track-art.jpg", title: "Fading Love in Quiet Shadows (Track Art)", category: "Music & Songs" },
  { id: "song-fajr", fileName: "fajr-azan.track-art.jpg", title: "Fajr Azan (Track Art)", category: "Music & Songs" },
  { id: "song-lost", fileName: "lost-between-love-and-pride.track-art.jpg", title: "Lost Between Love and Pride (Track Art)", category: "Music & Songs" },
  { id: "song-love-whispered", fileName: "love-whispered-but-you-left.track-art.jpg", title: "Love Whispered But You Left (Track Art)", category: "Music & Songs" },
  { id: "song-midnight", fileName: "midnight-solitude.track-art.jpg", title: "Midnight Solitude (Track Art)", category: "Music & Songs" },
  { id: "song-night-drift", fileName: "night-drift-in-khulna.track-art.jpg", title: "Night Drift in Khulna (Track Art)", category: "Music & Songs" },
  { id: "song-no-stars", fileName: "no-stars-heard-our-pain.track-art.jpg", title: "No Stars Heard Our Pain (Track Art)", category: "Music & Songs" },
  { id: "song-pagol-mon", fileName: "pagol-mon-kra.track-art.jpg", title: "Pagol Mon KRA (Track Art)", category: "Music & Songs" },
  { id: "song-shadows", fileName: "shadows-on-the-wall.track-art.jpg", title: "Shadows on the Wall (Track Art)", category: "Music & Songs" },
  { id: "song-silent-horizon", fileName: "silent-horizon.track-art.jpg", title: "Silent Horizon (Track Art)", category: "Music & Songs" },
  { id: "song-tears", fileName: "tears-of-the-cloud.track-art.jpg", title: "Tears of the Cloud (Track Art)", category: "Music & Songs" },
  { id: "song-whispers-dark", fileName: "whispers-in-the-dark.track-art.jpg", title: "Whispers in the Dark (Track Art)", category: "Music & Songs" },
];

export function createDomainImageItem(
  id: string,
  fileName: string,
  title: string,
  category: DomainImageItem["category"],
  origin?: string
): DomainImageItem {
  const base = (origin || getActiveSiteOrigin()).replace(/\/+$/, "");
  const domainUrl = `${base}/images/${fileName}`;
  const localPath = `/images/${fileName}`;
  const publicId = fileName.replace(/\.[^/.]+$/, "");
  const cloudinaryUrl = `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/f_auto,q_auto/${publicId}`;
  const cloudinaryFetchUrl = `https://res.cloudinary.com/${CLOUD_NAME}/image/fetch/f_auto,q_auto/${domainUrl}`;

  return {
    id,
    name: fileName,
    title,
    category,
    fileName,
    domainUrl,
    localPath,
    cloudinaryUrl,
    cloudinaryFetchUrl,
  };
}

export function getCanonicalDomainImages(origin?: string): DomainImageItem[] {
  return CANONICAL_IMAGE_DEFS.map((item) =>
    createDomainImageItem(item.id, item.fileName, item.title, item.category, origin)
  );
}

export const CANONICAL_DOMAIN_IMAGES: DomainImageItem[] = getCanonicalDomainImages();
