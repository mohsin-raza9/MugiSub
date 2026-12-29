import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function loadRoute(path, prisma, fetchFile = async () => {
  assert.fail('An ineligible file must not reach storage');
}, signFile = () => assert.fail('An ineligible file must not be signed'), storageFactory = () => assert.fail('An ineligible file must not reach Neon')) {
  prisma.subtitle ??= { async findMany() { return []; } };
  prisma.review ??= { async groupBy() { return []; } };
  const imports = { 'next/server': { NextResponse: Response }, '@/lib/prisma': { prisma } };
  imports['@/lib/database-errors'] = {
    isTransientDatabaseError: () => false,
    databaseUnavailableResponse: () => Response.json({ error: 'Service unavailable' }, { status: 503 }),
  };
  imports['@/lib/pagination'] = {
    readPagination: url => {
      const params = new URL(url).searchParams;
      const pageText = params.get('page') ?? '1';
      const sizeText = params.get('pageSize') ?? '50';
      if (!/^[1-9]\d{0,7}$/.test(pageText) || !/^[1-9]\d{0,6}$/.test(sizeText)) return null;
      const page = Number(pageText); const pageSize = Math.min(100, Number(sizeText));
      return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
    },
    paginationHeaders: (total, page, size) => ({ 'X-Total-Count': String(total), 'X-Page': String(page), 'X-Page-Size': String(size), 'X-Total-Pages': String(Math.ceil(total / size)) }),
  };
  imports['@/lib/subtitle-storage'] = { subtitleDeliveryUrl: signFile };
  imports['@/lib/neon-object-storage'] = { createNeonObjectStorage: storageFactory };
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
  imports['@/lib/media-delivery'] = load('src/lib/media-delivery.ts');
  return load(path);
}

const pub = { id: 'published', title: 'Published' };
const draft = { id: 'draft', title: 'Draft' };
const get = (query) => new Request('http://localhost/?' + query);

test('public catalogue filters every listing feed and both detail IDs by publication', async () => {
  const route = loadRoute('src/app/api/anime/route.ts', {
    subtitle: { async findMany({ where }) {
      assert.equal(where.AND[0].isPublished, true);
      return [
        { animeId: pub.id, episode: null, language: 'en', languageName: 'English' },
        { animeId: null, episode: { animeId: pub.id }, language: 'ja', languageName: 'Japanese' },
        { animeId: pub.id, episode: null, language: 'en', languageName: 'English' },
      ];
    } },
    anime: {
      async count({ where }) { assert.equal(where.isPublished, true); return 301; },
      async findMany({ where, orderBy, select }) {
        assert.equal(where.isPublished, true);
        assert.equal(select.subtitle, undefined);
        assert.equal(select.cardDescription, undefined, 'the configured testing database does not have the pending cardDescription column yet');
        assert.deepEqual(orderBy.at(-1), { id: 'asc' });
        return [pub];
      },
      async findUnique({ where }) {
        assert.equal(where.isPublished, true);
        return where.id === pub.id ? pub : null;
      },
    },
  });
  assert.deepEqual(await (await route.GET(get(''))).json(), [{ ...pub, subtitleLanguages: ['English', 'Japanese'], userRating: null, userRatingCount: 0 }]);
  for (const name of ['current-popular', 'latest', 'popular', 'trending']) {
    const result = await (await route.GET(get('category=' + name))).json();
    assert.deepEqual(result.data.map(({ id }) => id), [pub.id]);
    assert.equal(result.data[0].titleRomaji, pub.title);
    assert.deepEqual(result.data[0].subtitleLanguages, ['English', 'Japanese']);
  }
  assert.equal((await route.GET(get('category=unknown'))).status, 400);
  assert.equal((await route.GET(get('id=' + draft.id))).status, 404);
  assert.deepEqual(await (await route.GET(get('id=' + pub.id))).json(), { ...pub, userRating: null, userRatingCount: 0 });
});

