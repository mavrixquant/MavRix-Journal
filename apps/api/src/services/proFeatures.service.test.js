import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'unit-test-access-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'unit-test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');

const mockBroadcastToUser = vi.fn();
vi.mock('../lib/broadcaster.js', () => ({
  broadcastToUser: mockBroadcastToUser,
}));

const mockPushNotification = vi.fn();
vi.mock('./notifications.service.js', () => ({
  pushNotification: mockPushNotification,
}));

const mockPrisma = {
  account: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  trade: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
  },
  notification: {
    findMany: vi.fn(),
  },
  marketBar: {
    findMany: vi.fn(),
  },
  accountCashEvent: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  periodicReview: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    upsert: vi.fn(),
  },
  dailyNotebookEntry: {
    findMany: vi.fn(),
  },
  strategy: {
    findMany: vi.fn(),
  },
  userChartDrawing: {
    findUnique: vi.fn(),
    upsert: vi.fn(),
  },
};

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
}));

const {
  normalizeChartSymbolCandidates,
  buildTradeTimeBoundsUtc,
  computeExcursionFromBars,
  resolvePeriodDateRange,
  evaluateAndPushAccountRiskAlerts,
  enrichTradesMfeMae,
  getAccountTaxSummary,
  getChartDrawings,
  upsertChartDrawings,
} = await import('./proFeatures.service.js');

