-- Backtester trade idempotency key (additive & idempotent).
-- Aligns PostgreSQL with Prisma BacktestTrade.idempotencyKey @unique.

ALTER TABLE "backtest_trades"
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "backtest_trades_idempotencyKey_key"
  ON "backtest_trades"("idempotencyKey");
