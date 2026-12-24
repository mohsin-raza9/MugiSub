import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/admin-permissions.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const { canAccessAdmin } = mod.exports;

test('ordinary User role cannot access admin; Developer and SuperAdmin can access catalogue', () => {
  assert.equal(canAccessAdmin('User'), false);
  assert.equal(canAccessAdmin('Developer'), true);
  assert.equal(canAccessAdmin('SuperAdmin'), true);
});

test('user management remains SuperAdmin-only', () => {
  assert.equal(canAccessAdmin('Developer', 'users'), false);
  assert.equal(canAccessAdmin('SuperAdmin', 'users'), true);
});
