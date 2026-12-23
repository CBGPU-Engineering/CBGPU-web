// The newest signed APK published on GitHub, so installed apps hear about a release
// without anyone copying files to the web server.
import type { AndroidRelease } from './appUpdates';

const LIST = 'https://api.github.com/repos/CBGPU-Engineering/CBGPU-app/releases?per_page=10';
const DOWNLOAD = 'https://github.com/CBGPU-Engineering/CBGPU-app/releases/download/';
const TTL = 5 * 60_000;

export type PublishedRelease = AndroidRelease & { apkUrl: string };
type Parse = (value: unknown) => AndroidRelease | null;
type Listed = { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: { name?: unknown }[] };

export async function readPublished(parse: Parse, fetcher: typeof fetch): Promise<PublishedRelease | null> {
  const listed = await fetcher(LIST, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'cbgpu-web' }, cache: 'no-store', signal: AbortSignal.timeout(5000) });
  if (!listed.ok) return null;
  let newest: PublishedRelease | null = null;
  for (const item of (await listed.json()) as Listed[]) {
    const tag = typeof item.tag_name === 'string' && /^v\d+\.\d+\.\d+$/.test(item.tag_name) ? item.tag_name : null;
    const names = new Set((item.assets ?? []).map(asset => asset.name));
    if (!tag || item.draft || item.prerelease || !names.has('cbgpu.apk') || !names.has('android-release.json')) continue;
    const manifest = await fetcher(DOWNLOAD + tag + '/android-release.json', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!manifest.ok) continue;
    const release = parse(await manifest.json());
    if (!release || 'v' + release.version !== tag) continue;
    if (!newest || release.buildNumber > newest.buildNumber) newest = { ...release, apkUrl: DOWNLOAD + tag + '/cbgpu.apk' };
  }
  return newest;
}

let cached: { at: number; value: Promise<PublishedRelease | null> } | null = null;

// Failures are cached too: the anonymous GitHub API allows only 60 requests an hour.
export function publishedRelease(parse: Parse): Promise<PublishedRelease | null> {
  if (!cached || Date.now() - cached.at > TTL) cached = { at: Date.now(), value: readPublished(parse, fetch).catch(() => null) };
  return cached.value;
}
