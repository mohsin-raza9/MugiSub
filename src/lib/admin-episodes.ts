import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { embeddedSubtitle, type episodeCreate } from "@/lib/admin-api";

export class InvalidEpisodeSeason extends Error {}
export class MovieEpisodesNotAllowed extends Error {}

export async function createAdminEpisode(tx: Prisma.TransactionClient, payload: z.output<typeof episodeCreate>, actorId: string) {
  const anime = await tx.anime.findUnique({ where: { id: payload.animeId }, select: { type: true } });
  if (!anime) throw new InvalidEpisodeSeason();
  if (anime.type === "Movie") throw new MovieEpisodesNotAllowed();
  if (payload.seasonId) {
    const season = await tx.season.findUnique({
      where: { id: payload.seasonId, animeId: payload.animeId },
      select: { id: true },
    });
    if (!season) throw new InvalidEpisodeSeason();
  }

  const subtitle = embeddedSubtitle(payload);
  return tx.episode.create({
    data: {
      animeId: payload.animeId,
      episodeNumber: payload.episodeNumber,
      seasonId: payload.seasonId ?? null,
      title: payload.title,
      description: payload.description ?? null,
      airingDate: payload.airingDate ?? payload.airDate ?? null,
      subtitles: subtitle ? { create: { ...subtitle, uploadedById: actorId, animeId: payload.animeId } } : undefined,
    },
  });
}
