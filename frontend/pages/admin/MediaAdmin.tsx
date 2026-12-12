import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Upload,
  Trash2,
  Copy,
  Rss,
  Image as ImageIcon,
  ShieldAlert,
  Check,
  HelpCircle,
  Cloud,
  Search,
  ExternalLink,
  Maximize2,
  X,
  FolderSync,
  Link2,
  Globe,
  Download,
  List,
} from "lucide-react";
import { toast } from "sonner";
import { usePosts } from "@/hooks/usePosts";
import { handleUploadedImageError, buildHtmlImgTag } from "@/lib/mediaUrl";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhotoUploadBox, UploadResult } from "@/components/admin/PhotoUploadBox";
import {
  uploadPhotoToConnectedDomain,
  getActiveSiteOrigin,
  toDomainImageLink,
  DEFAULT_SITE_ORIGIN,
} from "@/lib/cloudinary";
import { getCanonicalDomainImages, type DomainImageItem } from "@/lib/domainImages";
import {
  syncAllPhotosToImagesFolder,
  syncPublicImagesDomainLinks,
  clearAllSyncData,
} from "@/lib/syncAllPhotos";

const STORAGE_FIX_SQL = `-- Ensure the media bucket is public for reads and writable only by admins
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('media', 'media', true, 52428800, null)
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Allow all for media" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public insert" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public update" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public delete" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket read by path" ON storage.objects;
DROP POLICY IF EXISTS "Media bucket public read" ON storage.objects;
DROP POLICY IF EXISTS "Admins upload media" ON storage.objects;
DROP POLICY IF EXISTS "Admins update media" ON storage.objects;
DROP POLICY IF EXISTS "Admins delete media" ON storage.objects;

CREATE POLICY "Media bucket public read" ON storage.objects
FOR SELECT USING (bucket_id = 'media');
CREATE POLICY "Admins upload media" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);
CREATE POLICY "Admins update media" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
)
WITH CHECK (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);
CREATE POLICY "Admins delete media" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'media'
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);

CREATE TABLE IF NOT EXISTS public.media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT,
  filename TEXT,
  url TEXT NOT NULL,
  path TEXT,
  size_bytes BIGINT DEFAULT 0,
  mime_type TEXT,
  uploaded_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "media_all_access" ON public.media;
DROP POLICY IF EXISTS "media_read_all" ON public.media;
DROP POLICY IF EXISTS "media_write_auth" ON public.media;
DROP POLICY IF EXISTS "Media public read" ON public.media;
DROP POLICY IF EXISTS "Admins manage media" ON public.media;
CREATE POLICY "Media public read" ON public.media
FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Admins manage media" ON public.media
FOR ALL TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'admin'
  )
);

DROP POLICY IF EXISTS "user_roles_all" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_read_all" ON public.user_roles;
DROP POLICY IF EXISTS "user_roles_write_auth" ON public.user_roles;
DROP POLICY IF EXISTS "Roles managed by admin" ON public.user_roles;
DROP POLICY IF EXISTS "Roles viewable by self" ON public.user_roles;
CREATE POLICY "Roles viewable by self" ON public.user_roles
FOR SELECT TO authenticated
USING (auth.uid() = user_id);`;

interface MediaItem {
  id: string;
  name: string;
  url: string;
  path: string;
  mime_type: string | null;
  size_bytes: number | null;
  cloudinary_url?: string;
  previewDataUrl?: string;
  savedToDisk?: boolean;
}

interface DiskImageEntry {
  fileName: string;
  title?: string;
  size?: number;
  category?: DomainImageItem["category"] | "Synced Folder";
  sourceUrl?: string;
}

const LOCAL_STORAGE_KEY = "md_shinha_uploaded_media";

