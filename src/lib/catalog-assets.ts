/** Keep saved image paths portable while allowing the server to serve a verified cloud copy. */
export function catalogImageUrl(src: string): string {
  const base = process.env.CATALOG_ASSET_BASE_URL?.trim();
  if (!base || !src.startsWith('/images/')) return src;
  const url = new URL(base.endsWith('/') ? base : `${base}/`);
  if (url.protocol !== 'https:') throw new Error('CATALOG_ASSET_BASE_URL must use HTTPS');
  return new URL(src.slice(1), url).href;
}
