import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'test-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');

const txMock = {
  promoCode: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  promoRedemption: {
    create: vi.fn(),
  },
  user: {
    update: vi.fn(),
  },
  billingSubscription: {
    upsert: vi.fn(),
    update: vi.fn(),
  },
};

const mockPrisma = {
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  billingSubscription: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    upsert: vi.fn(),
    update: vi.fn(),
  },
  promoCode: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  promoRedemption: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
  },
  $transaction: vi.fn(async (arg) => {
    if (typeof arg === 'function') return arg(txMock);
    return Promise.all(arg);
  }),
};

vi.mock('../lib/prisma.js', () => ({ prisma: mockPrisma }));
vi.mock('../lib/audit.js', () => ({ writeAudit: vi.fn(async () => {}) }));
vi.mock('../lib/broadcaster.js', () => ({ broadcastToUser: vi.fn() }));

const {
  getPlansCatalog,
  getBillingMe,
  redeemPromoCode,
  submitCheckoutIntent,
  approveUpgradeRequest,
} = await import('./billing.service.js');

describe('billing.service (Wave 1 free monetization)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns plans catalog in free_early_access mode by default', () => {
    const catalog = getPlansCatalog();
    expect(catalog.billingMode).toBe('free_early_access');
    expect(catalog.plans).toHaveLength(2);
    expect(catalog.activeProvider.liveCheckoutEnabled).toBe(false);
  });

  it('auto-expires expired promo_code Pro subscriptions back to free on read', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'trader@example.com',
      role: 'user',
      plan: 'pro',
      planGrantedAt: new Date('2025-01-01T00:00:00Z'),
      planGrantedBy: 'promo:BETA14',
    });
    mockPrisma.billingSubscription.findUnique.mockResolvedValue({
      userId: 'u1',
      provider: 'promo_code',
      tier: 'pro',
      status: 'trialing',
      currentPeriodEnd: new Date(Date.now() - 60_000),
    });
    mockPrisma.promoRedemption.findMany.mockResolvedValue([]);
    mockPrisma.billingSubscription.update.mockResolvedValue({});
    mockPrisma.user.update.mockResolvedValue({});

    const res = await getBillingMe('u1');
    expect(res.plan).toBe('free');
    expect(res.subscription.status).toBe('expired');
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('redeems a valid promo code atomically and grants Pro access', async () => {
    const promo = {
      id: 'p1',
      code: 'LAUNCH30',
      plan: 'pro',
      durationDays: 30,
      maxUses: 10,
      usedCount: 2,
      isActive: true,
      expiresAt: null,
    };
    mockPrisma.promoCode.findUnique.mockResolvedValue(promo);
    mockPrisma.promoRedemption.findUnique.mockResolvedValue(null);
    txMock.promoCode.findUnique.mockResolvedValue(promo);
    txMock.promoCode.update.mockResolvedValue({ ...promo, usedCount: 3 });
    txMock.promoRedemption.create.mockResolvedValue({});
    txMock.user.update.mockResolvedValue({});
    txMock.billingSubscription.upsert.mockResolvedValue({});

    // Final getBillingMe readback
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'trader@example.com',
      role: 'user',
      plan: 'pro',
      planGrantedAt: new Date(),
      planGrantedBy: 'promo:LAUNCH30',
    });
    mockPrisma.billingSubscription.findUnique.mockResolvedValue({
      userId: 'u1',
      provider: 'promo_code',
      tier: 'pro',
      status: 'trialing',
      currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      promoCodeUsed: 'LAUNCH30',
    });
    mockPrisma.promoRedemption.findMany.mockResolvedValue([
      { id: 'r1', redeemedAt: new Date(), promoCode: { code: 'LAUNCH30', durationDays: 30, note: '' } },
    ]);

    const res = await redeemPromoCode('u1', 'launch30');
    expect(res.plan).toBe('pro');
    expect(txMock.promoCode.update).toHaveBeenCalledWith({
      where: { id: 'p1' },
      data: { usedCount: { increment: 1 } },
    });
    expect(txMock.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'u1' },
      data: expect.objectContaining({ plan: 'pro', planGrantedBy: 'promo:LAUNCH30' }),
    }));
  });

  it('rejects duplicate redemption of the same promo code', async () => {
    mockPrisma.promoCode.findUnique.mockResolvedValue({
      id: 'p1', code: 'LAUNCH30', maxUses: 10, usedCount: 1, isActive: true, expiresAt: null,
    });
    mockPrisma.promoRedemption.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(redeemPromoCode('u1', 'LAUNCH30')).rejects.toThrow('already redeemed');
  });

  it('submits checkout intent as pending_activation and allows admin approval', async () => {
    mockPrisma.billingSubscription.upsert.mockResolvedValue({
      userId: 'u2', status: 'pending_activation', requestedTier: 'pro',
    });
    const req = await submitCheckoutIntent('u2', { tier: 'pro', billingCycle: 'monthly', note: 'Early trader' });
    expect(req.ok).toBe(true);
    expect(req.subscription.status).toBe('pending_activation');

    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u2', email: 'u2@test.com' });
    mockPrisma.user.update.mockResolvedValue({});
    const approved = await approveUpgradeRequest({ id: 'admin1', email: 'a@test.com' }, 'u2');
    expect(approved.ok).toBe(true);
    expect(mockPrisma.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'u2' },
      data: expect.objectContaining({ plan: 'pro', planGrantedBy: 'admin1' }),
    }));
  });
});
