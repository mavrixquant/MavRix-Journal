import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'unit-test-access-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'unit-test-refresh-secret');
vi.stubEnv('BROKER_CREDENTIALS_ENCRYPTION_KEY', '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');
vi.stubEnv('NODE_ENV', 'test');

const mockAdapter = {
  id: 'projectx',
  testAndDiscover: vi.fn(),
  fetchActivity: vi.fn(),
};

vi.mock('../lib/brokers/registry.js', () => ({
  getBrokerAdapter: vi.fn(() => mockAdapter),
}));

vi.mock('../lib/broadcaster.js', () => ({
  broadcastToUser: vi.fn(),
}));

vi.mock('./notifications.service.js', () => ({
  pushNotification: vi.fn(),
}));

vi.mock('../lib/settings.js', () => ({
  getSettings: vi.fn(async () => ({
    maxAccountsPerUser: 10,
    maxSyncedAccountsPro: 25,
    maxTradesPerAccount: 5000,
  })),
}));

const mockPrisma = {
  account: {
    count: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
  },
  brokerConnection: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  },
  brokerAccountLink: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    count: vi.fn(),
  },
  brokerSyncRun: {
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    findMany: vi.fn(),
  },
  trade: {
    findMany: vi.fn(),
    update: vi.fn(),
    createMany: vi.fn(),
  },
  $transaction: vi.fn(),
};

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
}));

const {
  encryptCredentials,
  decryptCredentials,
  generateWebhookSecret,
  hashWebhookToken,
} = await import('../lib/brokerCrypto.js');

const {
  syncLinkById,
  ingestWebhookTrades,
  unlinkAccount,
} = await import('./brokerSync.service.js');

describe('brokerCrypto', () => {
  it('encrypts and decrypts credentials via AES-256-GCM without leakage', () => {
    const secretPayload = { userName: 'alex', apiKey: 'top-secret-key-9912' };
    const sealed = encryptCredentials(secretPayload);

    expect(sealed.encrypted).not.toContain('top-secret-key-9912');
    expect(sealed.iv).toHaveLength(24);
    expect(sealed.tag).toHaveLength(32);

    const opened = decryptCredentials(sealed);
    expect(opened).toEqual(secretPayload);
  });

  it('generates prefixed webhook tokens whose hash matches hashWebhookToken()', () => {
    const gen = generateWebhookSecret();
    expect(gen.token.startsWith('mvx_brk_')).toBe(true);
    expect(gen.prefix).toBe(gen.token.slice(0, 14));
    expect(hashWebhookToken(gen.token)).toBe(gen.hash);
  });
});

