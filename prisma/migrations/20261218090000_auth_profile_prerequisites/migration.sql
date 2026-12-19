-- Add fields required by the existing Better Auth and profile schema.
ALTER TABLE "User"
  ADD COLUMN "username" TEXT,
  ADD COLUMN "displayUsername" TEXT,
  ADD COLUMN "banned" BOOLEAN DEFAULT false,
  ADD COLUMN "banReason" TEXT,
  ADD COLUMN "banExpires" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

ALTER TABLE "Session" ADD COLUMN "impersonatedBy" TEXT;

ALTER TABLE "Profile"
  ADD COLUMN "language" TEXT DEFAULT 'en',
  ADD COLUMN "timezone" TEXT DEFAULT 'UTC';
