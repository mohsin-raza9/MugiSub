import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  classifySubtitle, createCloudinaryProvider, makeManifest, runMigration, runDryRun, authenticateJournal, verifyJournal, writeJournalAtomic, readJournal,
} from '../scripts/legacy-cloudinary-migration.mjs';

const cloud = 'fixture-cloud';
const oldUrl = `https://res.cloudinary.com/${cloud}/raw/upload/v123/old/path/subtitle.srt`;
const row = { id: 'subtitle-1', fileUrl: oldUrl };
const journalSecret = 'a-test-only-secret-with-more-than-32-bytes';
const bytes = Buffer.from('1\n00:00:00,000 --> 00:00:01,000\nFixture\n');

function fixture({ failRename = false, failDb = 0, failFinal = false, staleOld = false, badSigned = false } = {}) {
  const values = new Map([[row.id, row.fileUrl]]);
  const calls = { rename: 0, replace: 0, fetch: 0 };
  const events = [];
  const manifest = makeManifest([row], cloud);
  const target = `https://res.cloudinary.com/${cloud}/raw/authenticated/${manifest.items[0].targetPublicId}`;
  let converted = false;
  let journal = [];
  let dbFailuresRemaining = failDb;
  const provider = {
    async inspect() { return { state: converted ? 'authenticated' : 'public' }; },
    targetUrl: () => target,
    signedUrl: () => target + '?signed-fixture',
    async fetchFile(url) {
      calls.fetch++;
      if (url === oldUrl) return converted && !staleOld ? { status: 404 } : { status: 200, bytes };
      if (url === target) return { status: 401 };
      if (url === target + '?signed-fixture') {
        return converted && !badSigned && !(failFinal && values.get(row.id) === target)
          ? { status: 200, bytes } : { status: 404 };
      }
      assert.fail('Unexpected fixture URL');
    },
    async rename(from, to) {
      calls.rename++;
      if (failRename) throw new Error('private provider detail');
      assert.equal(from, 'old/path/subtitle.srt');
      assert.equal(to, manifest.items[0].targetPublicId);
      converted = true;
      return { public_id: to, type: 'authenticated', resource_type: 'raw' };
    },
  };
  const database = {
    async transaction(callback) { return callback(this); },
    async get(id) { return values.get(id); },
    async replace(id, oldValue, newValue) {
      calls.replace++;
      if (dbFailuresRemaining > 0) {
        dbFailuresRemaining--;
        throw new Error('private database detail');
      }
      assert.equal(values.get(id), oldValue);
      values.set(id, newValue);
      return 1;
    },
  };
  const run = (options = {}) => runMigration({ manifest, database, provider, journalSecret, persistJournal: async (payload) => { journal = structuredClone(payload.entries); }, report: (event) => events.push(event), ...options });
  return { calls, events, manifest, run, values, target, journal: () => journal };
}

test('manifest detects legacy, malformed, external, authenticated and duplicate assets without serializing credentials', () => {
  const manifest = makeManifest([
    row, { id: 'subtitle-2', fileUrl: oldUrl },
    { id: 'external', fileUrl: 'https://other.example/subtitle.srt' },
    { id: 'malformed', fileUrl: 'https://user:private-password@res.cloudinary.com/fixture-cloud/raw/upload/a.srt' },
    { id: 'unsupported', fileUrl: `https://res.cloudinary.com/${cloud}/image/upload/a.png` },
    { id: 'authenticated', fileUrl: `https://res.cloudinary.com/${cloud}/raw/authenticated/admin_upload/subtitles/00000000-0000-0000-0000-000000000000.srt` },
    { id: 'wrong-cloud', fileUrl: 'https://res.cloudinary.com/other-cloud/raw/authenticated/admin_upload/subtitles/00000000-0000-0000-0000-000000000000.srt' },
  ], cloud);
  const byId = Object.fromEntries(manifest.items.map((item) => [item.id, item]));
  assert.equal(byId['subtitle-1'].kind, 'legacy');
  assert.deepEqual(byId['subtitle-1'].duplicateIds, ['subtitle-2']);
  assert.equal(byId.external.kind, 'non-cloudinary');
  assert.equal(byId.malformed.kind, 'malformed');
  assert.equal(byId.unsupported.kind, 'unsupported');
  assert.equal(byId.authenticated.kind, 'authenticated');
  assert.equal(byId['wrong-cloud'].kind, 'unsupported');
  assert.ok(!JSON.stringify(manifest).includes('private-password'));
  assert.equal(classifySubtitle({ fileUrl: 'not-a-url' }, cloud).kind, 'malformed');
});

