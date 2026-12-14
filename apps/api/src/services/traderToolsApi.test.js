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
  alertRule: {
    count: vi.fn(),
    create: vi.fn(),
    findMany: vi.fn(),
  },
  userWebhookEndpoint: {
    findMany: vi.fn(),
    create: vi.fn(),
  },
  autoTagRule: {
    count: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
  },
  account: {
    findFirst: vi.fn(),
  },
  trade: {
    findMany: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn(),
};

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
}));

const { validateSafeWebhookUrl, createAlertRule, FREE_ALERT_CAP } = await import('./alerts.service.js');
const { createAutoTagRule, applyAutoTagsForAccount, FREE_AUTO_TAG_CAP } = await import('./autoTags.service.js');
const { pairCryptoFillsFifo } = await import('./cryptoSync.service.js');

describe('traderTools API services', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks insecure and SSRF webhook URLs while permitting valid HTTPS URLs', () => {
    expect(() => validateSafeWebhookUrl('http://discord.com/api/webhooks/1/2')).toThrow();
    expect(() => validateSafeWebhookUrl('https://localhost/hook')).toThrow();
    expect(() => validateSafeWebhookUrl('https://127.0.0.1/hook')).toThrow();
    expect(() => validateSafeWebhookUrl('https://169.254.169.254/latest/meta-data')).toThrow();
    expect(() => validateSafeWebhookUrl('https://192.168.1.10/hook')).toThrow();
    expect(() => validateSafeWebhookUrl('https://10.0.0.5/hook')).toThrow();
    expect(() => validateSafeWebhookUrl('https://user:pass@discord.com/api/webhooks/1/2')).toThrow();

    expect(validateSafeWebhookUrl('https://discord.com/api/webhooks/12345/abcdef')).toBe(
      'https://discord.com/api/webhooks/12345/abcdef'
    );
  });

  it('enforces Free tier alert caps and Pro-only alert conditions/channels', async () => {
    mockPrisma.alertRule.count.mockResolvedValue(FREE_ALERT_CAP);
    await expect(
      createAlertRule('u1', 'free', 'user', {
        name: 'Cap hit',
        symbol: 'NQ',
        conditionType: 'price_above',
        threshold: 20500,
      })
    ).rejects.toThrow(/Free plan/i);

    mockPrisma.alertRule.count.mockResolvedValue(1);
    await expect(
      createAlertRule('u1', 'free', 'user', {
        name: 'Pro condition',
        symbol: 'NQ',
        conditionType: 'vwap_cross_above',
        threshold: 20500,
      })
    ).rejects.toThrow(/MavRix Pro/i);

    mockPrisma.alertRule.create.mockResolvedValue({
      id: 'ar-1',
      name: 'VWAP Alert',
      symbol: 'NQ',
      conditionType: 'vwap_cross_above',
      threshold: 20500,
      channelInApp: true,
      channelPush: true,
      channelWebhook: false,
      enabled: true,
    });

    const proRule = await createAlertRule('u1', 'pro', 'user', {
      name: 'VWAP Alert',
      symbol: 'NQ',
      conditionType: 'vwap_cross_above',
      threshold: 20500,
      channelPush: true,
    });
    expect(proRule.id).toBe('ar-1');
  });

  it('enforces Free auto-tag rule limit and applies batch auto-tags chronologically', async () => {
    mockPrisma.autoTagRule.count.mockResolvedValue(FREE_AUTO_TAG_CAP);
    await expect(
      createAutoTagRule('u1', 'free', 'user', {
        name: 'Extra rule',
        conditionType: 'loss_streak_gte',
        thresholdValue: '2',
        assignBehaviorTag: 'revenge_trade',
      })
    ).rejects.toThrow(/Free plan/i);

    mockPrisma.autoTagRule.findMany.mockResolvedValue([
      {
        id: 'r1',
        conditionType: 'reentry_within_min',
        thresholdValue: '5',
        assignBehaviorTag: 'revenge_trade',
        enabled: true,
      },
    ]);
    mockPrisma.account.findFirst.mockResolvedValue({ id: 'acc-1' });
    mockPrisma.trade.findMany.mockResolvedValue([
      {
        id: 't1',
        date: '2026-06-05',
        entryTime: '09:30',
        exitTime: '09:35',
        pnl: -150,
        commission: 0,
        quantity: 1,
        behaviorTags: [],
        customTagIds: [],
        strategyId: null,
      },
      {
        id: 't2',
        date: '2026-06-05',
        entryTime: '09:37',
        exitTime: '09:45',
        pnl: -200,
        commission: 0,
        quantity: 1,
        behaviorTags: [],
        customTagIds: [],
        strategyId: null,
      },
    ]);
    mockPrisma.trade.update.mockResolvedValue({});
    mockPrisma.$transaction.mockResolvedValue([]);

    const res = await applyAutoTagsForAccount('u1', 'acc-1');
    expect(res.updated).toBe(1);
    expect(mockPrisma.trade.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 't2' },
        data: expect.objectContaining({
          behaviorTags: ['revenge_trade'],
        }),
      })
    );
  });

  it('pairs spot/perp crypto fills cleanly using FIFO lots', () => {
    const { closedTrades, unpairedCount } = pairCryptoFillsFifo([
      { symbol: 'BTCUSDT', side: 'buy', qty: 0.5, price: 60000, fee: 10, ts: 1718000000000 },
      { symbol: 'BTCUSDT', side: 'buy', qty: 0.5, price: 61000, fee: 10, ts: 1718000300000 },
      { symbol: 'BTCUSDT', side: 'sell', qty: 0.8, price: 62000, fee: 16, ts: 1718000900000 },
    ]);
    expect(closedTrades).toHaveLength(2);
    expect(closedTrades[0].quantity).toBe(0.5);
    expect(closedTrades[0].pnl).toBe(1000);
    expect(closedTrades[1].quantity).toBe(0.3);
    expect(closedTrades[1].pnl).toBe(300);
    expect(unpairedCount).toBe(1);
  });
});
