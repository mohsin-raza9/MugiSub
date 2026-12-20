import { NextResponse } from "next/server";
import { adminApiError, adminRead, badAdminInput, subtitleList } from "@/lib/admin-api";
import { saveSubtitle } from "@/lib/admin-subtitles";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

export async function POST(req: Request) {
  const { errorResponse, session } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  try {
    const subtitle = await saveSubtitle(req, session.user.id);
    return NextResponse.json({ success: true, subtitle }, { status: 201 });
  } catch (error) {
    return adminApiError(error, "Failed to create Subtitle record");
  }
}

export async function GET(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const query = subtitleList.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return badAdminInput();
  const { animeId, episodeId, isPublished } = query.data;

  try {
    return adminRead(await prisma.subtitle.findMany({
      where: {
        episodeId,
        isPublished: isPublished === undefined ? undefined : isPublished === "true",
        OR: animeId ? [{ animeId }, { episode: { animeId } }] : undefined,
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    }));
  } catch (error) {
    return adminApiError(error, "Failed to list subtitles");
  }
}
