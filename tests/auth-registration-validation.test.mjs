import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { z } from 'zod';

const source = readFileSync(new URL('../src/lib/validation.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', code)(name => name === 'zod' ? { z } : assert.fail(`Unexpected import ${name}`), mod, mod.exports);
const { authRegisterSchema } = mod.exports;

test('signup accepts a valid name, email and matching strong passwords', () => {
  const result = authRegisterSchema.safeParse({
    name: 'Mugi Reader',
    email: 'reader@example.com',
    password: 'SafePass123!',
    confirmPassword: 'SafePass123!',
  });
  assert.equal(result.success, true);
});

test('signup rejects mismatched confirmation and weak passwords', () => {
  const mismatch = authRegisterSchema.safeParse({ name: 'Mugi Reader', email: 'reader@example.com', password: 'SafePass123!', confirmPassword: 'SafePass123?' });
  assert.equal(mismatch.success, false);
  assert.ok(mismatch.error.issues.some(issue => issue.path[0] === 'confirmPassword'));

  const weak = authRegisterSchema.safeParse({ name: 'Mugi Reader', email: 'reader@example.com', password: 'weak', confirmPassword: 'weak' });
  assert.equal(weak.success, false);
  assert.ok(weak.error.issues.some(issue => issue.path[0] === 'password'));
});

test('signup rejects missing names and malformed email addresses', () => {
  const result = authRegisterSchema.safeParse({ name: ' ', email: 'bad-email', password: 'SafePass123!', confirmPassword: 'SafePass123!' });
  assert.equal(result.success, false);
  assert.ok(result.error.issues.some(issue => issue.path[0] === 'name'));
  assert.ok(result.error.issues.some(issue => issue.path[0] === 'email'));
});
