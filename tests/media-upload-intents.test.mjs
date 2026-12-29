import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MediaKind } from '@prisma/client';
import ts from 'typescript';

class NeonStorageError extends Error {
  constructor(code) { super(code); this.code = code; }
}

function loadService(db, storage, cleanup = async () => []) {
  const source = readFileSync(new URL('../src/lib/media-upload-intents.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } });
  const moduleRecord = { exports: {} };
  new Function('require', 'module', 'exports', outputText)((name) => {
    if (name === '@prisma/client') return { MediaKind };
    if (name === '@/lib/prisma') return { prisma: db };
    if (name === '@/lib/neon-object-storage') return { createNeonObjectStorage: () => storage, NeonStorageError };
    if (name === '@/lib/media-object-lock') return { lockMediaObject: async () => {} };
    if (name === '@/lib/media-object-cleanup-worker') return { processExpiredUploadIntents: cleanup };
    assert.fail('Unexpected import: ' + name);
  }, moduleRecord, moduleRecord.exports);
  return moduleRecord.exports;
}

function fixture({ failUpload = false, mutateIntent = null, existingAsset = null, failAttachment = false } = {}) {
  const calls = [];
  const intent = { id: 'intent-1', bucket: 'mugisub-media', objectKey: 'posters/00000000-0000-4000-8000-000000000000.jpg',
    kind: MediaKind.POSTER, ownerType: 'Anime', ownerId: 'anime-1', slot: 2, originalName: 'poster.jpg',
    mimeType: 'image/jpeg', state: 'PENDING', mediaAssetId: null, expiresAt: new Date('2030-01-01T00:00:00Z') };
  let state = { ...intent };
  const assets = existingAsset ? [structuredClone(existingAsset)] : [];
  const jobs = [];
  const tx = {
    mediaUploadIntent: {
      async findUnique() { return { ...state }; },
      async updateMany({ where, data }) {
        calls.push(['updateMany', where, data]);
        if (state.id !== where.id || state.state !== where.state || state.mediaAssetId !== where.mediaAssetId) return { count: 0 };
        state = { ...state, ...data };
        return { count: 1 };
      },
    },
    anime: { async findUnique({ where }) { return where.id === state.ownerId ? { id: where.id } : null; } },
    subtitle: { async findUnique() { return null; } },
    mediaAsset: {
      async findUnique({ where }) { return assets.find(asset => asset.id === where.id) ?? null; },
      async updateMany({ where, data }) {
        const asset = assets.find(asset => asset.id === where.id && !asset.retiredAt);
        if (!asset) return { count: 0 };
        calls.push(['retire', asset.id]); Object.assign(asset, data); return { count: 1 };
      },
      async create({ data }) {
        if (failAttachment) throw Error('fixture attachment failure');
        calls.push(['asset', data]); const asset = { id: 'asset-1', ...data }; assets.push(asset); return asset;
      },
    },
    mediaObjectCleanup: { async upsert({ create }) { calls.push(['cleanup', create]); jobs.push(create); } },
  };
  const db = {
    anime: tx.anime, subtitle: tx.subtitle,
    mediaUploadIntent: {
      async create({ data }) {
        calls.push(['intent', data]);
        if (state.state !== 'ATTACHED') { state = { ...intent, ...data }; mutateIntent?.(state); }
        return { id: state.id, state: state.state };
      },
      async updateMany({ where, data }) {
        calls.push(['intent-update', where, data]);
        if (where.id !== state.id || state.state !== where.state || state.mediaAssetId !== where.mediaAssetId) return { count: 0 };
        state = { ...state, ...data };
        return { count: 1 };
      },
    },
    async $transaction(callback) {
      const snapshot = structuredClone({ assets, jobs, state });
      try { return await callback(tx); }
      catch (error) { assets.splice(0, assets.length, ...snapshot.assets); jobs.splice(0, jobs.length, ...snapshot.jobs); state = snapshot.state; throw error; }
    },
  };
  const storage = {
    bucket: 'mugisub-media',
    reserveKey: () => intent.objectKey,
    expectedContentType: () => 'image/jpeg',
    async uploadAtKey() { if (failUpload) throw new Error('mock fail'); calls.push(['upload']); },
    async head() { return { sizeBytes: 123, contentType: 'image/jpeg' }; },
  };
  return { db, storage, calls, assets, jobs, state: () => state, service: loadService(db, storage) };
}
const input = { kind: 'posters', filename: 'poster.jpg', body: new Uint8Array([1]), owner: { animeId: 'anime-1' }, slot: 2 };
const now = () => new Date('2029-01-01T00:00:00Z');

test('creates pending intent with owner and upload metadata before sending bytes', async () => {
  const f = fixture();
  await f.service.uploadMediaWithIntent(input, { now });
  const intentCall = f.calls.find(([name]) => name === 'intent')[1];
  assert.deepEqual(
    { ownerType: intentCall.ownerType, ownerId: intentCall.ownerId, kind: intentCall.kind, slot: intentCall.slot, originalName: intentCall.originalName, mimeType: intentCall.mimeType },
    { ownerType: 'Anime', ownerId: 'anime-1', kind: MediaKind.POSTER, slot: 2, originalName: 'poster.jpg', mimeType: 'image/jpeg' },
  );
  assert.ok(f.calls.findIndex(([name]) => name === 'intent') < f.calls.findIndex(([name]) => name === 'upload'));
});

test('attaches verified Neon object transactionally and marks intent attached', async () => {
  const f = fixture();
  const result = await f.service.uploadMediaWithIntent(input, { now });
  assert.equal(result.asset.animeId, 'anime-1');
  assert.equal(result.asset.objectKey, f.state().objectKey);
  assert.equal(f.state().state, 'ATTACHED');
  assert.equal(f.state().mediaAssetId, 'asset-1');
  assert.equal(f.calls.filter(([name]) => name === 'asset').length, 1);
});

test('interrupted upload leaves pending intent with enough recovery metadata', async () => {
  const f = fixture({ failUpload: true });
  await assert.rejects(f.service.uploadMediaWithIntent(input, { now }), error => error.status === 502);
  assert.equal(f.state().state, 'PENDING');
  assert.equal(f.state().ownerType, 'Anime');
  assert.equal(f.state().ownerId, 'anime-1');
  assert.equal(f.state().objectKey, 'posters/00000000-0000-4000-8000-000000000000.jpg');
  assert.equal(f.state().slot, 2);
  assert.equal(f.state().mimeType, 'image/jpeg');
});

test('rejects persisted owner or metadata mismatch without attaching', async () => {
  for (const mutate of [
    state => { state.ownerId = 'other-anime'; },
    state => { state.mimeType = 'image/png'; },
    state => { state.slot = 3; },
    state => { state.kind = MediaKind.BANNER; },
  ]) {
    const f = fixture({ mutateIntent: mutate });
    await assert.rejects(f.service.uploadMediaWithIntent(input, { now }), { status: 503 });
    assert.equal(f.calls.filter(([name]) => name === 'asset').length, 0);
  }
});

test('conditional intent claim prevents duplicate attachment', async () => {
  const f = fixture();
  await f.service.uploadMediaWithIntent(input, { now });
  await assert.rejects(f.service.uploadMediaWithIntent(input, { now }), error => error.status === 503);
  assert.equal(f.calls.filter(([name]) => name === 'asset').length, 1);
});

const existingAsset = { id: 'old-asset', animeId: 'anime-1', kind: MediaKind.POSTER, slot: 2, provider: 'NEON',
  bucket: 'mugisub-media', objectKey: 'posters/10000000-0000-4000-8000-000000000000.jpg', retiredAt: null };

test('replacement retires old media and queues cleanup only after verified bytes in the attachment transaction', async () => {
  const f = fixture({ existingAsset });
  await f.service.uploadMediaWithIntent({ ...input, replaceAssetId: existingAsset.id }, { now });
  assert.ok(f.assets.find(asset => asset.id === existingAsset.id).retiredAt);
  assert.equal(f.assets.find(asset => asset.id === 'asset-1').retiredAt, undefined);
  assert.equal(f.jobs[0].mediaAssetId, existingAsset.id);
  assert.ok(f.calls.findIndex(([name]) => name === 'upload') < f.calls.findIndex(([name]) => name === 'retire'));
});

test('failed replacement upload or attachment preserves the current asset and queues cleanup', async () => {
  for (const failure of [{ failUpload: true }, { failAttachment: true }]) {
    const f = fixture({ existingAsset, ...failure });
    await assert.rejects(f.service.uploadMediaWithIntent({ ...input, replaceAssetId: existingAsset.id }, { now }));
    assert.equal(f.assets.length, 1);
    assert.equal(f.assets[0].retiredAt, null);
    assert.deepEqual(f.jobs, []);
    assert.equal(f.state().state, 'PENDING');
  }
});

test('failed replacement attachment attempts immediate cleanup and reports a queued retry', async () => {
  let cleanupAttempts = 0;
  const f = fixture({ existingAsset, failAttachment: true });
  f.service = loadService(f.db, f.storage, async (db, storage, at, limit) => {
    cleanupAttempts++;
    assert.equal(db, f.db);
    assert.equal(storage, f.storage);
    assert.equal(limit, 1);
    return [{ id: 'intent-1', status: 'retry_scheduled' }];
  });
  await assert.rejects(
    f.service.uploadMediaWithIntent({ ...input, replaceAssetId: existingAsset.id }, { now }),
    error => error.status === 503 && /cleanup failed and a retry is queued/.test(error.message),
  );
  assert.equal(cleanupAttempts, 1);
  assert.equal(f.assets.length, 1);
  assert.equal(f.assets[0].retiredAt, null);
  assert.equal(f.jobs.length, 0);
});

test('replacement cannot retire another owner, slot, kind, or an already retired asset', async () => {
  for (const mismatch of [{ animeId: 'other' }, { slot: 1 }, { kind: MediaKind.BANNER }, { retiredAt: new Date() }]) {
    const f = fixture({ existingAsset: { ...existingAsset, ...mismatch } });
    await assert.rejects(f.service.uploadMediaWithIntent({ ...input, replaceAssetId: existingAsset.id }, { now }));
    assert.equal(f.calls.some(([name]) => name === 'retire'), false);
    assert.equal(f.jobs.length, 0);
  }
});

function directFixture({ sourceChanges = {}, stagedSize = 12, invalidContent = false } = {}) {
  const f = fixture({ existingAsset });
  const source = { id: 'direct-intent', bucket: 'mugisub-media', objectKey: existingAsset.objectKey.replace('10000000', '20000000'),
    kind: MediaKind.POSTER, ownerType: 'DirectAnime', ownerId: 'anime-1', slot: 2, originalName: 'poster.jpg', mimeType: 'image/jpeg',
    state: 'PENDING', mediaAssetId: null, expiresAt: new Date('2030-01-01'), ...sourceChanges };
  f.db.mediaUploadIntent.findUnique = async () => source;
  f.storage.maxUploadBytes = () => 10 * 1024 ** 2;
  f.storage.signedUploadUrl = async key => { f.calls.push(['sign', key]); return { url: 'https://storage.example.test/staging', headers: { 'Content-Type': 'image/jpeg' } }; };
  const head = f.storage.head;
  f.storage.head = async key => key === source.objectKey ? { sizeBytes: stagedSize, contentType: source.mimeType } : head(key);
  f.storage.copyUploaded = async (from, to) => { f.calls.push(['copy', from, to]); };
  f.storage.inspectUploaded = async key => {
    f.calls.push(['inspect', key]);
    if (invalidContent) throw new NeonStorageError('INVALID_INPUT');
    return { sizeBytes: 12, contentType: 'image/jpeg' };
  };
  return { ...f, source };
}

test('direct upload reserves a recoverable staging intent before signing, without retiring current media', async () => {
  const f = directFixture();
  const result = await f.service.beginDirectMediaUpload({ ...input, sizeBytes: 12 }, { now });
  assert.equal(result.intentId, 'intent-1');
  const saved = f.calls.find(([name]) => name === 'intent')[1];
  assert.equal(saved.ownerType, 'DirectAnime');
  assert.equal(saved.state, 'PENDING');
  assert.ok(saved.expiresAt.getTime() >= now().getTime() + 2 * 60 * 60 * 1000);
  assert.ok(f.calls.findIndex(([name]) => name === 'intent') < f.calls.findIndex(([name]) => name === 'sign'));
  assert.equal(f.assets[0].retiredAt, null);
});

test('direct completion copies to a different key and validates it before atomic replacement', async () => {
  const f = directFixture();
  const result = await f.service.completeDirectMediaUpload(f.source.id, existingAsset.id, { now });
  const copy = f.calls.find(([name]) => name === 'copy');
  assert.equal(copy[1], f.source.objectKey);
  assert.notEqual(copy[1], copy[2]);
  assert.equal(result.asset.objectKey, copy[2]);
  assert.ok(f.calls.findIndex(([name]) => name === 'copy') < f.calls.findIndex(([name]) => name === 'inspect'));
  assert.ok(f.calls.findIndex(([name]) => name === 'inspect') < f.calls.findIndex(([name]) => name === 'retire'));
  assert.equal(f.source.state, 'PENDING'); // staging key remains eligible for existing expiry cleanup
});

test('direct completion rejects expired, wrong-bucket, and non-direct intents without copying', async () => {
  for (const sourceChanges of [{ expiresAt: now() }, { bucket: 'other-bucket' }, { ownerType: 'Anime' }, { state: 'CLEANED' }]) {
    const f = directFixture({ sourceChanges });
    await assert.rejects(f.service.completeDirectMediaUpload(f.source.id, existingAsset.id, { now }), { status: 409 });
    assert.equal(f.calls.some(([name]) => name === 'copy'), false);
    assert.equal(f.assets[0].retiredAt, null);
  }
});

test('oversized staging or invalid copied content never retires existing media', async () => {
  for (const options of [{ stagedSize: 11 * 1024 ** 2 }, { invalidContent: true }]) {
    const f = directFixture(options);
    await assert.rejects(f.service.completeDirectMediaUpload(f.source.id, existingAsset.id, { now }), { status: 413 });
    assert.equal(f.assets[0].retiredAt, null);
    assert.equal(f.jobs.length, 0);
  }
});
