ALTER TABLE "MediaUploadIntent"
  ADD COLUMN "ownerType" TEXT NOT NULL DEFAULT 'ANIME',
  ADD COLUMN "ownerId" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "slot" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "originalName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "mimeType" TEXT NOT NULL DEFAULT '';

CREATE INDEX "MediaUploadIntent_ownerType_ownerId_state_idx"
  ON "MediaUploadIntent"("ownerType", "ownerId", "state");