test('source URLs classify against source cloud while authenticated URLs target destination cloud', () => {
  const sourceCloud = 'doetqiwsa';
  const destinationCloud = 'uvudkkhl';
  const records = [
    { id: 'legacy-versioned', fileUrl: `https://res.cloudinary.com/${sourceCloud}/raw/upload/v123/subtitles/one.srt` },
    { id: 'legacy-unversioned', fileUrl: `https://res.cloudinary.com/${sourceCloud}/raw/upload/subtitles/two.ass` },
    { id: 'legacy-uppercase-extension', fileUrl: `https://res.cloudinary.com/${sourceCloud}/raw/upload/v9/three.VTT` },
  ];
  const manifest = makeManifest(records, sourceCloud, destinationCloud);
  assert.deepEqual(manifest.items.map((item) => item.kind), ['legacy', 'legacy', 'legacy']);
  assert.ok(manifest.items.every((item) => item.targetPublicId.startsWith('admin_upload/subtitles/')));
  const authenticatedUrl = `https://res.cloudinary.com/${destinationCloud}/raw/authenticated/${manifest.items[0].targetPublicId}`;
  assert.equal(classifySubtitle({ fileUrl: authenticatedUrl }, sourceCloud, destinationCloud).kind, 'authenticated');
  assert.equal(classifySubtitle({ fileUrl: authenticatedUrl }, sourceCloud, sourceCloud).kind, 'unsupported');
});

test('default dry run never calls provider or database mutation methods', async () => {
  const item = fixture();
  const outcomes = await item.run();
  assert.equal(outcomes[0].outcome, 'planned');
  assert.equal(item.calls.rename, 0);
  assert.equal(item.calls.replace, 0);
  assert.equal(item.calls.fetch, 0);
});

test('conversion and authenticated delivery checks precede database update', async () => {
  const item = fixture();
  const outcomes = await item.run({ apply: true });
  assert.equal(outcomes[0].outcome, 'updated');
  assert.equal(item.values.get(row.id), item.target);
  assert.equal(item.calls.rename, 1);
  assert.equal(item.calls.replace, 1);
  assert.ok(item.events.some((entry) => entry.state === 'delivery-verified'));
  assert.ok(item.events.some((entry) => entry.state === 'complete'));
});

test('provider conversion failure prevents database writes and reports sanitized failure', async () => {
  const item = fixture({ failRename: true });
  const outcomes = await item.run({ apply: true });
  assert.equal(outcomes[0].outcome, 'unresolved');
  assert.equal(item.calls.replace, 0);
  assert.equal(item.values.get(row.id), oldUrl);
  assert.ok(!JSON.stringify(item.events).includes('private provider detail'));
});

test('database failure after conversion is journaled and a retry resumes without another rename', async () => {
  const item = fixture({ failDb: 1 });
  const first = await item.run({ apply: true });
  assert.equal(first[0].outcome, 'unresolved');
  assert.equal(item.values.get(row.id), oldUrl);
  assert.ok(item.events.some((entry) => entry.state === 'provider-converted'));
  assert.ok(!JSON.stringify(item.events).includes('private database detail'));
  const prior = [...item.events];
  const second = await item.run({ apply: true, previousEvents: prior });
  assert.equal(second[0].outcome, 'updated');
  assert.equal(item.calls.rename, 1);
  assert.equal(item.values.get(row.id), item.target);
});

test('stale public CDN response or failed signed delivery blocks database updates', async () => {
  for (const options of [{ staleOld: true }, { badSigned: true }]) {
    const item = fixture(options);
    const outcomes = await item.run({ apply: true });
    assert.equal(outcomes[0].outcome, 'unresolved');
    assert.equal(item.calls.replace, 0);
    assert.equal(item.values.get(row.id), oldUrl);
  }
});

test('post-update verification failure is surfaced without hiding the changed reference', async () => {
  const item = fixture({ failFinal: true });
  const outcomes = await item.run({ apply: true });
  assert.equal(outcomes[0].outcome, 'unresolved');
  assert.ok(item.events.some((entry) => entry.state === 'unresolved'));
  assert.equal(item.values.get(row.id), item.target);
  assert.ok(item.events.some((entry) => entry.state === 'unresolved'));
});

test('duplicate references convert once and update each database row', async () => {
  const item = fixture();
  const second = { id: 'subtitle-2', fileUrl: oldUrl };
  item.manifest.items = makeManifest([row, second], cloud).items;
  item.values.set(second.id, oldUrl);
  const outcomes = await item.run({ apply: true });
  assert.deepEqual(outcomes.map((entry) => entry.outcome), ['updated', 'updated']);
  assert.equal(item.calls.rename, 1);
  assert.equal(item.calls.replace, 2);
});

