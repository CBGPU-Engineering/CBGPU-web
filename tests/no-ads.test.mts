import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('no page loads an advertising SDK', () => {
  const root = new URL('../src/', import.meta.url);
  for (const file of fs.readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(file)) continue;
    const source = fs.readFileSync(new URL(file, root), 'utf8');
    assert.doesNotMatch(source, /kakaocdn\.net\/kas|kakao_ad_area|setPublicAdContext/, file);
  }
});
