-- CreateTable
CREATE TABLE IF NOT EXISTS "market_news_items" (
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
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "market_news_items_externalId_key" ON "market_news_items"("externalId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "market_news_items_publishedAt_idx" ON "market_news_items"("publishedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "market_news_items_category_publishedAt_idx" ON "market_news_items"("category", "publishedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "market_news_items_impact_publishedAt_idx" ON "market_news_items"("impact", "publishedAt");
