-- Add parent/child import job hierarchy column, foreign key, and missing indexes on market_import_jobs
ALTER TABLE "market_import_jobs" ADD COLUMN IF NOT EXISTS "parentId" TEXT;
CREATE INDEX IF NOT EXISTS "market_import_jobs_parentId_idx" ON "market_import_jobs"("parentId");
CREATE INDEX IF NOT EXISTS "market_import_jobs_startedById_idx" ON "market_import_jobs"("startedById");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'market_import_jobs_parentId_fkey'
  ) THEN
    ALTER TABLE "market_import_jobs"
      ADD CONSTRAINT "market_import_jobs_parentId_fkey"
      FOREIGN KEY ("parentId") REFERENCES "market_import_jobs"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
