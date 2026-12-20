import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function loadRoute(path, prisma, fetchFile = async () => {
  assert.fail('An ineligible file must not reach storage');
}) {
  const imports = { 'next/server': { NextResponse: Response }, '@/lib/prisma': { prisma } };
  function load(file) {
    const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
    });
    const moduleRecord = { exports: {} };
    new Function('require', 'module', 'exports', 'fetch', outputText)(
      (name) => {
        assert.ok(Object.hasOwn(imports, name), 'Unexpected import: ' + name);
        return imports[name];
      },
      moduleRecord, moduleRecord.exports, fetchFile,
    );
    return moduleRecord.exports;
  }
  imports['@/lib/public-catalogue'] = load('src/lib/public-catalogue.ts');
  return load(path);
}

const pub = { id: 'published', title: 'Published' };
const draft = { id: 'draft', title: 'Draft' };
const get = (query) => new Request('http://localhost/?' + query);

test('public catalogue filters every listing feed and both detail IDs by publication', async () => {
  const route = loadRoute('src/app/api/anime/route.ts', {
    anime: {
      async findMany({ where, orderBy, select }) {
        assert.equal(where.isPublished, true);
        assert.equal(select.subtitle, undefined);
        assert.deepEqual(orderBy.at(-1), { id: 'asc' });
        return [pub];
      },
      async findUnique({ where }) {
        assert.equal(where.isPublished, true);
        return where.id === pub.id ? pub : null;
      },
    },
  });
  assert.deepEqual(await (await route.GET(get(''))).json(), [pub]);
  for (const name of ['current-popular', 'latest', 'popular', 'trending']) {
    const result = await (await route.GET(get('category=' + name))).json();
    assert.deepEqual(result.data.map(({ id }) => id), [pub.id]);
    assert.equal(result.data[0].titleRomaji, pub.title);
  }
  assert.equal((await route.GET(get('category=unknown'))).status, 400);
  assert.equal((await route.GET(get('id=' + draft.id))).status, 404);
  assert.deepEqual(await (await route.GET(get('id=' + pub.id))).json(), pub);
});

test('subtitle discovery guards the title and direct, standalone and season subtitle lists', async () => {
  const route = loadRoute('src/app/api/anime/files/route.ts', {
    anime: {
      async findUnique({ where, select }) {
        assert.equal(where.isPublished, true);
        assert.equal(select.subtitle.where.episodeId, null);
        assert.equal(select.seasons.select.episodes.where.animeId, where.id);
        for (const filter of [
          select.subtitle.where,
          select.episodes.select.subtitles.where,
          select.seasons.select.episodes.select.subtitles.where,
        ]) {
          assert.equal(filter.isPublished, true);
          assert.ok(filter.OR);
        }
        return where.id === pub.id ? {
          ...pub, type: 'Movie', subtitle: [{ id: 'published-subtitle' }],
        } : null;
      },
    },
  });
  assert.equal((await route.GET(get('animeId=' + draft.id))).status, 404);
  const result = await (await route.GET(get('animeId=' + pub.id))).json();
  assert.deepEqual(result.data.subtitles, [{
    id: 'published-subtitle', fileUrl: '/api/subtitles/download?subtitleId=published-subtitle',
  }]);
});

test('download and counter apply the same title and subtitle rules before accessing storage', async () => {
  const expectedRelations = [
    { episodeId: null, anime: { isPublished: true } },
    {
      episode: { anime: { isPublished: true } },
      OR: [{ animeId: null }, { anime: { isPublished: true } }],
    },
  ];
  const row = { id: pub.id, anime: pub, fileUrl: 'https://res.cloudinary.com/example/raw/upload/file.srt', downloads: 1 };
  let storageCalls = 0;
  const route = loadRoute('src/app/api/subtitles/download/route.ts', {
    subtitle: {
      async findUnique({ where }) {
        assert.equal(where.isPublished, true);
        assert.deepEqual(where.OR, expectedRelations);
        return where.id === pub.id ? row : null;
      },
      async updateManyAndReturn({ where }) {
        assert.equal(where.isPublished, true);
        assert.deepEqual(where.OR, expectedRelations);
        return where.id === pub.id ? [row] : [];
      },
    },
  }, async () => { storageCalls++; return new Response('subtitle fixture'); });

  for (const [id, status] of [[draft.id, 404], [pub.id, 200]]) {
    assert.equal((await route.GET(get('subtitleId=' + id))).status, status);
    assert.equal((await route.POST(new Request('http://localhost/', {
      method: 'POST', body: JSON.stringify({ subtitleId: id }),
    }))).status, status);
  }
  assert.equal(storageCalls, 1);
});
