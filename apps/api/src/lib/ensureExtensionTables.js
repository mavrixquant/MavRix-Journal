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

  `CREATE TABLE IF NOT EXISTS "promo_codes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'pro',
    "durationDays" INTEGER,
    "maxUses" INTEGER NOT NULL DEFAULT 1,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT NOT NULL DEFAULT '',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_codes_pkey" PRIMARY KEY ("id")
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "promo_codes_code_key" ON "promo_codes"("code")`,
  `CREATE INDEX IF NOT EXISTS "promo_codes_isActive_expiresAt_idx" ON "promo_codes"("isActive", "expiresAt")`,

  `CREATE TABLE IF NOT EXISTS "promo_redemptions" (
    "id" TEXT NOT NULL,
    "promoCodeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promo_redemptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "promo_redemptions_promoCodeId_fkey" FOREIGN KEY ("promoCodeId") REFERENCES "promo_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "promo_redemptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "promo_redemptions_promoCodeId_userId_key" ON "promo_redemptions"("promoCodeId", "userId")`,
  `CREATE INDEX IF NOT EXISTS "promo_redemptions_userId_idx" ON "promo_redemptions"("userId")`,

  `CREATE TABLE IF NOT EXISTS "billing_subscriptions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'manual_admin',
    "tier" TEXT NOT NULL DEFAULT 'free',
    "status" TEXT NOT NULL DEFAULT 'active',
    "billingCycle" TEXT NOT NULL DEFAULT 'monthly',
    "externalCustomerId" TEXT,
    "externalSubId" TEXT,
    "trialEndsAt" TIMESTAMP(3),
    "currentPeriodEnd" TIMESTAMP(3),
    "promoCodeUsed" TEXT,
    "requestedTier" TEXT,
    "requestNote" TEXT,
    "requestedAt" TIMESTAMP(3),
    "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "billing_subscriptions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "billing_subscriptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "billing_subscriptions_userId_key" ON "billing_subscriptions"("userId")`,
  `CREATE INDEX IF NOT EXISTS "billing_subscriptions_status_tier_idx" ON "billing_subscriptions"("status", "tier")`,

  `ALTER TABLE "backtest_sessions" ADD COLUMN IF NOT EXISTS "simulationConfig" JSONB NOT NULL DEFAULT '{}'::jsonb`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "originalQuantity" DOUBLE PRECISION`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "realizedPartialPnl" DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "swapAccrued" DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "slippageCost" DOUBLE PRECISION NOT NULL DEFAULT 0`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "breakevenR" DOUBLE PRECISION`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "breakevenTriggered" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "trailingStopPoints" DOUBLE PRECISION`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "peakPrice" DOUBLE PRECISION`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "legs" JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "simulationMeta" JSONB NOT NULL DEFAULT '{}'::jsonb`,
  `ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "backtest_trades_idempotencyKey_key" ON "backtest_trades"("idempotencyKey")`,

  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "shareType" TEXT NOT NULL DEFAULT 'performance'`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "dateFrom" TEXT`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "dateTo" TEXT`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "tradeIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "includeTrades" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "includeNotes" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "snapshotOnly" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "verifiedSeal" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "mentorEnabled" BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "includeHeatmap" BOOLEAN NOT NULL DEFAULT true`,
  `ALTER TABLE "shared_reports" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3)`,

  `CREATE TABLE IF NOT EXISTS "trade_execution_legs" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "legType" TEXT NOT NULL DEFAULT 'entry',
    "side" TEXT NOT NULL DEFAULT 'buy',
    "quantity" DOUBLE PRECISION NOT NULL,
    "price" DOUBLE PRECISION NOT NULL,
    "fee" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "executedAt" TEXT NOT NULL DEFAULT '',
    "externalFillId" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trade_execution_legs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "trade_execution_legs_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "trade_execution_legs_tradeId_idx" ON "trade_execution_legs"("tradeId")`,

  `CREATE TABLE IF NOT EXISTS "options_trade_details" (
    "id" TEXT NOT NULL,
    "tradeId" TEXT NOT NULL,
    "legIndex" INTEGER NOT NULL DEFAULT 0,
    "strategyType" TEXT NOT NULL DEFAULT 'single',
    "optionType" TEXT NOT NULL DEFAULT 'call',
    "side" TEXT NOT NULL DEFAULT 'long',
    "strike" DOUBLE PRECISION NOT NULL,
    "expiration" TEXT NOT NULL,
    "contracts" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "entryPremium" DOUBLE PRECISION,
    "exitPremium" DOUBLE PRECISION,
    "iv" DOUBLE PRECISION,
    "delta" DOUBLE PRECISION,
    "gamma" DOUBLE PRECISION,
    "theta" DOUBLE PRECISION,
    "vega" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'open',
    "assignmentTradeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "options_trade_details_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "options_trade_details_tradeId_fkey" FOREIGN KEY ("tradeId") REFERENCES "trades"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "options_trade_details_tradeId_idx" ON "options_trade_details"("tradeId")`,

  `CREATE TABLE IF NOT EXISTS "paper_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'Live Paper Desk',
    "balance" DOUBLE PRECISION NOT NULL DEFAULT 100000,
    "startingBalance" DOUBLE PRECISION NOT NULL DEFAULT 100000,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "linkedAccountId" TEXT,
    "commissionPerUnit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "paper_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "paper_accounts_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "paper_accounts_userId_name_key" ON "paper_accounts"("userId", "name")`,
  `CREATE INDEX IF NOT EXISTS "paper_accounts_userId_idx" ON "paper_accounts"("userId")`,

  `CREATE TABLE IF NOT EXISTS "paper_orders" (
    "id" TEXT NOT NULL,
    "paperAccountId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "orderType" TEXT NOT NULL DEFAULT 'market',
    "status" TEXT NOT NULL DEFAULT 'open',
    "quantity" DOUBLE PRECISION NOT NULL,
    "requestedPrice" DOUBLE PRECISION,
    "entryPrice" DOUBLE PRECISION,
    "exitPrice" DOUBLE PRECISION,
    "stopLoss" DOUBLE PRECISION,
    "takeProfit" DOUBLE PRECISION,
    "realizedPnl" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "commission" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL DEFAULT '',
    "openedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "paper_orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "paper_orders_paperAccountId_fkey" FOREIGN KEY ("paperAccountId") REFERENCES "paper_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "paper_orders_paperAccountId_status_idx" ON "paper_orders"("paperAccountId", "status")`,
  `CREATE INDEX IF NOT EXISTS "paper_orders_userId_status_idx" ON "paper_orders"("userId", "status")`,

  `CREATE TABLE IF NOT EXISTS "corporate_actions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "actionType" TEXT NOT NULL,
    "ratio" DOUBLE PRECISION,
    "rollAdjustment" DOUBLE PRECISION,
    "effectiveDate" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "appliedCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "corporate_actions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "corporate_actions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "corporate_actions_userId_symbol_idx" ON "corporate_actions"("userId", "symbol")`,

  `CREATE TABLE IF NOT EXISTS "public_profiles" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "displayName" TEXT NOT NULL DEFAULT '',
    "bio" TEXT NOT NULL DEFAULT '',
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "showDollarAmounts" BOOLEAN NOT NULL DEFAULT false,
    "hideNotes" BOOLEAN NOT NULL DEFAULT true,
    "verifiedAccountIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "public_profiles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "public_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "public_profiles_userId_key" ON "public_profiles"("userId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "public_profiles_handle_key" ON "public_profiles"("handle")`,

  `CREATE TABLE IF NOT EXISTS "coach_cohorts" (
    "id" TEXT NOT NULL,
    "coachUserId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "inviteCode" TEXT NOT NULL,
    "maxMembers" INTEGER NOT NULL DEFAULT 50,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "coach_cohorts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coach_cohorts_coachUserId_fkey" FOREIGN KEY ("coachUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "coach_cohorts_inviteCode_key" ON "coach_cohorts"("inviteCode")`,
  `CREATE INDEX IF NOT EXISTS "coach_cohorts_coachUserId_idx" ON "coach_cohorts"("coachUserId")`,

  `CREATE TABLE IF NOT EXISTS "coach_members" (
    "id" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'student',
    "status" TEXT NOT NULL DEFAULT 'active',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "coach_members_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coach_members_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "coach_cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "coach_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "coach_members_cohortId_userId_key" ON "coach_members"("cohortId", "userId")`,
  `CREATE INDEX IF NOT EXISTS "coach_members_userId_idx" ON "coach_members"("userId")`,

  `CREATE TABLE IF NOT EXISTS "coach_drills" (
    "id" TEXT NOT NULL,
    "cohortId" TEXT NOT NULL,
    "coachUserId" TEXT NOT NULL,
    "targetUserId" TEXT,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL DEFAULT '',
    "dueDate" TEXT,
    "symbol" TEXT,
    "minScore" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'assigned',
    "studentNotes" TEXT NOT NULL DEFAULT '',
    "grade" TEXT,
    "coachFeedback" TEXT NOT NULL DEFAULT '',
    "gradedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "coach_drills_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "coach_drills_cohortId_fkey" FOREIGN KEY ("cohortId") REFERENCES "coach_cohorts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "coach_drills_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "coach_drills_cohortId_idx" ON "coach_drills"("cohortId")`,
  `CREATE INDEX IF NOT EXISTS "coach_drills_targetUserId_idx" ON "coach_drills"("targetUserId")`,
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
