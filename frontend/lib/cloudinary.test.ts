import { beforeEach, describe, expect, it, vi } from "vitest";

const supabaseMocks = vi.hoisted(() => ({
  bucket: vi.fn(),
  upload: vi.fn(),
  getPublicUrl: vi.fn(),
  table: vi.fn(),
  insert: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: { from: supabaseMocks.bucket },
    from: supabaseMocks.table,
  },
}));

import { DEFAULT_SITE_ORIGIN, getActiveSiteOrigin, uploadPhotoToConnectedDomain } from "./cloudinary";

describe("uploadPhotoToConnectedDomain", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("localStorage", {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    });
    supabaseMocks.bucket.mockReturnValue({
      upload: supabaseMocks.upload,
      getPublicUrl: supabaseMocks.getPublicUrl,
    });
    supabaseMocks.upload.mockResolvedValue({ error: null });
    supabaseMocks.getPublicUrl.mockReturnValue({
      data: { publicUrl: "https://storage.example.test/media/photo.png" },
    });
    supabaseMocks.table.mockReturnValue({ insert: supabaseMocks.insert });
    supabaseMocks.insert.mockResolvedValue({ error: null });
  });

  it("creates the domain link only after the persistent storage upload succeeds", async () => {
    const result = await uploadPhotoToConnectedDomain(
      new File(["photo"], "portrait.png", { type: "image/png" }),
      "https://site.example.test"
    );

    expect(supabaseMocks.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^portrait-[a-z0-9]+\.png$/),
      expect.any(File),
      { upsert: true, contentType: "image/png" }
    );
    expect(result.domainUrl).toBe(`https://site.example.test${result.localPath}`);
    expect(result.persistedToCloud).toBe(true);
    expect(supabaseMocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ url: result.domainUrl, path: result.fileName })
    );
  });

  it("does not return a domain link when persistent storage rejects the upload", async () => {
    supabaseMocks.upload.mockResolvedValue({ error: { message: "admin role required" } });

    await expect(
      uploadPhotoToConnectedDomain(new File(["photo"], "portrait.png", { type: "image/png" }))
    ).rejects.toThrow("Photo storage upload failed: admin role required");
    expect(supabaseMocks.insert).not.toHaveBeenCalled();
  });

  it("uses the canonical site domain instead of the current localhost or preview host", async () => {
    const result = await uploadPhotoToConnectedDomain(
      new File(["photo"], "portrait.png", { type: "image/png" })
    );

    expect(getActiveSiteOrigin()).toBe(DEFAULT_SITE_ORIGIN);
    expect(result.domainUrl).toBe(`${DEFAULT_SITE_ORIGIN}${result.localPath}`);
  });
});
