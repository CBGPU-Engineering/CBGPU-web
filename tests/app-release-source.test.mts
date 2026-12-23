import test from 'node:test';
import assert from 'node:assert/strict';
import { readPublished } from '../src/lib/appReleaseSource.ts';
import { androidRelease } from '../src/lib/appUpdates.ts';

const release = (tag: string, names = ['cbgpu.apk', 'android-release.json']) => ({ tag_name: tag, draft: false, prerelease: false, assets: names.map(name => ({ name })) });

test('picks the newest GitHub release that carries its own version file', async () => {
  const fetcher = (async (input: unknown) => {
    const url = String(input);
    if (url.includes('api.github.com')) return Response.json([release('v1.0.10', ['cbgpu.apk']), release('v1.0.14'), release('v1.0.15')]);
    // v1.0.15 carries a file for another version, so it is ignored.
    return Response.json({ version: '1.0.14', buildNumber: 15, notes: 'n' });
  }) as typeof fetch;
  const found = await readPublished(androidRelease, fetcher);
  assert.equal(found?.version, '1.0.14');
  assert.equal(found?.apkUrl, 'https://github.com/CBGPU-Engineering/CBGPU-app/releases/download/v1.0.14/cbgpu.apk');
});

test('an unreachable release list yields nothing', async () => {
  assert.equal(await readPublished(androidRelease, (async () => new Response('', { status: 403 })) as typeof fetch), null);
});
