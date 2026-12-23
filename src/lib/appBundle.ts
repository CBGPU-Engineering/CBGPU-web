import 'server-only';
// Turns a generated React module into one self-contained page. The module may import React and nothing else.
import { build, type Plugin } from 'esbuild';
import { KIT_SOURCE } from './appKit';

const ALLOWED = new Set(['react', 'react/jsx-runtime', 'ui']);

export async function bundleReact(source: string): Promise<string> {
  // Computed imports are expanded from disk by the bundler, so they are refused outright.
  if (/\bimport\s*\(|\brequire\s*\(/.test(source)) throw new Error('Use only static `import ... from "react"`.');
  const sandbox: Plugin = {
    name: 'only-react',
    setup(api) {
      api.onResolve({ filter: /^ui$/ }, () => ({ path: 'ui', namespace: 'kit' }));
      api.onLoad({ filter: /.*/, namespace: 'kit' }, () => ({ contents: KIT_SOURCE, loader: 'jsx', resolveDir: process.cwd() }));
      api.onResolve({ filter: /^user:app$/ }, () => ({ path: 'app', namespace: 'user' }));
      api.onResolve({ filter: /.*/, namespace: 'user' }, args => ALLOWED.has(args.path) ? undefined : { errors: [{ text: `Import of "${args.path}" is not allowed. Only "react".` }] });
      api.onLoad({ filter: /.*/, namespace: 'user' }, () => ({ contents: source, loader: 'jsx', resolveDir: process.cwd() }));
    },
  };
  const result = await build({
    stdin: { contents: "import App from 'user:app';import {createElement} from 'react';import {createRoot} from 'react-dom/client';createRoot(document.getElementById('root')).render(createElement(App));", resolveDir: process.cwd(), loader: 'js' },
    bundle: true, write: false, minify: true, format: 'iife', jsx: 'automatic', logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' }, plugins: [sandbox],
  });
  const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>앱</title></head><body><div id="root"></div><script>${script}</script></body></html>`;
}