const MediaAdmin = () => {
  const { posts } = usePosts();
  const [items, setItems] = useState<MediaItem[]>([]);
  const [diskImages, setDiskImages] = useState<DiskImageEntry[]>([]);
  const [connectedOrigin, setConnectedOrigin] = useState<string>(() => getActiveSiteOrigin());
  const [linkFileName, setLinkFileName] = useState<string>("profile.webp");
  const [selectedTab, setSelectedTab] = useState("public-images");
  const [busy, setBusy] = useState(false);
  const [syncingPhotos, setSyncingPhotos] = useState(false);
  const [syncingFolderLinks, setSyncingFolderLinks] = useState(false);
  const [showAllLinksList, setShowAllLinksList] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showFixGuide, setShowFixGuide] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [modalImage, setModalImage] = useState<{
    url: string;
    title: string;
    domainUrl?: string;
    cloudinaryUrl?: string;
    size?: string;
  } | null>(null);

  const [imageSearch, setImageSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");

  const fileRef = useRef<HTMLInputElement>(null);

  const loadDiskImages = useCallback(async () => {
    try {
      const apiRes = await fetch("/api/images-list");
      if (apiRes.ok) {
        const json = await apiRes.json();
        if (Array.isArray(json?.files)) {
          setDiskImages(json.files);
          return;
        }
      }
    } catch {
      // fallback to static manifest on production/Vercel hosts
    }

    try {
      const res = await fetch("/images-manifest.json?t=" + Date.now());
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json?.files)) {
          setDiskImages(json.files);
        }
      }
    } catch {
      // non-blocking
    }
  }, []);

  const load = async () => {
    let loadedFromDb: MediaItem[] = [];
    try {
      const { data } = await supabase.from("media").select("*").order("created_at", { ascending: false });
      if (data && data.length > 0) {
        loadedFromDb = data as MediaItem[];
      }
    } catch (_e) {
      void _e;
    }

    let localItems: MediaItem[] = [];
    try {
      const raw1 = localStorage.getItem(LOCAL_STORAGE_KEY);
      const raw2 = localStorage.getItem("shinha_media_items");
      const list1 = raw1 ? JSON.parse(raw1) : [];
      const list2 = raw2 ? JSON.parse(raw2) : [];
      localItems = [...list2, ...list1];
    } catch (_e) {
      void _e;
    }

    const map = new Map<string, MediaItem>();
    for (const item of [...localItems, ...loadedFromDb]) {
      if (item.url && !map.has(item.url)) {
        map.set(item.url, item);
      }
    }
    setItems(Array.from(map.values()));
  };

  useEffect(() => {
    load();
    loadDiskImages();
  }, [loadDiskImages]);

  const handleClearAll = async () => {
    if (!window.confirm("Clear All: Purge local photo cache, remove broken mappings, and restore clean Blogger photos?")) {
      return;
    }
    setClearing(true);
    try {
      await clearAllSyncData();
      await load();
      toast.success("Successfully cleared all cache and restored clean Blogger photos!");
    } catch (err: any) {
      toast.error(err?.message || "Failed to clear cache");
    } finally {
      setClearing(false);
    }
  };

  const handleSyncPublicFolderLinks = async () => {
    setSyncingFolderLinks(true);
    try {
      await loadDiskImages();
      const res = await syncPublicImagesDomainLinks(connectedOrigin);
      toast.success(`Synced ${res.count} public/images/ links under ${res.origin}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to create public/images links");
    } finally {
      setSyncingFolderLinks(false);
    }
  };

  const handleSyncAllPhotos = async () => {
    setSyncingPhotos(true);
    try {
      const res = await syncAllPhotosToImagesFolder(undefined, connectedOrigin);
      const linkSummary = await syncPublicImagesDomainLinks(connectedOrigin);
      await load();
      await loadDiskImages();
      toast.success(`Synced ${linkSummary.count || res.totalFound} photos & created domain links under ${linkSummary.origin}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to sync photos");
    } finally {
      setSyncingPhotos(false);
    }
  };

  const handleUploadSuccess = (res: UploadResult) => {
    const cleanName = res.filename.replace(/^\/+images\//i, "").split("/").pop() || res.filename;
    const newItem: MediaItem = {
      id: `upload-${Date.now()}`,
      name: cleanName,
      url: res.domainUrl,
      path: cleanName,
      mime_type: "image/jpeg",
      size_bytes: null,
      cloudinary_url: res.cdnUrl,
      previewDataUrl: res.previewDataUrl,
      savedToDisk: true,
    };
    setLinkFileName(cleanName);
    setDiskImages((prev) => [
      { fileName: cleanName, title: cleanName.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " "), category: "Tech & Articles" },
      ...prev.filter((d) => d.fileName !== cleanName),
    ]);
    setItems((prev) => [newItem, ...prev.filter((x) => x.url !== newItem.url)]);
    loadDiskImages();
    setSelectedTab("library");
  };

  const copySql = () => {
    navigator.clipboard.writeText(STORAGE_FIX_SQL);
    setCopiedSql(true);
    toast.success("SQL script copied! Paste into Supabase SQL Editor and run.");
    setTimeout(() => setCopiedSql(false), 3000);
  };

  const copyText = (text: string, label: string, key?: string) => {
    navigator.clipboard.writeText(text);
    if (key) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2500);
    }
    toast.success(`${label} copied!`);
  };

  const upload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setBusy(true);

      const newUploadedItems: MediaItem[] = [];
      const newDiskEntries: DiskImageEntry[] = [];
      let metadataWarning = "";

      try {
        for (const file of Array.from(files)) {
          toast.info(`Uploading "${file.name}"...`);

          const uploaded = await uploadPhotoToConnectedDomain(file, connectedOrigin);
          const {
            fileName: safeFileName,
            domainUrl: resolvedDomainUrl,
            cdnUrl,
            persistedToDisk,
            persistedToCloud,
            metadataError,
          } = uploaded;
          if (metadataError) metadataWarning = metadataError;

          const mediaItem: MediaItem = {
            id: `local-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            name: file.name,
            url: resolvedDomainUrl,
            path: safeFileName,
            mime_type: file.type || "image/jpeg",
            size_bytes: file.size,
            cloudinary_url: cdnUrl,
            savedToDisk: persistedToDisk || persistedToCloud,
          };

          newUploadedItems.push(mediaItem);
          newDiskEntries.push({
            fileName: safeFileName,
            title: file.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " "),
            size: file.size,
            category: "Tech & Articles",
          });
        }

        try {
          const raw1 = localStorage.getItem(LOCAL_STORAGE_KEY);
          const cur1 = raw1 ? JSON.parse(raw1) : [];
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify([...newUploadedItems, ...cur1].slice(0, 50)));

          const raw2 = localStorage.getItem("shinha_media_items");
          const cur2 = raw2 ? JSON.parse(raw2) : [];
          localStorage.setItem("shinha_media_items", JSON.stringify([...newUploadedItems, ...cur2].slice(0, 60)));
        } catch (_e) {
          void _e;
        }

        if (newDiskEntries[0]) {
          setLinkFileName(newDiskEntries[0].fileName);
        }
        setDiskImages((prev) => {
          const names = new Set(newDiskEntries.map((d) => d.fileName));
          return [...newDiskEntries, ...prev.filter((d) => !names.has(d.fileName))];
        });
        setItems((prev) => [...newUploadedItems, ...prev]);
        loadDiskImages();
        setSelectedTab("library");
        toast.success(`Upload completed! Domain link ready under /images/.`);
        if (metadataWarning) {
          toast.warning(`Photos uploaded, but a media-library record could not be saved: ${metadataWarning}`);
        }
      } catch (e: any) {
        toast.error(`Upload error: ${e.message || "Unknown error"}`);
      } finally {
        setBusy(false);
        if (fileRef.current) fileRef.current.value = "";
      }
    },
    [connectedOrigin, loadDiskImages]
  );

  const remove = async (m: MediaItem) => {
    if (!confirm(`Delete "${m.name}"?`)) return;
    try {
      if (m.path) {
        await supabase.storage.from("media").remove([m.path]);
      }
      if (m.id && !m.id.startsWith("local-") && !m.id.startsWith("upload-")) {
        await supabase.from("media").delete().eq("id", m.id);
      }
    } catch (_e) {
      void _e;
    }

    try {
      for (const key of [LOCAL_STORAGE_KEY, "shinha_media_items"]) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const cur: MediaItem[] = JSON.parse(raw);
          localStorage.setItem(key, JSON.stringify(cur.filter((x) => x.id !== m.id && x.url !== m.url)));
        }
      }
    } catch (_e) {
      void _e;
    }

    setItems((prev) => prev.filter((x) => x.id !== m.id && x.url !== m.url));
    toast.success("Deleted successfully");
  };

  const bloggerImages = useMemo(() => {
    const set = new Map<string, { url: string; title: string }>();
    for (const p of posts) {
      if (p.image) set.set(p.image, { url: p.image, title: p.title });
      const re = /<img[^>]+src=["']([^"']+)["']/gi;
      let m;
      while ((m = re.exec(p.content || "")) !== null) {
        set.set(m[1], { url: m[1], title: p.title });
      }
    }
    return Array.from(set.values());
  }, [posts]);

  const allPublicFolderImages = useMemo(() => {
    const baseList = getCanonicalDomainImages(connectedOrigin);
    const map = new Map<string, DomainImageItem>();
    for (const item of baseList) {
      map.set(item.fileName, item);
    }
    for (const disk of diskImages) {
      if (!disk?.fileName || map.has(disk.fileName)) continue;
      const domainUrl = toDomainImageLink(disk.fileName, connectedOrigin);
      const publicId = disk.fileName.replace(/\.[^/.]+$/, "");
      map.set(disk.fileName, {
        id: `disk-${disk.fileName}`,
        name: disk.fileName,
        title: disk.title || publicId.replace(/[-_]+/g, " "),
        category: (disk.category as DomainImageItem["category"]) || "Tech & Articles",
        fileName: disk.fileName,
        domainUrl,
        localPath: `/images/${disk.fileName}`,
        cloudinaryUrl: `https://res.cloudinary.com/borle8go/image/upload/f_auto,q_auto/${publicId}`,
        cloudinaryFetchUrl: `https://res.cloudinary.com/borle8go/image/fetch/f_auto,q_auto/${domainUrl}`,
      });
    }
    return Array.from(map.values());
  }, [connectedOrigin, diskImages]);

  const filteredDomainImages = useMemo(() => {
    return allPublicFolderImages.filter((img) => {
      const matchSearch =
        img.title.toLowerCase().includes(imageSearch.toLowerCase()) ||
        img.fileName.toLowerCase().includes(imageSearch.toLowerCase()) ||
        img.domainUrl.toLowerCase().includes(imageSearch.toLowerCase());
      const matchCat = selectedCategory === "all" || img.category === selectedCategory;
      return matchSearch && matchCat;
    });
  }, [allPublicFolderImages, imageSearch, selectedCategory]);

  const normalizeRemoteUrl = (raw: string) =>
    String(raw || "")
      .trim()
      .replace(/\/(s\d+[^/]*|w\d+[^/]*|h\d+[^/]*)\//i, "/s0/")
      .replace(/=(s\d+[^/&?]*|w\d+[^/&?]*|h\d+[^/&?]*)/i, "=s0");

  const sourceUrlToFileName = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of diskImages) {
      if (d?.sourceUrl && d?.fileName) {
        map.set(d.sourceUrl, d.fileName);
        map.set(normalizeRemoteUrl(d.sourceUrl), d.fileName);
      }
    }
    return map;
  }, [diskImages]);

  const cleanQuickFile = (linkFileName || "profile.webp").trim().replace(/^\/+images\//i, "").replace(/^\/+/, "");
  const generatedLocalPath = `/images/${cleanQuickFile}`;
  const generatedQuickUrl = toDomainImageLink(cleanQuickFile, connectedOrigin);

  const handleCopyAllDomainLinks = () => {
    const list = filteredDomainImages.map((img) => img.domainUrl);
    if (!list.length) {
      toast.error("No photo links found to copy");
      return;
    }
    copyText(list.join("\n"), `All ${list.length} Domain Links`, "all-links");
  };

  const handleCopyAllFolderPaths = () => {
    const list = filteredDomainImages.map((img) => img.localPath);
    if (!list.length) {
      toast.error("No folder paths found to copy");
      return;
    }
    copyText(list.join("\n"), `All ${list.length} /images/ Paths`, "all-paths");
  };

  const handleCopyAllHtmlImgTags = () => {
    const list = filteredDomainImages.map((img) => buildHtmlImgTag(img.localPath, img.title, false));
    if (!list.length) {
      toast.error("No <img> tags found to copy");
      return;
    }
    copyText(list.join("\n"), `All ${list.length} <img> HTML Tags`, "all-img-tags");
  };

  const handleDownloadLinksTxt = () => {
    const list = filteredDomainImages.map((img) => img.domainUrl);
    if (!list.length) {
      toast.error("No photo links found to download");
      return;
    }
    const blob = new Blob([list.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = "domain-image-links.txt";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
    toast.success(`Downloaded ${list.length} connected domain links`);
  };

  return (
    <div className="space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-3 border-b border-[#dadce0]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#202124] flex flex-wrap items-center gap-2">
            <ImageIcon size={22} className="text-[#e37400]" />
            <span>Media Library</span>
            <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#e8f0fe] text-[#1a73e8] border border-[#d2e3fc] font-medium">
              Domain + Cloudinary CDN
            </span>
          </h1>
          <p className="text-xs sm:text-sm text-[#5f6368] mt-0.5">
            Upload photos to store under <b className="text-[#202124]">/images/</b> and generate clean domain links. Only the exact uploaded photo is displayed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearAll}
            disabled={clearing}
            className="text-xs border-red-200 text-[#d93025] hover:bg-[#fce8e6] h-8"
          >
            <Trash2 size={14} className={`mr-1.5 ${clearing ? "animate-spin" : ""}`} />
            {clearing ? "Clearing..." : "Clear Cache"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSyncAllPhotos}
            disabled={syncingPhotos}
            className="text-xs border-[#ceead6] text-[#137333] hover:bg-[#e6f4ea] h-8"
          >
            <FolderSync size={14} className={`mr-1.5 ${syncingPhotos ? "animate-spin" : ""}`} />
            {syncingPhotos ? "Syncing..." : "Sync public/images"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowFixGuide(!showFixGuide)}
            className="text-xs border-[#dadce0] text-[#5f6368] hover:bg-[#f1f3f4] h-8"
          >
            <HelpCircle size={14} className="mr-1" /> DB Setup
          </Button>
          <input ref={fileRef} type="file" multiple accept="image/*,video/*" hidden onChange={(e) => upload(e.target.files)} />
          <Button
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="bg-[#e37400] hover:bg-[#d56b00] text-white font-medium text-xs sm:text-sm rounded-full px-4 h-8 shadow-sm"
          >
            <Upload size={15} className="mr-1.5" /> {busy ? "Uploading..." : "Upload Photos"}
          </Button>
        </div>
      </div>

      {/* Storage Fix Alert */}
      {showFixGuide && (
        <div className="rounded-xl border border-[#fde293] bg-[#fef7e0] p-4 space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-[#b06000]">
              <ShieldAlert size={18} />
              <span>Supabase Storage RLS Permissions Fix (1-Click Script)</span>
            </div>
            <Button size="sm" onClick={copySql} className="bg-[#e37400] hover:bg-[#d56b00] text-white text-xs h-8">
              {copiedSql ? <Check size={14} className="mr-1" /> : <Copy size={14} className="mr-1" />}
              {copiedSql ? "Copied!" : "Copy SQL Script"}
            </Button>
          </div>
          <p className="text-xs text-[#5f6368]">
            Cloudinary upload is active. Run this SQL script in your Supabase SQL Editor if you also sync backups into Supabase Storage.
          </p>
        </div>
      )}

      {/* Direct Photo Upload Box */}
      <PhotoUploadBox
        label="Upload Photo to /images/ Folder"
        description="Whichever photo you upload is saved and displayed here immediately — no other photo will replace it."
        onUploadSuccess={handleUploadSuccess}
      />

      {/* Connected Domain & Quick Photo Link Creator */}
      <div className="rounded-xl border border-[#d2e3fc] bg-[#f8fbff] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#1a73e8]">
            <Globe size={16} />
            <span>Connected Domain Link Creator (<code className="font-mono">public/images/</code>)</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConnectedOrigin(getActiveSiteOrigin())}
              className="h-7 text-[11px] border-[#d2e3fc] bg-white text-[#1a73e8] hover:bg-[#e8f0fe]"
            >
              Active Domain
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConnectedOrigin(DEFAULT_SITE_ORIGIN)}
              className="h-7 text-[11px] border-[#dadce0] bg-white text-[#3c4043] hover:bg-[#f1f3f4]"
            >
              {DEFAULT_SITE_ORIGIN.replace("https://", "")}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-[#5f6368] mb-1">
              Connected Domain URL
            </label>
            <input
              type="text"
              value={connectedOrigin}
              onChange={(e) => setConnectedOrigin(e.target.value)}
              placeholder={getActiveSiteOrigin()}
              className="w-full px-3 py-1.5 rounded-lg border border-[#dadce0] bg-white text-xs font-mono text-[#202124] focus:outline-none focus:border-[#1a73e8]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#5f6368] mb-1">
              Photo Filename inside <code className="font-mono">public/images/</code>
            </label>
            <input
              type="text"
              value={linkFileName}
              onChange={(e) => setLinkFileName(e.target.value)}
              placeholder="profile.webp"
              className="w-full px-3 py-1.5 rounded-lg border border-[#dadce0] bg-white text-xs font-mono text-[#202124] focus:outline-none focus:border-[#1a73e8]"
            />
          </div>
        </div>

        <div className="space-y-2 bg-white border border-[#dadce0] rounded-lg px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-[#137333] shrink-0">Folder Path:</span>
            <code className="text-xs font-mono text-[#137333] truncate flex-1 min-w-0 select-all">
              {generatedLocalPath}
            </code>
            <Button
              type="button"
              size="sm"
              onClick={() => copyText(generatedLocalPath, "Folder Path", "quick-path")}
              className={`h-7 text-xs ${
                copiedKey === "quick-path" ? "bg-[#1e8e3e] text-white" : "bg-[#137333] hover:bg-[#0d652d] text-white"
              }`}
            >
              {copiedKey === "quick-path" ? <Check size={12} className="mr-1" /> : <Copy size={12} className="mr-1" />}
              Copy Path
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                copyText(buildHtmlImgTag(generatedLocalPath, cleanQuickFile, false), "Path <img> Tag", "quick-html-path")
              }
              className="h-7 text-xs border-[#ceead6] text-[#137333] hover:bg-[#e6f4ea]"
            >
              {copiedKey === "quick-html-path" ? <Check size={12} className="mr-1" /> : <Copy size={12} className="mr-1" />}
              &lt;img&gt; Path
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#f1f3f4]">
            <Link2 size={14} className="text-[#1a73e8] shrink-0" />
            <code className="text-xs font-mono text-[#1a73e8] truncate flex-1 min-w-0 select-all">
              {generatedQuickUrl}
            </code>
            <Button
              type="button"
              size="sm"
              onClick={() => copyText(generatedQuickUrl, "Connected Domain Link", "quick-link")}
              className={`h-7 text-xs ${
                copiedKey === "quick-link" ? "bg-[#1e8e3e] text-white" : "bg-[#1a73e8] hover:bg-[#1557b0] text-white"
              }`}
            >
              {copiedKey === "quick-link" ? <Check size={12} className="mr-1" /> : <Copy size={12} className="mr-1" />}
              Domain Link
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                copyText(
                  buildHtmlImgTag(generatedLocalPath, cleanQuickFile, true, connectedOrigin),
                  "Domain <img> Tag",
                  "quick-html"
                )
              }
              className="h-7 text-xs border-[#dadce0] text-[#3c4043]"
            >
              {copiedKey === "quick-html" ? <Check size={12} className="mr-1 text-[#1e8e3e]" /> : <Copy size={12} className="mr-1" />}
              &lt;img&gt; Domain
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#e2ecfc]">
          <span className="text-[11px] font-medium text-[#137333]">
            {allPublicFolderImages.length} photos synced inside <code className="font-mono">public/images/</code>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleSyncPublicFolderLinks}
              disabled={syncingFolderLinks}
              className="h-7 text-xs border-[#ceead6] bg-white text-[#137333] hover:bg-[#e6f4ea]"
            >
              <FolderSync size={12} className={`mr-1 ${syncingFolderLinks ? "animate-spin" : ""}`} />
              {syncingFolderLinks ? "Creating Links..." : "Sync Folder Links"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyAllFolderPaths}
              className="h-7 text-xs border-[#ceead6] bg-white text-[#137333] hover:bg-[#e6f4ea]"
            >
              {copiedKey === "all-paths" ? <Check size={12} className="mr-1" /> : <Copy size={12} className="mr-1" />}
              All Paths
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyAllDomainLinks}
              className="h-7 text-xs border-[#d2e3fc] bg-white text-[#1a73e8] hover:bg-[#e8f0fe]"
            >
              {copiedKey === "all-links" ? <Check size={12} className="mr-1 text-[#1e8e3e]" /> : <Copy size={12} className="mr-1" />}
              All Links ({filteredDomainImages.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyAllHtmlImgTags}
              className="h-7 text-xs border-[#dadce0] bg-white text-[#3c4043] hover:bg-[#f1f3f4]"
            >
              {copiedKey === "all-img-tags" ? <Check size={12} className="mr-1 text-[#1e8e3e]" /> : <Copy size={12} className="mr-1" />}
              All &lt;img&gt; Tags
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleDownloadLinksTxt}
              className="h-7 text-xs border-[#dadce0] bg-white text-[#3c4043] hover:bg-[#f1f3f4]"
            >
              <Download size={12} className="mr-1" /> .txt
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowAllLinksList((v) => !v)}
              className={`h-7 text-xs border-[#dadce0] ${
                showAllLinksList ? "bg-[#1a73e8] text-white border-[#1a73e8]" : "bg-white text-[#3c4043] hover:bg-[#f1f3f4]"
              }`}
            >
              <List size={12} className="mr-1" />
              {showAllLinksList ? "Hide List" : "All Links List"}
            </Button>
          </div>
        </div>

        {showAllLinksList && (
          <div className="bg-white border border-[#dadce0] rounded-lg max-h-64 overflow-y-auto divide-y divide-[#f1f3f4]">
            {filteredDomainImages.map((img) => (
              <div key={`link-row-${img.id}`} className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-[#f8f9fa]">
                <button
                  type="button"
                  onClick={() => setLinkFileName(img.fileName)}
                  className="text-left min-w-0 flex-1"
                  title="Click to load into Link Creator"
                >
                  <div className="text-[11px] font-mono text-[#137333] truncate">{img.localPath}</div>
                  <div className="text-[11px] font-mono text-[#1a73e8] truncate">{img.domainUrl}</div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => copyText(img.localPath, "/images/ Path", `row-p-${img.id}`)}
                    className="h-6 px-2 text-[11px] text-[#137333]"
                  >
                    {copiedKey === `row-p-${img.id}` ? <Check size={11} /> : "Path"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => copyText(buildHtmlImgTag(img.localPath, img.title, false), "<img> Tag", `row-h-${img.id}`)}
                    className="h-6 px-2 text-[11px] text-[#3c4043]"
                  >
                    {copiedKey === `row-h-${img.id}` ? <Check size={11} /> : "<img>"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => copyText(img.domainUrl, "Domain Link", `row-${img.id}`)}
                    className="h-6 px-2 text-[11px] text-[#1a73e8]"
                  >
                    {copiedKey === `row-${img.id}` ? <Check size={11} className="text-[#1e8e3e]" /> : <Copy size={11} />}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto p-1 bg-white border border-[#dadce0] rounded-xl gap-1 w-full sm:w-fit">
          <TabsTrigger
            value="public-images"
            className="text-xs py-1.5 px-3 font-medium data-[state=active]:bg-[#feefe3] data-[state=active]:text-[#d93025]"
          >
            <ImageIcon size={13} className="mr-1.5" /> /images ({allPublicFolderImages.length})
          </TabsTrigger>
          <TabsTrigger
            value="library"
            className="text-xs py-1.5 px-3 font-medium data-[state=active]:bg-[#feefe3] data-[state=active]:text-[#d93025]"
          >
            <Upload size={13} className="mr-1.5" /> Uploaded ({items.length})
          </TabsTrigger>
          <TabsTrigger
            value="blogger"
            className="text-xs py-1.5 px-3 font-medium data-[state=active]:bg-[#feefe3] data-[state=active]:text-[#d93025]"
          >
            <Rss size={13} className="mr-1.5" /> Blogger ({bloggerImages.length})
          </TabsTrigger>
          <TabsTrigger
            value="cloudinary"
            className="text-xs py-1.5 px-3 font-medium data-[state=active]:bg-[#feefe3] data-[state=active]:text-[#d93025]"
          >
            <Cloud size={13} className="mr-1.5" /> Cloudinary CDN
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Domain Photos (/images) */}
        <TabsContent value="public-images" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-[#dadce0]">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#5f6368]" />
              <input
                type="text"
                placeholder="Search photos (filename or title)..."
                value={imageSearch}
                onChange={(e) => setImageSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-[#dadce0] bg-[#f8f9fa] text-xs sm:text-sm text-[#202124] focus:outline-none focus:border-[#1a73e8]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all", label: "All Photos" },
                { id: "Identity & Profile", label: "Profile & Logos" },
                { id: "Books & Publications", label: "Books" },
                { id: "Music & Songs", label: "Music" },
                { id: "Tech & Articles", label: "Articles" },
              ].map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCategory(c.id)}
                  className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${
                    selectedCategory === c.id
                      ? "bg-[#1a73e8] text-white border-[#1a73e8] font-medium"
                      : "bg-white border-[#dadce0] text-[#5f6368] hover:bg-[#f1f3f4]"
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {filteredDomainImages.map((img) => (
              <div
                key={img.id}
                className="bg-white border border-[#dadce0] hover:border-[#1a73e8] rounded-xl overflow-hidden shadow-xs flex flex-col justify-between transition-all group"
              >
                <div
                  onClick={() =>
                    setModalImage({
                      url: img.localPath,
                      title: img.title,
                      domainUrl: img.domainUrl,
                      cloudinaryUrl: img.cloudinaryUrl,
                    })
                  }
                  className="relative aspect-square bg-[#f8f9fa] p-2 flex items-center justify-center cursor-pointer overflow-hidden"
                  title="Click to view full resolution"
                >
                  <img
                    src={img.localPath}
                    alt={img.title}
                    loading="lazy"
                    className="max-w-full max-h-full object-contain transition-transform group-hover:scale-105"
                  />
                  <div className="absolute top-2 right-2 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity bg-white/90 border border-[#dadce0] p-1.5 rounded-lg text-[#202124] shadow-xs">
                    <Maximize2 size={13} />
                  </div>
                  <span className="absolute bottom-2 left-2 text-[10px] bg-white/90 border border-[#dadce0] px-1.5 py-0.5 rounded text-[#1a73e8] font-mono">
                    {img.fileName.split(".").pop()?.toUpperCase()}
                  </span>
                </div>

                <div className="p-3 space-y-2 border-t border-[#f1f3f4]">
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-[#202124] line-clamp-1" title={img.title}>
                      {img.title}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLinkFileName(img.fileName);
                        copyText(img.localPath, "Folder Path", `p-${img.id}`);
                      }}
                      className="block w-full text-left text-[11px] font-mono text-[#137333] truncate hover:underline"
                      title={`Click to copy path: ${img.localPath}`}
                    >
                      {img.localPath}
                    </button>
                    <button
                      type="button"
                      onClick={() => setLinkFileName(img.fileName)}
                      className="block w-full text-left text-[10px] font-mono text-[#1a73e8] truncate hover:underline"
                      title={img.domainUrl}
                    >
                      {img.domainUrl}
                    </button>
                  </div>

                  <div className="flex gap-1 pt-1">
                    <Button
                      size="sm"
                      onClick={() => copyText(img.domainUrl, "Domain Link", `d-${img.id}`)}
                      className={`flex-1 text-[11px] h-7 px-2 ${
                        copiedKey === `d-${img.id}` ? "bg-[#1e8e3e] text-white" : "bg-[#1a73e8] hover:bg-[#1557b0] text-white"
                      }`}
                    >
                      {copiedKey === `d-${img.id}` ? <Check size={11} className="mr-1" /> : <Copy size={11} className="mr-1" />}
                      Domain
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyText(img.localPath, "Folder Path", `path-${img.id}`)}
                      className={`text-[11px] h-7 px-2 border-[#ceead6] text-[#137333] hover:bg-[#e6f4ea] ${
                        copiedKey === `path-${img.id}` ? "bg-[#1e8e3e] text-white" : ""
                      }`}
                    >
                      Path
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyText(buildHtmlImgTag(img.localPath, img.title, false), "<img> Tag", `img-${img.id}`)}
                      className="text-[11px] h-7 px-2 border-[#dadce0] text-[#3c4043] hover:bg-[#f1f3f4]"
                    >
                      {copiedKey === `img-${img.id}` ? <Check size={11} className="text-[#1e8e3e]" /> : "<img>"}
                    </Button>
                  </div>
                </div>
              </div>
            ))}

            {filteredDomainImages.length === 0 && (
              <div className="col-span-full p-8 text-center text-[#5f6368] bg-white border border-[#dadce0] rounded-xl">
                No photos found matching your search.
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab 2: User Uploads (Library) — displays ONLY the uploaded photo */}
        <TabsContent value="library" className="space-y-4">
          <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {items.map((m) => {
              const rawCandidate = (m.path || m.url || m.name || "photo.jpg")
                .split("?")[0]
                .replace(/^https?:\/\/[^/]+/i, "")
                .replace(/^\/+images\//i, "")
                .split("/")
                .pop() || "photo.jpg";
              const cleanFileName = rawCandidate.includes(".") ? rawCandidate : `${rawCandidate}.jpg`;
              const folderPath = `/images/${cleanFileName}`;
              const fullDomainUrl = toDomainImageLink(cleanFileName, connectedOrigin);
              const localSrc = folderPath;
              const isImage = !m.mime_type || m.mime_type.startsWith("image/");
              const isVideo = m.mime_type?.startsWith("video/");

              return (
                <div
                  key={m.id}
                  className="bg-white border border-[#dadce0] rounded-xl overflow-hidden group flex flex-col justify-between shadow-xs"
                >
                  <div
                    onClick={() =>
                      setModalImage({
                        url: localSrc,
                        title: m.name,
                        domainUrl: fullDomainUrl,
                        cloudinaryUrl: m.cloudinary_url || m.url,
                        size: m.size_bytes ? `${Math.round(m.size_bytes / 1024)} KB` : undefined,
                      })
                    }
                    className="relative aspect-square bg-[#f8f9fa] p-2 flex items-center justify-center cursor-pointer overflow-hidden"
                    title="Click to view full resolution"
                  >
                    {isImage ? (
                      <img
                        src={localSrc}
                        alt={m.name}
                        className="max-w-full max-h-full object-contain"
                        onError={(e) =>
                          handleUploadedImageError(
                            e.currentTarget,
                            m.cloudinary_url || m.previewDataUrl || m.url
                          )
                        }
                      />
                    ) : isVideo ? (
                      <video src={localSrc} className="max-w-full max-h-full object-contain" />
                    ) : (
                      <div className="text-[#5f6368] text-xs p-2 text-center">{m.mime_type}</div>
                    )}
                    <div className="absolute top-2 right-2 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity bg-white/90 border border-[#dadce0] p-1.5 rounded-lg text-[#202124] shadow-xs">
                      <Maximize2 size={13} />
                    </div>
                  </div>

                  <div className="p-3 space-y-2 border-t border-[#f1f3f4]">
                    <div className="text-xs truncate font-semibold text-[#202124]" title={m.name}>
                      {m.name}
                    </div>
                    <div className="text-[11px] font-mono text-[#137333] truncate" title={folderPath}>
                      {folderPath}
                    </div>
                    <div className="text-[11px] font-mono text-[#1a73e8] truncate" title={fullDomainUrl}>
                      {fullDomainUrl}
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 text-xs border-[#dadce0] text-[#3c4043] hover:bg-[#f1f3f4] shrink-0"
                        title="Open domain photo"
                      >
                        <a href={fullDomainUrl} target="_blank" rel="noopener noreferrer">
                          <ExternalLink size={11} className="mr-1" /> Open
                        </a>
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => copyText(fullDomainUrl, "Domain Link", `lib-${m.id}`)}
                        className={`flex-1 text-xs h-7 px-2 ${
                          copiedKey === `lib-${m.id}` ? "bg-[#1e8e3e] text-white" : "bg-[#1a73e8] hover:bg-[#1557b0] text-white"
                        }`}
                      >
                        {copiedKey === `lib-${m.id}` ? <Check size={11} className="mr-1" /> : <Copy size={11} className="mr-1" />}
                        Domain
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyText(folderPath, "Folder Path", `lib-p-${m.id}`)}
                        className="h-7 px-2 text-xs border-[#ceead6] text-[#137333] hover:bg-[#e6f4ea]"
                      >
                        {copiedKey === `lib-p-${m.id}` ? <Check size={11} /> : "Path"}
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => remove(m)}
                        className="h-7 w-7 text-[#d93025] hover:bg-[#fce8e6]"
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}

            {items.length === 0 && (
              <div className="col-span-full p-8 text-center text-[#5f6368] bg-white border border-[#dadce0] rounded-xl">
                No uploaded photos yet. Drop a photo above to upload and view it here.
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab 3: Blogger Photos */}
        <TabsContent value="blogger">
          <p className="text-xs text-[#5f6368] mb-3">Photos synced from Blogger posts. Click any photo to view or copy its URL.</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {bloggerImages.map((b, i) => {
              const syncedFile =
                sourceUrlToFileName.get(b.url) || sourceUrlToFileName.get(normalizeRemoteUrl(b.url));
              const syncedDomainUrl = syncedFile ? toDomainImageLink(syncedFile, connectedOrigin) : undefined;
              return (
                <div key={i} className="group bg-white border border-[#dadce0] rounded-xl overflow-hidden flex flex-col justify-between shadow-xs">
                  <div
                    onClick={() =>
                      setModalImage({
                        url: syncedFile ? `/images/${syncedFile}` : b.url,
                        title: b.title,
                        domainUrl: syncedDomainUrl || b.url,
                        cloudinaryUrl: `https://res.cloudinary.com/borle8go/image/fetch/f_auto,q_auto/${b.url}`,
                      })
                    }
                    className="aspect-square bg-[#f8f9fa] p-2 flex items-center justify-center cursor-pointer"
                  >
                    <img
                      src={syncedFile ? `/images/${syncedFile}` : b.url}
                      alt={b.title}
                      loading="lazy"
                      className="max-w-full max-h-full object-contain"
                      onError={(e) => handleUploadedImageError(e.currentTarget, b.url)}
                    />
                  </div>
                  <div className="p-2.5 space-y-1.5 border-t border-[#f1f3f4]">
                    <div className="text-xs truncate font-medium text-[#202124]">{b.title}</div>
                    {syncedDomainUrl && (
                      <div className="text-[10px] font-mono text-[#1a73e8] truncate" title={syncedDomainUrl}>
                        {syncedDomainUrl}
                      </div>
                    )}
                    <div className="flex gap-1.5">
                      {syncedDomainUrl && (
                        <Button
                          size="sm"
                          onClick={() => copyText(syncedDomainUrl, "Domain Link", `blg-dom-${i}`)}
                          className={`flex-1 h-7 text-xs px-2 ${
                            copiedKey === `blg-dom-${i}` ? "bg-[#1e8e3e] text-white" : "bg-[#1a73e8] hover:bg-[#1557b0] text-white"
                          }`}
                        >
                          {copiedKey === `blg-dom-${i}` ? <Check size={11} className="mr-1" /> : <Copy size={11} className="mr-1" />}
                          Domain
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyText(b.url, "Blogger Photo URL", `blg-${i}`)}
                        className="flex-1 h-7 text-xs px-2 border-[#dadce0] text-[#3c4043]"
                      >
                        {copiedKey === `blg-${i}` ? <Check size={11} className="mr-1 text-[#1e8e3e]" /> : <Copy size={11} className="mr-1" />}
                        {syncedDomainUrl ? "Source" : "Copy URL"}
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
            {bloggerImages.length === 0 && (
              <div className="col-span-full p-8 text-center text-[#5f6368] bg-white border border-[#dadce0] rounded-xl">
                No Blogger photos found.
              </div>
            )}
          </div>
        </TabsContent>

        {/* Tab 4: Cloudinary CDN */}
        <TabsContent value="cloudinary" className="space-y-4">
          <div className="rounded-xl border border-[#d2e3fc] bg-[#e8f0fe]/60 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-[#1a73e8] flex items-center gap-2">
                  <Cloud size={18} /> Cloudinary Media Architecture
                </h3>
                <p className="text-xs text-[#5f6368] mt-0.5">
                  High-speed media transformations with auto-format (f_auto) and auto-quality (q_auto).
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-mono bg-white border border-[#d2e3fc] px-3 py-1.5 rounded-lg text-[#1a73e8]">
                <span className="w-2 h-2 rounded-full bg-[#1e8e3e] animate-pulse" />
                <span>Cloud: <b>borle8go</b></span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-white p-3 rounded-lg border border-[#dadce0] space-y-1">
                <span className="text-[#5f6368]">API Key:</span>
                <p className="font-mono text-[#202124] font-semibold">936238538312159</p>
              </div>
              <div className="bg-white p-3 rounded-lg border border-[#dadce0] space-y-1">
                <span className="text-[#5f6368]">Connected Domain:</span>
                <p className="font-mono text-[#202124] font-semibold truncate">{connectedOrigin}</p>
              </div>
              <div className="bg-white p-3 rounded-lg border border-[#dadce0] space-y-1">
                <span className="text-[#5f6368]">Optimization Engine:</span>
                <p className="font-mono text-[#137333] font-semibold">f_auto,q_auto,w_500,c_auto</p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-semibold text-[#202124]">Core Canonical Assets &amp; Cloudinary Delivery Links</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="bg-white border border-[#dadce0] rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1">
                  <div className="font-medium text-xs text-[#202124]">Featured Cloudinary Sample</div>
                  <div className="font-mono text-[11px] text-[#5f6368] break-all">cld-sample-5</div>
                </div>
                <div className="aspect-square rounded-lg overflow-hidden bg-[#f8f9fa] border border-[#e8eaed] flex items-center justify-center p-2">
                  <img
                    src="https://res.cloudinary.com/borle8go/image/upload/f_auto,q_auto,w_400/cld-sample-5"
                    alt="Sample 5"
                    className="max-w-full max-h-full object-contain"
                    onError={(e) => handleUploadedImageError(e.currentTarget, "cld-sample-5")}
                  />
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full text-xs border-[#dadce0] text-[#3c4043]"
                  onClick={() => copyText("https://res.cloudinary.com/borle8go/image/upload/f_auto,q_auto/cld-sample-5", "Cloudinary URL")}
                >
                  <Copy size={12} className="mr-1" /> Copy CDN URL
                </Button>
              </div>

              <div className="bg-white border border-[#dadce0] rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1">
                  <div className="font-medium text-xs text-[#202124]">Official Profile Portrait</div>
                  <div className="font-mono text-[11px] text-[#1a73e8] break-all">{`${connectedOrigin}/images/profile.webp`}</div>
                </div>
                <div className="aspect-square rounded-lg overflow-hidden bg-[#f8f9fa] border border-[#e8eaed] flex items-center justify-center p-2">
                  <img src="/profile.webp" alt="Profile" className="max-w-full max-h-full object-contain" />
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs border-[#dadce0] text-[#3c4043]"
                    onClick={() => copyText(`${connectedOrigin}/images/profile.webp`, "Domain Link")}
                  >
                    <Copy size={12} className="mr-1" /> Domain
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs text-[#1a73e8] border-[#d2e3fc]"
                    onClick={() =>
                      copyText(
                        `https://res.cloudinary.com/borle8go/image/fetch/f_auto,q_auto/${connectedOrigin}/images/profile.webp`,
                        "Cloudinary Link"
                      )
                    }
                  >
                    <Cloud size={12} className="mr-1" /> CDN
                  </Button>
                </div>
              </div>

              <div className="bg-white border border-[#dadce0] rounded-xl p-4 flex flex-col justify-between space-y-3">
                <div className="space-y-1">
                  <div className="font-medium text-xs text-[#202124]">Official Site Logo &amp; Favicon</div>
                  <div className="font-mono text-[11px] text-[#1a73e8] break-all">{`${connectedOrigin}/images/site-logo.png`}</div>
                </div>
                <div className="aspect-square rounded-lg overflow-hidden bg-[#f8f9fa] border border-[#e8eaed] flex items-center justify-center p-2">
                  <img src="/site-logo.png" alt="Site Logo" className="w-32 h-32 object-contain" />
                </div>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs border-[#dadce0] text-[#3c4043]"
                    onClick={() => copyText(`${connectedOrigin}/images/site-logo.png`, "Domain Link")}
                  >
                    <Copy size={12} className="mr-1" /> Domain
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1 text-xs text-[#1a73e8] border-[#d2e3fc]"
                    onClick={() =>
                      copyText(
                        `https://res.cloudinary.com/borle8go/image/fetch/f_auto,q_auto/${connectedOrigin}/images/site-logo.png`,
                        "Cloudinary Link"
                      )
                    }
                  >
                    <Cloud size={12} className="mr-1" /> CDN
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Full-resolution uncropped photo modal (Lightbox) */}
      {modalImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
          onClick={() => setModalImage(null)}
        >
          <div
            className="bg-white border border-[#dadce0] rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[#dadce0] bg-white">
              <div className="min-w-0 pr-4">
                <h3 className="text-sm sm:text-base font-semibold text-[#202124] truncate">{modalImage.title}</h3>
                {modalImage.size && <span className="text-xs text-[#5f6368] font-mono">Size: {modalImage.size}</span>}
              </div>
              <button
                onClick={() => setModalImage(null)}
                className="w-8 h-8 rounded-full bg-[#f1f3f4] hover:bg-[#e8eaed] text-[#3c4043] flex items-center justify-center shrink-0 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#f8f9fa] flex items-center justify-center p-4 min-h-[240px]">
              <img
                src={modalImage.url}
                alt={modalImage.title}
                className="max-h-[60vh] max-w-full object-contain rounded"
              />
            </div>

            <div className="p-3 sm:p-4 bg-white border-t border-[#dadce0] space-y-2">
              {modalImage.domainUrl && (
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <span className="text-xs text-[#1a73e8] font-semibold shrink-0 sm:w-24">Domain Link:</span>
                  <code className="text-xs font-mono text-[#202124] truncate bg-[#f8f9fa] border border-[#e8eaed] px-2 py-1 rounded flex-1 min-w-0">
                    {modalImage.domainUrl}
                  </code>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      onClick={() => copyText(modalImage.domainUrl!, "Domain Link")}
                      className="bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs h-7"
                    >
                      <Copy size={12} className="mr-1" /> Copy
                    </Button>
                    <a
                      href={modalImage.domainUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 text-[#5f6368] hover:text-[#1a73e8]"
                    >
                      <ExternalLink size={15} />
                    </a>
                  </div>
                </div>
              )}

              {modalImage.cloudinaryUrl && (
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <span className="text-xs text-[#137333] font-semibold shrink-0 sm:w-24">Cloudinary:</span>
                  <code className="text-xs font-mono text-[#202124] truncate bg-[#f8f9fa] border border-[#e8eaed] px-2 py-1 rounded flex-1 min-w-0">
                    {modalImage.cloudinaryUrl}
                  </code>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="sm"
                      onClick={() => copyText(modalImage.cloudinaryUrl!, "Cloudinary Link")}
                      className="bg-[#1e8e3e] hover:bg-[#137333] text-white text-xs h-7"
                    >
                      <Copy size={12} className="mr-1" /> Copy
                    </Button>
                    <a
                      href={modalImage.cloudinaryUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="p-1.5 text-[#5f6368] hover:text-[#137333]"
                    >
                      <ExternalLink size={15} />
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MediaAdmin;
