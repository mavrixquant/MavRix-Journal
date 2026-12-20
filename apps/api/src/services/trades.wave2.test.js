import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'test-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');

const txMock = {
  tradeExecutionLeg: { deleteMany: vi.fn(), createMany: vi.fn() },
  optionsTradeDetail: { deleteMany: vi.fn(), createMany: vi.fn() },
  trade: {
    update: vi.fn(),
    createMany: vi.fn(),
    findMany: vi.fn(),
  },
  account: { update: vi.fn() },
};

const mockPrisma = {
  account: { findFirst: vi.fn(), findUnique: vi.fn() },
  strategy: { findFirst: vi.fn(), findMany: vi.fn() },
  trade: {
    count: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn(async (arg) => (typeof arg === 'function' ? arg(txMock) : Promise.all(arg))),
};

vi.mock('../lib/prisma.js', () => ({ prisma: mockPrisma }));
vi.mock('../lib/broadcaster.js', () => ({ broadcastToUser: vi.fn() }));
vi.mock('../lib/settings.js', () => ({ getSettings: vi.fn(async () => ({ maxTradesPerAccount: 0 })) }));
vi.mock('./proFeatures.service.js', () => ({ evaluateAndPushAccountRiskAlerts: vi.fn(async () => {}) }));
vi.mock('./autoTags.service.js', () => ({ applyAutoTagsForAccount: vi.fn(async () => {}) }));

const {
  createTrade,
  bulkCreateTrades,
  upsertTradeExecutionLegs,
  upsertTradeOptionsDetails,
} = await import('./trades.service.js');

describe('trades.service (Wave 2 executionLegs & optionsDetails)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.account.findFirst.mockResolvedValue({ id: 'acc-1' });
    mockPrisma.trade.count.mockResolvedValue(0);
  });

  it('derives weighted-average entry, exit, quantity, and total fees from executionLegs on createTrade', async () => {
    mockPrisma.trade.create.mockImplementation(async ({ data }) => ({
      id: 't-1',
      accountId: data.accountId,
      tradeId: data.tradeId,
      date: data.date,
      entryTime: data.entryTime,
      exitTime: data.exitTime,
      direction: data.direction,
      symbol: data.symbol,
      entryPrice: data.entryPrice,
      exitPrice: data.exitPrice,
      quantity: data.quantity,
      commission: data.commission,
      pnl: data.pnl,
      behaviorTags: [],
      customTagIds: [],
      playbookChecks: {},
      dynamic: {},
      executionLegs: data.executionLegs?.create || [],
      optionsDetails: data.optionsDetails?.create || [],
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const result = await createTrade('u1', {
      accountId: 'acc-1',
      date: '2026-12-15',
      entryTime: '09:35',
      exitTime: '10:10',
      direction: 'Long',
      symbol: 'SPY',
      pnl: 325,
      executionLegs: [
        { legType: 'entry', side: 'buy', quantity: 2, price: 600, fee: 1.5, executedAt: '09:35' },
        { legType: 'scale_in', side: 'buy', quantity: 2, price: 604, fee: 1.5, executedAt: '09:42' },
        { legType: 'scale_out', side: 'sell', quantity: 1, price: 610, fee: 0.75, executedAt: '09:55' },
        { legType: 'exit', side: 'sell', quantity: 3, price: 614, fee: 2.25, executedAt: '10:10' },
      ],
      optionsDetails: [
        {
          legIndex: 0,
          strategyType: 'vertical_spread',
          optionType: 'call',
          side: 'long',
          strike: 600,
          expiration: '2026-12-18',
          contracts: 4,
          entryPremium: 4.5,
          exitPremium: 6.2,
          iv: 0.24,
          delta: 0.52,
        },
      ],
    });

    // Weighted avg entry = (2*600 + 2*604) / 4 = 602
    // Weighted avg exit = (1*610 + 3*614) / 4 = 613
    // Total fees = 1.5 + 1.5 + 0.75 + 2.25 = 6.0
    expect(result.entryPrice).toBe(602);
    expect(result.exitPrice).toBe(613);
    expect(result.quantity).toBe(4);
    expect(result.commission).toBe(6);
    expect(result.executionLegs).toHaveLength(4);
    expect(result.optionsDetails).toHaveLength(1);
    expect(result.optionsDetails[0]).toMatchObject({
      strategyType: 'vertical_spread',
      optionType: 'call',
      strike: 600,
      delta: 0.52,
    });
  });

  it('recalculates trade summary when upserting execution legs', async () => {
    mockPrisma.trade.findFirst.mockResolvedValue({
      id: 't-2',
      accountId: 'acc-1',
      strategy: null,
      account: { id: 'acc-1', name: 'Main', currency: 'USD' },
      executionLegs: [],
      optionsDetails: [],
      _count: { attachments: 0 },
    });

    txMock.trade.update.mockImplementation(async ({ data }) => ({
      id: 't-2',
      accountId: 'acc-1',
      tradeId: 'tr_2',
      date: '2026-12-15',
      entryTime: '09:30',
      exitTime: '10:00',
      direction: 'Long',
      symbol: 'NQ',
      entryPrice: data.entryPrice,
      exitPrice: data.exitPrice,
      quantity: data.quantity,
      commission: data.commission,
      pnl: 400,
      behaviorTags: [],
      customTagIds: [],
      playbookChecks: {},
      dynamic: {},
      executionLegs: data.executionLegs?.create || [],
      optionsDetails: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const updated = await upsertTradeExecutionLegs('u1', 't-2', {
      recalculateTrade: true,
      legs: [
        { legType: 'entry', side: 'buy', quantity: 1, price: 21000, fee: 2.4 },
        { legType: 'scale_in', side: 'buy', quantity: 3, price: 21020, fee: 7.2 },
        { legType: 'exit', side: 'sell', quantity: 4, price: 21050, fee: 9.6 },
      ],
    });

    expect(txMock.tradeExecutionLeg.deleteMany).toHaveBeenCalledWith({ where: { tradeId: 't-2' } });
    // Weighted avg entry: (21000 + 3*21020) / 4 = 21015
    expect(updated.entryPrice).toBe(21015);
    expect(updated.exitPrice).toBe(21050);
    expect(updated.quantity).toBe(4);
    expect(updated.commission).toBe(19.2);
  });

  it('replaces optionsDetails on upsertTradeOptionsDetails and normalizes fields', async () => {
    mockPrisma.trade.findFirst.mockResolvedValue({
      id: 't-3',
      accountId: 'acc-1',
      strategy: null,
      account: { id: 'acc-1', name: 'Options', currency: 'USD' },
      executionLegs: [],
      optionsDetails: [],
      _count: { attachments: 0 },
    });

    txMock.trade.update.mockImplementation(async ({ data }) => ({
      id: 't-3',
      accountId: 'acc-1',
      tradeId: 'tr_3',
      date: '2026-12-15',
      entryTime: '09:30',
      exitTime: '15:00',
      direction: 'Short',
      symbol: 'SPY',
      pnl: 180,
      behaviorTags: [],
      customTagIds: [],
      playbookChecks: {},
      dynamic: {},
      executionLegs: [],
      optionsDetails: data.optionsDetails?.create || [],
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    const res = await upsertTradeOptionsDetails('u1', 't-3', {
      optionsDetails: [
        { strategyType: 'iron_condor', optionType: 'put', side: 'short', strike: 590, expiration: '2026-12-20', contracts: 2 },
        { strategyType: 'iron_condor', optionType: 'put', side: 'long', strike: 585, expiration: '2026-12-20', contracts: 2 },
      ],
    });

    expect(txMock.optionsTradeDetail.deleteMany).toHaveBeenCalledWith({ where: { tradeId: 't-3' } });
    expect(res.optionsDetails).toHaveLength(2);
    expect(res.optionsDetails[0].strike).toBe(590);
    expect(res.optionsDetails[1].side).toBe('long');
  });

  it('strips nested legs/options from trade createMany in bulkCreateTrades and inserts them afterwards', async () => {
    mockPrisma.trade.findMany.mockResolvedValue([]);
    txMock.trade.findMany.mockImplementation(async ({ where }) =>
      where.tradeId.in.map((tid, idx) => ({ id: `db_${idx}`, tradeId: tid }))
    );

    const res = await bulkCreateTrades('u1', {
      accountId: 'acc-1',
      trades: [
        {
          date: '2026-12-14',
          entryTime: '09:35',
          exitTime: '10:05',
          direction: 'Long',
          symbol: 'AAPL',
          pnl: 150,
          executionLegs: [{ legType: 'entry', side: 'buy', quantity: 10, price: 245, fee: 1 }],
        },
      ],
    });

    expect(res.created).toBe(1);
    const createManyArg = txMock.trade.createMany.mock.calls[0][0].data[0];
    expect(createManyArg.executionLegs).toBeUndefined();
    expect(createManyArg.optionsDetails).toBeUndefined();
    expect(txMock.tradeExecutionLeg.createMany).toHaveBeenCalledTimes(1);
  });
});
