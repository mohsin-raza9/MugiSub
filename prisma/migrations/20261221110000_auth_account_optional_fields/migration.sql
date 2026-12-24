-- Additive Better Auth compatibility; existing credential accounts remain unchanged.
ALTER TABLE "Account"
  ADD COLUMN "accessTokenExpiresAt" TIMESTAMP(3),
  ADD COLUMN "refreshTokenExpiresAt" TIMESTAMP(3),
  ADD COLUMN "scope" TEXT;