describe('brokerSync.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (arg) => {
      if (typeof arg === 'function') return arg(mockPrisma);
      return Promise.all(arg);
    });
  });

  it('enforces 30s manual sync cooldown and returns 429', async () => {
    mockPrisma.brokerAccountLink.findUnique.mockResolvedValue({
      id: 'link-1',
      accountId: 'acc-1',
      lastSyncedAt: new Date(Date.now() - 5_000),
      connection: { userId: 'user-1', provider: 'projectx' },
      account: { id: 'acc-1' },
    });

    await expect(
      syncLinkById('link-1', { userId: 'user-1', trigger: 'manual' })
    ).rejects.toMatchObject({ status: 429 });
  });

  it('throws 409 conflict when another sync holds the lease lock', async () => {
    mockPrisma.brokerAccountLink.findUnique.mockResolvedValue({
      id: 'link-1',
      accountId: 'acc-1',
      lastSyncedAt: null,
      connection: { userId: 'user-1', provider: 'projectx' },
      account: { id: 'acc-1' },
    });
    mockPrisma.brokerAccountLink.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      syncLinkById('link-1', { userId: 'user-1', trigger: 'manual' })
    ).rejects.toMatchObject({ status: 409 });
  });

  it('reconciles fills: reconciles fuzzy CSV match, suppresses dismissed tombstones, inserts new trades only', async () => {
    const sealed = encryptCredentials({ userName: 'alex', apiKey: 'key-123' });

    mockPrisma.brokerAccountLink.findUnique.mockResolvedValue({
      id: 'link-1',
      connectionId: 'conn-1',
      accountId: 'acc-1',
      externalAccountId: 'TOP-50K-1',
      timezone: 'UTC',
      syncEnabled: true,
      syncIntervalSec: 300,
      lastSyncedAt: null,
      openLotsBuffer: [],
      dismissedExternalIds: ['fill_dismiss_open__fill_dismiss_close_1'],
      connection: {
        id: 'conn-1',
        userId: 'user-1',
        provider: 'projectx',
        displayName: 'TopstepX',
        encryptedCredentials: sealed.encrypted,
        credentialsIv: sealed.iv,
        credentialsTag: sealed.tag,
      },
      account: { id: 'acc-1' },
    });

    mockPrisma.brokerAccountLink.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.brokerSyncRun.create.mockResolvedValue({ id: 'run-1' });

    // Adapter returns 3 closed round-trips:
    // 1) matches existing CSV row by fuzzy signature (2026-03-10 NQ Long $500 qty 1)
    // 2) was previously deleted by user (in dismissedExternalIds)
    // 3) brand-new trade -> inserted
    mockAdapter.fetchActivity.mockResolvedValue({
      executions: [],
      closedTrades: [
        {
          externalTradeId: 'px_fuzzy_match_1',
          symbol: 'NQ',
          direction: 'Long',
          openedAt: '2026-03-10T14:00:00Z',
          closedAt: '2026-03-10T14:20:00Z',
          entryPrice: 20000,
          exitPrice: 20025,
          quantity: 1,
          pnl: 500,
        },
        {
          externalTradeId: 'fill_dismiss_open__fill_dismiss_close_1',
          symbol: 'ES',
          direction: 'Short',
          openedAt: '2026-03-10T15:00:00Z',
          closedAt: '2026-03-10T15:10:00Z',
          pnl: -150,
          quantity: 1,
        },
        {
          externalTradeId: 'px_brand_new_3',
          symbol: 'GC',
          direction: 'Long',
          openedAt: '2026-03-10T16:00:00Z',
          closedAt: '2026-03-10T16:30:00Z',
          entryPrice: 2150,
          exitPrice: 2155,
          quantity: 1,
          pnl: 500,
          commission: 4,
        },
      ],
      highWaterMark: '2026-03-10T17:00:00Z',
    });

    mockPrisma.trade.findMany.mockResolvedValue([
      {
        id: 'csv-existing-1',
        tradeId: 'TRD-CSV-1',
        externalBrokerId: null,
        date: '2026-03-10',
        symbol: 'NQ',
        direction: 'Long',
        pnl: 500,
        quantity: 1,
        source: 'csv',
      },
    ]);
    mockPrisma.trade.update.mockResolvedValue({});
    mockPrisma.trade.createMany.mockResolvedValue({ count: 1 });
    mockPrisma.brokerAccountLink.update.mockResolvedValue({});
    mockPrisma.brokerConnection.update.mockResolvedValue({});
    mockPrisma.brokerSyncRun.update.mockResolvedValue({});

    const res = await syncLinkById('link-1', { userId: 'user-1', trigger: 'manual' });

    expect(res).toMatchObject({
      ok: true,
      created: 1,
      skipped: 2, // 1 fuzzy matched + 1 dismissed
      fetchedFills: 3,
    });

    // Fuzzy-matched existing CSV trade gets attached externalBrokerId without duplicating row or overwriting edits
    expect(mockPrisma.trade.update).toHaveBeenCalledWith({
      where: { id: 'csv-existing-1' },
      data: {
        externalBrokerId: 'px_fuzzy_match_1',
        brokerConnectionId: 'conn-1',
      },
    });

    // Only the genuinely new trade is inserted
    expect(mockPrisma.trade.createMany).toHaveBeenCalledTimes(1);
    const insertedRows = mockPrisma.trade.createMany.mock.calls[0][0].data;
    expect(insertedRows).toHaveLength(1);
    expect(insertedRows[0]).toMatchObject({
      symbol: 'GC',
      source: 'broker_sync',
      externalBrokerId: 'px_brand_new_3',
      brokerConnectionId: 'conn-1',
    });
  });

  it('ingests valid webhook bridge trades and rejects paused links with 403', async () => {
    const { token, hash } = generateWebhookSecret();

    mockPrisma.brokerAccountLink.findFirst.mockResolvedValueOnce({
      id: 'link-paused',
      syncEnabled: false,
      connection: { userId: 'user-1', status: 'active' },
    });

    await expect(
      ingestWebhookTrades(token, { trade: { externalTradeId: 'mt5_1', symbol: 'EURUSD', direction: 'Long', pnl: 50 } })
    ).rejects.toMatchObject({ status: 403 });

    mockPrisma.brokerAccountLink.findFirst.mockResolvedValueOnce({
      id: 'link-wb',
      connectionId: 'conn-wb',
      accountId: 'acc-wb',
      timezone: 'UTC',
      syncEnabled: true,
      webhookTokenHash: hash,
      dismissedExternalIds: [],
      connection: { id: 'conn-wb', userId: 'user-1', status: 'active' },
    });

    mockPrisma.trade.findMany.mockResolvedValue([]);
    mockPrisma.trade.createMany.mockResolvedValue({ count: 1 });
    mockPrisma.brokerAccountLink.update.mockResolvedValue({});
    mockPrisma.brokerSyncRun.create.mockResolvedValue({});

    const res = await ingestWebhookTrades(token, {
      trade: {
        externalTradeId: 'mt5_999',
        symbol: 'EURUSD',
        direction: 'Long',
        openedAt: '2026-04-01T10:00:00Z',
        closedAt: '2026-04-01T11:00:00Z',
        pnl: 120,
      },
    });

    expect(res).toEqual({
      ok: true,
      accountId: 'acc-wb',
      created: 1,
      skipped: 0,
    });
  });

  it('cleans up parent BrokerConnection when last linked account is unlinked', async () => {
    mockPrisma.brokerAccountLink.findUnique.mockResolvedValue({
      id: 'link-last',
      connectionId: 'conn-1',
      connection: { userId: 'user-1' },
    });
    mockPrisma.brokerAccountLink.delete.mockResolvedValue({});
    mockPrisma.brokerAccountLink.count.mockResolvedValue(0);
    mockPrisma.brokerConnection.delete.mockResolvedValue({});

    const res = await unlinkAccount('user-1', 'link-last');
    expect(res).toEqual({ ok: true });
    expect(mockPrisma.brokerAccountLink.delete).toHaveBeenCalledWith({ where: { id: 'link-last' } });
    expect(mockPrisma.brokerConnection.delete).toHaveBeenCalledWith({ where: { id: 'conn-1' } });
  });
});
