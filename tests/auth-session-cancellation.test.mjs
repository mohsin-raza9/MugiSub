import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/auth-fetch.ts', import.meta.url), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText;
const loaded = { exports: {} };
new Function('module', 'exports', output)(loaded, loaded.exports);
const { createAuthFetch, isExpectedAuthCancellation } = loaded.exports;
const packageVersion = JSON.parse(readFileSync(new URL('../node_modules/better-auth/package.json', import.meta.url), 'utf8')).version;
const refreshSource = readFileSync(new URL('../node_modules/better-auth/dist/client/session-refresh.mjs', import.meta.url), 'utf8');

test('installed Better Auth visibility refetch is recognized and abort cancellation is silent', async () => {
  assert.equal(packageVersion, '1.7.30');
  assert.match(refreshSource, /event\?\.event === "visibilitychange"/);
  const fetchSafe = createAuthFetch(async () => { throw new DOMException('Cancelled by focus refresh', 'AbortError'); });
  const response = await fetchSafe('/api/auth/get-session', { signal: AbortSignal.abort() });
  assert.equal(response.status, 204);
  assert.equal(isExpectedAuthCancellation(new Error('signal is aborted without reason')), true);
});

test('real session network failures are still reported', async () => {
  const failure = new TypeError('Failed to fetch');
  const fetchSafe = createAuthFetch(async () => { throw failure; });
  await assert.rejects(fetchSafe('/api/auth/get-session'), error => error === failure);
  assert.equal(isExpectedAuthCancellation(failure), false);
});

test('repeated focus cancellation settles without an unhandled rejection', async () => {
  const unhandled = [];
  const listener = error => unhandled.push(error);
  process.on('unhandledRejection', listener);
  try {
    const fetchSafe = createAuthFetch(async () => { throw new Error('signal is aborted without reason'); });
    await Promise.all(Array.from({ length: 12 }, () => fetchSafe('/api/auth/get-session')));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', listener);
  }
});