describe('proFeatures.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('normalizes futures root and micro symbol fallback candidates', () => {
    expect(normalizeChartSymbolCandidates('/MNQM25')).toEqual(['MNQM25', 'MNQ', 'NQ']);
    expect(normalizeChartSymbolCandidates('ES1!')).toEqual(['ES1!', 'ES']);
    expect(normalizeChartSymbolCandidates('')).toEqual([]);
  });

  it('computes UTC bounds from trade date/times and calculates MFE/MAE from OHLC bars', () => {
    const bounds = buildTradeTimeBoundsUtc(
      { date: '2026-04-02', entryTime: '09:30', exitTime: '10:00' },
      'UTC'
    );
    expect(bounds.entryAt.toISOString()).toBe('2026-04-02T09:30:00.000Z');
    expect(bounds.exitAt.toISOString()).toBe('2026-04-02T10:00:00.000Z');

    const longExc = computeExcursionFromBars(
      { direction: 'Long', entryPrice: 20000 },
      [
        { high: 20025, low: 19990 },
        { high: 20045.5, low: 19988 },
      ]
    );
    expect(longExc).toEqual({ mfe: 45.5, mae: 12 });

    const shortExc = computeExcursionFromBars(
      { direction: 'Short', entryPrice: 5100 },
      [
        { high: 5108, low: 5080 },
      ]
    );
    expect(shortExc).toEqual({ mfe: 20, mae: 8 });
  });

  it('resolves monthly and ISO weekly period date ranges accurately', () => {
    expect(resolvePeriodDateRange('monthly', '2024-02')).toEqual({
      fromDate: '2024-02-01',
      toDate: '2024-02-29',
    });
    expect(resolvePeriodDateRange('weekly', '2026-W01')).toEqual({
      fromDate: '2025-12-29',
      toDate: '2026-01-04',
    });
    expect(() => resolvePeriodDateRange('weekly', 'bad-week')).toThrow();
  });

  it('deduplicates risk guard notifications per account, code, and UTC day', async () => {
    const today = new Date().toISOString().slice(0, 10);
    mockPrisma.account.findFirst.mockResolvedValue({
      id: 'acc-1',
      name: 'Apex 50K',
      balance: 50000,
      type: 'Live',
      riskProfile: {
        enabled: true,
        dailyLossLimit: 500,
        warningThresholdPct: 75,
      },
    });
    mockPrisma.trade.findMany.mockResolvedValue([
      { id: 't1', date: today, entryTime: '09:35', pnl: -600, commission: 0 },
    ]);
    mockPrisma.notification.findMany.mockResolvedValue([
      { data: { dedupeKey: `acc-1:daily_loss_breach:${today}` } },
    ]);

    const created = await evaluateAndPushAccountRiskAlerts('user-1', 'acc-1');
    expect(created).toEqual([]);
    expect(mockPushNotification).not.toHaveBeenCalled();

    mockPrisma.notification.findMany.mockResolvedValue([]);
    mockPushNotification.mockResolvedValue({ id: 'notif-1' });
    const fresh = await evaluateAndPushAccountRiskAlerts('user-1', 'acc-1');
    expect(fresh).toHaveLength(1);
    expect(mockPushNotification).toHaveBeenCalledTimes(1);
  });

  it('preserves manual MFE/MAE values during auto-enrichment unless overwriteManual is true', async () => {
    mockPrisma.account.findFirst.mockResolvedValue({ id: 'acc-1', type: 'Live' });
    mockPrisma.trade.findMany.mockResolvedValue([
      {
        id: 't-manual',
        accountId: 'acc-1',
        symbol: 'NQ',
        direction: 'Long',
        date: '2026-04-02',
        entryTime: '14:00',
        exitTime: '14:15',
        entryPrice: 20000,
        mfe: 50,
        mae: 10,
        mfeSource: 'manual',
        maeSource: 'manual',
        account: { id: 'acc-1', brokerLink: { timezone: 'UTC' } },
      },
      {
        id: 't-auto',
        accountId: 'acc-1',
        symbol: 'NQ',
        direction: 'Long',
        date: '2026-04-02',
        entryTime: '15:00',
        exitTime: '15:15',
        entryPrice: 20100,
        mfe: null,
        mae: null,
        mfeSource: null,
        maeSource: null,
        account: { id: 'acc-1', brokerLink: { timezone: 'UTC' } },
      },
    ]);
    mockPrisma.marketBar.findMany.mockResolvedValue([{ high: 20130, low: 20090 }]);
    mockPrisma.trade.update.mockResolvedValue({});

    const res = await enrichTradesMfeMae('user-1', { accountId: 'acc-1', overwriteManual: false });
    expect(res).toEqual({ updated: 1, skipped: 1, noMarketData: 0 });
    expect(mockPrisma.trade.update).toHaveBeenCalledWith({
      where: { id: 't-auto' },
      data: {
        mfe: 30,
        mfeSource: 'ohlc_auto',
        mae: 10,
        maeSource: 'ohlc_auto',
      },
    });
  });

  it('builds CPA tax summary CSV and aggregates cash ROI cleanly', async () => {
    mockPrisma.account.findFirst.mockResolvedValue({ id: 'acc-1', type: 'Live', name: 'Funded 1' });
    mockPrisma.trade.findMany.mockResolvedValue([
      {
        id: 't1',
        date: '2026-03-15',
        symbol: 'NQ',
        direction: 'Long',
        quantity: 2,
        pnl: 1000,
        commission: 12,
        notes: 'Breakout, clean',
        account: { name: 'Funded 1', currency: 'USD' },
      },
    ]);
    mockPrisma.accountCashEvent.findMany.mockResolvedValue([
      {
        id: 'c1',
        date: '2026-03-01',
        type: 'eval_fee',
        amount: 149,
        currency: 'USD',
        firmName: 'Topstep',
        notes: 'Combine',
        account: { name: 'Funded 1' },
      },
      {
        id: 'c2',
        date: '2026-03-28',
        type: 'payout',
        amount: 2000,
        currency: 'USD',
        firmName: 'Topstep',
        notes: 'First payout',
        account: { name: 'Funded 1' },
      },
    ]);

    const summary = await getAccountTaxSummary('user-1', 'acc-1', { year: 2026 });
    expect(summary.grossPnl).toBe(1000);
    expect(summary.commissions).toBe(12);
    expect(summary.netTradingPnl).toBe(988);
    expect(summary.cashStats.netPropCashflow).toBe(1851);
    expect(summary.csv).toContain('TRADE,2026-03-15,Funded 1,Closed Execution,NQ,Long,2,1000.00,12.00,988.00,USD,"Breakout, clean"');
    expect(summary.csv).toContain('LEDGER,2026-03-01,Funded 1,eval_fee,,,,,,-149.00,USD,Topstep — Combine');
  });

  it('loads and upserts normalized user chart drawings', async () => {
    mockPrisma.userChartDrawing.findUnique.mockResolvedValue(null);
    const empty = await getChartDrawings('user-1', 'nq');
    expect(empty).toEqual({ symbol: 'NQ', drawings: [], updatedAt: null });

    const sampleDrawings = [{ id: 'd1', type: 'hline', color: '#E4B45A', pts: [{ t: 100, p: 20000 }] }];
    mockPrisma.userChartDrawing.upsert.mockResolvedValue({
      symbol: 'NQ',
      drawings: sampleDrawings,
      updatedAt: '2026-04-02T00:00:00.000Z',
    });

    const saved = await upsertChartDrawings('user-1', ' nq ', sampleDrawings);
    expect(saved.symbol).toBe('NQ');
    expect(saved.drawings).toEqual(sampleDrawings);
  });
});
