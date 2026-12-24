import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/utils/admin-media-upload.ts', import.meta.url), 'utf8');
function load({ putStatus = 200, metadataStatus = 201 } = {}) {
  const sent = [], metadata = [];
  class XHR {
    upload = {}; headers = {};
    open(method, url) { sent.push({ method, url }); }
    setRequestHeader(name, value) { this.headers[name.toLowerCase()] = value; }
    send(data) {
      sent.push({ headers: this.headers, data }); this.status = putStatus;
      this.upload.onprogress({ lengthComputable: true, loaded: 5, total: 10 }); this.onload();
    }
  }
  const fetch = async (url, init) => {
    metadata.push({ url, body: JSON.parse(init.body) });
    return Response.json(metadata.at(-1).body.action === 'start'
      ? { intentId: 'intent', url: 'https://storage.example.test/staging', headers: { 'Content-Type': 'video/mp4' } }
      : { asset: { id: 'asset', url: '/api/media?fixture' } }, { status: metadataStatus });
  };
  const mod = { exports: {} };
  new Function('module', 'exports', 'XMLHttpRequest', 'fetch', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports, XHR, fetch);
  return { ...mod.exports, sent, metadata };
}

test('all controls upload file bytes directly to storage and send only metadata through the app', async () => {
  for (const kind of ['subtitles', 'posters', 'banners', 'thumbnails', 'trailers']) {
    const api = load(), progress = [];
    const file = { name: 'large.mp4', size: 1024 ** 3 }; // no allocation, network, or persisted fixture
    const result = await api.uploadAdminMedia(file, kind, 'owner', 0, n => progress.push(n), 'old-asset');
    assert.deepEqual(api.sent[0], { method: 'PUT', url: 'https://storage.example.test/staging' });
    assert.equal(api.sent[1].data, file);
    assert.equal(api.sent[1].headers['content-type'], 'video/mp4');
    assert.equal(api.metadata[0].body.sizeBytes, 1024 ** 3);
    assert.deepEqual(api.metadata[1].body, { action: 'complete', intentId: 'intent', replaceAssetId: 'old-asset' });
    assert.ok(api.metadata.every(call => call.url === '/api/admin/media/direct' && JSON.stringify(call.body).length < 512));
    assert.deepEqual(progress, [50]); assert.equal(result.id, 'asset');
  }
});

test('failed storage PUT never finalizes or replaces existing media', async () => {
  const api = load({ putStatus: 503 });
  await assert.rejects(api.uploadAdminMedia(new File(['a'], 'file.jpg'), 'posters', 'owner', 0, undefined, 'old-asset'), /Storage upload failed/);
  assert.equal(api.metadata.length, 1);
});

test('missing owner or failed authorization never sends bytes to storage', async () => {
  const api = load();
  await assert.rejects(api.uploadAdminMedia(new File(['a'], 'file'), 'posters', ''), /owner ID/);
  assert.equal(api.sent.length, 0);
  const denied = load({ metadataStatus: 403 });
  await assert.rejects(denied.uploadAdminMedia(new File(['a'], 'file'), 'posters', 'owner'), /403/);
  assert.equal(denied.sent.length, 0);
});
