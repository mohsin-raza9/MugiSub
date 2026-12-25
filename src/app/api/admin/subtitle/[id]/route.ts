import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { adminApiError, adminRead, badAdminInput, adminRecordParams, CatalogueError } from "@/lib/admin-api";
import { saveSubtitle } from "@/lib/admin-subtitles";
import { lockMediaObject } from "@/lib/media-object-lock";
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
    const titleId = await prisma.$transaction(async (tx) => {
      const subtitle = await tx.subtitle.findUnique({
        where: { id },
        select: {
          isPublished: true,
          animeId: true,
          episode: { select: { animeId: true } },
          mediaAssets: { select: { id: true, provider: true, bucket: true, objectKey: true, retiredAt: true } },
        },
      });
      if (!subtitle) throw new CatalogueError("Subtitle not found", 404);
      if (subtitle.isPublished) throw new CatalogueError("Unpublish the subtitle first", 409);

      const now = new Date();
      for (const asset of subtitle.mediaAssets) {
        if (asset.provider !== 'NEON' || !asset.bucket || !asset.objectKey) {
          throw new CatalogueError("This subtitle has a non-Neon media attachment. Its storage reference must be resolved before deleting the record.", 409);
        }
        await lockMediaObject(tx, asset.bucket, asset.objectKey);
        const current = await tx.mediaAsset.findUnique({ where: { id: asset.id }, select: { subtitleId: true, provider: true, bucket: true, objectKey: true, retiredAt: true } });
        if (!current || current.subtitleId !== id || current.provider !== 'NEON' || current.bucket !== asset.bucket || current.objectKey !== asset.objectKey) {
          throw new CatalogueError("Subtitle media changed while deleting. Refresh and retry.", 409);
        }
        const detached = await tx.mediaAsset.updateMany({
          where: { id: asset.id, subtitleId: id },
          data: { subtitleId: null, retiredAt: current.retiredAt ?? now },
        });
        if (detached.count !== 1) throw new CatalogueError("Subtitle media changed while deleting. Refresh and retry.", 409);
        await tx.mediaObjectCleanup.upsert({
          where: { mediaAssetId: asset.id },
          create: { mediaAssetId: asset.id, nextAttemptAt: now },
          update: { completedAt: null, nextAttemptAt: now, attempts: 0, lastErrorCode: null },
        });
      }
      await tx.subtitle.delete({ where: { id } });
      return subtitle.animeId || subtitle.episode?.animeId || null;
    }, { isolationLevel: 'Serializable' });
    revalidatePath("/");
    if (titleId) revalidatePath(`/anime/${titleId}`);
    return NextResponse.json({ success: true });
  } catch (error) {
    return adminApiError(error, "Failed to delete subtitle");
  }
}
