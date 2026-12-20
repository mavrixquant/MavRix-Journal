-- Wave 1: Free-resource billing, promo codes, and enhanced backtester simulation/partial-close schema
CREATE TABLE IF NOT EXISTS "promo_codes" (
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
);
CREATE UNIQUE INDEX IF NOT EXISTS "promo_codes_code_key" ON "promo_codes"("code");
CREATE INDEX IF NOT EXISTS "promo_codes_isActive_expiresAt_idx" ON "promo_codes"("isActive", "expiresAt");

CREATE TABLE IF NOT EXISTS "promo_redemptions" (
  "id" TEXT NOT NULL,
  "promoCodeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "redeemedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "promo_redemptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "promo_redemptions_promoCodeId_fkey" FOREIGN KEY ("promoCodeId") REFERENCES "promo_codes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "promo_redemptions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "promo_redemptions_promoCodeId_userId_key" ON "promo_redemptions"("promoCodeId", "userId");
CREATE INDEX IF NOT EXISTS "promo_redemptions_userId_idx" ON "promo_redemptions"("userId");

CREATE TABLE IF NOT EXISTS "billing_subscriptions" (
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
);
CREATE UNIQUE INDEX IF NOT EXISTS "billing_subscriptions_userId_key" ON "billing_subscriptions"("userId");
CREATE INDEX IF NOT EXISTS "billing_subscriptions_status_tier_idx" ON "billing_subscriptions"("status", "tier");

ALTER TABLE "backtest_sessions" ADD COLUMN IF NOT EXISTS "simulationConfig" JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "originalQuantity" DOUBLE PRECISION;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "realizedPartialPnl" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "swapAccrued" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "slippageCost" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "breakevenR" DOUBLE PRECISION;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "breakevenTriggered" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "trailingStopPoints" DOUBLE PRECISION;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "peakPrice" DOUBLE PRECISION;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "legs" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "backtest_trades" ADD COLUMN IF NOT EXISTS "simulationMeta" JSONB NOT NULL DEFAULT '{}'::jsonb;