test('Cloudinary adapter sends a guarded raw rename with type conversion and invalidation', async () => {
  const requests = [];
  const secret = 'fixture-only-secret';
  const provider = createCloudinaryProvider({ cloudName: cloud, apiKey: 'fixture-key', apiSecret: secret,
    async fetchImpl(url, options) {
      requests.push({ url, options });
      return new Response(JSON.stringify({ public_id: 'dest.srt', type: 'authenticated', resource_type: 'raw' }), { status: 200 });
    },
  });
  assert.equal((await provider.rename('source.srt', 'dest.srt')).type, 'authenticated');
  assert.equal(requests[0].url, `https://api.cloudinary.com/v1_1/${cloud}/raw/rename`);
  const form = requests[0].options.body;
  assert.equal(form.get('type'), 'upload');
  assert.equal(form.get('to_type'), 'authenticated');
  assert.equal(form.get('overwrite'), 'false');
  assert.equal(form.get('invalidate'), 'true');
  const expected = createHash('sha256').update('admin_upload/subtitles/00000000-0000-0000-0000-000000000000.srt' + secret)
    .digest('base64url').slice(0, 8);
  assert.ok(provider.signedUrl(`https://res.cloudinary.com/${cloud}/raw/authenticated/admin_upload/subtitles/00000000-0000-0000-0000-000000000000.srt`).includes(`s--${expected}--`));
  assert.ok(!JSON.stringify(requests.map(({ url }) => url)).includes(secret));
});

test('read-only dry run leaves filesystem unchanged and prints counts only', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'mugisub-dry-'));
  try {
    const before = readdirSync(directory);
    const lines = [];
    const counts = await runDryRun({ records: [row, { id: 'duplicate', fileUrl: oldUrl }, { id: 'bad', fileUrl: 'invalid' }], cloudName: cloud, stdout: (line) => lines.push(line) });
    assert.deepEqual(readdirSync(directory), before);
    assert.equal(counts.eligible, 2);
    assert.equal(counts.uniqueAssets, 1);
    assert.equal(counts.duplicateReferences, 1);
    assert.equal(counts.malformed, 1);
    assert.ok(!lines.join('').includes(oldUrl));
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('HMAC journal rejects tampering, malformed state and missing secret', () => {
  const payload = { version: 1, entries: [{ assetKey: 'fixture', state: 'source-hashed', sha256: 'abc' }] };
  const envelope = authenticateJournal(payload, journalSecret);
  assert.deepEqual(verifyJournal(envelope, journalSecret), payload);
  assert.throws(() => verifyJournal({ ...envelope, payload: { version: 1, entries: [] } }, journalSecret));
  assert.throws(() => verifyJournal({ ...envelope, signature: '0'.repeat(64) }, journalSecret));
  assert.throws(() => authenticateJournal({ version: 2, entries: [] }, journalSecret));
  assert.throws(() => verifyJournal(envelope, 'short'));
});

test('atomic journal persists a signed document and cleans failed temporary writes', () => {
  const directory = mkdtempSync(join(tmpdir(), 'mugisub-journal-'));
  const path = join(directory, 'journal.json');
  try {
    const payload = { version: 1, entries: [{ assetKey: 'fixture', state: 'complete' }] };
    writeJournalAtomic(path, payload, journalSecret);
    assert.deepEqual(readJournal(path, journalSecret), payload);
    assert.deepEqual(readdirSync(directory), ['journal.json']);
    assert.throws(() => writeJournalAtomic(path, payload, journalSecret, { renameSync: () => { throw new Error('fixture failure'); } }));
    assert.deepEqual(readdirSync(directory), ['journal.json']);
    assert.deepEqual(readJournal(path, journalSecret), payload);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

test('a crash after rename but before journal write is reconciled from provider state', async () => {
  const item = fixture();
  await assert.rejects(item.run({ apply: true, persistJournal: async (payload) => {
    if (payload.entries.some((entry) => entry.state === 'provider-converted')) throw new Error('simulated journal crash');
  } }));
  assert.equal(item.calls.rename, 1);
  assert.equal(item.calls.replace, 0);
  const recovered = await item.run({ apply: true, previousEvents: item.events });
  assert.equal(recovered[0].outcome, 'updated');
  assert.equal(item.calls.rename, 1);
  const retry = await item.run({ apply: true, previousEvents: item.journal() });
  assert.equal(retry[0].outcome, 'already-updated');
  assert.equal(item.calls.rename, 1);
});

test('missing journal secret blocks apply before provider or database access', async () => {
  const item = fixture();
  await assert.rejects(item.run({ apply: true, journalSecret: undefined }));
  assert.equal(item.calls.rename, 0);
  assert.equal(item.calls.replace, 0);
});
