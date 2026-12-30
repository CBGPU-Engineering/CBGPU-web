import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/gpuHost.ts', import.meta.url), 'utf8');
const context: { exports: any; URL: typeof URL } = { exports: {}, URL };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
const route = (host: string, path: string, search = '') => JSON.stringify(context.exports.gpuPageRoute('https://isaac.cbgpu.com', 'https://minecraft.cbgpu.com', undefined, host, path, search));

test('the web server sends GPU features to the GPU computer', () => {
  for (const host of ['app.cbgpu.com', 'isaac.cbgpu.com', 'minecraft.cbgpu.com']) for (const path of ['/ai', '/ai/chat']) assert.equal(route(host, path), JSON.stringify({ redirect: 'https://isaac.cbgpu.com/pc' }));
  assert.equal(route('app.cbgpu.com', '/minecraft'), JSON.stringify({ redirect: 'https://minecraft.cbgpu.com/minecraft' }));
  assert.equal(route('app.cbgpu.com', '/pc', '?mode=student'), JSON.stringify({ redirect: 'https://isaac.cbgpu.com/pc?mode=student' }));
  assert.equal(route('app.cbgpu.com', '/meal'), 'null');
});

test('the GPU computer serves only those features', () => {
  assert.equal(route('isaac.cbgpu.com', '/'), JSON.stringify({ rewrite: '/pc' }));
  assert.equal(route('minecraft.cbgpu.com', '/'), JSON.stringify({ rewrite: '/minecraft' }));
  assert.equal(route('minecraft.cbgpu.com', '/minecraft'), 'null');
  assert.equal(route('minecraft.cbgpu.com', '/pc'), JSON.stringify({ redirect: 'https://isaac.cbgpu.com/pc' }));
  assert.equal(route('isaac.cbgpu.com', '/minecraft'), JSON.stringify({ redirect: 'https://minecraft.cbgpu.com/minecraft' }));
  assert.equal(route('isaac.cbgpu.com', '/meal'), JSON.stringify({ redirect: 'https://cbgpu.com/meal' }));
  for (const path of ['/', '/pc', '/meal']) assert.equal(route('ai.cbgpu.com', path), JSON.stringify({ redirect: 'https://isaac.cbgpu.com/pc' })); // the old address
  for (const path of ['/api/pc', '/auth/login', '/favicon.ico']) assert.equal(route('isaac.cbgpu.com', path), 'null');
});

test('with one computer nothing moves', () => {
  assert.equal(context.exports.gpuPageRoute(undefined, undefined, undefined, 'app.cbgpu.com', '/pc', ''), null);
});
