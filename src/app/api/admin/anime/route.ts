import { NextResponse } from "next/server";
import { adminAnimeQuery, adminApiError, animeCreate, badAdminInput, parseAdminBody } from "@/lib/admin-api";
import { createTitle } from "@/lib/admin-titles";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";
import { paginationHeaders, readPagination } from "@/lib/pagination";
import type { Prisma } from "@prisma/client";

export async function POST(req: Request) {
  const { errorResponse, session } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const parsed = await parseAdminBody(req, animeCreate);
  if (!parsed.success) return badAdminInput();
  try {
    const anime = await createTitle(parsed.data, session.user.id);
    return NextResponse.json({ success: true, anime }, { status: 201 });
  } catch (error) {
    return adminApiError(error, "Failed to create Anime record");
  }
}

export async function GET(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const params = new URL(req.url).searchParams;
  const select = params.get("select");
  const subtitlesOnly = params.get("withSubtitlesOnly") === "true";
  const pagination = readPagination(req.url);
  if (!pagination) return badAdminInput("Invalid pagination");
  const query = adminAnimeQuery.safeParse({ select: select ?? undefined });
  if (!query.success) return badAdminInput();

  const uploadedSubtitleWhere: Prisma.SubtitleWhereInput = {
    OR: [
      { fileUrl: { not: null } },
      { mediaAssets: { some: { retiredAt: null } } },
    ],
  };
  const where: Prisma.AnimeWhereInput | undefined = subtitlesOnly
    ? {
        OR: [
          { subtitle: { some: uploadedSubtitleWhere } },
          { episodes: { some: { subtitles: { some: uploadedSubtitleWhere } } } },
        ],
      }
    : undefined;

  try {
    const [total, animeList] = await Promise.all([prisma.anime.count({ where }), query.data.select === "true"
      ? prisma.anime.findMany({
          where,
          select: { id: true, title: true, type: true, category: true },
          orderBy: { createdAt: "desc" },
          skip: pagination.skip, take: pagination.take,
        })
      : prisma.anime.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: pagination.skip, take: pagination.take,
          select: {
            id: true, title: true, slug: true, category: true, titleEnglish: true, titleJapanese: true,
            isPublished: true, description: true, type: true, status: true, image: true, episodesCount: true,
            releaseDate: true, ratingCount: true, popularityScore: true, trendingScore: true, viewsCount: true,
            likesCount: true, createdAt: true, updatedAt: true,
            _count: { select: { subtitle: true } },
            tags: { select: { tag: true } },
            seasons: { orderBy: { number: "asc" }, select: { id: true, number: true, title: true, animeId: true, episodes: { orderBy: { episodeNumber: "asc" }, select: { id: true, animeId: true, seasonId: true, episodeNumber: true, title: true, description: true, _count: { select: { subtitles: true } } } } } },
            episodes: { where: { seasonId: null }, orderBy: { episodeNumber: "asc" }, select: { id: true, animeId: true, seasonId: true, episodeNumber: true, title: true, description: true, _count: { select: { subtitles: true } } } },
          },
        })]);
    return NextResponse.json(animeList, { headers: { "Cache-Control": "private, no-store", ...paginationHeaders(total, pagination.page, pagination.pageSize) } });
  } catch (error) {
    return adminApiError(error, "Failed to fetch Anime records");
  }
}
