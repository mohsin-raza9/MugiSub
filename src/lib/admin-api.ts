import { AnimeStatus, AnimeType, Role, SubtitleFormat } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { databaseUnavailableResponse, isTransientDatabaseError } from "@/lib/database-errors";

const recordId = z.string().max(128).regex(/^[A-Za-z0-9_-]+$/);
const nullableId = z.union([recordId, z.literal(""), z.null()]).transform((id) => id || null);
const title = z.string().trim().min(1).max(500);
const nullableText = (max: number) => z.string().trim().max(max).nullable()
  .transform((value) => value || null);
const numberInput = z.union([z.number(), z.string().trim().min(1).pipe(z.coerce.number())]);
const count = numberInput.pipe(z.number().int().min(0).max(2147483647));
const score = numberInput.pipe(z.number().min(0));
const date = z.union([z.iso.date(), z.iso.datetime({ offset: true }), z.literal(""), z.null()])
  .transform((value) => value || null);
const imageUrl = z.union([z.url({ protocol: /^https?$/ }).max(4096), z.literal(""), z.null()])
  .transform((value) => value || null);
// Subtitle URLs are fetched by the server, so only persist URLs on the upload provider's delivery host.
const subtitleUrl = z.url({ protocol: /^https$/, hostname: /^res\.cloudinary\.com$/ }).max(4096)
  .refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return !url.username && !url.password && !url.port;
  });
const optionalSubtitleUrl = z.union([subtitleUrl, z.literal(""), z.null()]).transform((value) => value || null);
const animeType = z.string().trim().toLowerCase().transform((value) =>
  value === "season" ? AnimeType.TV : Object.values(AnimeType).find((type) => type.toLowerCase() === value)
).pipe(z.enum(AnimeType));
const animeStatus = z.string().trim().toLowerCase().transform((value) =>
  Object.values(AnimeStatus).find((status) => status.toLowerCase() === value)
).pipe(z.enum(AnimeStatus));

export const adminRecordParams = z.object({ id: recordId });
const selectQuery = z.enum(["true", "false"]).optional();
export const adminAnimeQuery = z.object({ select: selectQuery });
export const adminSeasonQuery = adminAnimeQuery.extend({ animeId: recordId.optional() });

const subtitleMetadata = z.object({
  subtitleUrl: optionalSubtitleUrl.optional(),
  subtitleLanguage: nullableText(35).optional(),
  subtitleLanguageName: nullableText(100).optional(),
  subtitleFormat: z.enum(SubtitleFormat).optional(),
  subtitleIsVerified: z.boolean().optional(),
  subtitleVersionLabel: nullableText(120).optional(),
  subtitleFileSizeKb: count.nullable().optional(),
});

