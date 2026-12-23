// Two computers: the web server runs the site, the GPU computer runs what needs it
// (the builder, chat, published apps, Minecraft) under its own subdomain (CBGPU_BUILDER_URL).

const PAGES = ['/ai', '/ai/chat', '/minecraft'];

/** Where a page request belongs, or null to serve it here. APIs and files are never moved. */
export function gpuPageRoute(builderUrl: string | undefined, mainUrl: string | undefined, host: string, path: string, search: string): { rewrite: string } | { redirect: string } | null {
  if (!builderUrl || !URL.canParse(builderUrl)) return null;
  const builder = new URL(builderUrl);
  if (/^\/(?:api|auth|backend|_next|hosted)(?:\/|$)/.test(path) || /\.[a-zA-Z0-9]+$/.test(path)) return null;
  if (host !== builder.hostname) return PAGES.includes(path) ? { redirect: builder.origin + path + search } : null;
  if (path === '/') return { rewrite: '/ai' };
  if (PAGES.includes(path)) return null;
  const main = mainUrl && URL.canParse(mainUrl) ? new URL(mainUrl).origin : 'https://cbgpu.com';
  return { redirect: main + path + search };
}
