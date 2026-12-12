export function generateImageSitemap(options?: Record<string, unknown>): Promise<{
  xml: string;
  unifiedXml: string;
  stats: Record<string, unknown>;
}>;
