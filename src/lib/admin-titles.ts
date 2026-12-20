import { randomUUID } from "node:crypto";
import type { z } from "zod";
import { animeFields, CatalogueError, embeddedSubtitle, type animeCreate, type animeUpdate } from "@/lib/admin-api";
import { prisma } from "@/lib/prisma";

type TitleInput = z.output<typeof animeUpdate>;

function generatedSlug(title: string) {
  const stem = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 80).replace(/^-|-$/g, "");
  return (stem || "title") + "-" + randomUUID().replaceAll("-", "").slice(0, 12);
}

function titleData(input: TitleInput) {
  const { releaseDate, releaseYear, upcomingDate, imageUrl, ...fields } = input;
  const date = releaseDate ?? upcomingDate;
  if (date && releaseYear && new Date(date).getUTCFullYear() !== releaseYear) {
    throw new CatalogueError("Release year does not match release date");
  }
  // The existing model stores a date. Year-only input uses January 1 UTC.
  let release: Date | null | undefined;
  if (date) release = new Date(date);
  else if (releaseYear) release = new Date(Date.UTC(releaseYear, 0, 1));
  else if (releaseDate !== undefined || upcomingDate !== undefined) release = null;
  return { ...fields, releaseDate: release, image: imageUrl };
}

export async function createTitle(payload: z.output<typeof animeCreate>, actorId: string) {
  const subtitle = payload.type === "Movie" ? embeddedSubtitle(payload) : null;
  if (payload.isPublished && !payload.category) throw new CatalogueError("Choose a category before publishing");
  const data = titleData(animeFields.parse(payload));
  return prisma.anime.create({
    data: {
      ...data,
      title: payload.title,
      type: payload.type,
      status: payload.status,
      slug: payload.slug ?? generatedSlug(payload.title),
      subtitle: subtitle ? { create: { ...subtitle, uploadedById: actorId } } : undefined,
    },
  });
}

export async function updateTitle(id: string, input: TitleInput) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.anime.findUnique({
      where: { id }, select: { title: true, slug: true, category: true, isPublished: true },
    });
    if (!current) throw new CatalogueError("Title not found", 404);
    const category = input.category === undefined ? current.category : input.category;
    if ((input.isPublished ?? current.isPublished) && !category) {
      throw new CatalogueError("Choose a category before publishing");
    }
    return tx.anime.update({
      where: { id },
      data: { ...titleData(input), slug: input.slug ?? current.slug ?? generatedSlug(input.title ?? current.title) },
    });
  }, { isolationLevel: "Serializable" });
}
