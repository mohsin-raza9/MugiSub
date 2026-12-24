import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function load(file, imports) {
  const source = readFileSync(new URL('../src/lib/' + file, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => imports[name] ?? assert.fail('Unexpected import ' + name), mod, mod.exports);
  return mod.exports;
}
const now = new Date('2030-01-01T00:00:00Z');

function expiredFixture({ active = false, deletionFails = false, claimFails = false } = {}) {
  const calls = [];
  const intent = { id: 'intent-1', bucket: 'bucket', objectKey: 'posters/object', attempts: 0, state: 'PENDING', mediaAssetId: null, expiresAt: new Date(now.getTime() - 1000), nextAttemptAt: null };
  let claimed = false;
  const tx = {
    $queryRaw: async (strings, ...values) => { calls.push(['lock', values[0]]); },
    mediaUploadIntent: {
      findUnique: async () => ({ ...intent }),
      updateMany: async ({ data }) => { calls.push(['finalize', data]); Object.assign(intent, data); return { count: 1 }; },
    },
    mediaAsset: { count: async () => active ? 1 : 0 },
  };
  const db = {
    mediaUploadIntent: {
      findMany: async () => [{ id: intent.id, bucket: intent.bucket, objectKey: intent.objectKey, attempts: intent.attempts }],
      updateMany: async ({ data }) => {
        calls.push(['claim', data]);
        if (claimFails) return { count: 0 };
        if (data.attempts?.increment) {
          if (claimed) return { count: 0 };
          claimed = true;
          intent.attempts += data.attempts.increment;
        }
        Object.assign(intent, data);
        return { count: 1 };
      },
    },
    $transaction: async fn => fn(tx),
  };
  const storage = { remove: async key => { calls.push(['remove', key]); if (deletionFails) throw new Error('storage detail'); } };
  const worker = load('media-object-cleanup-worker.ts', {
    '@/lib/prisma': { prisma: db },
    '@/lib/neon-object-storage': { createNeonObjectStorage: () => storage },
    '@/lib/media-object-lock': { lockMediaObject: async (transaction, bucket, key) => transaction.$queryRaw`lock ${bucket + '\0' + key}` },
  });
  return { calls, db, storage, worker, intent };
}

test('expired orphan intent is leased, locked, deleted and finalized once', async () => {
  const f = expiredFixture();
  const [result] = await f.worker.processExpiredUploadIntents(f.db, f.storage, now);
  assert.equal(result.status, 'cleaned');
  assert.ok(f.calls.some(call => call[0] === 'lock'));
  assert.ok(f.calls.some(call => call[0] === 'remove'));
  assert.equal(f.intent.state, 'CLEANED');
  assert.equal(f.intent.nextAttemptAt, null);
});

test('active object reference preserves the object and finalizes intent', async () => {
  const f = expiredFixture({ active: true });
  const [result] = await f.worker.processExpiredUploadIntents(f.db, f.storage, now);
  assert.equal(result.status, 'active_reference_preserved');
  assert.equal(f.calls.some(call => call[0] === 'remove'), false);
  assert.equal(f.intent.state, 'CLEANED');
});

test('failed object deletion remains pending with a retry time', async () => {
  const f = expiredFixture({ deletionFails: true });
  const [result] = await f.worker.processExpiredUploadIntents(f.db, f.storage, now);
  assert.equal(result.status, 'retry_scheduled');
  assert.equal(f.intent.state, 'PENDING');
  assert.ok(f.intent.nextAttemptAt > now);
  assert.equal(f.intent.lastErrorCode, 'UPLOAD_INTENT_CLEANUP_FAILED');
});

test('concurrent claimant skips an already leased expired intent', async () => {
  const f = expiredFixture({ claimFails: true });
  const [result] = await f.worker.processExpiredUploadIntents(f.db, f.storage, now);
  assert.equal(result.status, 'claimed_elsewhere');
  assert.equal(f.calls.some(call => call[0] === 'remove'), false);
});

function loadRoute() {
  const source = readFileSync(new URL('../src/app/api/cron/media-cleanup/route.ts', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText;
  const calls = [];
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (name === 'node:crypto') return { timingSafeEqual: (left, right) => left.equals(right) };
    if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
    if (name === '@/lib/media-object-cleanup-worker') return {
      processExpiredUploadIntents: async () => { calls.push('intents'); return [{ status: 'cleaned' }, { status: 'retry_scheduled' }]; },
      processMediaCleanupJobs: async () => { calls.push('objects'); return [{ status: 'deleted' }]; },
    };
    assert.fail('Unexpected import ' + name);
  }, mod, mod.exports);
  return { ...mod.exports, calls };
}

test('scheduled endpoint rejects missing/wrong secret and summarizes authorized work', async () => {
  const previous = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-secret-value-123';
  try {
    const route = loadRoute();
    assert.equal((await route.GET(new Request('http://localhost/api/cron/media-cleanup'))).status, 401);
    assert.equal((await route.GET(new Request('http://localhost/api/cron/media-cleanup', { headers: { Authorization: 'Bearer incorrect-secret-value' } }))).status, 401);
    const response = await route.GET(new Request('http://localhost/api/cron/media-cleanup', { headers: { Authorization: 'Bearer test-secret-value-123' } }));
    assert.equal(response.status, 200);
    assert.deepEqual(route.calls, ['intents', 'objects']);
    const body = await response.json();
    assert.equal(body.expiredUploadIntents.cleaned, 1);
    assert.equal(body.expiredUploadIntents.retryScheduled, 1);
    assert.equal(body.objectCleanup.cleaned, 1);
  } finally {
    if (previous === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previous;
  }
});
