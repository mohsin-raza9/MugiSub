import { NextResponse } from "next/server";
import { adminApiError, adminRead, badAdminInput, adminRecordParams, CatalogueError } from "@/lib/admin-api";
import { saveSubtitle } from "@/lib/admin-subtitles";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");

  try {
    const subtitle = await prisma.subtitle.findUnique({ where: path.data });
    if (!subtitle) throw new CatalogueError("Subtitle not found", 404);
    return adminRead(subtitle);
  } catch (error) {
    return adminApiError(error, "Failed to read subtitle");
  }
}

export async function PATCH(req: Request, { params }: Context) {
  const { errorResponse, session } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");

  try {
    const subtitle = await saveSubtitle(req, session.user.id, path.data.id);
    return NextResponse.json({ success: true, subtitle });
  } catch (error) {
    return adminApiError(error, "Failed to update subtitle");
  }
}

export async function DELETE(_req: Request, { params }: Context) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const path = adminRecordParams.safeParse(await params);
  if (!path.success) return badAdminInput("Invalid record ID");

  try {
    const { id } = path.data;
    const removed = await prisma.subtitle.deleteMany({ where: { id, isPublished: false } });
    if (!removed.count) {
      if (await prisma.subtitle.findUnique({ where: { id }, select: { id: true } })) {
        throw new CatalogueError("Unpublish the subtitle first", 409);
      }
      throw new CatalogueError("Subtitle not found", 404);
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    return adminApiError(error, "Failed to delete subtitle");
  }
}
