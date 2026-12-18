import { NextResponse } from "next/server";
import { adminApiError, badAdminInput, episodeBulkCreate, parseAdminBody } from "@/lib/admin-api";
import { createAdminEpisode, InvalidEpisodeSeason } from "@/lib/admin-episodes";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

export async function POST(req: Request) {
  const { errorResponse, session } = await requireAdminRole();
  if (errorResponse) return errorResponse;

  const parsed = await parseAdminBody(req, episodeBulkCreate);
  if (!parsed.success) return badAdminInput();

  try {
    const episodes = await prisma.$transaction(async (tx) => {
      const created = [];
      for (const payload of parsed.data) {
        created.push(await createAdminEpisode(tx, payload, session.user.id));
      }
      return created;
    });
    return NextResponse.json({ success: true, count: episodes.length, episodes }, { status: 201 });
  } catch (error) {
    if (error instanceof InvalidEpisodeSeason) return badAdminInput("Season does not belong to this anime");
    return adminApiError(error, "Failed to create Bulk Episode records", "An episode with this number already exists for this Anime.");
  }
}