test('public title cards and detail expose only real MugiSub review aggregates', async () => {
  const route = loadRoute('src/app/api/anime/route.ts', {
    review: { async groupBy({ by, where }) {
      assert.deepEqual(by, ['animeId']);
      assert.deepEqual(where, { animeId: { in: [pub.id] } });
      return [{ animeId: pub.id, _avg: { rating: 8.666 }, _count: { _all: 3 } }];
    } },
    anime: {
      async count() { return 1; },
      async findMany() { return [pub]; },
      async findUnique() { return pub; },
    },
  });
  const listing = await (await route.GET(get(''))).json();
  assert.equal(listing[0].userRating, 8.7);
  assert.equal(listing[0].userRatingCount, 3);
  const detail = await (await route.GET(get('id=' + pub.id))).json();
  assert.equal(detail.userRating, 8.7);
  assert.equal(detail.userRatingCount, 3);
});

test('public catalogue caps page size and rejects invalid page boundaries', async () => {
  let listArgs;
  const route = loadRoute('src/app/api/anime/route.ts', {
    anime: {
      async count() { return 250; },
      async findMany(args) { listArgs = args; return []; },
    },
    subtitle: { async findMany() { return []; } },
    review: { async groupBy() { return []; } },
  });
  const response = await route.GET(get('page=3&pageSize=999'));
  assert.equal(response.status, 200);
  assert.equal(listArgs.skip, 200);
  assert.equal(listArgs.take, 100);
  assert.equal(response.headers.get('x-total-count'), '250');
  assert.equal(response.headers.get('x-total-pages'), '3');
  assert.equal((await route.GET(get('page=0'))).status, 400);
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
          ...pub, type: 'Movie', subtitle: [{ id: 'published-subtitle' }], seasons: [], episodes: [],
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

test('malformed identifiers fail before catalogue or storage access', async () => {
  const prisma = {
    anime: { findUnique: () => assert.fail('invalid title must not be queried'), findMany: () => assert.fail('invalid title must not be queried') },
    subtitle: { findUnique: () => assert.fail('invalid subtitle must not be queried'), updateManyAndReturn: () => assert.fail('invalid subtitle must not be updated') },
  };
  const catalogue = loadRoute('src/app/api/anime/route.ts', prisma);
  const files = loadRoute('src/app/api/anime/files/route.ts', prisma);
  const download = loadRoute('src/app/api/subtitles/download/route.ts', prisma);
  assert.equal((await catalogue.GET(get('id=bad%2Fid'))).status, 400);
  assert.equal((await files.GET(get('animeId=bad%2Fid'))).status, 400);
  assert.equal((await download.GET(get('subtitleId=bad%2Fid'))).status, 400);
  for (const subtitleId of [null, 123, 'bad/id']) {
    assert.equal((await download.POST(new Request('http://localhost/', {
      method: 'POST', body: JSON.stringify({ subtitleId }),
    }))).status, 400);
  }
});

test('published authenticated subtitle is signed only after publication checks', async () => {
  const stored = 'https://res.cloudinary.com/example/raw/authenticated/admin_upload/subtitles/00000000-0000-0000-0000-000000000000.srt';
  let signed = 0;
  let fetched = 0;
  const rows = {
    published: { id: 'published', isPublished: true, anime: { title: 'Public', isPublished: true }, episode: null, fileUrl: stored },
    draft: { id: 'draft', isPublished: false, anime: { title: 'Public', isPublished: true }, episode: null, fileUrl: stored },
    withdrawn: { id: 'withdrawn', isPublished: true, anime: { title: 'Hidden', isPublished: false }, episode: null, fileUrl: stored },
    episodeHidden: { id: 'episodeHidden', isPublished: true, anime: null, episode: { title: 'Episode', episodeNumber: 1, anime: { title: 'Hidden', isPublished: false } }, fileUrl: stored },
  };
  const route = loadRoute('src/app/api/subtitles/download/route.ts', {
    subtitle: {
      async findUnique({ where }) {
        assert.equal(where.isPublished, true);
        const row = rows[where.id];
        return row?.isPublished && (row.episode ? row.episode.anime.isPublished : row.anime?.isPublished) ? row : null;
      },
    },
  }, async (url) => {
    fetched++;
    assert.equal(url, 'https://res.cloudinary.com/example/signed-fixture');
    return new Response('fixture subtitle');
  }, (url) => {
    signed++;
    assert.equal(url, stored);
    return 'https://res.cloudinary.com/example/signed-fixture';
  });
  for (const id of ['draft', 'withdrawn', 'episodeHidden']) {
    assert.equal((await route.GET(get('subtitleId=' + id))).status, 404);
  }
  assert.equal(signed, 0);
  assert.equal((await route.GET(get('subtitleId=published'))).status, 200);
  assert.equal(signed, 1);
  assert.equal(fetched, 1);
});
test('catalogue prefers active title assets without exposing bucket or object key', async () => {
  const route = loadRoute('src/app/api/anime/route.ts', {
    anime: {
      async findUnique({ where, select }) {
        assert.equal(where.isPublished, true);
        assert.equal(select.mediaAssets.where.retiredAt, null);
        return {
          id: 'published', title: 'Published', image: 'https://legacy.example/poster.jpg',
          mediaAssets: [
            { kind: 'POSTER', slot: 0 }, { kind: 'BANNER', slot: 0 },
            { kind: 'THUMBNAIL', slot: 1 }, { kind: 'TRAILER', slot: 0 },
          ],
        };
      },
    },
  });
  const response = await route.GET(get('id=published'));
  const item = await response.json();
  assert.equal(item.image, '/api/media?animeId=published&kind=POSTER&slot=0');
  assert.deepEqual(item.media.trailers, ['/api/media?animeId=published&kind=TRAILER&slot=0']);
  assert.deepEqual(item.media.thumbnails, ['/api/media?animeId=published&kind=THUMBNAIL&slot=1']);
  assert.equal(JSON.stringify(item).includes('objectKey'), false);
});
test('title media checks publication, signs Neon briefly, and falls back only without an active asset', async () => {
  let signs = 0;
  const active = { provider: 'NEON', kind: 'POSTER', bucket: 'mugisub-media', objectKey: 'posters/00000000-0000-4000-8000-000000000000.jpg', legacyUrl: null, retiredAt: null };
  const route = loadRoute('src/app/api/media/route.ts', {
    anime: {
      async findUnique({ where, select }) {
        assert.equal(where.isPublished, true);
        assert.equal(select.mediaAssets.where.retiredAt, null);
        if (where.id === 'draft') return null;
        return { image: 'https://legacy.example/poster.jpg', mediaAssets: where.id === 'published' ? [active] : [] };
      },
    },
  }, undefined, undefined, () => ({
    bucket: 'mugisub-media',
    async signedReadUrl(key, seconds) {
      signs++;
      assert.equal(key, active.objectKey);
      assert.equal(seconds, 300);
      return 'https://signed.example.test/poster';
    },
  }));
  assert.equal((await route.GET(get('animeId=draft&kind=POSTER'))).status, 404);
  assert.equal(signs, 0);
  const neon = await route.GET(get('animeId=published&kind=POSTER'));
  assert.equal(neon.status, 307);
  assert.equal(neon.headers.get('location'), 'https://signed.example.test/poster');
  assert.equal(neon.headers.get('cache-control'), 'private, no-store');
  assert.equal(signs, 1);
  const legacy = await route.GET(get('animeId=legacy&kind=POSTER'));
  assert.equal(legacy.headers.get('location'), 'https://legacy.example/poster.jpg');
  assert.equal((await route.GET(get('animeId=legacy&kind=TRAILER'))).status, 404);
  assert.equal((await route.GET(get('animeId=legacy&kind=INVALID'))).status, 400);
});
test('Neon subtitle delivery retains attachment headers and never falls back from a broken active asset', async () => {
  const active = { provider: 'NEON', kind: 'SUBTITLE', bucket: 'mugisub-media', objectKey: 'subtitles/00000000-0000-4000-8000-000000000000.vtt', legacyUrl: null, retiredAt: null };
  let signed = 0;
  let fetched = 0;
  const row = { id: 'published', anime: { title: 'Public' }, episode: null, fileUrl: 'https://res.cloudinary.com/example/raw/upload/old.vtt', format: 'VTT', language: 'en', mediaAssets: [active] };
  const prisma = { subtitle: { async findUnique({ where }) { assert.equal(where.isPublished, true); return where.id === row.id ? row : null; } } };
  const route = loadRoute('src/app/api/subtitles/download/route.ts', prisma,
    async (url) => { fetched++; assert.equal(url, 'https://signed.example.test/subtitle'); return new Response('WEBVTT fixture'); },
    () => assert.fail('Cloudinary signer must not run for Neon'),
    () => ({ bucket: 'mugisub-media', async signedReadUrl(key, seconds) { signed++; assert.equal(key, active.objectKey); assert.equal(seconds, 300); return 'https://signed.example.test/subtitle'; } }));
  assert.equal((await route.GET(get('subtitleId=draft'))).status, 404);
  const response = await route.GET(get('subtitleId=published'));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /^attachment;/);
  assert.equal(response.headers.get('content-type'), 'application/octet-stream');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(signed, 1);
  assert.equal(fetched, 1);
  row.mediaAssets = [{ ...active, bucket: 'wrong-bucket' }];
  assert.equal((await route.GET(get('subtitleId=published'))).status, 502);
  assert.equal(fetched, 1);
});

test('active legacy title providers resolve, while invalid active Neon never downgrades', async () => {
  const asset = { provider: 'CLOUDINARY', kind: 'BANNER', bucket: null, objectKey: null, legacyUrl: 'https://res.cloudinary.com/example/image/upload/banner.jpg', retiredAt: null };
  const route = loadRoute('src/app/api/media/route.ts', {
    anime: { async findUnique({ where }) {
      assert.equal(where.isPublished, true);
      if (where.id === 'hidden') return null;
      return { image: 'https://legacy.example/poster.jpg', mediaAssets: [asset] };
    } },
  });
  const url = 'animeId=published&kind=BANNER';
  assert.equal((await route.GET(get(url))).headers.get('location'), asset.legacyUrl);
  asset.provider = 'EXTERNAL';
  asset.legacyUrl = 'https://media.example.test/banner.jpg';
  assert.equal((await route.GET(get(url))).headers.get('location'), asset.legacyUrl);
  asset.legacyUrl = 'http://unsafe.example.test/banner.jpg';
  assert.equal((await route.GET(get(url))).status, 502);
  asset.provider = 'NEON';
  asset.bucket = 'wrong-bucket';
  asset.objectKey = 'banners/00000000-0000-4000-8000-000000000000.jpg';
  assert.equal((await route.GET(get(url))).status, 502);
  assert.equal((await route.GET(get('animeId=hidden&kind=BANNER'))).status, 404);
});


test('mixed season and standalone subtitle discovery includes every episode exactly once', async () => {
  for (const type of ['TV', 'Drama']) {
    const seasonal = { id: 'season-episode', seasonId: 'season-1', episodeNumber: 1, subtitles: [{ id: 'season-sub' }] };
    const standalone = { id: 'standalone-episode', seasonId: null, episodeNumber: 2, subtitles: [{ id: 'standalone-sub' }] };
    const route = loadRoute('src/app/api/anime/files/route.ts', { anime: { findUnique: async () => ({
      ...pub, type, subtitle: [], seasons: [{ id: 'season-1', number: 1, episodes: [seasonal] }], episodes: [seasonal, standalone],
    }) } });
    const response = await route.GET(get('animeId=published'));
    const result = await response.json();
    assert.equal(result.contentType, 'series');
    assert.deepEqual(result.episodes.map(episode => episode.id), ['standalone-episode']);
    assert.deepEqual(result.seasons[0].episodes.map(episode => episode.id), ['season-episode']);
    assert.equal(result.episodes[0].subtitles[0].fileUrl, '/api/subtitles/download?subtitleId=standalone-sub');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});
