import { NextResponse } from "next/server";
import { adminApiError, adminRead, badAdminInput, subtitleList } from "@/lib/admin-api";
import { saveSubtitle } from "@/lib/admin-subtitles";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";
import { paginationHeaders, readPagination } from "@/lib/pagination";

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
  const params = new URL(req.url).searchParams;
  const query = subtitleList.safeParse({
    animeId: params.get("animeId") ?? undefined,
    episodeId: params.get("episodeId") ?? undefined,
    isPublished: params.get("isPublished") ?? undefined,
  });
  if (!query.success) return badAdminInput();
  const { animeId, episodeId, isPublished } = query.data;
  const pagination = readPagination(req.url);
  if (!pagination) return badAdminInput("Invalid pagination");

  try {
    const where = {
        episodeId,
        isPublished: isPublished === undefined ? undefined : isPublished === "true",
        OR: animeId ? [{ animeId }, { episode: { animeId } }] : undefined,
      };
    const [total, subtitles] = await Promise.all([prisma.subtitle.count({ where }), prisma.subtitle.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: pagination.skip, take: pagination.take,
    })]);
    return NextResponse.json(subtitles, { headers: { "Cache-Control": "private, no-store", ...paginationHeaders(total, pagination.page, pagination.pageSize) } });
  } catch (error) {
    return adminApiError(error, "Failed to list subtitles");
  }
}
