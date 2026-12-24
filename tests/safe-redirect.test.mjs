import assert from 'node:assert/strict';
import test from 'node:test';
import ts from 'typescript';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/lib/safe-redirect.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const { getSafeInternalRedirect } = mod.exports;

test('preserves a same-origin admin continuation path', () => {
  assert.equal(getSafeInternalRedirect('/admin', 'http://localhost:3000'), '/admin');
});

test('preserves internal query and fragment values', () => {
  assert.equal(getSafeInternalRedirect('/admin/anime?q=foo#titles', 'http://localhost:3000'), '/admin/anime?q=foo#titles');
});

test('falls back for absent and unsafe redirect values', () => {
  for (const value of [null, '', 'https://example.com', '//example.com', '/\\\\example.com', '/%2f%2fexample.com', 'javascript:alert(1)']) {
    assert.equal(getSafeInternalRedirect(value, 'http://localhost:3000'), '/');
  }
});
