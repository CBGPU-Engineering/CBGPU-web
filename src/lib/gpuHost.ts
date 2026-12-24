// Two computers: the web server runs the site, the GPU computer runs what needs it. Booking that
// computer has one subdomain (CBGPU_BUILDER_URL), Minecraft another (CBGPU_MINECRAFT_URL).

/** Where a page request belongs, or null to serve it here. APIs and files are never moved. */
export function gpuPageRoute(builderUrl: string | undefined, minecraftUrl: string | undefined, mainUrl: string | undefined, host: string, path: string, search: string): { rewrite: string } | { redirect: string } | null {
  const parse = (url: string | undefined) => url && URL.canParse(url) ? new URL(url) : null;
  const builder = parse(builderUrl), minecraft = parse(minecraftUrl) ?? builder;
  const owners: Record<string, URL | null> = { '/pc': builder, '/minecraft': minecraft };
  if (!builder && !minecraft) return null;
  if (/^\/(?:api|auth|backend|_next)(?:\/|$)/.test(path) || /\.[a-zA-Z0-9]+$/.test(path)) return null;
  // The app builder and chat are gone; old links to them end up at the booking page.
  if (builder && (path === '/ai' || path.startsWith('/ai/'))) return { redirect: builder.origin + '/pc' };
  // Its address before 2026-12-24.
  if (builder && host === 'ai.cbgpu.com' && builder.hostname !== host) return { redirect: builder.origin + '/pc' };
  const here = Object.keys(owners).filter(page => owners[page]?.hostname === host); // the first one is its home
  if (here.length && path === '/') return { rewrite: here[0] };
  if (here.includes(path)) return null;
  const owner = owners[path];
  if (owner) return { redirect: owner.origin + path + search };
  return here.length ? { redirect: (parse(mainUrl)?.origin ?? 'https://cbgpu.com') + path + search } : null;
}
