-- AlterTable: Enriched delayed options analytics & governance fields on gex_days
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "sourceProvider" TEXT NOT NULL DEFAULT 'cboe_delayed';
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "chainTimestamp" TIMESTAMP(3);
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "spotPrice" DOUBLE PRECISION;
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "futuresSpot" DOUBLE PRECISION;
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "scaleRatio" DOUBLE PRECISION;
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "summary" JSONB;
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "analytics" JSONB;
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "flowSignals" JSONB;
ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "isLocked" BOOLEAN NOT NULL DEFAULT false;
