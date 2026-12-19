import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { publicAnimeWhere } from '@/lib/public-catalogue';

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
  episodesCount: true,
  ratingCount: true,
  viewsCount: true,
  popularityScore: true,
  trendingScore: true,
  createdAt: true,
  updatedAt: true,
  tags: { select: { tag: { select: { id: true, name: true } } } },
} satisfies Prisma.AnimeSelect;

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
      if (!id) return NextResponse.json({ error: 'id is required' }, { ...init, status: 400 });

      const anime = await prisma.anime.findUnique({ where: { id, ...publicAnimeWhere }, select });
      if (!anime) return NextResponse.json({ error: 'Anime not found' }, { ...init, status: 404 });
      return NextResponse.json(anime, init);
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
      data: anime.map((item) => ({ ...item, titleRomaji: item.title, airDate: item.releaseDate })),
    } : anime, init);
  } catch (error) {
    console.error('Failed to read public catalogue:', error);
    return NextResponse.json({ error: 'Internal server error' }, { ...init, status: 500 });
  }
}
