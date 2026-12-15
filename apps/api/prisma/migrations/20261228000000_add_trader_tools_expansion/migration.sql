-- CreateTable
CREATE TABLE IF NOT EXISTS "alert_rules" (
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
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "alert_rules_userId_enabled_idx" ON "alert_rules"("userId", "enabled");

-- CreateTable
CREATE TABLE IF NOT EXISTS "user_webhook_endpoints" (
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
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_webhook_endpoints_userId_idx" ON "user_webhook_endpoints"("userId");

-- CreateTable
CREATE TABLE IF NOT EXISTS "auto_tag_rules" (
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
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "auto_tag_rules_userId_enabled_idx" ON "auto_tag_rules"("userId", "enabled");

-- CreateTable
CREATE TABLE IF NOT EXISTS "user_killzones" (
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
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_killzones_userId_idx" ON "user_killzones"("userId");

-- CreateTable
CREATE TABLE IF NOT EXISTS "crypto_exchange_connections" (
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
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "crypto_exchange_connections_userId_idx" ON "crypto_exchange_connections"("userId");

-- CreateTable
CREATE TABLE IF NOT EXISTS "trade_annotations" (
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
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "trade_annotations_tradeId_idx" ON "trade_annotations"("tradeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "trade_annotations_sharedReportId_idx" ON "trade_annotations"("sharedReportId");
