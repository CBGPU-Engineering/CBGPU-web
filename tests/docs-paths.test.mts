import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { publicDocSlugs, publicDocsPath } from '../src/lib/publicDocsPaths.ts';

test('public documentation paths match the published guides', () => {
  const source = fs.readFileSync(new URL('../src/components/publications/docs.ts', import.meta.url), 'utf8');
  const actual = [...source.matchAll(/(?:slug:\s*'([^']+)'|"slug":\s*"([^"]+)")/g)].map(m => m[1] || m[2]);
  assert.deepEqual([...publicDocSlugs], actual, 'keep route-only registry synchronized with actual guide content');
  for (const slug of publicDocSlugs) assert.equal(publicDocsPath('/' + slug), true);
  for (const path of ['/admin', '/auth/login', '/not-a-real-guide']) assert.equal(publicDocsPath(path), false, path);
});
