import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/lib/gpuHost.ts', import.meta.url), 'utf8');
const context: { exports: any; URL: typeof URL } = { exports: {}, URL };
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
const route = (host: string, path: string, search = '') => JSON.stringify(context.exports.gpuPageRoute('https://ai.cbgpu.com', 'https://minecraft.cbgpu.com', undefined, host, path, search));

test('the web server sends GPU features to the GPU computer', () => {
  for (const path of ['/ai', '/ai/chat']) assert.equal(route('app.cbgpu.com', path), JSON.stringify({ redirect: 'https://ai.cbgpu.com' + path }));
  assert.equal(route('app.cbgpu.com', '/minecraft'), JSON.stringify({ redirect: 'https://minecraft.cbgpu.com/minecraft' }));
  assert.equal(route('app.cbgpu.com', '/ai', '?mode=student'), JSON.stringify({ redirect: 'https://ai.cbgpu.com/ai?mode=student' }));
  assert.equal(route('app.cbgpu.com', '/meal'), 'null');
});

test('the GPU computer serves only those features', () => {
  assert.equal(route('ai.cbgpu.com', '/'), JSON.stringify({ rewrite: '/ai' }));
  assert.equal(route('minecraft.cbgpu.com', '/'), JSON.stringify({ rewrite: '/minecraft' }));
  assert.equal(route('minecraft.cbgpu.com', '/minecraft'), 'null');
  assert.equal(route('minecraft.cbgpu.com', '/ai'), JSON.stringify({ redirect: 'https://ai.cbgpu.com/ai' }));
  assert.equal(route('ai.cbgpu.com', '/minecraft'), JSON.stringify({ redirect: 'https://minecraft.cbgpu.com/minecraft' }));
  assert.equal(route('ai.cbgpu.com', '/meal'), JSON.stringify({ redirect: 'https://cbgpu.com/meal' }));
  for (const path of ['/api/build', '/auth/login', '/hosted/0123456789abcdef', '/favicon.ico']) assert.equal(route('ai.cbgpu.com', path), 'null');
});

test('with one computer nothing moves', () => {
  assert.equal(context.exports.gpuPageRoute(undefined, undefined, undefined, 'app.cbgpu.com', '/ai', ''), null);
});
