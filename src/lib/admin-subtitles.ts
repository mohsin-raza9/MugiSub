import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { CatalogueError, parseAdminBody, subtitleCreate, subtitleUpdate } from "@/lib/admin-api";
import { readSubtitleUpload, uploadSubtitle } from "@/lib/subtitle-storage";
import { prisma } from "@/lib/prisma";

type Metadata = z.output<typeof subtitleUpdate>;
type Input = { data: Metadata & { fileUrl?: string }; file?: File };

async function readInput(request: Request, id?: string): Promise<Input> {
  if (request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data")) {
    return readSubtitleUpload(request);
  }
  const parsed = id
    ? await parseAdminBody(request, subtitleUpdate)
    : await parseAdminBody(request, subtitleCreate);
  if (!parsed.success) throw new CatalogueError("Invalid subtitle metadata");
  return { data: parsed.data };
}

async function resolveOwner(tx: Prisma.TransactionClient, data: Metadata, id?: string) {
  const current = id ? await tx.subtitle.findUnique({ where: { id } }) : null;
  if (id && !current) throw new CatalogueError("Subtitle not found", 404);
  const episodeId = data.episodeId === undefined ? current?.episodeId ?? null : data.episodeId;
  let animeId = data.animeId === undefined ? current?.animeId ?? null : data.animeId;
  if (episodeId) {
    const episode = await tx.episode.findUnique({ where: { id: episodeId }, select: { animeId: true } });
    if (!episode || (animeId && animeId !== episode.animeId)) {
      throw new CatalogueError("Episode does not belong to this title");
    }
    animeId = episode.animeId;
  }
  if (!animeId) throw new CatalogueError("A title or episode is required");
  const parent = await tx.anime.findUnique({ where: { id: animeId }, select: { isPublished: true } });
  if (!parent) throw new CatalogueError("Unknown title");
  const moved = current && (current.animeId !== animeId || current.episodeId !== episodeId);
  if ((data.isPublished || (moved && current.isPublished && data.isPublished !== false)) && !parent.isPublished) {
    throw new CatalogueError("Publish the title first", 409);
  }
  return { animeId, episodeId };
}

export async function saveSubtitle(request: Request, actorId: string, id?: string) {
  const { data, file } = await readInput(request, id);
  if (file && data.format) {
    // Validate references before sending bytes, then recheck them at commit.
    await resolveOwner(prisma, data, id);
    data.fileUrl = await uploadSubtitle(file, data.format);
    data.isPublished ??= false;
    data.isVerified ??= false;
  }

  return prisma.$transaction(async (tx) => {
    const owner = await resolveOwner(tx, data, id);
    if (id) {
      return tx.subtitle.update({
        where: { id },
        data: { ...data, ...owner, uploadedById: file ? actorId : undefined },
      });
    }
    if (!data.fileUrl) throw new CatalogueError("A subtitle file is required");
    return tx.subtitle.create({
      data: {
        ...data, ...owner,
        fileUrl: data.fileUrl,
        language: data.language ?? "en",
        languageName: data.languageName ?? data.language ?? "English",
        uploadedById: actorId,
      },
    });
  }, { isolationLevel: "Serializable" });
}
