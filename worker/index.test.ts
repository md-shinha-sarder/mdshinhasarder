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
    env.ASSETS.fetch.mockReset();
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

  it("adds newly published post and page photos to the live image sitemap", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("/rest/v1/posts")) {
        return Response.json([{
          slug: "fresh-post",
          title: "Fresh post",
          excerpt: "A new post",
          published_at: "2026-12-15T00:00:00Z",
          cover_url: "/images/fresh-cover.jpg",
          content: '<img src="/images/fresh-photo.jpg" alt="Fresh &amp; useful photo">',
        }]);
      }
      if (url.pathname.endsWith("/rest/v1/pages")) {
        return Response.json([{
          slug: "fresh-page",
          title: "Fresh page",
          images: ["/images/page-gallery-photo.webp"],
          content: '<img src="https://cdn.example.com/page-photo.png" alt="Page photo">',
        }]);
      }
      if (url.pathname.endsWith("/rest/v1/media")) {
        return Response.json([{
          name: "Uploaded photo",
          path: "uploaded-photo.webp",
          url: "https://mdshinhasarder.com/images/uploaded-photo.webp",
          mime_type: "image/webp",
        }]);
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    env.ASSETS.fetch.mockImplementation(async () => new Response(
      '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><url><loc>https://mdshinhasarder.com/gallery</loc></url></urlset>',
      { headers: { "content-type": "application/xml" } }
    ));

    const response = await worker.fetch(new Request("https://mdshinhasarder.com/image-sitemap.xml"), env);
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(xml).toContain("https://mdshinhasarder.com/2026/12/fresh-post");
    expect(xml).toContain("https://mdshinhasarder.com/images/fresh-cover.jpg");
    expect(xml).toContain("https://mdshinhasarder.com/images/fresh-photo.jpg");
    expect(xml).toContain("https://cdn.example.com/page-photo.png");
    expect(xml).toContain("https://mdshinhasarder.com/images/page-gallery-photo.webp");
    expect(xml).not.toContain("https://mdshinhasarder.com/images/uploaded-photo.webp");
    expect(xml).toContain("Fresh &amp; useful photo");

    const refreshResponse = await worker.fetch(
      new Request("https://mdshinhasarder.com/api/generate-image-sitemap?refresh=1"),
      env
    );
    const refreshResult = await refreshResponse.json();
    expect(refreshResult).toMatchObject({
      success: true,
      stats: { totalImages: 8, totalUrls: 3, addedImages: 8 },
    });
  });

  it("adds newly published content to the live page sitemap", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("/rest/v1/posts")) {
        return Response.json([
          { slug: "new-sitemap-post", published_at: "2026-12-15T00:00:00Z" },
          { slug: "existing-post", published_at: "2026-12-15T00:00:00Z" },
        ]);
      }
      if (url.pathname.endsWith("/rest/v1/pages")) return Response.json([]);
      if (url.pathname.endsWith("/rest/v1/media")) return Response.json([]);
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    env.ASSETS.fetch.mockResolvedValueOnce(new Response(
      '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://mdshinhasarder.com/</loc></url><url><loc>https://mdshinhasarder.com/2026/12/existing-post</loc><lastmod>2025-01-01</lastmod></url></urlset>',
      { headers: { "content-type": "application/xml" } }
    ));

    const response = await worker.fetch(new Request("https://mdshinhasarder.com/sitemap.xml"), env);
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(xml).toContain("https://mdshinhasarder.com/2026/12/new-sitemap-post");
    expect(xml).toContain("<lastmod>2026-12-15</lastmod>");
  });

  it("adds newly published video embeds to the live video sitemap", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("/rest/v1/posts")) {
        return Response.json([{
          slug: "video-post",
          title: "New video",
          published_at: "2026-12-15T00:00:00Z",
          content: '<iframe src="https://www.youtube.com/embed/abcdefghijk"></iframe>',
        }]);
      }
      if (url.pathname.endsWith("/rest/v1/pages")) return Response.json([]);
      if (url.pathname.endsWith("/rest/v1/media")) return Response.json([]);
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);
    env.ASSETS.fetch.mockResolvedValueOnce(new Response(
      '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"></urlset>',
      { headers: { "content-type": "application/xml" } }
    ));

    const response = await worker.fetch(new Request("https://mdshinhasarder.com/video-sitemap.xml"), env);
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(xml).toContain("https://mdshinhasarder.com/2026/12/video-post");
    expect(xml).toContain("https://www.youtube.com/embed/abcdefghijk");
    expect(xml).toContain("New video");
  });

  it("reports image sitemap refresh errors instead of claiming success", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", { status: 503 })));
    env.ASSETS.fetch.mockResolvedValueOnce(new Response(
      '<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"></urlset>',
      { headers: { "content-type": "application/xml" } }
    ));

    const response = await worker.fetch(
      new Request("https://mdshinhasarder.com/api/generate-image-sitemap?refresh=1"),
      env
    );
    const result = await response.json();

    expect(response.status).toBe(502);
    expect(result).toMatchObject({ success: false });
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

  it("injects live OpenGraph, canonical, and JSON-LD SEO metadata for newly published posts", async () => {
    const baseHtml = [
      "<!doctype html><html><head>",
      "<title>MD. Shinha Sarder</title>",
      '<meta name="description" content="Default description" />',
      '<meta name="robots" content="index, follow" />',
      '<link rel="canonical" href="https://mdshinhasarder.com/" />',
      '<meta property="og:type" content="profile" />',
      '<meta property="og:title" content="MD. Shinha Sarder" />',
      '<meta property="og:description" content="Default" />',
      '<meta property="og:url" content="https://mdshinhasarder.com/" />',
      '<meta property="og:image" content="https://mdshinhasarder.com/profile.webp" />',
      '<meta name="twitter:title" content="MD. Shinha Sarder" />',
      '<meta name="twitter:description" content="Default" />',
      '<meta name="twitter:image" content="https://mdshinhasarder.com/profile.webp" />',
      '<meta name="twitter:image:alt" content="Default" />',
      '<script type="application/ld+json">{"@type":"ProfilePage","name":"MD. Shinha Sarder"}</script>',
      "</head><body><div id='root'></div></body></html>",
    ].join("");

    env.ASSETS.fetch
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response(baseHtml, { status: 200, headers: { "content-type": "text/html" } }));

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("/rest/v1/posts")) {
        return Response.json([{
          slug: "fresh-seo-post",
          title: "Fresh SEO Post",
          excerpt: "Fast edge SSR SEO metadata for Cloudflare Pages",
          cover_url: "/images/fresh-cover.webp",
          published_at: "2026-12-17T00:00:00Z",
          updated_at: "2026-12-17T01:00:00Z",
        }]);
      }
      throw new Error(`Unexpected request: ${url}`);
    }));

    const response = await worker.fetch(new Request("https://mdshinhasarder.com/2026/12/fresh-seo-post"), env);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toContain("index, follow");
    expect(html).toContain("<title>Fresh SEO Post - MD. Shinha Sarder</title>");
    expect(html).toContain('<link rel="canonical" href="https://mdshinhasarder.com/2026/12/fresh-seo-post" />');
    expect(html).toContain('<meta property="og:type" content="article" />');
    expect(html).toContain("https://mdshinhasarder.com/images/fresh-cover.webp");
    expect(html).toContain('"@type":"BlogPosting"');
    expect(html).not.toContain('"@type":"ProfilePage"');
  });

  it("serves live sitemap-index.xml with open crawl headers", async () => {
    const response = await worker.fetch(new Request("https://mdshinhasarder.com/sitemap-index.xml"), env);
    const xml = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(response.headers.get("x-robots-tag")).toContain("index, follow");
    expect(xml).toContain("https://mdshinhasarder.com/sitemap.xml");
    expect(xml).toContain("https://mdshinhasarder.com/image-sitemap.xml");
    expect(xml).toContain("https://mdshinhasarder.com/video-sitemap.xml");
  });

  it("injects SSR SEO metadata for legacy .html blog post routes", async () => {
    const baseHtml = [
      "<!doctype html><html><head>",
      "<title>MD. Shinha Sarder</title>",
      '<meta name="description" content="Default" />',
      '<meta name="robots" content="index, follow" />',
      '<link rel="canonical" href="https://mdshinhasarder.com/" />',
      '<meta property="og:type" content="profile" />',
      '<meta property="og:title" content="MD. Shinha Sarder" />',
      '<meta property="og:description" content="Default" />',
      '<meta property="og:url" content="https://mdshinhasarder.com/" />',
      '<meta property="og:image" content="https://mdshinhasarder.com/profile.webp" />',
      '<meta name="twitter:title" content="MD. Shinha Sarder" />',
      '<meta name="twitter:description" content="Default" />',
      '<meta name="twitter:image" content="https://mdshinhasarder.com/profile.webp" />',
      '<meta name="twitter:image:alt" content="Default" />',
      "</head><body><div id='root'></div></body></html>",
    ].join("");

    env.ASSETS.fetch
      .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
      .mockResolvedValueOnce(new Response(baseHtml, { status: 200, headers: { "content-type": "text/html" } }));

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname.endsWith("/rest/v1/posts")) {
        expect(url.searchParams.get("slug")).toBe("eq.legacy-html-post");
        return Response.json([{
          slug: "legacy-html-post",
          title: "Legacy HTML Post",
          content: '<p>Post body <img src="/images/inline-photo.webp" alt="Inline photo" /></p>',
          published_at: "2025-08-10T00:00:00Z",
        }]);
      }
      throw new Error(`Unexpected request: ${url}`);
    }));

    const response = await worker.fetch(new Request("https://mdshinhasarder.com/2025/08/legacy-html-post.html"), env);
    const html = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-robots-tag")).toContain("index, follow");
    expect(response.headers.get("link")).toContain('rel="sitemap"');
    expect(html).toContain("<title>Legacy HTML Post - MD. Shinha Sarder</title>");
    expect(html).toContain("https://mdshinhasarder.com/images/inline-photo.webp");
    expect(html).toContain('"@type":"BlogPosting"');
  });
});

