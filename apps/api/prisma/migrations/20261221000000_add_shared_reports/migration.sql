CREATE TABLE IF NOT EXISTS "shared_reports" (
  "id"              TEXT         NOT NULL,
  "token"           TEXT         NOT NULL,
  "userId"          TEXT         NOT NULL,
  "accountId"       TEXT,
  "title"           TEXT         NOT NULL DEFAULT '',
  "period"          TEXT         NOT NULL DEFAULT 'all',
  "hideAmounts"     BOOLEAN      NOT NULL DEFAULT false,
  "showAccountName" BOOLEAN      NOT NULL DEFAULT true,
  "snapshot"        JSONB,
  "viewCount"       INTEGER      NOT NULL DEFAULT 0,
  "revokedAt"       TIMESTAMP(3),
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "shared_reports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "shared_reports_token_key" ON "shared_reports"("token");
CREATE INDEX IF NOT EXISTS "shared_reports_userId_idx" ON "shared_reports"("userId");
CREATE INDEX IF NOT EXISTS "shared_reports_token_idx" ON "shared_reports"("token");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'shared_reports_userId_fkey'
  ) THEN
    ALTER TABLE "shared_reports"
      ADD CONSTRAINT "shared_reports_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'shared_reports_accountId_fkey'
  ) THEN
    ALTER TABLE "shared_reports"
      ADD CONSTRAINT "shared_reports_accountId_fkey"
      FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
