import { NextResponse } from "next/server";
import { adminApiError, CatalogueError, adminRead, adminRecordParams, seasonUpdate, badAdminInput, parseAdminBody } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");
  try {
    const season = await prisma.season.findUnique({
      where: { id: path.data.id },
      include: { episodes: true },
    });
    if (!season) return NextResponse.json({ error: "Season not found" }, { status: 404 });
    return adminRead(season);
  } catch (error) {
    return adminApiError(error, "Failed to fetch Season record");
  }
}

export async function PATCH(req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");
  const payload = await parseAdminBody(req, seasonUpdate);
  if (!payload.success) return badAdminInput();
  const { id } = path.data;

  try {
    const current = await prisma.season.findUnique({ where: { id }, select: { anime: { select: { type: true } } } });
    if (!current) return NextResponse.json({ error: "Season not found" }, { status: 404 });
    if (current.anime.type === "Movie") return badAdminInput("Movie titles cannot have seasons");
    const season = await prisma.season.update({ where: { id }, data: payload.data });
    return NextResponse.json({ success: true, season });
  } catch (error) {
    return adminApiError(error, "Failed to update Season record", "A season with this number already exists for this Anime.");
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
      const existing = await tx.season.findUnique({ where: { id }, select: { id: true } });
      if (!existing) throw new CatalogueError("Record not found", 404);
      const removed = await tx.season.deleteMany({
        where: { id, episodes: { none: {} } },
      });
      if (!removed.count) throw new CatalogueError("Remove linked records first", 409);
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ success: true });
  } catch (error) {
    return adminApiError(error, "Failed to delete Season record");
  }
}
