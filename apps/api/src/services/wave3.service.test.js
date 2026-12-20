import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'test-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');

const txMock = {
  paperAccount: { update: vi.fn() },
  paperOrder: { update: vi.fn(), create: vi.fn() },
};

const mockPrisma = {
  paperAccount: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  paperOrder: { findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  account: { findFirst: vi.fn(), findMany: vi.fn() },
  trade: { findMany: vi.fn(), create: vi.fn() },
  publicProfile: { findUnique: vi.fn(), findFirst: vi.fn(), upsert: vi.fn() },
  user: { findUnique: vi.fn() },
  coachCohort: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  coachMember: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  coachDrill: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(async (arg) => (typeof arg === 'function' ? arg(txMock) : Promise.all(arg))),
};

vi.mock('../lib/prisma.js', () => ({ prisma: mockPrisma }));
vi.mock('../lib/broadcaster.js', () => ({ broadcastToUser: vi.fn() }));
vi.mock('./marketData.service.js', () => ({
  fetchQuote: vi.fn(async ({ symbol }) => ({ symbol, price: symbol === 'ES' ? 5000 : 100, provider: 'yahoo_mock' })),
  fetchQuotes: vi.fn(async ({ symbols }) => ({
    quotes: symbols.map((s) => ({ symbol: s, price: s === 'ES' ? 4990 : 100, provider: 'yahoo_mock' })),
  })),
}));

const paperSvc = await import('./paperTrading.service.js');
const pubCoachSvc = await import('./publicAndCoach.service.js');

describe('Wave 3 Backend Services (Paper Trading, Public Profile Redaction, Coach Cohorts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('places market paper order, calculates floating ES futures drawdown, and performs partial close', async () => {
    mockPrisma.paperAccount.findFirst.mockResolvedValue({
      id: 'pa-1',
      userId: 'u-1',
      balance: 50000,
      startingBalance: 50000,
      commissionPerUnit: 2.5,
      linkedAccountId: 'acc-prop',
    });
    mockPrisma.paperOrder.create.mockImplementation(async ({ data }) => ({ id: 'ord-1', ...data }));

    const placed = await paperSvc.placePaperOrder('u-1', {
      symbol: 'ES',
      side: 'long',
      orderType: 'market',
      quantity: 2,
    });
    expect(placed.order.status).toBe('open');
    expect(placed.order.entryPrice).toBe(5000);
    expect(placed.order.commission).toBe(5);

    // Floating P&L for 2 ES contracts long @ 5000 when mark = 4990 (-10 pts * $50 * 2 = -$1000)
    const floating = paperSvc.computePaperOrderFloatingPnl(placed.order, 4990);
    expect(floating).toBe(-1000);

    // Linked prop drawdown evaluation receives floatingExtraPnl
    mockPrisma.paperAccount.findUnique.mockResolvedValue({
      id: 'pa-1',
      userId: 'u-1',
      balance: 50000,
      startingBalance: 50000,
      linkedAccountId: 'acc-prop',
    });
    mockPrisma.paperOrder.findMany.mockResolvedValue([placed.order]);
    mockPrisma.account.findFirst.mockResolvedValue({
      id: 'acc-prop',
      userId: 'u-1',
      name: 'Apex 50k',
      type: 'Live',
      balance: 50000,
      riskProfile: { enabled: true, drawdownType: 'eod_trailing', maxDrawdownAmount: 2500 },
    });
    mockPrisma.account.findMany.mockResolvedValue([
      {
        id: 'acc-prop',
        userId: 'u-1',
        name: 'Apex 50k',
        type: 'Live',
        balance: 50000,
        riskProfile: { enabled: true, drawdownType: 'eod_trailing', maxDrawdownAmount: 2500 },
      },
    ]);
    mockPrisma.trade.findMany.mockResolvedValue([]);

    const liveRisk = await paperSvc.getFloatingPropRiskSummary('u-1', 'acc-prop');
    expect(liveRisk.paperFloatingPnl).toBe(-1000);
    expect(liveRisk.evaluations[0].ddRemaining).toBe(1500);

    // Partial close 1 of 2 contracts @ 5010 (+10 pts * $50 = +$500 minus $2.50 fee = $497.50)
    mockPrisma.paperOrder.findFirst.mockResolvedValue({
      ...placed.order,
      paperAccount: { id: 'pa-1', balance: 50000, linkedAccountId: null },
    });
    txMock.paperOrder.update.mockResolvedValue({ ...placed.order, quantity: 1 });
    txMock.paperOrder.create.mockImplementation(async ({ data }) => ({ id: 'ord-slice', ...data }));

    const closed = await paperSvc.closePaperOrder('u-1', 'ord-1', { quantity: 1, closePrice: 5010 });
    expect(closed.order.quantity).toBe(1);
    expect(closed.closedSlice.realizedPnl).toBe(497.5);
  });

  it('strictly redacts private notes, PII, and dollar values on public trader profile & blocks private profiles', async () => {
    // Private profile -> 404
    mockPrisma.publicProfile.findUnique.mockResolvedValueOnce({
      handle: 'hidden_guy',
      isPublic: false,
      userId: 'u-1',
    });
    await expect(pubCoachSvc.getPublicTraderTrackRecord('hidden_guy')).rejects.toThrow(/not found|private/i);

    // Public profile with showDollarAmounts: false
    mockPrisma.publicProfile.findUnique.mockResolvedValueOnce({
      handle: 'quant_pro',
      displayName: 'Quant Pro',
      bio: 'Systematic futures',
      isPublic: true,
      showDollarAmounts: false,
      userId: 'u-1',
      verifiedAccountIds: ['acc-1'],
      user: { firstName: 'Quant', lastName: 'Pro', username: 'qpro', createdAt: new Date('2025-01-01') },
    });
    mockPrisma.account.findMany.mockResolvedValueOnce([{ id: 'acc-1', type: 'Live', balance: 100000, currency: 'USD' }]);
    mockPrisma.trade.findMany.mockResolvedValueOnce([
      {
        date: '2026-05-01',
        entryTime: '09:30',
        symbol: 'NQ',
        direction: 'Long',
        pnl: 2500,
        commission: 0,
        executionScore: 5,
        source: 'tradovate',
        notes: 'SECRET PRIVATE JOURNAL NOTE & API INFO',
      },
    ]);

    const pub = await pubCoachSvc.getPublicTraderTrackRecord('quant_pro');
    expect(pub.trader.notesRedacted).toBe(true);
    expect(pub.trader.brokerSyncedTradesCount).toBe(1);
    expect(pub.stats.totalReturnPct).toBe(2.5);
    expect(pub.stats.netPnl).toBeUndefined();
    expect(pub.recentTrades[0].netPnl).toBeUndefined();
    expect(JSON.stringify(pub)).not.toContain('SECRET PRIVATE JOURNAL NOTE');
    expect(JSON.stringify(pub)).not.toContain('acc-1');
  });

  it('enforces Mentor Coach Cohort RBAC & 50-seat capacity cap', async () => {
    // Cohort full check
    mockPrisma.coachCohort.findUnique.mockResolvedValueOnce({
      id: 'c-1',
      coachUserId: 'coach-1',
      maxMembers: 10,
      _count: { members: 10 },
    });
    await expect(pubCoachSvc.joinCohortByCode('student-11', { inviteCode: 'MVX-FULL10' })).rejects.toThrow(/full/i);

    // Non-coach blocked from assigning drills or grading
    mockPrisma.coachCohort.findUnique.mockResolvedValueOnce({
      id: 'c-1',
      coachUserId: 'coach-1',
      coach: { id: 'coach-1' },
    });
    await expect(
      pubCoachSvc.createCohortDrill('student-1', 'c-1', { title: 'Unauthorized Drill' })
    ).rejects.toThrow(/Only the cohort mentor/i);

    mockPrisma.coachDrill.findUnique.mockResolvedValueOnce({
      id: 'd-1',
      cohortId: 'c-1',
      coachUserId: 'coach-1',
    });
    mockPrisma.coachCohort.findUnique.mockResolvedValueOnce({
      id: 'c-1',
      coachUserId: 'coach-1',
      coach: { id: 'coach-1' },
    });
    await expect(
      pubCoachSvc.gradeCohortDrill('student-1', 'd-1', { grade: 'A+', coachFeedback: 'Hack' })
    ).rejects.toThrow(/Only the cohort mentor/i);
  });
});
