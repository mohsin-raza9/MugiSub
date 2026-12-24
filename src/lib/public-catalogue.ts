import type { Prisma } from '@prisma/client';

export const publicAnimeWhere = { isPublished: true } satisfies Prisma.AnimeWhereInput;

export function validPublicId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

// Require a published title and reject any linked title that is unpublished.
export const publicSubtitleWhere = {
  isPublished: true,
  OR: [
    { episodeId: null, anime: publicAnimeWhere },
    {
      episode: { anime: publicAnimeWhere },
      OR: [{ animeId: null }, { anime: publicAnimeWhere }],
    },
  ],
} satisfies Prisma.SubtitleWhereInput;
