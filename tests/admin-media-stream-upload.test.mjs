import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/app/api/admin/media/stream/route.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } });
class MediaUploadError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function load({ authError = null, upload = async () => ({ asset: { id: 'asset-1', kind: 'POSTER', mimeType: 'image/jpeg', sizeBytes: 12n, originalName: 'poster.jpg' } }) } = {}) {
  const calls = [];
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => {
    if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
    if (name === '@/lib/server-auth') return { requireAdminRole: async () => ({ errorResponse: authError }) };
    if (name === '@/lib/media-upload-intents') return { uploadMediaWithIntent: async value => { calls.push(value); return upload(value); }, MediaUploadError };
    assert.fail('Unexpected import ' + name);
  }, mod, mod.exports);
  return { post: mod.exports.POST, calls };
}
function request({ chunks = [new Uint8Array([1, 2]), new Uint8Array([3, 4])], kind = 'posters', filename = 'poster.jpg', owner = 'anime-1', length = '4', onCancel = () => {} } = {}) {
  let index = 0;
  const body = new ReadableStream({
    pull(controller) { if (index < chunks.length) controller.enqueue(chunks[index++]); else controller.close(); },
    cancel() { onCancel(); },
  });
  return { body, headers: new Headers({ 'x-media-kind': kind, 'x-media-filename': encodeURIComponent(filename), 'x-media-owner-id': owner, 'x-media-slot': '0', 'content-length': length }) };
}

test('forwards a Web Stream to the intent workflow without formData or arrayBuffer', async () => {
  const api = load();
  const response = await api.post(request());
  assert.equal(response.status, 201);
  assert.equal(api.calls.length, 1);
  assert.deepEqual(api.calls[0].owner, { animeId: 'anime-1' });
  assert.equal(typeof api.calls[0].body[Symbol.asyncIterator], 'function');
  const chunks = [];
  for await (const chunk of api.calls[0].body) chunks.push(...chunk);
  assert.deepEqual(chunks, [1, 2, 3, 4]);
});

test('rejects an oversized declared body before creating an upload intent', async () => {
  const api = load();
  const response = await api.post(request({ length: String(10 * 1024 * 1024 + 1) }));
  assert.equal(response.status, 413);
  assert.equal(api.calls.length, 0);
});

test('sanitizes interrupted stream workflow errors and does not return an asset', async () => {
  let cancelled = false;
  const api = load({ upload: async value => {
    for await (const _chunk of value.body) throw new MediaUploadError(503, 'Upload interrupted');
    throw new MediaUploadError(503, 'Upload interrupted');
  } });
  const response = await api.post(request({ onCancel: () => { cancelled = true; } }));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: 'Upload interrupted' });
  assert.equal(api.calls.length, 1);
  assert.equal(cancelled, true);
});
