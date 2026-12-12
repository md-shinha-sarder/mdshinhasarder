import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Upload, X, Image as ImageIcon, Library, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { toSiteMediaUrl, resolveMediaUrl, toFolderImagePath } from "@/lib/mediaUrl";
import { uploadPhotoToConnectedDomain } from "@/lib/cloudinary";

interface MediaRow { id: string; name: string; url: string; path: string; mime_type: string | null; }

async function uploadFile(file: File): Promise<{ localPath: string; metadataError?: string }> {
  const uploaded = await uploadPhotoToConnectedDomain(file);

  const {
    fileName: safe,
    publicId: uniqueSlug,
    localPath,
    domainUrl,
    cdnUrl,
    persistedToDisk,
    persistedToCloud,
  } = uploaded;

  const persisted = persistedToDisk || persistedToCloud;

  // 1. Cache uploaded photo in localStorage with connected-domain /images/ path
  try {
    const mediaItem = {
      id: `local-${Date.now()}-${uniqueSlug}`,
      name: file.name,
      url: domainUrl,
      localUrl: localPath,
      path: safe,
      mime_type: file.type,
      size_bytes: file.size,
      cloudinary_url: cdnUrl,
      previewDataUrl: undefined,
      savedToDisk: persisted,
    };
    const raw = localStorage.getItem("shinha_media_items");
    const list = raw ? JSON.parse(raw) : [];
    localStorage.setItem("shinha_media_items", JSON.stringify([mediaItem, ...list.slice(0, 50)]));
    localStorage.setItem("shinha_last_uploaded_photo", JSON.stringify(mediaItem));
  } catch (_e) {
    void _e;
  }

  return { localPath, metadataError: uploaded.metadataError };
}

/** Single-image picker with drag/drop, file upload, URL input, and library browser. */
export function MediaPicker({ value, onChange, label = "Image", accept = "image/*" }:
  { value: string; onChange: (url: string) => void; label?: string; accept?: string }) {
  const [busy, setBusy] = useState(false);
  const [libOpen, setLibOpen] = useState(false);
  const [drag, setDrag] = useState(false);
  const [imgErr, setImgErr] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setImgErr(false);
    try {
      const { localPath, metadataError } = await uploadFile(files[0]);
      onChange(localPath);
      toast.success("Image uploaded successfully");
      if (metadataError) {
        toast.warning(`Image uploaded, but its media-library record could not be saved: ${metadataError}`);
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to upload image");
    } finally {
      setBusy(false);
    }
  }, [onChange]);

  return (
    <div className="space-y-2">
      <div className="text-sm font-medium text-foreground">{label}</div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handleFiles(e.dataTransfer.files); }}
        className={`relative rounded-xl border-2 border-dashed transition-colors ${drag ? "border-[#1a73e8] bg-[#e8f0fe]/40" : "border-border bg-secondary/40"}`}
      >
        {value ? (
          <div className="p-3 flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <div className="w-20 h-20 rounded border border-border bg-white overflow-hidden shrink-0 flex items-center justify-center">
              {!imgErr ? (
                <img
                  src={resolveMediaUrl(value)}
                  alt=""
                  className="w-full h-full object-contain"
                  onError={(e) => {
                    const el = e.currentTarget;
                    if (el.dataset.triedFallback === "1") {
                      setImgErr(true);
                    } else {
                      el.dataset.triedFallback = "1";
                      const resolved = toSiteMediaUrl(value);
                      if (resolved && resolved !== el.src) el.src = resolved;
                      else setImgErr(true);
                    }
                  }}
                />
              ) : (
                <ImageIcon size={20} className="text-muted-foreground" />
              )}
            </div>
            <div className="flex-1 min-w-0 w-full">
              <div className="text-xs text-muted-foreground truncate">{value}</div>
              <div className="flex flex-wrap gap-2 mt-2">
                <Button type="button" size="sm" variant="outline" onClick={() => inputRef.current?.click()} disabled={busy}>
                  <Upload size={14} className="mr-1" /> Replace
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setLibOpen(true)}>
                  <Library size={14} className="mr-1" /> Library
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setImgErr(false); onChange(""); }}>
                  <X size={14} className="mr-1" /> Clear
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-5 text-center">
            <ImageIcon className="mx-auto mb-2 text-muted-foreground" size={26} />
            <div className="text-xs sm:text-sm text-muted-foreground mb-3">Drag &amp; drop, or</div>
            <div className="flex flex-wrap gap-2 justify-center">
              <Button type="button" size="sm" onClick={() => inputRef.current?.click()} disabled={busy}>
                {busy ? <Loader2 size={14} className="mr-1 animate-spin" /> : <Upload size={14} className="mr-1" />} Upload
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setLibOpen(true)}>
                <Library size={14} className="mr-1" /> From Library
              </Button>
            </div>
          </div>
        )}
        <input ref={inputRef} type="file" accept={accept} hidden onChange={(e) => handleFiles(e.target.files)} />
      </div>
      <Input placeholder="Or paste image URL" value={value} onChange={(e) => { setImgErr(false); onChange(e.target.value); }} className="text-xs" />
      <MediaLibraryDialog open={libOpen} onOpenChange={setLibOpen} onSelect={(u) => { setImgErr(false); onChange(u); setLibOpen(false); }} accept={accept} />
    </div>
  );
}

