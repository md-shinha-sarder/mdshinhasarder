import { afterEach, describe, expect, it, vi } from "vitest";
import worker from "./index";

const env = {
  SITE_URL: "https://mdshinhasarder.com",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "public-key",
  ASSETS: {
    fetch: vi.fn(),
  },
};

describe("Cloudflare Worker routes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    [
      "Pages hostname",
      "https://mdshinhasarder.pages.dev/about?source=pages",
      "https://mdshinhasarder.com/about?source=pages",
    ],
    [
      "www hostname",
      "https://www.mdshinhasarder.com/about?source=www",
      "https://mdshinhasarder.com/about?source=www",
    ],
  ])("redirects requests from the %s to the canonical domain", async (_label, sourceUrl, expectedUrl) => {
    const response = await worker.fetch(new Request(sourceUrl), env);

    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe(expectedUrl);
  });

  it("reports the Cloudflare runtime for the health route", async () => {
    const response = await worker.fetch(
      new Request("https://mdshinhasarder.com/api/health"),
      env
    );

    const result = await response.json();
    expect(response.status, JSON.stringify(result)).toBe(200);
    expect(result).toMatchObject({
      ok: true,
      platform: "cloudflare-workers",
      origin: "https://mdshinhasarder.com",
    });
  });

  it("serves static image assets through the canonical image route", async () => {
    env.ASSETS.fetch.mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": "image/png" },
      })
    );

    const response = await worker.fetch(
      new Request("https://mdshinhasarder.com/images/profile.png"),
      env
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toContain("max-age=86400");
  });

  it("does not allow anonymous callers to upload or sync media", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const response = await worker.fetch(
      new Request("https://mdshinhasarder.com/api/save-image", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ fileName: "photo.jpg", base64: "aW1hZ2U=" }),
      }),
      env
    );

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("syncs remote photos to durable storage and returns canonical image links", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const requestUrl = typeof input === "string" ? input : input instanceof Request ? input.url : input.toString();
      if (requestUrl.endsWith("/auth/v1/user")) {
        return Response.json({ id: "admin-user" });
      }
      if (requestUrl.includes("/rest/v1/user_roles")) {
        return Response.json([{ user_id: "admin-user" }]);
      }
      if (requestUrl === "https://images.example.com/photo.jpg") {
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "image/jpeg" },
        });
      }
      if (requestUrl.includes("/storage/v1/object/media/photo.jpg")) {
        return new Response(null, { status: 200 });
      }
      if (requestUrl.includes("/rest/v1/media?")) {
        return Response.json([]);
      }
      if (requestUrl.endsWith("/rest/v1/media")) {
        return new Response(null, { status: 201 });
      }
      throw new Error(`Unexpected request: ${requestUrl}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await worker.fetch(
      new Request("https://mdshinhasarder.com/api/sync-photos", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer user-session-token",
        },
        body: JSON.stringify({
          photos: [{ filename: "photo.jpg", url: "https://images.example.com/photo.jpg", title: "Photo" }],
        }),
      }),
      env
    );

    const result = await response.json();
    expect(response.status, JSON.stringify(result)).toBe(200);
    expect(result).toMatchObject({
      success: true,
      count: 1,
      synced: [{
        filename: "photo.jpg",
        localPath: "/images/photo.jpg",
        domainUrl: "https://mdshinhasarder.com/images/photo.jpg",
        downloaded: true,
      }],
    });
  });
});
