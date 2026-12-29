import { NextResponse } from "next/server";
import { adminApiError, adminRead, adminSeasonQuery, badAdminInput, parseAdminBody, seasonCreate } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

export async function POST(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const parsed = await parseAdminBody(req, seasonCreate);
  if (!parsed.success) return badAdminInput();
  try {
    const anime = await prisma.anime.findUnique({ where: { id: parsed.data.animeId }, select: { type: true } });
    if (!anime) return NextResponse.json({ error: "Title not found" }, { status: 404 });
    if (anime.type === "Movie") return badAdminInput("Movie titles cannot have seasons");
    const season = await prisma.season.create({ data: parsed.data });
    return NextResponse.json({ success: true, season }, { status: 201 });
  } catch (error) {
    return adminApiError(error, "Failed to create Season record", "A season with this number already exists for this Anime.");
  }
}

export async function GET(req: Request) {
  const { errorResponse } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const params = new URL(req.url).searchParams;
  const query = adminSeasonQuery.safeParse({
    animeId: params.get("animeId") ?? undefined,
    select: params.get("select") ?? undefined,
  });
  if (!query.success) return badAdminInput();

  try {
    const where = { animeId: query.data.animeId };
    const seasons = query.data.select === "true"
      ? await prisma.season.findMany({
          where,
          select: { id: true, title: true, number: true },
          orderBy: { number: "asc" },
        })
      : await prisma.season.findMany({ where, orderBy: { number: "asc" } });
    return adminRead(seasons);
  } catch (error) {
    return adminApiError(error, "Failed to fetch Season records");
  }
}
