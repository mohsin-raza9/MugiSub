import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { openSync, closeSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const digest = (value) => createHash('sha256').update(value).digest('hex');
const safeId = /^[A-Za-z0-9_-]+$/;
const legacyPath = /^\/([^/]+)\/raw\/upload\/(?:v\d+\/)?((?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(srt|ass|vtt))$/i;
const convertedPath = /^\/([^/]+)\/raw\/authenticated\/admin_upload\/subtitles\/[a-f0-9-]{36}\.(srt|ass|vtt)$/;

export function canonicalJournal(payload) {
  const stable = (value) => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])])) : value;
  return JSON.stringify(stable(payload));
}

export function authenticateJournal(payload, secret) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) throw new Error('Journal secret must contain at least 32 bytes');
  if (!payload || payload.version !== 1 || !Array.isArray(payload.entries) || payload.entries.some((entry) =>
    !entry || typeof entry.assetKey !== 'string' || !['source-hashed', 'provider-converted', 'delivery-verified', 'database-updated', 'complete', 'unresolved'].includes(entry.state))) {
    throw new Error('Malformed journal payload');
  }
  const signature = createHmac('sha256', secret).update(canonicalJournal(payload)).digest();
  return { payload, signature: signature.toString('hex') };
}

export function verifyJournal(envelope, secret) {
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) throw new Error('Journal secret must contain at least 32 bytes');
  if (!envelope || !envelope.payload || typeof envelope.signature !== 'string' || !/^[a-f0-9]{64}$/.test(envelope.signature)) throw new Error('Malformed journal envelope');
  const expected = createHmac('sha256', secret).update(canonicalJournal(envelope.payload)).digest();
  const actual = Buffer.from(envelope.signature, 'hex');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Journal authentication failed');
  authenticateJournal(envelope.payload, secret);
  return envelope.payload;
}

export function writeJournalAtomic(path, payload, secret, io = {}) {
  const write = io.writeFileSync ?? writeFileSync;
  const rename = io.renameSync ?? renameSync;
  const unlink = io.unlinkSync ?? unlinkSync;
  const open = io.openSync ?? openSync;
  const close = io.closeSync ?? closeSync;
  const temp = `${path}.${process.pid}.${randomBytes(12).toString('hex')}.tmp`;
  const envelope = authenticateJournal(payload, secret);
  let fd;
  try {
    fd = open(temp, 'wx', 0o600);
    write(fd, JSON.stringify(envelope));
    close(fd); fd = undefined;
    rename(temp, path);
  } catch {
    if (fd !== undefined) { try { close(fd); } catch {} }
    try { unlink(temp); } catch {}
    throw new Error('Journal write failed; migration state requires reconciliation');
  }
}

export function readJournal(path, secret) {
  try { return verifyJournal(JSON.parse(readFileSync(path, 'utf8')), secret); }
  catch { throw new Error('Journal is invalid or unauthenticated'); }
}

export async function runDryRun({ records, cloudName, sourceCloudName = cloudName, stdout = (line) => process.stdout.write(line + '\n') }) {
  const manifest = makeManifest(records, sourceCloudName, cloudName);
  const counts = { records: manifest.items.length, eligible: 0, uniqueAssets: 0, duplicateReferences: 0, unsupported: 0, malformed: 0, manual: 0 };
  const assets = new Set();
  for (const item of manifest.items) {
    if (item.kind === 'legacy') { counts.eligible++; assets.add(item.assetKey); }
    if (item.kind === 'unsupported' || item.kind === 'non-cloudinary') counts.unsupported++;
    if (item.kind === 'malformed') counts.malformed++;
    if (item.kind !== 'legacy' && item.kind !== 'authenticated') counts.manual++;
  }
  counts.uniqueAssets = assets.size;
  counts.duplicateReferences = counts.eligible - counts.uniqueAssets;
  stdout(JSON.stringify(counts));
  return counts;
}