/** Multi-image picker for gallery-style fields. */
export function MediaMultiPicker({ value, onChange, label = "Images", accept = "image/*,video/*" }:
  { value: string[]; onChange: (urls: string[]) => void; label?: string; accept?: string }) {
  const [busy, setBusy] = useState(false);
  const [libOpen, setLibOpen] = useState(false);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const uploadMany = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const urls: string[] = [];
      let metadataWarning = "";
      for (const f of Array.from(files)) {
        const uploaded = await uploadFile(f);
        urls.push(uploaded.localPath);
        if (uploaded.metadataError) metadataWarning = uploaded.metadataError;
      }
      onChange([...value, ...urls]);
      toast.success(`Uploaded ${urls.length}`);
      if (metadataWarning) {
        toast.warning(`Images uploaded, but a media-library record could not be saved: ${metadataWarning}`);
      }
    } catch (e: any) { toast.error(e.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium">{label}</div>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => setLibOpen(true)}>
            <Library size={14} className="mr-1" /> Library
          </Button>
          <Button type="button" size="sm" onClick={() => inputRef.current?.click()} disabled={busy}>
            {busy ? <Loader2 size={14} className="mr-1 animate-spin" /> : <Plus size={14} className="mr-1" />} Add
          </Button>
        </div>
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); uploadMany(e.dataTransfer.files); }}
        className={`rounded-xl border-2 border-dashed p-3 sm:p-4 min-h-24 transition-colors ${drag ? "border-[#1a73e8] bg-[#e8f0fe]/40" : "border-border bg-secondary/40"}`}
      >
        {value.length === 0 ? (
          <div className="text-center text-xs sm:text-sm text-muted-foreground py-5">Drag &amp; drop photos/videos here, or use Add / Library</div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {value.map((u, i) => (
              <div key={i} className="relative group aspect-square rounded overflow-hidden border border-border bg-white">
                {u.match(/\.(mp4|webm|mov)$/i)
                  ? <video src={resolveMediaUrl(u)} className="w-full h-full object-cover" />
                  : <img src={resolveMediaUrl(u)} alt="" className="w-full h-full object-cover" />}
                <button type="button" onClick={() => onChange(value.filter((_, x) => x !== i))}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/70 text-white sm:opacity-0 sm:group-hover:opacity-100 transition">
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      <input ref={inputRef} type="file" accept={accept} multiple hidden onChange={(e) => uploadMany(e.target.files)} />
      <MediaLibraryDialog open={libOpen} onOpenChange={setLibOpen} multi accept={accept}
        onSelectMany={(urls) => { onChange([...value, ...urls]); setLibOpen(false); }} />
    </div>
  );
}

export function MediaLibraryDialog({ open, onOpenChange, onSelect, onSelectMany, multi, accept }: {
  open: boolean; onOpenChange: (v: boolean) => void;
  onSelect?: (url: string) => void; onSelectMany?: (urls: string[]) => void;
  multi?: boolean; accept?: string;
}) {
  const [items, setItems] = useState<MediaRow[]>([]);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setPicked([]);
    let localRows: MediaRow[] = [];
    try {
      const raw = localStorage.getItem("shinha_media_items");
      if (raw) {
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          localRows = list.map((item: any) => ({
            id: item.id || `local-${Math.random()}`,
            name: item.name || "Photo",
            url: item.path
              ? `/images/${String(item.path).split("/").pop()}`
              : item.localUrl || item.url,
            path: item.path || "",
            mime_type: item.mime_type || "image/jpeg",
          }));
        }
      }
    } catch (_e) {
      void _e;
    }

    void (async () => {
      let folderRows: MediaRow[] = [];
      try {
        let files: any[] = [];
        try {
          const apiRes = await fetch("/api/images-list");
          if (apiRes.ok) {
            const json = await apiRes.json();
            if (Array.isArray(json?.files)) files = json.files;
          }
        } catch {
          // ignore
        }
        if (files.length === 0) {
          const mRes = await fetch("/images-manifest.json");
          if (mRes.ok) {
            const json = await mRes.json();
            if (Array.isArray(json?.files)) files = json.files;
          }
        }
        folderRows = files.map((f: any) => ({
          id: `folder-${f.fileName}`,
          name: f.title ? `${f.title} (${f.fileName})` : f.fileName,
          url: `/images/${f.fileName}`,
          path: f.fileName,
          mime_type: "image/jpeg",
        }));
      } catch {
        // non-blocking
      }

      try {
        const sbRows: MediaRow[] = [];
        const pageSize = 500;
        for (let from = 0; ; from += pageSize) {
          const { data, error } = await supabase
            .from("media")
            .select("*")
            .order("created_at", { ascending: false })
            .order("path", { ascending: true })
            .range(from, from + pageSize - 1);
          if (error) throw error;

          const page = (data as MediaRow[]) || [];
          sbRows.push(...page);
          if (page.length < pageSize) break;
        }
        const map = new Map<string, MediaRow>();
        for (const r of [...localRows, ...folderRows, ...sbRows]) {
          const imageUrl = r.path ? `/images/${r.path.split("/").pop()}` : r.url;
          const normUrl = toFolderImagePath(toSiteMediaUrl(imageUrl));
          if (normUrl && !map.has(normUrl)) {
            map.set(normUrl, { ...r, url: normUrl });
          }
        }
        setItems(Array.from(map.values()));
      } catch (error) {
        console.error("Failed to load all media library records:", error);
        toast.warning("Could not load every media record. Showing available local and synced photos.");
        const map = new Map<string, MediaRow>();
        for (const r of [...localRows, ...folderRows]) {
          const imageUrl = r.path ? `/images/${r.path.split("/").pop()}` : r.url;
          const normUrl = toFolderImagePath(toSiteMediaUrl(imageUrl));
          if (normUrl && !map.has(normUrl)) map.set(normUrl, { ...r, url: normUrl });
        }
        setItems(Array.from(map.values()));
      }
    })();
  }, [open]);

  const filtered = items.filter((m) => {
    if (accept?.startsWith("image/") && !m.mime_type?.startsWith("image/")) return false;
    return !q || m.name.toLowerCase().includes(q.toLowerCase()) || m.url.toLowerCase().includes(q.toLowerCase());
  });

  const toggle = (u: string) => setPicked((p) => p.includes(u) ? p.filter((x) => x !== u) : [...p, u]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-3xl max-h-[85vh] overflow-hidden flex flex-col p-4 sm:p-6">
        <DialogHeader><DialogTitle>Select Photo from public/images/ &amp; Library</DialogTitle></DialogHeader>
        <Input placeholder="Search filename or title..." value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="overflow-y-auto grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 flex-1">
          {filtered.length === 0 && <div className="col-span-full text-center text-muted-foreground p-6 text-sm">No media found. Upload a photo first.</div>}
          {filtered.map((m) => {
            const url = toFolderImagePath(toSiteMediaUrl(m.url));
            const isPicked = picked.includes(url);
            return (
              <button key={m.id} type="button"
                onClick={() => multi ? toggle(url) : onSelect?.(url)}
                className={`relative aspect-square rounded overflow-hidden border-2 transition ${isPicked ? "border-[#1a73e8]" : "border-border hover:border-[#1a73e8]/50"}`}
                title={url}>
                {m.mime_type?.startsWith("image/")
                  ? <img src={resolveMediaUrl(m.url)} alt={m.name} loading="lazy" className="w-full h-full object-cover" />
                  : <div className="w-full h-full flex items-center justify-center bg-secondary text-xs p-1 text-center">{m.name}</div>}
                <span className="absolute bottom-0 inset-x-0 bg-black/65 text-[9px] font-mono text-white px-1 py-0.5 truncate">
                  {url}
                </span>
              </button>
            );
          })}
        </div>
        {multi && (
          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <span className="text-sm text-muted-foreground self-center mr-auto">{picked.length} selected</span>
            <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button onClick={() => onSelectMany?.(picked)} disabled={picked.length === 0}>Add {picked.length}</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
