BEGIN;

CREATE TYPE "MediaCategory" AS ENUM ('Anime', 'Movies', 'Dramas', 'Series');

ALTER TABLE "Anime"
  ADD COLUMN "category" "MediaCategory",
  ADD COLUMN "slug" TEXT,
  ADD COLUMN "titleEnglish" TEXT,
  ADD COLUMN "titleJapanese" TEXT,
  ADD COLUMN "isPublished" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Subtitle"
  ADD COLUMN "isPublished" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "versionLabel" TEXT;

-- Map only direct matches. NULL category is the admin classification queue.
UPDATE "Anime"
SET "category" = CASE "type"
  WHEN 'Movie' THEN 'Movies'::"MediaCategory"
  WHEN 'Drama' THEN 'Dramas'::"MediaCategory"
END
WHERE "type" IN ('Movie', 'Drama');

-- The final suffix is a unique sequence number ordered by existing ID.
-- Every slug has a suffix, including titles whose stems end in digits.
WITH stems AS (
  SELECT "id",
    trim(BOTH '-' FROM left(regexp_replace(lower("title" COLLATE "C"), '[^a-z0-9]+', '-', 'g'), 80)) AS stem,
    row_number() OVER (ORDER BY "id" COLLATE "C") AS suffix
  FROM "Anime"
)
UPDATE "Anime" AS anime
SET "slug" = COALESCE(NULLIF(stems.stem, ''), 'title') || '-' || stems.suffix
FROM stems
WHERE anime."id" = stems."id";

CREATE UNIQUE INDEX "Anime_slug_key" ON "Anime"("slug");

COMMIT;
