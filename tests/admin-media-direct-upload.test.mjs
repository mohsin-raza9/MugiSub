import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { z } from 'zod';

function load(denied = null) {
  const calls = [], mod = { exports: {} };
  class MediaUploadError extends Error { constructor(status, message) { super(message); this.status = status; } }
  const imports = {
    zod: { z }, 'next/server': { NextResponse: Response },
    '@/lib/server-auth': { requireAdminRole: async () => ({ errorResponse: denied }) },
    '@/lib/media-upload-intents': { MediaUploadError,
      beginDirectMediaUpload: async input => { calls.push(['start', input]); return { intentId: 'intent', url: 'https://storage.example.test/put', headers: { 'Content-Type': 'video/mp4' } }; },
      completeDirectMediaUpload: async (...args) => { calls.push(['complete', ...args]); return { asset: { id: 'new-asset', animeId: 'title', subtitleId: null, kind: 'TRAILER', slot: 0 } }; },
    },
  };
  const code = ts.transpileModule(readFileSync(new URL('../src/app/api/admin/media/direct/route.ts', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
  }).outputText;
  new Function('require', 'module', 'exports', code)(name => imports[name] ?? assert.fail('Unexpected import ' + name), mod, mod.exports);
  return { ...mod.exports, calls };
}
const request = body => new Request('http://localhost/api/admin/media/direct', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

test('direct upload metadata endpoint authorizes before parsing or signing', async () => {
  const api = load(Response.json({ error: 'Forbidden' }, { status: 403 }));
  const response = await api.POST({ json: () => assert.fail('Denied body must not be read') });
  assert.equal(response.status, 403);
  assert.deepEqual(api.calls, []);
});

test('direct start accepts large-file metadata, binds the owner and keeps signed URLs uncached', async () => {
  const api = load();
  const response = await api.POST(request({ action: 'start', kind: 'trailers', filename: 'large.mp4', sizeBytes: 1024 ** 3, ownerId: 'title', slot: 0 }));
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(api.calls[0][1].owner, { animeId: 'title' });
  assert.equal((await response.json()).intentId, 'intent');
});

test('direct completion forwards expected replacement ID and returns only the application media URL', async () => {
  const api = load();
  const response = await api.POST(request({ action: 'complete', intentId: 'intent', replaceAssetId: 'old-asset' }));
  assert.equal(response.status, 201);
  assert.deepEqual(api.calls[0], ['complete', 'intent', 'old-asset']);
  assert.deepEqual(await response.json(), { asset: { id: 'new-asset', url: '/api/media?animeId=title&kind=TRAILER&slot=0' } });
});

test('direct metadata rejects arbitrary keys, URLs, invalid slots and malformed replacement IDs', async () => {
  const api = load();
  for (const body of [
    { action: 'start', kind: 'trailers', filename: 'x.mp4', sizeBytes: 1, ownerId: 'title', slot: -1 },
    { action: 'start', kind: 'trailers', filename: 'x.mp4', sizeBytes: 1, ownerId: 'title', objectKey: 'arbitrary' },
    { action: 'complete', intentId: 'intent', url: 'https://attacker.invalid' },
    { action: 'complete', intentId: 'intent', replaceAssetId: '../other' },
  ]) assert.equal((await api.POST(request(body))).status, 400);
  assert.deepEqual(api.calls, []);
});
