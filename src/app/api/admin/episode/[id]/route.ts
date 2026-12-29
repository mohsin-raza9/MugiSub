import { NextResponse } from "next/server";
import { adminApiError, CatalogueError, adminRead, adminRecordParams, episodeUpdate, badAdminInput, parseAdminBody } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");
  try {
    const episode = await prisma.episode.findUnique({
      where: { id: path.data.id },
      include: { subtitles: true },
    });
    if (!episode) return NextResponse.json({ error: "Episode not found" }, { status: 404 });
    return adminRead(episode);
  } catch (error) {
    return adminApiError(error, "Failed to fetch Episode record");
  }
}

export async function PATCH(req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");
  const payload = await parseAdminBody(req, episodeUpdate);
  if (!payload.success) return badAdminInput();
  const { id } = path.data;

  try {
    const { airDate, airingDate, seasonId, ...fields } = payload.data;
    const data = {
      ...fields,
      seasonId,
      airingDate: airingDate === undefined ? airDate : airingDate,
    };
    const episode = await prisma.$transaction(async (tx) => {
      const current = await tx.episode.findUnique({ where: { id }, select: { animeId: true } });
      if (!current) return { error: NextResponse.json({ error: "Episode not found" }, { status: 404 }) };
      const anime = await tx.anime.findUnique({ where: { id: current.animeId }, select: { type: true } });
      if (anime?.type === "Movie") return { error: badAdminInput("Movie titles cannot have episodes") };
      if (seasonId) {
        const season = await tx.season.findUnique({
          where: { id: seasonId, animeId: current.animeId },
          select: { id: true },
        });
        if (!season) return { error: badAdminInput("Season does not belong to this anime") };
      }
      return { record: await tx.episode.update({ where: { id }, data }) };
    });
    if (episode.error) return episode.error;
    return NextResponse.json({ success: true, episode: episode.record });
  } catch (error) {
    return adminApiError(error, "Failed to update Episode record", "An episode with this number already exists for this Anime.");
  }
}

export async function DELETE(_req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");
  try {
    const { id } = path.data;
    await prisma.$transaction(async (tx) => {
      const existing = await tx.episode.findUnique({ where: { id }, select: { id: true } });
      if (!existing) throw new CatalogueError("Record not found", 404);
      const removed = await tx.episode.deleteMany({
        where: { id, subtitles: { none: {} } },
      });
      if (!removed.count) throw new CatalogueError("Remove linked records first", 409);
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ success: true });
  } catch (error) {
    return adminApiError(error, "Failed to delete Episode record");
  }
}
