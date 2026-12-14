ALTER TABLE "accounts"
ADD COLUMN IF NOT EXISTS "riskProfile" JSONB;

ALTER TABLE "trades"
ADD COLUMN IF NOT EXISTS "parentTradeGroupId" TEXT,
ADD COLUMN IF NOT EXISTS "initialStopLoss" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "initialRiskAmount" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "slippagePoints" DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS "mfeSource" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN IF NOT EXISTS "maeSource" TEXT NOT NULL DEFAULT 'manual';

CREATE INDEX IF NOT EXISTS "trades_parentTradeGroupId_idx"
ON "trades"("parentTradeGroupId");

CREATE TABLE IF NOT EXISTS "trade_attachments" (
  "id" TEXT NOT NULL,
  "tradeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tag" TEXT NOT NULL DEFAULT 'setup',
  "caption" TEXT NOT NULL DEFAULT '',
  "mimeType" TEXT NOT NULL DEFAULT 'image/webp',
  "width" INTEGER,
  "height" INTEGER,
  "dataUrl" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "trade_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "trade_attachments_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "trade_attachments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "trade_attachments_tradeId_idx" ON "trade_attachments"("tradeId");
CREATE INDEX IF NOT EXISTS "trade_attachments_userId_idx" ON "trade_attachments"("userId");

CREATE TABLE IF NOT EXISTS "account_cash_events" (
  "id" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "amount" DOUBLE PRECISION NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "date" TEXT NOT NULL,
  "firmName" TEXT NOT NULL DEFAULT '',
  "splitPct" DOUBLE PRECISION,
  "notes" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_cash_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "account_cash_events_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "account_cash_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "account_cash_events_accountId_date_idx" ON "account_cash_events"("accountId", "date");
CREATE INDEX IF NOT EXISTS "account_cash_events_userId_date_idx" ON "account_cash_events"("userId", "date");

CREATE TABLE IF NOT EXISTS "periodic_reviews" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "periodType" TEXT NOT NULL,
  "periodKey" TEXT NOT NULL,
  "accountId" TEXT,
  "summary" TEXT NOT NULL DEFAULT '',
  "winsHighlights" TEXT NOT NULL DEFAULT '',
  "mistakesToFix" TEXT NOT NULL DEFAULT '',
  "actionItems" JSONB NOT NULL DEFAULT '[]',
  "processGrade" TEXT NOT NULL DEFAULT '',
  "statsSnapshot" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "periodic_reviews_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "periodic_reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "periodic_reviews_userId_periodType_periodKey_key"
ON "periodic_reviews"("userId", "periodType", "periodKey");
CREATE INDEX IF NOT EXISTS "periodic_reviews_userId_periodType_idx"
ON "periodic_reviews"("userId", "periodType");

CREATE TABLE IF NOT EXISTS "user_chart_drawings" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "symbol" TEXT NOT NULL,
  "drawings" JSONB NOT NULL DEFAULT '[]',
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_chart_drawings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_chart_drawings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_chart_drawings_userId_symbol_key"
ON "user_chart_drawings"("userId", "symbol");
CREATE INDEX IF NOT EXISTS "user_chart_drawings_userId_idx"
ON "user_chart_drawings"("userId");
