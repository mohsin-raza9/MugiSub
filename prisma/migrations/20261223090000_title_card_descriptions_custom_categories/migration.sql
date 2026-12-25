ALTER TABLE "Anime"
  ALTER COLUMN "category" TYPE TEXT USING "category"::text,
  ADD COLUMN "cardDescription" TEXT;

DROP TYPE "MediaCategory";
