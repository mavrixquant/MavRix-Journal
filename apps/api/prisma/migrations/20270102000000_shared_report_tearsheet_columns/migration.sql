-- Shared reports tear-sheet & verification columns (additive & idempotent).
-- Aligns PostgreSQL with Prisma SharedReport model:
--   verifiedSeal, mentorEnabled, includeHeatmap, expiresAt.

ALTER TABLE "shared_reports"
  ADD COLUMN IF NOT EXISTS "verifiedSeal" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "shared_reports"
  ADD COLUMN IF NOT EXISTS "mentorEnabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "shared_reports"
  ADD COLUMN IF NOT EXISTS "includeHeatmap" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "shared_reports"
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
