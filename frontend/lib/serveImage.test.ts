import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import serveImage from "../../backend/api/serve-image.js";

const testImageName = `runtime-test-photo-${process.pid}-${Date.now()}.jpg`;

function createResponse() {
  const headers = new Map<string, string>();
  return {
    headers,
    statusCode: 0,
    body: undefined as Buffer | string | undefined,
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value);
    },
    end(body?: Buffer | string) {
      this.body = body;
    },
  };
}

describe("Vercel image handler", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    const cachedPath = path.join("/tmp/vercel-images", testImageName);
    if (fs.existsSync(cachedPath)) fs.unlinkSync(cachedPath);
  });

  it("serves uploaded files from the app's Supabase bucket through the domain route", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": "image/jpeg" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    const response = createResponse();

    await serveImage(
      {
        method: "GET",
        url: `/images/${testImageName}`,
        query: { file: testImageName },
        headers: {},
      },
      response
    );

    expect(fetchMock).toHaveBeenCalledWith(
      `https://hpnndbmyibbgrlskskyt.supabase.co/storage/v1/object/public/media/${testImageName}`,
      { headers: undefined }
    );
    expect(response.statusCode).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
  });

  it("does not cache a missing-image response or expose a storage redirect", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not found", { status: 404 })));
    const response = createResponse();

    await serveImage(
      {
        method: "GET",
        url: "/images/runtime-missing-photo.jpg",
        query: { file: "runtime-missing-photo.jpg" },
        headers: {},
      },
      response
    );

    expect(response.statusCode).toBe(404);
    expect(response.headers.get("location")).toBeUndefined();
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
