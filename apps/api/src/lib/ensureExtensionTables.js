// ============================================================================
// Boot-Time Idempotent Schema Guard for Extension Tables
//
// Ensures tables added by recent migrations exist in PostgreSQL on server boot
// even in local dev environments where `prisma migrate deploy` hasn't been
// re-run manually yet. Every statement uses `IF NOT EXISTS`, so running
// `prisma migrate deploy` later remains 100% conflict-free.
// ============================================================================

import { prisma } from './prisma.js';

export const EXTENSION_DDL_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "alert_rules" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL DEFAULT '',
    "conditionType" TEXT NOT NULL,
    "threshold" DOUBLE PRECISION NOT NULL,
    "tolerance" DOUBLE PRECISION,
    "channelInApp" BOOLEAN NOT NULL DEFAULT true,
    "channelPush" BOOLEAN NOT NULL DEFAULT false,
    "channelWebhook" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastTriggeredAt" TIMESTAMP(3),
    "triggerCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "alert_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "alert_rules_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "alert_rules_userId_enabled_idx" ON "alert_rules"("userId", "enabled")`,

  `CREATE TABLE IF NOT EXISTS "user_webhook_endpoints" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "encryptedUrl" TEXT NOT NULL,
    "urlIv" TEXT NOT NULL,
    "urlTag" TEXT NOT NULL,
    "urlMask" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastSentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_webhook_endpoints_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_webhook_endpoints_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "user_webhook_endpoints_userId_idx" ON "user_webhook_endpoints"("userId")`,

  `CREATE TABLE IF NOT EXISTS "auto_tag_rules" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "conditionType" TEXT NOT NULL,
    "thresholdValue" TEXT NOT NULL,
    "assignBehaviorTag" TEXT,
    "assignCustomTagId" TEXT,
    "assignStrategyId" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auto_tag_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "auto_tag_rules_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "auto_tag_rules_userId_enabled_idx" ON "auto_tag_rules"("userId", "enabled")`,

  `CREATE TABLE IF NOT EXISTS "user_killzones" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startMin" INTEGER NOT NULL,
    "endMin" INTEGER NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'custom',
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_killzones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_killzones_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "user_killzones_userId_idx" ON "user_killzones"("userId")`,

  `CREATE TABLE IF NOT EXISTS "crypto_exchange_connections" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "exchange" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "accountId" TEXT,
    "encryptedCredentials" TEXT NOT NULL,
    "credentialsIv" TEXT NOT NULL,
    "credentialsTag" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'active',
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crypto_exchange_connections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crypto_exchange_connections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "crypto_exchange_connections_userId_idx" ON "crypto_exchange_connections"("userId")`,

  `CREATE TABLE IF NOT EXISTS "trade_annotations" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "sharedReportId" TEXT,
    "userId" TEXT,
    "authorName" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "pinTimestamp" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trade_annotations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trade_annotations_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "trade_annotations_sharedReportId_fkey" FOREIGN KEY ("sharedReportId") REFERENCES "shared_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "trade_annotations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "trade_annotations_tradeId_idx" ON "trade_annotations"("tradeId")`,
  `CREATE INDEX IF NOT EXISTS "trade_annotations_sharedReportId_idx" ON "trade_annotations"("sharedReportId")`,

  `CREATE TABLE IF NOT EXISTS "market_news_items" (
    "id" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'macro',
    "symbols" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "currencies" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "impact" TEXT NOT NULL DEFAULT 'medium',
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "market_news_items_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "market_news_items_externalId_key" ON "market_news_items"("externalId")`,
  `CREATE INDEX IF NOT EXISTS "market_news_items_publishedAt_idx" ON "market_news_items"("publishedAt")`,
  `CREATE INDEX IF NOT EXISTS "market_news_items_category_publishedAt_idx" ON "market_news_items"("category", "publishedAt")`,
  `CREATE INDEX IF NOT EXISTS "market_news_items_impact_publishedAt_idx" ON "market_news_items"("impact", "publishedAt")`,

  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "sourceProvider" TEXT NOT NULL DEFAULT 'cboe_delayed'`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "chainTimestamp" TIMESTAMP(3)`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "spotPrice" DOUBLE PRECISION`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "futuresSpot" DOUBLE PRECISION`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "scaleRatio" DOUBLE PRECISION`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "summary" JSONB`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "analytics" JSONB`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "flowSignals" JSONB`,
  `ALTER TABLE "gex_days" ADD COLUMN IF NOT EXISTS "isLocked" BOOLEAN NOT NULL DEFAULT false`,

  `ALTER TABLE "market_import_jobs" ADD COLUMN IF NOT EXISTS "parentId" TEXT`,
  `CREATE INDEX IF NOT EXISTS "market_import_jobs_parentId_idx" ON "market_import_jobs"("parentId")`,
  `CREATE INDEX IF NOT EXISTS "market_import_jobs_startedById_idx" ON "market_import_jobs"("startedById")`,
  `DO $$
  BEGIN
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'market_import_jobs_parentId_fkey'
    ) THEN
      ALTER TABLE "market_import_jobs"
        ADD CONSTRAINT "market_import_jobs_parentId_fkey"
        FOREIGN KEY ("parentId") REFERENCES "market_import_jobs"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
  END $$`,
];

export async function ensureExtensionTables(prismaClient = prisma) {
  if (!prismaClient || typeof prismaClient.$executeRawUnsafe !== 'function') {
    return { applied: 0, skipped: true };
  }

  let applied = 0;
  let errors = 0;
  for (const sql of EXTENSION_DDL_STATEMENTS) {
    try {
      await prismaClient.$executeRawUnsafe(sql);
      applied += 1;
    } catch (err) {
      errors += 1;
      if (errors === 1) {
        console.warn('[db] extension table bootstrap statement skipped:', err?.message || err);
      }
    }
  }
  return { applied, errors, skipped: false };
}
