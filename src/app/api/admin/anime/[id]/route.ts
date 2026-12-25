import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { adminApiError, CatalogueError, adminRead, adminRecordParams, animeUpdate, badAdminInput, parseAdminBody } from "@/lib/admin-api";
import { updateTitle } from "@/lib/admin-titles";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");
  try {
    const anime = await prisma.anime.findUnique({
      where: { id: path.data.id },
      include: {
        seasons: true, episodes: true,
        mediaAssets: { where: { kind: 'POSTER', slot: 0, retiredAt: null }, select: { id: true, provider: true } },
      },
    });
    if (!anime) return NextResponse.json({ error: "Anime not found" }, { status: 404 });
    return adminRead(anime);
  } catch (error) {
    return adminApiError(error, "Failed to fetch Anime record");
  }
}

export async function PATCH(req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");
  const payload = await parseAdminBody(req, animeUpdate);
  if (!payload.success) return badAdminInput();
  const { id } = path.data;

  try {
    const anime = await updateTitle(id, payload.data);
    return NextResponse.json({ success: true, anime });
  } catch (error) {
    return adminApiError(error, "Failed to update Anime record");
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
      const existing = await tx.anime.findUnique({ where: { id }, select: { id: true } });
      if (!existing) throw new CatalogueError("Record not found", 404);
      const removed = await tx.anime.deleteMany({
        where: { id, isPublished: false, seasons: { none: {} }, episodes: { none: {} },
          subtitle: { none: {} }, characters: { none: {} }, tags: { none: {} },
          reviews: { none: {} }, newsAnimes: { none: {} } },
      });
      if (!removed.count) throw new CatalogueError("This title still has linked records or is published. Remove its seasons, episodes, subtitles, reviews, or other related records, then unpublish the title before deleting it.", 409);
    }, { isolationLevel: "Serializable" });
    revalidatePath("/");
    revalidatePath(`/anime/${id}`);
    return NextResponse.json({ success: true });
  } catch (error) {
    return adminApiError(error, "Failed to delete Anime record");
  }
}
