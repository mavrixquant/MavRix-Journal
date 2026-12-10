ALTER TABLE "trades"
  ADD COLUMN IF NOT EXISTS "customTagIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "playbookChecks" JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS "user_tags" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'setup',
  "tone" TEXT NOT NULL DEFAULT 'neutral',
  "color" TEXT NOT NULL DEFAULT '#F59E0B',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_tags_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_tags_userId_name_key" ON "user_tags"("userId", "name");
CREATE INDEX IF NOT EXISTS "user_tags_userId_category_idx" ON "user_tags"("userId", "category");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'user_tags_userId_fkey'
  ) THEN
    ALTER TABLE "user_tags"
      ADD CONSTRAINT "user_tags_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
