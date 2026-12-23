import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const load = (name: string) => {
  const context: { exports: any; Buffer: typeof Buffer; TextDecoder: typeof TextDecoder } = { exports: {}, Buffer, TextDecoder };
  const source = fs.readFileSync(new URL('../src/lib/' + name, import.meta.url), 'utf8');
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return context.exports;
};

test('meals are read past the menu links that carry the same date', () => {
  const page = '<a href="/list?ymd=20261209#menu">skip</a><a href="/list.do?ymd=20261209"><span>9</span><dl><dt>중식</dt><dd><ul><li>잡채 (5.6)</li></ul></dd></dl></a>';
  assert.equal(JSON.stringify(load('schoolMeal.ts').parseMealPage(page, '20261209')), JSON.stringify([{ type: '중식', items: ['잡채'], calories: '' }]));
});

test('the school code position is found when the viewer names the divisor first', () => {
  const { extractComciganTransport } = load('comciganSource.ts');
  assert.equal(extractComciganTransport('var k=4590;var r=Math.floor(H학교명단.학교검색[i][0]/k)+2;').schoolCodeDivisor, 4590);
  assert.equal(extractComciganTransport('Math.floor(list[i][0]/1000)+2').schoolCodeDivisor, 1000);
});
