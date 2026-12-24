import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/auth-config.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', code)(mod, mod.exports);
const { isEmailVerificationRequired } = mod.exports;

test('email verification defaults to enabled and can be disabled for local development', () => {
  assert.equal(isEmailVerificationRequired({ NODE_ENV: 'development' }), true);
  assert.equal(isEmailVerificationRequired({ NODE_ENV: 'development', AUTH_REQUIRE_EMAIL_VERIFICATION: 'false' }), false);
  assert.equal(isEmailVerificationRequired({ NODE_ENV: 'test', AUTH_REQUIRE_EMAIL_VERIFICATION: ' FALSE ' }), false);
});

test('production forces email verification even when the flag is false', () => {
  assert.equal(isEmailVerificationRequired({ NODE_ENV: 'production', AUTH_REQUIRE_EMAIL_VERIFICATION: 'false' }), true);
});