export const animeFields = z.object({
  title,
  titleEnglish: nullableText(500).optional(),
  titleJapanese: nullableText(500).optional(),
  slug: z.string().trim().min(1).max(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  category: nullableText(80).optional(),
  isPublished: z.boolean().optional(),
  releaseYear: numberInput.pipe(z.number().int().min(1000).max(9999)).optional(),
  type: animeType,
  status: animeStatus,
  description: nullableText(20000).optional(),
  cardDescription: nullableText(2000).optional(),
  imageUrl: imageUrl.optional(),
  episodesCount: count.nullable().optional(),
  releaseDate: date.optional(),
  upcomingDate: date.optional(),
  ratingCount: count.optional(),
  popularityScore: score.optional(),
  trendingScore: score.optional(),
  viewsCount: count.optional(),
  likesCount: count.optional(),
});

export const animeCreate = animeFields.extend(subtitleMetadata.shape);
export const animeUpdate = animeFields.partial().refine((input) => Object.keys(input).length > 0);
const seasonFields = z.object({ number: count, title: nullableText(500).optional() });
export const seasonCreate = seasonFields.extend({ animeId: recordId });
export const seasonUpdate = seasonFields.partial().refine((input) => Object.keys(input).length > 0);

const episodeFields = z.object({
  title,
  episodeNumber: count,
  seasonId: nullableId.optional(),
  description: nullableText(20000).optional(),
  airingDate: date.optional(),
  airDate: date.optional(),
});
export const episodeCreate = episodeFields.extend({ animeId: recordId, ...subtitleMetadata.shape });
export const episodeBulkCreate = z.array(episodeCreate).min(1).max(100);
export const episodeUpdate = episodeFields.partial().refine((input) => Object.keys(input).length > 0);

export const episodeList = z.strictObject({
  animeId: recordId.optional(),
  seasonId: recordId.optional(),
});

export const subtitleList = z.strictObject({
  animeId: recordId.optional(),
  episodeId: recordId.optional(),
  isPublished: z.enum(["true", "false"]).optional(),
});

const subtitleFields = z.strictObject({
  animeId: nullableId.optional(),
  episodeId: nullableId.optional(),
  language: z.string().trim().min(1).max(35).optional(),
  languageName: z.string().trim().min(1).max(100).optional(),
  versionLabel: nullableText(120).optional(),
  format: z.enum(SubtitleFormat).optional(),
  isVerified: z.boolean().optional(),
  isPublished: z.boolean().optional(),
  fileSizeKb: count.nullable().optional(),
});

export const subtitleCreate = subtitleFields.extend({ fileUrl: subtitleUrl.optional() })
  .refine((input) => Boolean(input.animeId || input.episodeId));
export const subtitleUpdate = subtitleFields.refine((input) => Object.keys(input).length > 0);
export const uploadMetadata = subtitleFields.omit({ fileSizeKb: true });

export const adminUserQuery = z.object({
  search: z.string().trim().max(200).optional(),
  role: z.enum(Role).optional(),
});
export const adminUserUpdate = z.strictObject({
  userId: recordId,
  role: z.enum(Role).optional(),
  banned: z.boolean().optional(),
  banReason: nullableText(500).optional(),
}).refine((input) =>
  (input.role !== undefined || input.banned !== undefined) &&
  (input.banReason == null || input.banned === true)
);

export async function parseAdminBody<Schema extends z.ZodType>(request: Request, schema: Schema) {
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const data: unknown = type === "application/json" ? await request.json().catch(() => undefined) : undefined;
  return schema.safeParse(data);
}

export function badAdminInput(error = "Invalid request") {
  return NextResponse.json({ error }, { status: 400 });
}

export function adminRead(data: unknown) {
  return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
}

export class CatalogueError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export function adminApiError(error: unknown, message: string, duplicateMessage?: string) {
  if (isTransientDatabaseError(error)) {
    console.error(`${message}: database temporarily unavailable`);
    return databaseUnavailableResponse();
  }
  if (error instanceof CatalogueError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error && typeof error === "object" && "code" in error) {
    if (error.code === "P2002" && duplicateMessage) return badAdminInput(duplicateMessage);
    if (error.code === "P2002") return NextResponse.json({ error: "Duplicate catalogue value" }, { status: 409 });
    if (error.code === "P2003") return badAdminInput("Invalid record reference");
    if (error.code === "P2025") return NextResponse.json({ error: "Record not found" }, { status: 404 });
    if (error.code === "P2034") return NextResponse.json({ error: "Concurrent update. Please retry." }, { status: 409 });
  }
  console.error(message);
  return NextResponse.json({ error: message }, { status: 500 });
}

export function embeddedSubtitle(payload: z.output<typeof subtitleMetadata>) {
  if (!payload.subtitleUrl) return null;
  return {
    fileUrl: payload.subtitleUrl,
    language: payload.subtitleLanguage || "en",
    languageName: payload.subtitleLanguageName || "English",
    format: payload.subtitleFormat ?? SubtitleFormat.SRT,
    isVerified: payload.subtitleIsVerified ?? false,
    versionLabel: payload.subtitleVersionLabel ?? null,
    fileSizeKb: payload.subtitleFileSizeKb ?? null,
  };
}
