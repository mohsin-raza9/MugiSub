import { NextResponse } from "next/server";
import { adminApiError, adminRead, badAdminInput, episodeList, episodeCreate, parseAdminBody } from "@/lib/admin-api";
import { createAdminEpisode, InvalidEpisodeSeason, MovieEpisodesNotAllowed } from "@/lib/admin-episodes";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

export async function POST(req: Request) {
  const { errorResponse, session } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const parsed = await parseAdminBody(req, episodeCreate);
  if (!parsed.success) return badAdminInput();

  try {
    const episode = await prisma.$transaction((tx) => createAdminEpisode(tx, parsed.data, session.user.id));
    return NextResponse.json({ success: true, episode }, { status: 201 });
  } catch (error) {
    if (error instanceof MovieEpisodesNotAllowed) return badAdminInput("Movie titles cannot have episodes");
    if (error instanceof InvalidEpisodeSeason) return badAdminInput("Season does not belong to this anime");
    return adminApiError(error, "Failed to create Episode record", "An episode with this number already exists for this Anime.");
  }
}

export async function GET(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const query = episodeList.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return badAdminInput();

  try {
    return adminRead(await prisma.episode.findMany({
      where: query.data,
      orderBy: [{ animeId: "asc" }, { episodeNumber: "asc" }],
      include: { _count: { select: { subtitles: true } } },
    }));
  } catch (error) {
    return adminApiError(error, "Failed to list episodes");
  }
}
