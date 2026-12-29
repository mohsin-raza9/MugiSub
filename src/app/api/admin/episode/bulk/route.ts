import { NextResponse } from "next/server";
import { badAdminInput, episodeBulkCreate, parseAdminBody } from "@/lib/admin-api";
import { createAdminEpisode, InvalidEpisodeSeason, MovieEpisodesNotAllowed } from "@/lib/admin-episodes";
import { prisma } from "@/lib/prisma";
import { requireAdminRole } from "@/lib/server-auth";

export async function POST(req: Request) {
  const { errorResponse, session } = await requireAdminRole();
  if (errorResponse) return errorResponse;
  const parsed = await parseAdminBody(req, episodeBulkCreate);
  if (!parsed.success) return badAdminInput();
  const results = [];
  for (let index = 0; index < parsed.data.length; index++) {
    const payload = parsed.data[index];
    try {
      const episode = await prisma.$transaction(tx => createAdminEpisode(tx, payload, session.user.id), { isolationLevel: "Serializable" });
      results.push({ index, episodeNumber: payload.episodeNumber, success: true, episode });
    } catch (error) {
      results.push({ index, episodeNumber: payload.episodeNumber, success: false,
        error: error instanceof MovieEpisodesNotAllowed ? "Movie titles cannot have episodes" : error instanceof InvalidEpisodeSeason ? "Season does not belong to this Anime" : "Episode could not be created; an episode with this number may already exist." });
    }
  }
  const succeeded = results.filter(result => result.success).length;
  return NextResponse.json({ success: succeeded === results.length, succeeded, failed: results.length - succeeded, results }, { status: succeeded === results.length ? 201 : 207 });
}
