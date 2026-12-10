-- Additive only: existing trades receive empty behaviorTags and null executionScore.
ALTER TABLE "trades"
  ADD COLUMN "behaviorTags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "executionScore" INTEGER;
