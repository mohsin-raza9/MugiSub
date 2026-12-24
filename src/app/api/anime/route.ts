import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { publicAnimeWhere, validPublicId } from '@/lib/public-catalogue';
import { publicTitleMediaUrl } from '@/lib/media-delivery';

const select = {
  id: true,
  slug: true,
  title: true,
  description: true,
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

const feeds: Record<string, { where?: Prisma.AnimeWhereInput; orderBy: Prisma.AnimeOrderByWithRelationInput }> = {
  'current-popular': { where: { status: 'Airing' }, orderBy: { popularityScore: 'desc' } },
  latest: { orderBy: { createdAt: 'desc' } },
  popular: { orderBy: { popularityScore: 'desc' } },
  trending: { orderBy: { trendingScore: 'desc' } },
};

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const id = params.get('id');
  const category = params.get('category');
  const init = { headers: { 'Cache-Control': 'no-store' } };

  try {
    if (id !== null) {
      if (!validPublicId(id)) return NextResponse.json({ error: 'Invalid id' }, { ...init, status: 400 });

      const anime = await prisma.anime.findUnique({ where: { id, ...publicAnimeWhere }, select });
      if (!anime) return NextResponse.json({ error: 'Anime not found' }, { ...init, status: 404 });
      return NextResponse.json(publicMedia(anime), init);
    }

    if (category !== null && !Object.hasOwn(feeds, category)) {
      return NextResponse.json({ error: 'Unknown catalogue feed' }, { ...init, status: 400 });
    }
    const feed = category === null || category === 'latest' ? undefined : feeds[category];
    const anime = await prisma.anime.findMany({
      where: { ...feed?.where, ...publicAnimeWhere },
      orderBy: [...(feed ? [feed.orderBy] : []), { createdAt: 'desc' }, { id: 'asc' }],
      select,
    });

    // Preserve the existing home column component's expected response shape.
    return NextResponse.json(category ? {
      data: anime.map((item) => ({ ...publicMedia(item), titleRomaji: item.title, airDate: item.releaseDate })),
    } : anime.map(publicMedia), init);
  } catch (error) {
    console.error('Failed to read public catalogue:', error);
    return NextResponse.json({ error: 'Internal server error' }, { ...init, status: 500 });
  }
}