export function classifySubtitle(record, sourceCloudName, destinationCloudName = sourceCloudName) {
  const fileUrl = record.fileUrl;
  if (typeof fileUrl !== 'string' || !fileUrl) return { kind: 'malformed', reason: 'missing URL' };
  let url;
  try { url = new URL(fileUrl); } catch { return { kind: 'malformed', reason: 'invalid URL' }; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.port) {
    return { kind: 'malformed', reason: 'URL has unsupported components' };
  }
  if (url.hostname !== 'res.cloudinary.com') return { kind: 'non-cloudinary', reason: 'external storage' };
  const converted = convertedPath.exec(url.pathname);
  if (converted && converted[1] === destinationCloudName) return { kind: 'authenticated', reason: 'already authenticated' };
  const match = legacyPath.exec(url.pathname);
  if (!match || !safeId.test(sourceCloudName) || match[1] !== sourceCloudName) {
    return { kind: 'unsupported', reason: 'unrecognized Cloudinary asset' };
  }
  const sourcePublicId = match[2];
  const hash = digest(`${sourceCloudName}/raw/upload/${sourcePublicId}`);
  const uuid = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-${hash.slice(12, 16)}-${hash.slice(16, 20)}-${hash.slice(20, 32)}`;
  return {
    kind: 'legacy', sourcePublicId, sourceUrl: fileUrl,
    targetPublicId: `admin_upload/subtitles/${uuid}.${match[3].toLowerCase()}`,
    assetKey: hash,
  };
}

export function makeManifest(records, sourceCloudName, destinationCloudName = sourceCloudName) {
  if (!safeId.test(sourceCloudName) || !safeId.test(destinationCloudName)) throw new Error('Invalid cloud name');
  const seenIds = new Set();
  const items = records.map(({ id, fileUrl }) => {
    if (typeof id !== 'string' || seenIds.has(id)) throw new Error('Duplicate or invalid database ID');
    seenIds.add(id);
    const classification = classifySubtitle({ fileUrl }, sourceCloudName, destinationCloudName);
    // Retain only validated legacy URLs. A malformed URL may embed credentials.
    return { id, ...(classification.kind === 'legacy' ? { fileUrl } : {}), ...classification };
  }).sort((a, b) => a.id.localeCompare(b.id));
  const groups = new Map();
  for (const item of items.filter((entry) => entry.kind === 'legacy')) {
    const group = groups.get(item.assetKey) ?? [];
    group.push(item.id);
    groups.set(item.assetKey, group);
  }
  for (const item of items) item.duplicateIds = item.kind === 'legacy' ? groups.get(item.assetKey).filter((id) => id !== item.id) : [];
  return { formatVersion: 1, sourceCloudName, cloudName: destinationCloudName, items };
}

function event(report, entry) {
  // Never include provider errors, HTTP bodies, URLs, API parameters, or secrets.
  report(entry);
}

export async function runMigration({ manifest, database, provider, apply = false, report = () => {}, previousEvents = [], journalSecret, persistJournal = () => {} }) {
  if (manifest.formatVersion !== 1 || !safeId.test(manifest.sourceCloudName ?? manifest.cloudName) || !safeId.test(manifest.cloudName)) throw new Error('Invalid manifest');
  if (apply && (!journalSecret || Buffer.byteLength(journalSecret, 'utf8') < 32)) throw new Error('Journal secret must contain at least 32 bytes');
  const outcomes = [];
  const journal = { version: 1, entries: [...previousEvents] };
  let journalFailure = false;
  const save = async (entry) => {
    journal.entries.push(entry);
    try { await persistJournal(journal); }
    catch { journalFailure = true; throw new Error('Journal write failed; inspect provider state before retry'); }
    report(entry);
  };
  const groups = new Map();
  for (const item of manifest.items) {
    if (item.kind !== 'legacy') { outcomes.push({ id: item.id, outcome: item.kind, reason: item.reason }); continue; }
    const group = groups.get(item.assetKey) ?? [];
    group.push(item); groups.set(item.assetKey, group);
  }
  for (const [assetKey, rows] of groups) {
    const source = rows[0];
    if (rows.some((row) => row.sourceUrl !== source.sourceUrl || row.targetPublicId !== source.targetPublicId)) {
      for (const row of rows) outcomes.push({ id: row.id, outcome: 'unresolved', reason: 'ambiguous duplicate asset' });
      continue;
    }
    if (!apply) { for (const row of rows) outcomes.push({ id: row.id, outcome: 'planned' }); continue; }
    try {
      const targetUrl = provider.targetUrl(source.targetPublicId);
      const state = await provider.inspect(source.sourcePublicId, source.targetPublicId);
      if (!state || !['public', 'authenticated', 'missing', 'conflict'].includes(state.state)) throw new Error('ambiguous provider state');
      if (state.state === 'conflict') throw new Error('conflicting provider assets');
      let sourceHash = journal.entries.find((entry) => entry.assetKey === assetKey && entry.state === 'source-hashed')?.sha256;
      if (state.state === 'public') {
        if (!sourceHash) {
          const old = await provider.fetchFile(source.sourceUrl);
          if (old.status !== 200 || !old.bytes) throw new Error('source unavailable');
          sourceHash = digest(old.bytes);
          await save({ assetKey, state: 'source-hashed', sha256: sourceHash });
        }
        const renamed = await provider.rename(source.sourcePublicId, source.targetPublicId);
        if (renamed.public_id !== source.targetPublicId || renamed.type !== 'authenticated' || renamed.resource_type !== 'raw') throw new Error('invalid provider response');
        await save({ assetKey, state: 'provider-converted' });
      } else if (state.state === 'authenticated') {
        if (!sourceHash) {
          const recovered = await provider.fetchFile(provider.signedUrl(targetUrl));
          if (recovered.status !== 200 || !recovered.bytes) throw new Error('cannot verify authenticated asset bytes');
          sourceHash = digest(recovered.bytes);
          await save({ assetKey, state: 'source-hashed', sha256: sourceHash });
        }
      } else throw new Error('both provider assets are missing');
      const signed = await provider.fetchFile(provider.signedUrl(targetUrl));
      if (signed.status !== 200 || !signed.bytes || digest(signed.bytes) !== sourceHash) throw new Error('signed delivery verification failed');
      const [old, unsigned] = await Promise.all([provider.fetchFile(source.sourceUrl), provider.fetchFile(targetUrl)]);
      if (![401, 403, 404].includes(old.status) || ![401, 403, 404].includes(unsigned.status)) throw new Error('public access remains');
      await save({ assetKey, state: 'delivery-verified' });
      for (const row of rows) {
        const current = await database.get(row.id);
        if (current === targetUrl) { outcomes.push({ id: row.id, outcome: 'already-updated' }); continue; }
        if (current !== row.fileUrl) throw new Error('database reference changed');
      }
      await database.transaction(async (tx) => {
        for (const row of rows) {
          const current = await tx.get(row.id);
          if (current === targetUrl) continue;
          if (current !== row.fileUrl || await tx.replace(row.id, row.fileUrl, targetUrl) !== 1) throw new Error('database compare-and-swap failed');
        }
      });
      for (const row of rows) if (!outcomes.some((entry) => entry.id === row.id)) outcomes.push({ id: row.id, outcome: 'updated' });
      await save({ assetKey, state: 'database-updated' });
      const final = await provider.fetchFile(provider.signedUrl(targetUrl));
      if (final.status !== 200 || !final.bytes || digest(final.bytes) !== sourceHash) throw new Error('post-update delivery verification failed');
      await save({ assetKey, state: 'complete' });
    } catch (error) {
      if (journalFailure) throw new Error('Journal write failed; inspect provider state before retry');
      const reason = error.message.includes('ambiguous') || error.message.includes('conflicting') ? 'conflicting provider state; manual investigation required' : 'conversion, journal, or database recovery required';
      await save({ assetKey, state: 'unresolved', reason });
      for (const row of rows) {
        const existing = outcomes.find((entry) => entry.id === row.id);
        if (existing) { existing.outcome = 'unresolved'; existing.reason = reason; existing.referenceUpdated = true; }
        else outcomes.push({ id: row.id, outcome: 'unresolved', reason });
      }
    }
  }
  return outcomes.sort((a, b) => a.id.localeCompare(b.id));
}

export function createCloudinaryProvider({ cloudName, apiKey, apiSecret, fetchImpl = fetch }) {
  if (!safeId.test(cloudName) || !apiKey || !apiSecret) throw new Error('Cloudinary configuration is incomplete');
  const prefix = `https://res.cloudinary.com/${cloudName}/raw/authenticated/`;
  return {
    async inspect(sourcePublicId, targetPublicId) {
      const lookup = async (type, publicId) => {
        const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/resources/raw/${type}/${encodeURIComponent(publicId)}`;
        const response = await fetchImpl(endpoint, {
          headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` },
          redirect: 'error', signal: AbortSignal.timeout(30000),
        });
        if (response.status === 404) return false;
        if (!response.ok) throw new Error('Provider metadata lookup failed');
        const asset = await response.json();
        if (asset.public_id !== publicId || asset.type !== type || asset.resource_type !== 'raw') throw new Error('Invalid provider metadata');
        return true;
      };
      const source = await lookup('upload', sourcePublicId);
      const target = await lookup('authenticated', targetPublicId);
      return { state: source && target ? 'conflict' : source ? 'public' : target ? 'authenticated' : 'missing' };
    },
    targetUrl: (publicId) => prefix + publicId,
    signedUrl: (url) => {
      if (!url.startsWith(prefix)) throw new Error('Unknown authenticated path');
      const path = url.slice(prefix.length);
      if (!/^admin_upload\/subtitles\/[a-f0-9-]{36}\.(srt|ass|vtt)$/.test(path)) throw new Error('Unknown authenticated path');
      const signature = createHash('sha256').update(path + apiSecret).digest('base64url').slice(0, 8);
      return `${prefix}s--${signature}--/${path}`;
    },
    async fetchFile(url) {
      const response = await fetchImpl(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(30000) });
      if (response.status !== 200) return { status: response.status };
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > 16 * 1024 * 1024) throw new Error('Asset exceeds verification limit');
      return { status: response.status, bytes };
    },
    async rename(fromPublicId, toPublicId) {
      const fields = {
        from_public_id: fromPublicId, to_public_id: toPublicId,
        type: 'upload', to_type: 'authenticated', overwrite: 'false', invalidate: 'true',
        timestamp: String(Math.floor(Date.now() / 1000)),
      };
      const signed = Object.entries(fields).sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${value}`).join('&');
      const body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.set(key, value);
      body.set('api_key', apiKey);
      body.set('signature', digest(signed + apiSecret));
      const response = await fetchImpl(`https://api.cloudinary.com/v1_1/${cloudName}/raw/rename`, {
        method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error('Cloudinary rename failed');
      const result = await response.json();
      return { public_id: result.public_id, type: result.type, resource_type: result.resource_type };
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const flag = (name) => { const index = args.indexOf(name); return index < 0 ? undefined : args[index + 1]; };
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const sourceCloudName = process.env.CLOUDINARY_SOURCE_CLOUD_NAME;
  if (!cloudName) throw new Error('CLOUDINARY_CLOUD_NAME is missing');
  if (!sourceCloudName) throw new Error('CLOUDINARY_SOURCE_CLOUD_NAME is missing');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing');
  const dbUrl = new URL(process.env.DATABASE_URL);
  if (dbUrl.hostname !== 'ep-proud-paper-aodxvtqf.c-2.ap-southeast-1.aws.neon.tech' || decodeURIComponent(dbUrl.pathname.slice(1)) !== 'neondb') throw new Error('Unexpected database target');
  if (apply) {
    if (!args.includes('--ack-provider-and-db-mutations') || !flag('--journal')) throw new Error('Apply requires approval flag and journal path');
    if (!process.env.CLOUDINARY_MIGRATION_JOURNAL_SECRET || Buffer.byteLength(process.env.CLOUDINARY_MIGRATION_JOURNAL_SECRET, 'utf8') < 32) throw new Error('CLOUDINARY_MIGRATION_JOURNAL_SECRET is missing or too short');
    if (!process.env.CLOUDINARY_API_KEY) throw new Error('CLOUDINARY_API_KEY is missing');
    if (!process.env.CLOUDINARY_API_SECRET) throw new Error('CLOUDINARY_API_SECRET is missing');
    if (flag('--expected-cloud') !== cloudName) throw new Error('Unexpected Cloudinary account');
  }
  const [{ PrismaClient }, { PrismaPg }, { Pool }] = await Promise.all([import('@prisma/client'), import('@prisma/adapter-pg'), import('pg')]);
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const records = await db.subtitle.findMany({ select: { id: true, fileUrl: true } });
    if (!apply) { await runDryRun({ records, cloudName, sourceCloudName }); return; }
    const secret = process.env.CLOUDINARY_MIGRATION_JOURNAL_SECRET;
    const journalPath = flag('--journal');
    const previous = flag('--resume-journal') ? readJournal(flag('--resume-journal'), secret) : { version: 1, entries: [] };
    const manifest = makeManifest(records, sourceCloudName, cloudName);
    const database = {
      get: async (id) => (await db.subtitle.findUnique({ where: { id }, select: { fileUrl: true } }))?.fileUrl,
      transaction: async (callback) => db.$transaction(async (tx) => callback({
        get: async (id) => (await tx.subtitle.findUnique({ where: { id }, select: { fileUrl: true } }))?.fileUrl,
        replace: async (id, oldUrl, newUrl) => (await tx.subtitle.updateMany({ where: { id, fileUrl: oldUrl }, data: { fileUrl: newUrl } })).count,
      })),
    };
    const provider = createCloudinaryProvider({ cloudName, apiKey: process.env.CLOUDINARY_API_KEY, apiSecret: process.env.CLOUDINARY_API_SECRET });
    const outcomes = await runMigration({ manifest, database, provider, apply: true, journalSecret: secret,
      previousEvents: previous.entries, persistJournal: async (payload) => writeJournalAtomic(journalPath, payload, secret) });
    const unresolved = outcomes.filter((item) => item.outcome === 'unresolved');
    process.stdout.write(JSON.stringify({ records: outcomes.length, unresolved: unresolved.length }) + '\n');
    if (unresolved.length) process.exitCode = 1;
  } finally { await db.$disconnect(); await pool.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const safe = /^(DATABASE_URL|CLOUDINARY_CLOUD_NAME|CLOUDINARY_SOURCE_CLOUD_NAME|CLOUDINARY_API_KEY|CLOUDINARY_API_SECRET|CLOUDINARY_MIGRATION_JOURNAL_SECRET) is missing(?: or too short)?$/.test(error.message);
    process.stderr.write((safe ? error.message : 'Subtitle migration stopped; inspect provider state and configuration.') + '\n');
    process.exitCode = 1;
  });
}
