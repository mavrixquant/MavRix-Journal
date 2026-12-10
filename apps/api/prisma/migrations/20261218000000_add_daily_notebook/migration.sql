-- Daily Trading Notebook & Customizable Pre-Trade Checklist

CREATE TABLE "daily_notebook_entries" (
    "id"               TEXT          NOT NULL,
    "userId"           TEXT          NOT NULL,
    "date"             TEXT          NOT NULL,
    "bias"             TEXT          NOT NULL DEFAULT '',
    "watchlist"        JSONB         NOT NULL DEFAULT '[]',
    "keyLevels"        JSONB         NOT NULL DEFAULT '[]',
    "morningPlan"      TEXT          NOT NULL DEFAULT '',
    "eodReview"        TEXT          NOT NULL DEFAULT '',
    "lessons"          TEXT          NOT NULL DEFAULT '',
    "disciplineRating" INTEGER,
    "checklistChecks"  JSONB         NOT NULL DEFAULT '{}',
    "createdAt"        TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3)  NOT NULL,

    CONSTRAINT "daily_notebook_entries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "daily_notebook_entries_userId_date_key"
  ON "daily_notebook_entries"("userId", "date");

CREATE INDEX "daily_notebook_entries_userId_date_idx"
  ON "daily_notebook_entries"("userId", "date");

ALTER TABLE "daily_notebook_entries"
  ADD CONSTRAINT "daily_notebook_entries_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "pre_trade_checklist_items" (
    "id"        TEXT          NOT NULL,
    "userId"    TEXT          NOT NULL,
    "text"      TEXT          NOT NULL,
    "category"  TEXT          NOT NULL DEFAULT 'Pre-Market',
    "sortOrder" INTEGER       NOT NULL DEFAULT 0,
    "isActive"  BOOLEAN       NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3)  NOT NULL,

    CONSTRAINT "pre_trade_checklist_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "pre_trade_checklist_items_userId_sortOrder_idx"
  ON "pre_trade_checklist_items"("userId", "sortOrder");

ALTER TABLE "pre_trade_checklist_items"
  ADD CONSTRAINT "pre_trade_checklist_items_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
