ALTER TABLE "trades"
ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'manual',
ADD COLUMN IF NOT EXISTS "externalBrokerId" TEXT,
ADD COLUMN IF NOT EXISTS "brokerConnectionId" TEXT;

CREATE INDEX IF NOT EXISTS "trades_accountId_externalBrokerId_idx"
ON "trades"("accountId", "externalBrokerId");

CREATE TABLE IF NOT EXISTS "broker_connections" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "encryptedCredentials" TEXT NOT NULL,
  "credentialsIv" TEXT NOT NULL,
  "credentialsTag" TEXT NOT NULL,
  "tokenExpiresAt" TIMESTAMP(3),
  "providerMeta" JSONB NOT NULL DEFAULT '{}',
  "lastError" TEXT,
  "lastCheckedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "broker_connections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "broker_connections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "broker_connections_userId_idx" ON "broker_connections"("userId");
CREATE INDEX IF NOT EXISTS "broker_connections_userId_provider_idx" ON "broker_connections"("userId", "provider");

CREATE TABLE IF NOT EXISTS "broker_account_links" (
  "id" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "accountId" TEXT NOT NULL,
  "externalAccountId" TEXT NOT NULL,
  "externalAccountName" TEXT NOT NULL DEFAULT '',
  "externalAccountType" TEXT NOT NULL DEFAULT 'Live',
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "syncEnabled" BOOLEAN NOT NULL DEFAULT true,
  "syncIntervalSec" INTEGER NOT NULL DEFAULT 300,
  "syncCursor" TEXT,
  "openLotsBuffer" JSONB NOT NULL DEFAULT '[]',
  "dismissedExternalIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "webhookTokenHash" TEXT,
  "webhookTokenPrefix" TEXT,
  "lastSyncedAt" TIMESTAMP(3),
  "nextSyncAt" TIMESTAMP(3),
  "syncLockUntil" TIMESTAMP(3),
  "lastSyncStatus" TEXT NOT NULL DEFAULT 'idle',
  "lastSyncError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "broker_account_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "broker_account_links_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "broker_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "broker_account_links_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "broker_account_links_accountId_key" ON "broker_account_links"("accountId");
CREATE UNIQUE INDEX IF NOT EXISTS "broker_account_links_webhookTokenHash_key" ON "broker_account_links"("webhookTokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "broker_account_links_connectionId_externalAccountId_key" ON "broker_account_links"("connectionId", "externalAccountId");
CREATE INDEX IF NOT EXISTS "broker_account_links_syncEnabled_nextSyncAt_idx" ON "broker_account_links"("syncEnabled", "nextSyncAt");
CREATE INDEX IF NOT EXISTS "broker_account_links_connectionId_idx" ON "broker_account_links"("connectionId");

CREATE TABLE IF NOT EXISTS "broker_sync_runs" (
  "id" TEXT NOT NULL,
  "linkId" TEXT NOT NULL,
  "trigger" TEXT NOT NULL DEFAULT 'manual',
  "status" TEXT NOT NULL DEFAULT 'running',
  "fetchedFills" INTEGER NOT NULL DEFAULT 0,
  "tradesCreated" INTEGER NOT NULL DEFAULT 0,
  "tradesUpdated" INTEGER NOT NULL DEFAULT 0,
  "tradesSkipped" INTEGER NOT NULL DEFAULT 0,
  "unpairedFills" INTEGER NOT NULL DEFAULT 0,
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "broker_sync_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "broker_sync_runs_linkId_fkey" FOREIGN KEY ("linkId") REFERENCES "broker_account_links"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "broker_sync_runs_linkId_startedAt_idx" ON "broker_sync_runs"("linkId", "startedAt");
CREATE INDEX IF NOT EXISTS "broker_sync_runs_status_idx" ON "broker_sync_runs"("status");
