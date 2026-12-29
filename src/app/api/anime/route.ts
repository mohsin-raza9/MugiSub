import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { publicAnimeWhere, publicSubtitleWhere, validPublicId } from '@/lib/public-catalogue';
import { publicTitleMediaUrl } from '@/lib/media-delivery';
import { databaseUnavailableResponse, isTransientDatabaseError } from '@/lib/database-errors';
import { paginationHeaders, readPagination } from '@/lib/pagination';

const select = {
  id: true,
  slug: true,
  title: true,
  description: true,
  // This column is from a pending admin-metadata migration on the configured testing branch.
  // Keep the public catalogue query compatible until that migration is applied.
  type: true,
  status: true,
  category: true,
  releaseDate: true,
  image: true,
  mediaAssets: { where: { retiredAt: null, kind: { in: ['POSTER', 'BANNER', 'THUMBNAIL', 'TRAILER'] } }, select: { kind: true, slot: true }, orderBy: { slot: 'asc' } },
  episodesCount: true,
  ratingCount: true,
  viewsCount: true,
  popularityScore: true,
  trendingScore: true,
  createdAt: true,
  updatedAt: true,
  tags: { select: { tag: { select: { id: true, name: true } } } },
} satisfies Prisma.AnimeSelect;

function publicMedia<T extends { id: string; image?: string | null; mediaAssets?: { kind: string; slot: number }[] }>(anime: T) {
  const { mediaAssets, ...base } = anime;
  if (!mediaAssets?.length) return base;
  const urls = (kind: 'POSTER' | 'BANNER' | 'THUMBNAIL' | 'TRAILER') =>
    mediaAssets.filter((asset) => asset.kind === kind).map((asset) => publicTitleMediaUrl(anime.id, kind, asset.slot));
  return {
    ...base,
    image: mediaAssets.some((asset) => asset.kind === 'POSTER' && asset.slot === 0)
      ? publicTitleMediaUrl(anime.id, 'POSTER') : anime.image,
    media: { posters: urls('POSTER'), banners: urls('BANNER'), thumbnails: urls('THUMBNAIL'), trailers: urls('TRAILER') },
  };
}

async function withUserRatings<T extends { id: string }>(titles: T[]) {
  if (!titles.length) return titles.map((title) => ({ ...title, userRating: null, userRatingCount: 0 }));
  const ratings = await prisma.review.groupBy({
    by: ['animeId'],
    where: { animeId: { in: titles.map(({ id }) => id) } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const ratingByTitle = new Map(ratings.map((rating) => [rating.animeId, {
    userRating: rating._avg.rating === null ? null : Math.round(rating._avg.rating * 10) / 10,
    userRatingCount: rating._count._all,
  }]));
  return titles.map((title) => ({ ...title, ...ratingByTitle.get(title.id) ?? { userRating: null, userRatingCount: 0 } }));
}

const feeds: Record<string, { where?: Prisma.AnimeWhereInput; orderBy: Prisma.AnimeOrderByWithRelationInput }> = {
  'current-popular': { where: { status: 'Airing' }, orderBy: { popularityScore: 'desc' } },
  latest: { orderBy: { createdAt: 'desc' } },
  popular: { orderBy: { popularityScore: 'desc' } },
  trending: { orderBy: { trendingScore: 'desc' } },
};

export async function GET(req: Request) {
  const pagination = readPagination(req.url);
  if (!pagination) return NextResponse.json({ error: 'Invalid pagination' }, { status: 400 });
  const params = new URL(req.url).searchParams;
  const id = params.get('id');
  const category = params.get('category');
  const init = { headers: { 'Cache-Control': 'no-store' } };

  try {
    if (id !== null) {
      if (!validPublicId(id)) return NextResponse.json({ error: 'Invalid id' }, { ...init, status: 400 });

      const anime = await prisma.anime.findUnique({ where: { id, ...publicAnimeWhere }, select });
      if (!anime) return NextResponse.json({ error: 'Anime not found' }, { ...init, status: 404 });
      return NextResponse.json((await withUserRatings([publicMedia(anime)]))[0], init);
    }

    if (category !== null && !Object.hasOwn(feeds, category)) {
      return NextResponse.json({ error: 'Unknown catalogue feed' }, { ...init, status: 400 });
    }
    const feed = category === null || category === 'latest' ? undefined : feeds[category];
    const where = { ...feed?.where, ...publicAnimeWhere };
    const [total, anime] = await Promise.all([prisma.anime.count({ where }), prisma.anime.findMany({
      where,
      orderBy: [...(feed ? [feed.orderBy] : []), { createdAt: 'desc' }, { id: 'asc' }],
      skip: pagination.skip,
      take: pagination.take,
      select,
    })]);

    const titleIds = anime.map((item) => item.id);
    const [subtitleRows, ratings] = await Promise.all([
      titleIds.length ? prisma.subtitle.findMany({
        where: {
          AND: [publicSubtitleWhere, {
            OR: [
              { animeId: { in: titleIds } },
              { episode: { animeId: { in: titleIds } } },
            ],
          }],
        },
        select: { animeId: true, language: true, languageName: true, episode: { select: { animeId: true } } },
      }) : Promise.resolve([]),
      titleIds.length ? prisma.review.groupBy({
        by: ['animeId'],
        where: { animeId: { in: titleIds } },
        _avg: { rating: true },
        _count: { _all: true },
      }) : Promise.resolve([]),
    ]);
    const languagesByTitle = new Map<string, Set<string>>();
    for (const subtitle of subtitleRows) {
      const ownerId = subtitle.animeId || subtitle.episode?.animeId;
      const language = subtitle.languageName || subtitle.language;
      if (!ownerId || !language) continue;
      const languages = languagesByTitle.get(ownerId) ?? new Set<string>();
      languages.add(language);
      languagesByTitle.set(ownerId, languages);
    }
    const ratingByTitle = new Map(ratings.map((rating) => [rating.animeId, {
      userRating: rating._avg.rating === null ? null : Math.round(rating._avg.rating * 10) / 10,
      userRatingCount: rating._count._all,
    }]));
    const titlesWithSubtitleLanguages = anime.map((item) => ({
      ...publicMedia(item),
      subtitleLanguages: [...(languagesByTitle.get(item.id) ?? [])],
      ...ratingByTitle.get(item.id) ?? { userRating: null, userRatingCount: 0 },
    }));

    // Preserve the existing home column component's expected response shape.
    return NextResponse.json(category ? {
      data: titlesWithSubtitleLanguages.map((item) => ({ ...item, titleRomaji: item.title, airDate: item.releaseDate })),
    } : titlesWithSubtitleLanguages, { ...init, headers: { ...init.headers, ...paginationHeaders(total, pagination.page, pagination.pageSize) } });
  } catch (error) {
    if (isTransientDatabaseError(error)) return databaseUnavailableResponse();
    console.error('Failed to read public catalogue');
    return NextResponse.json({ error: 'Internal server error' }, { ...init, status: 500 });
  }
}
