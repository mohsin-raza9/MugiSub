import { NextResponse } from "next/server";
import { adminAnimeQuery, adminApiError, adminRead, animeCreate, badAdminInput, parseAdminBody } from "@/lib/admin-api";
import { createTitle } from "@/lib/admin-titles";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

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

  const select = new URL(req.url).searchParams.get("select");
  const query = adminAnimeQuery.safeParse({ select: select ?? undefined });
  if (!query.success) return badAdminInput();

  try {
    const animeList = query.data.select === "true"
      ? await prisma.anime.findMany({
          select: { id: true, title: true, type: true, category: true },
          orderBy: { createdAt: "desc" },
        })
      : await prisma.anime.findMany({
          orderBy: { createdAt: "desc" },
          select: {
            id: true, title: true, slug: true, category: true, titleEnglish: true, titleJapanese: true,
            isPublished: true, description: true, type: true, status: true, image: true, episodesCount: true,
            releaseDate: true, ratingCount: true, popularityScore: true, trendingScore: true, viewsCount: true,
            likesCount: true, createdAt: true, updatedAt: true,
            tags: { select: { tag: true } },
            seasons: { orderBy: { number: "asc" }, select: { id: true, number: true, title: true, animeId: true, episodes: { orderBy: { episodeNumber: "asc" }, select: { id: true, animeId: true, seasonId: true, episodeNumber: true, title: true, description: true } } } },
            episodes: { where: { seasonId: null }, orderBy: { episodeNumber: "asc" }, select: { id: true, animeId: true, seasonId: true, episodeNumber: true, title: true, description: true } },
          },
        });
    return adminRead(animeList);
  } catch (error) {
    return adminApiError(error, "Failed to fetch Anime records");
  }
}
