import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(relative: string): any {
  const source = fs.readFileSync(new URL(relative, import.meta.url), 'utf8');
  const context: { exports: any; require?: unknown } = { exports: {} };
  context.require = (name: string) => load(new URL(name + '.ts', new URL(relative, import.meta.url)).href);
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context.exports;
}
const builder = load('../src/lib/appBuilder.ts');
const { builderTemplates } = load('../src/lib/appBuilderTemplates.ts');
const parse = (code: string) => { new vm.Script(code); };

test('every template passes the same checks as model output', () => {
  for (const template of builderTemplates) assert.equal(builder.findProblem(template.html, parse), null, template.id);
});

test('extracts the document from a fenced reply', () => {
  assert.equal(builder.extractHtml('```html\n<!doctype html><html></html>\n```'), '<!doctype html><html></html>');
  assert.equal(builder.extractHtml('<html><body>cut off'), null);
});

test('reports broken scripts and external resources', () => {
  assert.match(builder.findProblem('<html><script>const = 1</script></html>', parse), /syntax error/);
  assert.match(builder.findProblem('<html><script src="https://example.com/a.js"></script></html>', parse), /external/);
});

test('preview forbids network access', () => {
  assert.match(builder.sandboxedDocument('<!doctype html><html></html>'), /default-src 'none'/);
});

test('the preview db is in memory and a published page calls only its own app', async () => {
  const script = (document: string) => document.match(/<script>([\s\S]*?)<\/script>/)![1];
  const context: any = { window: {} };
  vm.runInNewContext(script(builder.sandboxedDocument('<html></html>')), context);
  const added = await context.window.db.add('posts', { title: 'a' });
  await context.window.db.update('posts', added.id, { title: 'b' });
  assert.equal((await context.window.db.list('posts'))[0].title, 'b');
  await context.window.db.remove('posts', added.id);
  assert.equal((await context.window.db.list('posts')).length, 0);
  assert.match(script(builder.hostedDocument('<html></html>', 'abc')), /\/api\/hosted\/abc\//);
});
test('published pages are served in a sandbox without same-origin access', () => {
  const config = fs.readFileSync(new URL('../next.config.ts', import.meta.url), 'utf8');
  assert.match(config, /hostedPolicy = "sandbox allow-scripts allow-forms;/);
  assert.match(config, /source: '\/hosted\/:id'/);
  assert.doesNotMatch(config, /allow-same-origin;/);
});

test('only exact app subdomains map to an app', () => {
  const { appIdForHost } = load('../src/lib/appHost.ts');
  const id = '0123456789abcdef';
  assert.equal(appIdForHost(`app-${id}.cbgpu.com`, 'cbgpu.com'), id);
  for (const host of ['cbgpu.com', 'admin.cbgpu.com', 'app.cbgpu.com', `app-${id}.evil.com`, `x.app-${id}.cbgpu.com`]) assert.equal(appIdForHost(host, 'cbgpu.com'), null, host);
  assert.equal(appIdForHost(`app-${id}.cbgpu.com`, undefined), null);
});

test('recognises a React reply and leaves HTML alone', () => {
  assert.equal(builder.extractReact('```jsx\nexport default function App(){return null}\n```'), 'export default function App(){return null}');
  assert.equal(builder.extractReact('<!doctype html><html></html>'), null);
});

test('keeps only usable questions from the model', () => {
  const { parseQuestions } = load('../src/lib/appQuestions.ts');
  const reply = JSON.stringify({ questions: [{ question: 'q', options: ['a', 'b'] }, { question: 'x', options: ['only'] }, null] });
  assert.equal(parseQuestions(reply).length, 1);
  assert.equal(parseQuestions('not json').length, 0);
});

test('mistakes that only break the published app are sent back to the model', () => {
  assert.match(builder.findDataProblem('const votes = useCollection("_votes");'), /_/);
  assert.match(builder.findDataProblem('key={menu._id}'), /id/);
  assert.equal(builder.findDataProblem('const menus = useCollection("menus"); menus.items.map(m => m.id)'), null);
});
