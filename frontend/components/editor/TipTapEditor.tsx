"use client";

import React, { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Highlight from "@tiptap/extension-highlight";
import ImageExtension from "@tiptap/extension-image";
import {
  Bold,
  Italic,
  Strikethrough,
  Code,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Undo,
  Redo,
  Link as LinkIcon,
  Highlighter,
  Minus,
  RemoveFormatting,
  Image as ImageIcon,
  Upload,
  Loader2,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { resolveMediaUrl, toFolderImagePath } from "@/lib/mediaUrl";
import { getActiveSiteOrigin } from "@/lib/cloudinary";

interface TipTapEditorProps {
  content: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

interface FolderImageItem {
  fileName: string;
  title: string;
  localPath: string;
}

export const TipTapEditor: React.FC<TipTapEditorProps> = ({
  content,
  onChange,
}) => {
  const [imgDialogOpen, setImgDialogOpen] = useState(false);
  const [folderImages, setFolderImages] = useState<FolderImageItem[]>([]);
  const [imgSearch, setImgSearch] = useState("");
  const [customImgPath, setCustomImgPath] = useState("");
  const [useFullDomain, setUseFullDomain] = useState(false);
  const [uploadingImg, setUploadingImg] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [1, 2, 3],
        },
      }),
      ImageExtension.configure({
        inline: false,
        allowBase64: false,
        HTMLAttributes: {
          loading: "lazy",
          class: "max-w-full h-auto rounded-xl my-4 mx-auto",
        },
      }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class:
            "text-amber-400 font-medium underline underline-offset-4 decoration-amber-400/70 hover:text-amber-300 hover:decoration-amber-300 transition-colors bg-amber-400/10 px-1 py-0.5 rounded",
        },
      }),
      Highlight.configure({
        multicolor: true,
      }),
    ],
    content,
    editorProps: {
      attributes: {
        class:
          "min-h-[300px] max-h-[600px] overflow-y-auto px-4 py-3 focus:outline-none prose prose-slate max-w-none text-[#202124] text-sm sm:text-base leading-relaxed",
      },
    },
    onUpdate: ({ editor }) => {
      onChange(editor.getHTML());
    },
  });

  // Sync content if changed externally
  useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content || "");
    }
  }, [content, editor]);

  // Load public/images/ list when image dialog opens
  useEffect(() => {
    if (!imgDialogOpen) return;
    let active = true;
    (async () => {
      let files: any[] = [];
      try {
        const res = await fetch("/api/images-list");
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json?.files)) files = json.files;
        }
      } catch {
        // fallback to manifest
      }
      if (files.length === 0) {
        try {
          const mRes = await fetch("/images-manifest.json");
          if (mRes.ok) {
            const json = await mRes.json();
            if (Array.isArray(json?.files)) files = json.files;
          }
        } catch {
          // non-blocking
        }
      }
      if (active) {
        setFolderImages(
          files
            .filter((f) => f?.fileName)
            .map((f) => ({
              fileName: f.fileName,
              title: f.title || f.fileName,
              localPath: `/images/${f.fileName}`,
            }))
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [imgDialogOpen]);

  if (!editor) {
    return (
      <div className="border border-border/60 rounded-lg p-4 min-h-[280px] bg-card/40 flex items-center justify-center text-muted-foreground">
        Loading rich text editor...
      </div>
    );
  }

  const setLink = () => {
    const previousUrl = editor.getAttributes("link").href;
    const url = window.prompt("Enter link URL (e.g. https://example.com):", previousUrl);

    if (url === null) return;

    if (url === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }

    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  const toggleAmberHighlight = () => {
    editor.chain().focus().toggleHighlight({ color: "#f59e0b33" }).run();
  };

  const insertImageByPath = (rawPathOrUrl: string, altText?: string) => {
    const folderPath = toFolderImagePath(resolveMediaUrl(rawPathOrUrl));
    if (!folderPath || folderPath.startsWith("blob:")) {
      toast.error("Please select or enter a valid /images/ path or image URL.");
      return;
    }
    const finalSrc =
      useFullDomain && folderPath.startsWith("/images/")
        ? `${getActiveSiteOrigin()}${folderPath}`
        : folderPath;
    editor
      .chain()
      .focus()
      .setImage({
        src: finalSrc,
        alt: altText || folderPath.split("/").pop() || "Image",
      })
      .run();
    setImgDialogOpen(false);
    setCustomImgPath("");
    toast.success(`Inserted <img> with ${finalSrc}`);
  };

  const handleUploadIntoFolder = async (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    setUploadingImg(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const base =
        file.name
          .replace(/\.[^/.]+$/, "")
          .replace(/[^a-zA-Z0-9_-]/g, "-")
          .toLowerCase() || "photo";
      const fileName = `${base}-${Date.now().toString(36).slice(-4)}.${ext}`;
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
      });
      if (!dataUrl) throw new Error("Failed to read file");

      const res = await fetch("/api/save-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName, dataUrl }),
      });
      if (!res.ok) throw new Error("Failed to save photo");
      const savedJson = await res.json().catch(() => ({}));
      const localPath = savedJson?.localPath || `/images/${fileName}`;
      setFolderImages((prev) => [{ fileName, title: file.name, localPath }, ...prev]);
      insertImageByPath(localPath, file.name);
    } catch (err: any) {
      toast.error(err?.message || "Failed to upload photo");
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const filteredFolderImages = folderImages.filter(
    (img) =>
      !imgSearch ||
      img.fileName.toLowerCase().includes(imgSearch.toLowerCase()) ||
      img.title.toLowerCase().includes(imgSearch.toLowerCase())
  );

  return (
    <div className="border border-[#dadce0] rounded-xl overflow-hidden bg-white shadow-xs transition-all focus-within:border-[#1a73e8]">
      {/* Editor Toolbar */}
      <div className="flex flex-wrap items-center gap-1 p-2 bg-[#f8f9fa] border-b border-[#dadce0] select-none text-[#3c4043]">
        {/* Headings */}
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("heading", { level: 1 }) ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          className="h-8 w-8 p-0"
          title="Heading 1"
        >
          <Heading1 size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("heading", { level: 2 }) ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          className="h-8 w-8 p-0"
          title="Heading 2"
        >
          <Heading2 size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("heading", { level: 3 }) ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          className="h-8 w-8 p-0"
          title="Heading 3"
        >
          <Heading3 size={16} />
        </Button>

        <div className="w-[1px] h-5 bg-border/60 mx-1" />

        {/* Formatting */}
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("bold") ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleBold().run()}
          className="h-8 w-8 p-0"
          title="Bold (Ctrl+B)"
        >
          <Bold size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("italic") ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className="h-8 w-8 p-0"
          title="Italic (Ctrl+I)"
        >
          <Italic size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("strike") ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className="h-8 w-8 p-0"
          title="Strikethrough"
        >
          <Strikethrough size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("code") ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleCode().run()}
          className="h-8 w-8 p-0"
          title="Inline Code"
        >
          <Code size={16} />
        </Button>

        <div className="w-[1px] h-5 bg-border/60 mx-1" />

        {/* Highlight, Link & Insert /images/ Photo */}
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("highlight") ? "secondary" : "ghost"}
          onClick={toggleAmberHighlight}
          className="h-8 px-2 text-xs gap-1 text-amber-700 bg-amber-100 hover:bg-amber-200 border border-amber-300"
          title="Highlight Text (Gold)"
        >
          <Highlighter size={14} /> Highlight
        </Button>

        <Button
          type="button"
          size="sm"
          variant={editor.isActive("link") ? "secondary" : "ghost"}
          onClick={setLink}
          className={`h-8 px-2 text-xs gap-1 ${
            editor.isActive("link")
              ? "text-[#1a73e8] bg-[#e8f0fe] border border-[#d2e3fc]"
              : "text-[#3c4043] hover:text-[#1a73e8]"
          }`}
          title="Add or Edit Link"
        >
          <LinkIcon size={14} /> Link
        </Button>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setImgDialogOpen(true)}
          className="h-8 px-2 text-xs gap-1 text-[#137333] bg-[#e6f4ea] hover:bg-[#ceead6] border border-[#ceead6]"
          title="Insert photo using direct /images/ folder path"
        >
          <ImageIcon size={14} /> Insert Photo
        </Button>

        <div className="w-[1px] h-5 bg-border/60 mx-1" />

        {/* Lists & Quotes */}
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("bulletList") ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className="h-8 w-8 p-0"
          title="Bullet List"
        >
          <List size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("orderedList") ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className="h-8 w-8 p-0"
          title="Numbered List"
        >
          <ListOrdered size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant={editor.isActive("blockquote") ? "secondary" : "ghost"}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          className="h-8 w-8 p-0"
          title="Quote"
        >
          <Quote size={16} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          className="h-8 w-8 p-0"
          title="Horizontal Rule"
        >
          <Minus size={16} />
        </Button>

        <div className="w-[1px] h-5 bg-border/60 mx-1" />

        {/* Clear & History */}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
          className="h-8 w-8 p-0"
          title="Clear Formatting"
        >
          <RemoveFormatting size={15} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
          className="h-8 w-8 p-0"
          title="Undo (Ctrl+Z)"
        >
          <Undo size={15} />
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
          className="h-8 w-8 p-0"
          title="Redo (Ctrl+Y)"
        >
          <Redo size={15} />
        </Button>
      </div>

      {/* Editor Body */}
      <div className="relative bg-white">
        <EditorContent editor={editor} />
      </div>

      {/* Word and Character Count Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs text-[#5f6368] bg-[#f8f9fa] border-t border-[#e8eaed]">
        <span className="flex items-center gap-2">
          <span>
            Click <strong className="text-[#137333]">Insert Photo</strong> to embed <code className="font-mono">/images/</code> path &lt;img&gt; tags cleanly
          </span>
        </span>
        <span className="text-[11px] font-mono">TipTap Visual Editor</span>
      </div>

      {/* Folder Image Picker Dialog */}
      <Dialog open={imgDialogOpen} onOpenChange={setImgDialogOpen}>
        <DialogContent className="w-[95vw] sm:max-w-3xl max-h-[85vh] overflow-hidden flex flex-col p-4 sm:p-6 bg-white text-[#202124]">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-[#202124]">
              Insert Photo via Direct Folder Path (<code className="font-mono text-[#137333]">public/images/</code>)
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#5f6368] absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                placeholder="Search public/images/ filename or title..."
                value={imgSearch}
                onChange={(e) => setImgSearch(e.target.value)}
                className="pl-9 text-xs bg-[#f8f9fa]"
              />
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => handleUploadIntoFolder(e.target.files?.[0])}
            />
            <Button
              type="button"
              size="sm"
              disabled={uploadingImg}
              onClick={() => fileInputRef.current?.click()}
              className="bg-[#137333] hover:bg-[#0d652d] text-white text-xs h-9"
            >
              {uploadingImg ? <Loader2 size={14} className="mr-1 animate-spin" /> : <Upload size={14} className="mr-1" />}
              Upload to /images/
            </Button>

            <label className="flex items-center gap-1.5 text-xs text-[#3c4043] cursor-pointer select-none px-2 py-1 rounded border border-[#dadce0] bg-[#f8f9fa]">
              <input
                type="checkbox"
                checked={useFullDomain}
                onChange={(e) => setUseFullDomain(e.target.checked)}
              />
              <span>Full Domain URL</span>
            </label>
          </div>

          <div className="flex gap-2">
            <Input
              placeholder="Or type path directly, e.g. /images/profile.webp"
              value={customImgPath}
              onChange={(e) => setCustomImgPath(e.target.value)}
              className="text-xs font-mono"
            />
            <Button
              type="button"
              size="sm"
              disabled={!customImgPath.trim()}
              onClick={() => insertImageByPath(customImgPath.trim())}
              className="bg-[#1a73e8] hover:bg-[#1557b0] text-white text-xs shrink-0"
            >
              Insert &lt;img&gt;
            </Button>
          </div>

          <div className="overflow-y-auto grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5 flex-1 pt-1">
            {filteredFolderImages.slice(0, 120).map((img) => (
              <button
                key={img.fileName}
                type="button"
                onClick={() => insertImageByPath(img.localPath, img.title)}
                className="group relative aspect-square rounded-lg overflow-hidden border border-[#dadce0] hover:border-[#1a73e8] bg-[#f8f9fa] flex items-center justify-center"
                title={img.localPath}
              >
                <img
                  src={img.localPath}
                  alt={img.title}
                  loading="lazy"
                  className="w-full h-full object-contain p-1 group-hover:scale-105 transition-transform"
                />
                <span className="absolute bottom-0 inset-x-0 bg-black/70 text-[9px] font-mono text-white px-1 py-0.5 truncate">
                  {img.localPath}
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default TipTapEditor;
