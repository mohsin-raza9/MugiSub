BEGIN;

CREATE TYPE "StorageProvider" AS ENUM ('CLOUDINARY', 'NEON', 'EXTERNAL');
CREATE TYPE "MediaKind" AS ENUM ('SUBTITLE', 'POSTER', 'BANNER', 'THUMBNAIL', 'TRAILER');
CREATE TYPE "MediaUploadIntentState" AS ENUM ('PENDING', 'ATTACHED', 'CLEANUP_PENDING', 'CLEANED');

CREATE TABLE "MediaAsset" (
  "id" TEXT NOT NULL,
  "animeId" TEXT,
  "subtitleId" TEXT,
  "kind" "MediaKind" NOT NULL,
  "slot" INTEGER NOT NULL DEFAULT 0,
  "provider" "StorageProvider" NOT NULL,
  "bucket" TEXT,
  "objectKey" TEXT,
  "legacyUrl" TEXT,
  "mimeType" TEXT,
  "sizeBytes" BIGINT,
  "width" INTEGER,
  "height" INTEGER,
  "durationMs" INTEGER,
  "originalName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "retiredAt" TIMESTAMP(3),

  CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MediaAsset_exactly_one_owner" CHECK (("animeId" IS NOT NULL) <> ("subtitleId" IS NOT NULL)),
  CONSTRAINT "MediaAsset_kind_owner" CHECK (
    ("subtitleId" IS NOT NULL AND "kind" = 'SUBTITLE' AND "slot" = 0) OR
    ("animeId" IS NOT NULL AND "kind" <> 'SUBTITLE')
  ),
  CONSTRAINT "MediaAsset_storage_location" CHECK (
    ("provider" = 'NEON' AND NULLIF("bucket", '') IS NOT NULL AND NULLIF("objectKey", '') IS NOT NULL AND "legacyUrl" IS NULL) OR
    ("provider" IN ('CLOUDINARY', 'EXTERNAL') AND "bucket" IS NULL AND "objectKey" IS NULL AND NULLIF("legacyUrl", '') IS NOT NULL)
  ),
  CONSTRAINT "MediaAsset_metadata_nonnegative" CHECK (
    "slot" >= 0 AND ("sizeBytes" IS NULL OR "sizeBytes" >= 0) AND
    ("width" IS NULL OR "width" > 0) AND ("height" IS NULL OR "height" > 0) AND
    ("durationMs" IS NULL OR "durationMs" >= 0)
  )
);

CREATE TABLE "MediaUploadIntent" (
  "id" TEXT NOT NULL,
  "bucket" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "kind" "MediaKind" NOT NULL,
  "state" "MediaUploadIntentState" NOT NULL DEFAULT 'PENDING',
  "mediaAssetId" TEXT,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3),
  "lastErrorCode" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "MediaUploadIntent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MediaUploadIntent_location" CHECK (NULLIF("bucket", '') IS NOT NULL AND NULLIF("objectKey", '') IS NOT NULL),
  CONSTRAINT "MediaUploadIntent_attempts_nonnegative" CHECK ("attempts" >= 0),
  CONSTRAINT "MediaUploadIntent_attached_asset" CHECK (
    ("state" = 'ATTACHED' AND "mediaAssetId" IS NOT NULL) OR
    ("state" <> 'ATTACHED' AND "mediaAssetId" IS NULL)
  )
);

CREATE TABLE "MediaObjectCleanup" (
  "id" TEXT NOT NULL,
  "mediaAssetId" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  "lastErrorCode" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MediaObjectCleanup_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MediaObjectCleanup_attempts_nonnegative" CHECK ("attempts" >= 0)
);

CREATE UNIQUE INDEX "MediaAsset_provider_bucket_objectKey_key" ON "MediaAsset"("provider", "bucket", "objectKey");
CREATE INDEX "MediaAsset_animeId_kind_retiredAt_idx" ON "MediaAsset"("animeId", "kind", "retiredAt");
CREATE INDEX "MediaAsset_subtitleId_retiredAt_idx" ON "MediaAsset"("subtitleId", "retiredAt");
CREATE UNIQUE INDEX "MediaAsset_active_title_slot" ON "MediaAsset"("animeId", "kind", "slot")
  WHERE "animeId" IS NOT NULL AND "retiredAt" IS NULL;
CREATE UNIQUE INDEX "MediaAsset_active_subtitle" ON "MediaAsset"("subtitleId")
  WHERE "subtitleId" IS NOT NULL AND "retiredAt" IS NULL;

CREATE UNIQUE INDEX "MediaUploadIntent_mediaAssetId_key" ON "MediaUploadIntent"("mediaAssetId");
CREATE UNIQUE INDEX "MediaUploadIntent_bucket_objectKey_key" ON "MediaUploadIntent"("bucket", "objectKey");
CREATE INDEX "MediaUploadIntent_state_expiresAt_idx" ON "MediaUploadIntent"("state", "expiresAt");
CREATE INDEX "MediaUploadIntent_state_nextAttemptAt_idx" ON "MediaUploadIntent"("state", "nextAttemptAt");

CREATE UNIQUE INDEX "MediaObjectCleanup_mediaAssetId_key" ON "MediaObjectCleanup"("mediaAssetId");
CREATE INDEX "MediaObjectCleanup_completedAt_nextAttemptAt_idx" ON "MediaObjectCleanup"("completedAt", "nextAttemptAt");

ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_animeId_fkey"
  FOREIGN KEY ("animeId") REFERENCES "Anime"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_subtitleId_fkey"
  FOREIGN KEY ("subtitleId") REFERENCES "Subtitle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MediaUploadIntent" ADD CONSTRAINT "MediaUploadIntent_mediaAssetId_fkey"
  FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MediaObjectCleanup" ADD CONSTRAINT "MediaObjectCleanup_mediaAssetId_fkey"
  FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
