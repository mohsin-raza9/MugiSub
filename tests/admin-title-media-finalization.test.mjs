import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/admin-titles.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 } }).outputText;
class CatalogueError extends Error {}
function load(mediaAssets, input = { title: 'Updated title' }) {
  const writes = [];
  const tx = { anime: {
    findUnique: async () => ({ title: 'Draft', slug: 'draft-slug', category: 'Movie', isPublished: false, mediaAssets }),
    update: async value => { writes.push(value); return { id: 'draft-anime', title: 'Updated title', image: value.data.image }; },
  } };
  const prisma = { $transaction: async callback => callback(tx) };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => {
    if (name === 'node:crypto') return { randomUUID: () => 'fixture-uuid' };
    if (name === '@/lib/admin-api') return { animeFields: { parse: value => value }, CatalogueError, embeddedSubtitle: () => null };
    if (name === '@/lib/media-delivery') return { publicTitleMediaUrl: (id, kind, slot = 0) => '/api/media?' + new URLSearchParams({ animeId: id, kind, slot: String(slot) }) };
    if (name === '@/lib/prisma') return { prisma };
    assert.fail('Unexpected import ' + name);
  }, mod, mod.exports);
  return { updateTitle: mod.exports.updateTitle, writes, input };
}

test('finalization resolves active draft assets to stable application URLs', async () => {
  const api = load([
    { kind: 'POSTER', slot: 0 }, { kind: 'BANNER', slot: 1 },
    { kind: 'THUMBNAIL', slot: 0 }, { kind: 'TRAILER', slot: 0 },
  ]);
  const result = await api.updateTitle('draft-anime', api.input);
  assert.equal(api.writes[0].where.id, 'draft-anime');
  assert.equal(api.writes[0].data.image, '/api/media?animeId=draft-anime&kind=POSTER&slot=0');
  assert.deepEqual(result.media, {
    posters: ['/api/media?animeId=draft-anime&kind=POSTER&slot=0'],
    banners: ['/api/media?animeId=draft-anime&kind=BANNER&slot=1'],
    thumbnails: ['/api/media?animeId=draft-anime&kind=THUMBNAIL&slot=0'],
    trailers: ['/api/media?animeId=draft-anime&kind=TRAILER&slot=0'],
  });
  assert.equal(JSON.stringify(result).includes('X-Amz-Signature'), false);
});

test('temporary Neon signed URL is rejected when no active poster asset can resolve it', async () => {
  const api = load([], { title: 'Updated title', imageUrl: 'https://storage.example/object?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=secret' });
  await assert.rejects(api.updateTitle('draft-anime', api.input), /application media URL/);
  assert.equal(api.writes.length, 0);
});
