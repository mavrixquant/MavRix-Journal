import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'test-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');

const mockPrisma = {
  user: {
    findUnique: vi.fn(),
  },
  account: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  trade: {
    findMany: vi.fn(),
  },
  userTag: {
    findMany: vi.fn(),
  },
  sharedReport: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};

vi.mock('../lib/prisma.js', () => ({
  prisma: mockPrisma,
}));

const {
  buildReportCardPayload,
  createShareLink,
  listUserShares,
  revokeShareLink,
  getPublicReportByToken,
  getPublicTearSheetByHandle,
} = await import('./reports.service.js');

const SAMPLE_USER = {
  id: 'user-1',
  firstName: 'Alex',
  lastName: 'Mercer',
  username: 'amercer',
  photoUrl: 'https://cdn.example.com/avatar.jpg',
  email: 'secret@example.com',
  googleId: 'g-123',
  role: 'user',
  plan: 'pro',
  isBanned: false,
};

const SAMPLE_ACCOUNT = {
  id: 'acc-1',
  userId: 'user-1',
  name: 'Apex 150K Eval',
  type: 'Live',
  currency: 'USD',
  balance: 100000,
};

const SAMPLE_TRADES = [
  { date: '2026-03-02', entryTime: '09:35', exitTime: '10:05', symbol: 'NQ', pnl: 1200, commission: 10, executionScore: 5 },
  { date: '2026-03-03', entryTime: '09:45', exitTime: '10:15', symbol: 'NQ', pnl: -400, commission: 10, executionScore: 3 },
  { date: '2026-03-04', entryTime: '14:10', exitTime: '14:55', symbol: 'ES', pnl: 800, commission: 8, executionScore: 4 },
  { date: '2026-03-05', entryTime: '10:00', exitTime: '10:40', symbol: 'NQ', pnl: 600, commission: 6, executionScore: 5 },
];

describe('reports.service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.userTag.findMany.mockResolvedValue([]);
  });

  describe('buildReportCardPayload', () => {
    it('computes net performance, streaks, win rate, and strips private user PII', () => {
      const payload = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: SAMPLE_TRADES,
        period: 'all',
        hideAmounts: false,
        showAccountName: true,
        title: 'Q1 Execution Audit',
        now: new Date('2026-03-10T12:00:00Z'),
      });

      expect(payload.trader).toEqual({
        displayName: 'Alex Mercer',
        firstName: 'Alex',
        lastName: 'Mercer',
        username: 'amercer',
        photoUrl: 'https://cdn.example.com/avatar.jpg',
      });
      expect(payload.trader.email).toBeUndefined();
      expect(payload.trader.id).toBeUndefined();
      expect(payload.trader.googleId).toBeUndefined();
      expect(payload.trader.role).toBeUndefined();

      expect(payload.meta.title).toBe('Q1 Execution Audit');
      expect(payload.meta.accountName).toBe('Apex 150K Eval');
      // 1190 - 410 + 792 + 594 = 2166
      expect(payload.metrics.netPnl).toBe(2166);
      expect(payload.metrics.netPct).toBe(2.17);
      expect(payload.metrics.tradeCount).toBe(4);
      expect(payload.metrics.wins).toBe(3);
      expect(payload.metrics.losses).toBe(1);
      expect(payload.metrics.winRate).toBe(75);
      expect(payload.metrics.bestWinStreak).toBe(2);
      expect(payload.metrics.worstLossStreak).toBe(1);
      expect(payload.metrics.maxDrawdown).toBe(-410);
      expect(payload.recentForm).toEqual(['W', 'L', 'W', 'W']);
      expect(payload.equityCurve).toHaveLength(4);
      expect(payload.topSymbols[0].symbol).toBe('NQ');
      expect(payload.metrics.score).toBeGreaterThanOrEqual(70);
      expect(['A+', 'A', 'B+', 'B']).toContain(payload.metrics.grade);
    });

    it('sanitizes dangerous avatar URLs and masks all dollar fields when hideAmounts=true', () => {
      const payload = buildReportCardPayload({
        user: { ...SAMPLE_USER, photoUrl: 'javascript:alert(1)' },
        account: SAMPLE_ACCOUNT,
        trades: SAMPLE_TRADES,
        hideAmounts: true,
        showAccountName: false,
      });

      expect(payload.trader.photoUrl).toBeNull();
      expect(payload.meta.accountName).toBe('Live Portfolio');
      expect(payload.metrics.netPnl).toBeNull();
      expect(payload.metrics.avgWin).toBeNull();
      expect(payload.metrics.avgLoss).toBeNull();
      expect(payload.metrics.maxDrawdown).toBeNull();
      expect(payload.metrics.expectancy).toBeNull();
      expect(payload.metrics.startingBalance).toBeNull();
      expect(payload.metrics.netPct).toBe(2.17);
      expect(payload.metrics.winRate).toBe(75);
      expect(payload.equityCurve.every((p) => p.pnl === null && typeof p.pct === 'number')).toBe(true);
      expect(payload.monthlyReturns.every((m) => m.netPnl === null)).toBe(true);
      expect(payload.topSymbols.every((s) => s.netPnl === null)).toBe(true);
      expect(payload.sessionBreakdown.every((s) => s.netPnl === null)).toBe(true);
      expect(payload.meta.includeTrades).toBe(false);
      expect(payload.trades).toEqual([]);
    });

    it('includes sanitized executed trades when includeTrades=true and masks trade P&L when hideAmounts=true', () => {
      const tradesWithPrivateNotes = SAMPLE_TRADES.map((t, idx) => ({
        ...t,
        direction: idx % 2 === 0 ? 'Long' : 'Short',
        notes: 'private journal note that should never be public',
        strategy: { name: 'ORB Reclaim' },
      }));

      const withAmounts = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: tradesWithPrivateNotes,
        includeTrades: true,
        hideAmounts: false,
      });

      expect(withAmounts.meta.includeTrades).toBe(true);
      expect(withAmounts.trades).toHaveLength(4);
      expect(withAmounts.trades[0]).toMatchObject({
        index: 1,
        symbol: 'NQ',
        direction: 'Long',
        strategyName: 'ORB Reclaim',
        outcome: 'W',
        netPnl: 1190,
      });
      expect(withAmounts.trades[0].notes).toBeUndefined();

      const masked = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: tradesWithPrivateNotes,
        includeTrades: true,
        hideAmounts: true,
      });

      expect(masked.trades).toHaveLength(4);
      expect(masked.trades.every((t) => t.netPnl === null && typeof t.netPct === 'number')).toBe(true);
    });

    it('filters trades accurately for period=custom with dateFrom/dateTo and formats periodLabel', () => {
      const payload = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: SAMPLE_TRADES,
        period: 'custom',
        dateFrom: '2026-03-04',
        dateTo: '2026-03-03', // reversed intentionally to verify normalization
      });

      expect(payload.meta.period).toBe('custom');
      expect(payload.meta.dateFrom).toBe('2026-03-03');
      expect(payload.meta.dateTo).toBe('2026-03-04');
      expect(payload.meta.periodLabel).toBe('Mar 3, 2026 – Mar 4, 2026');
      expect(payload.metrics.tradeCount).toBe(2);
      // -410 + 792 = 382
      expect(payload.metrics.netPnl).toBe(382);
    });

    it('builds single-trade breakdown with opt-in notes and dollar masking', () => {
      const singleTrade = {
        id: 't-99',
        date: '2026-03-08',
        entryTime: '09:40',
        exitTime: '10:10',
        symbol: 'NQ',
        direction: 'Long',
        entryPrice: 20100,
        exitPrice: 20160,
        stopLoss: 20080,
        takeProfit: 20160,
        quantity: 2,
        pnl: 2400,
        commission: 12,
        executionScore: 5,
        behaviorTags: ['followed_plan'],
        customTagIds: ['tag-1'],
        notes: 'Waited for 5m reclaim before scaling in.',
        strategy: {
          name: 'ORB Reclaim',
          playbook: { entry: [{ id: 'r1', text: 'Break' }, { id: 'r2', text: 'Retest' }] },
        },
        playbookChecks: { r1: true, r2: true },
      };

      const hiddenNotes = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: [singleTrade],
        userTagMap: { 'tag-1': { id: 'tag-1', name: 'NY Open' } },
        shareType: 'trade',
        tradeIds: ['t-99'],
        includeNotes: false,
        hideAmounts: true,
      });

      expect(hiddenNotes.meta.shareType).toBe('trade');
      expect(hiddenNotes.singleTrade).toBeTruthy();
      expect(hiddenNotes.singleTrade.symbol).toBe('NQ');
      expect(hiddenNotes.singleTrade.realizedR).toBe(3);
      expect(hiddenNotes.singleTrade.notes).toBeUndefined();
      expect(hiddenNotes.singleTrade.netPnl).toBeNull();
      expect(hiddenNotes.singleTrade.customTags).toEqual(['NY Open']);
      expect(hiddenNotes.singleTrade.adherencePct).toBe(100);

      const withNotes = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: [singleTrade],
        shareType: 'trade',
        tradeIds: ['t-99'],
        includeNotes: true,
        hideAmounts: false,
      });

      expect(withNotes.singleTrade.notes).toBe('Waited for 5m reclaim before scaling in.');
      expect(withNotes.singleTrade.netPnl).toBe(2388);
    });
  });

  describe('createShareLink & revokeShareLink', () => {
    it('generates an unguessable token and persists sanitized snapshot', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(SAMPLE_USER);
      mockPrisma.account.findFirst.mockResolvedValue(SAMPLE_ACCOUNT);
      mockPrisma.trade.findMany.mockResolvedValue(SAMPLE_TRADES);
      mockPrisma.sharedReport.create.mockImplementation(async ({ data, include }) => ({
        id: 'share-1',
        ...data,
        viewCount: 0,
        createdAt: new Date('2026-03-10T12:00:00Z'),
        updatedAt: new Date('2026-03-10T12:00:00Z'),
        account: include?.account ? { id: SAMPLE_ACCOUNT.id, name: SAMPLE_ACCOUNT.name, type: SAMPLE_ACCOUNT.type } : null,
      }));

      const res = await createShareLink('user-1', {
        accountId: 'acc-1',
        period: 'all',
        hideAmounts: false,
        showAccountName: true,
        title: 'Public Scorecard',
      });

      expect(res.share.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(res.report.trader.displayName).toBe('Alex Mercer');
      expect(mockPrisma.sharedReport.create).toHaveBeenCalledTimes(1);
    });

    it('persists custom dateFrom/dateTo bounds when creating a custom period share link', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(SAMPLE_USER);
      mockPrisma.account.findFirst.mockResolvedValue(SAMPLE_ACCOUNT);
      mockPrisma.trade.findMany.mockResolvedValue(SAMPLE_TRADES);
      mockPrisma.sharedReport.create.mockImplementation(async ({ data, include }) => ({
        id: 'share-custom',
        ...data,
        viewCount: 0,
        createdAt: new Date('2026-03-10T12:00:00Z'),
        updatedAt: new Date('2026-03-10T12:00:00Z'),
        account: include?.account ? { id: SAMPLE_ACCOUNT.id, name: SAMPLE_ACCOUNT.name, type: SAMPLE_ACCOUNT.type } : null,
      }));

      const res = await createShareLink('user-1', {
        accountId: 'acc-1',
        period: 'custom',
        dateFrom: '2026-03-02',
        dateTo: '2026-03-04',
        title: 'March Window',
      });

      expect(res.share.period).toBe('custom');
      expect(res.share.dateFrom).toBe('2026-03-02');
      expect(res.share.dateTo).toBe('2026-03-04');
      expect(res.report.metrics.tradeCount).toBe(3);
      expect(res.report.meta.periodLabel).toBe('Mar 2, 2026 – Mar 4, 2026');
    });

    it('rejects revoking a share owned by another user with 404', async () => {
      mockPrisma.sharedReport.findUnique.mockResolvedValue({
        id: 'share-1',
        userId: 'other-user',
      });

      await expect(revokeShareLink('user-1', 'share-1')).rejects.toMatchObject({ status: 404 });
      expect(mockPrisma.sharedReport.delete).not.toHaveBeenCalled();
    });

    it('hard-deletes the shared_reports row when owner revokes a link', async () => {
      mockPrisma.sharedReport.findUnique.mockResolvedValue({
        id: 'share-1',
        userId: 'user-1',
      });
      mockPrisma.sharedReport.delete.mockResolvedValue({ id: 'share-1' });

      const out = await revokeShareLink('user-1', 'share-1');
      expect(out).toEqual({ ok: true, id: 'share-1' });
      expect(mockPrisma.sharedReport.delete).toHaveBeenCalledWith({
        where: { id: 'share-1' },
        select: { id: true },
      });
      expect(mockPrisma.sharedReport.update).not.toHaveBeenCalled();
    });

    it('rejects multi-trade share creation when selected trades do not belong to user', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(SAMPLE_USER);
      mockPrisma.trade.findMany.mockResolvedValue([]);

      await expect(
        createShareLink('user-1', {
          shareType: 'trades',
          tradeIds: ['foreign-trade-1', 'foreign-trade-2'],
        })
      ).rejects.toMatchObject({ status: 404 });
    });

    it('persists multi-trade share metadata with verified owned tradeIds', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(SAMPLE_USER);
      mockPrisma.trade.findMany.mockResolvedValue([
        { ...SAMPLE_TRADES[0], id: 't-1', accountId: 'acc-1' },
        { ...SAMPLE_TRADES[2], id: 't-3', accountId: 'acc-1' },
      ]);
      mockPrisma.account.findMany.mockResolvedValue([SAMPLE_ACCOUNT]);
      mockPrisma.sharedReport.create.mockImplementation(async ({ data, include }) => ({
        id: 'share-multi',
        ...data,
        viewCount: 0,
        createdAt: new Date('2026-03-10T12:00:00Z'),
        updatedAt: new Date('2026-03-10T12:00:00Z'),
        account: include?.account ? { id: SAMPLE_ACCOUNT.id, name: SAMPLE_ACCOUNT.name, type: SAMPLE_ACCOUNT.type } : null,
      }));

      const res = await createShareLink('user-1', {
        shareType: 'trades',
        tradeIds: ['t-1', 't-3'],
        snapshotOnly: true,
        title: 'Best Setups',
      });

      expect(res.share.shareType).toBe('trades');
      expect(res.share.tradeIds).toEqual(['t-1', 't-3']);
      expect(res.share.snapshotOnly).toBe(true);
      expect(res.report.meta.includeTrades).toBe(true);
      expect(res.report.trades).toHaveLength(2);
    });
  });

  describe('getPublicReportByToken', () => {
    it('rejects invalid token formats, revoked links, and banned owners with 404', async () => {
      await expect(getPublicReportByToken('too-short')).rejects.toMatchObject({ status: 404 });

      mockPrisma.sharedReport.findUnique.mockResolvedValue({
        id: 'share-1',
        token: 'ValidTokenValue1234567890abcdef',
        revokedAt: new Date(),
        user: SAMPLE_USER,
      });
      await expect(getPublicReportByToken('ValidTokenValue1234567890abcdef')).rejects.toMatchObject({ status: 404 });

      mockPrisma.sharedReport.findUnique.mockResolvedValue({
        id: 'share-1',
        token: 'ValidTokenValue1234567890abcdef',
        revokedAt: null,
        user: { ...SAMPLE_USER, isBanned: true },
      });
      await expect(getPublicReportByToken('ValidTokenValue1234567890abcdef')).rejects.toMatchObject({ status: 404 });
    });

    it('returns live report data publicly without authentication and increments viewCount', async () => {
      const token = 'ValidTokenValue1234567890abcdef';
      mockPrisma.sharedReport.findUnique.mockResolvedValue({
        id: 'share-1',
        token,
        userId: 'user-1',
        accountId: 'acc-1',
        title: 'Live Edge',
        period: 'all',
        hideAmounts: false,
        showAccountName: true,
        viewCount: 4,
        revokedAt: null,
        createdAt: new Date('2026-03-10T12:00:00Z'),
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        snapshot: null,
      });
      mockPrisma.trade.findMany.mockResolvedValue(SAMPLE_TRADES);
      mockPrisma.sharedReport.update.mockResolvedValue({});

      const out = await getPublicReportByToken(token);
      expect(out.report.trader.displayName).toBe('Alex Mercer');
      expect(out.report.trader.photoUrl).toBe('https://cdn.example.com/avatar.jpg');
      expect(out.report.share.viewCount).toBe(5);
      expect(out.report.metrics.netPnl).toBe(2166);
      expect(mockPrisma.sharedReport.update).toHaveBeenCalledWith({
        where: { id: 'share-1' },
        data: { viewCount: { increment: 1 } },
      });
    });

    it('serves frozen snapshot directly without querying live trades when snapshotOnly=true', async () => {
      const token = 'FrozenSnapshotToken1234567890abcd';
      const frozenSnap = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: [{ ...SAMPLE_TRADES[0], id: 't-1' }],
        shareType: 'trade',
        tradeIds: ['t-1'],
        snapshotOnly: true,
      });

      mockPrisma.sharedReport.findUnique.mockResolvedValue({
        id: 'share-frozen',
        token,
        userId: 'user-1',
        accountId: 'acc-1',
        shareType: 'trade',
        title: 'Frozen NQ Trade',
        period: 'all',
        tradeIds: ['t-1'],
        hideAmounts: false,
        showAccountName: true,
        includeTrades: false,
        includeNotes: false,
        snapshotOnly: true,
        viewCount: 1,
        revokedAt: null,
        createdAt: new Date('2026-03-10T12:00:00Z'),
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        snapshot: frozenSnap,
      });
      mockPrisma.sharedReport.update.mockResolvedValue({});

      const out = await getPublicReportByToken(token);
      expect(mockPrisma.trade.findMany).not.toHaveBeenCalled();
      expect(out.report.metrics.netPnl).toBe(1190);
      expect(out.report.share.shareType).toBe('trade');
    });
  });

  describe('shared_reports P2022 tear-sheet column fallback', () => {
    const p2022 = () =>
      Object.assign(new Error('The column verifiedSeal does not exist in the current database.'), {
        code: 'P2022',
        meta: { column: 'shared_reports.verifiedSeal' },
      });

    it('creates a share link cleanly without verifiedSeal when DB throws P2022', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(SAMPLE_USER);
      mockPrisma.account.findFirst.mockResolvedValue(SAMPLE_ACCOUNT);
      mockPrisma.trade.findMany.mockResolvedValue(SAMPLE_TRADES);

      mockPrisma.sharedReport.create
        .mockRejectedValueOnce(p2022())
        .mockImplementationOnce(async ({ data, select }) => {
          expect(data.verifiedSeal).toBeUndefined();
          expect(data.mentorEnabled).toBeUndefined();
          expect(data.includeHeatmap).toBeUndefined();
          expect(data.expiresAt).toBeUndefined();
          expect(select.verifiedSeal).toBeUndefined();
          return {
            id: 'share-legacy',
            ...data,
            viewCount: 0,
            createdAt: new Date('2026-03-10T12:00:00Z'),
            updatedAt: new Date('2026-03-10T12:00:00Z'),
            account: { id: SAMPLE_ACCOUNT.id, name: SAMPLE_ACCOUNT.name, type: SAMPLE_ACCOUNT.type },
          };
        });

      const res = await createShareLink('user-1', {
        accountId: 'acc-1',
        period: 'all',
        title: 'Legacy Fallback Share',
      });

      expect(res.share.id).toBe('share-legacy');
      expect(mockPrisma.sharedReport.create).toHaveBeenCalledTimes(2);
    });

    it('lists shares, fetches public token, and resolves handle cleanly when DB throws P2022', async () => {
      const token = 'LegacyPublicToken1234567890abcdef';
      const snap = {
        ...buildReportCardPayload({
          user: SAMPLE_USER,
          account: SAMPLE_ACCOUNT,
          trades: SAMPLE_TRADES,
          snapshotOnly: true,
        }),
        tearSheet: { verifiedSeal: true, mentorEnabled: true, monthlyHeatmap: [] },
      };

      const legacyRow = {
        id: 'share-legacy-2',
        token,
        userId: 'user-1',
        accountId: 'acc-1',
        shareType: 'performance',
        title: 'Legacy Tearsheet',
        period: 'all',
        tradeIds: [],
        hideAmounts: false,
        showAccountName: true,
        includeTrades: false,
        includeNotes: false,
        snapshotOnly: true,
        snapshot: snap,
        viewCount: 2,
        revokedAt: null,
        createdAt: new Date('2026-03-10T12:00:00Z'),
        updatedAt: new Date('2026-03-10T12:00:00Z'),
        account: SAMPLE_ACCOUNT,
        user: SAMPLE_USER,
      };

      mockPrisma.sharedReport.findMany
        .mockRejectedValueOnce(p2022())
        .mockResolvedValueOnce([legacyRow]);

      const listed = await listUserShares('user-1');
      expect(listed).toHaveLength(1);
      expect(listed[0].verifiedSeal).toBe(true);

      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-1', isBanned: false });
      mockPrisma.sharedReport.findFirst
        .mockRejectedValueOnce(p2022())
        .mockResolvedValueOnce({ token });
      mockPrisma.sharedReport.findUnique
        .mockRejectedValueOnce(p2022())
        .mockResolvedValueOnce(legacyRow);
      mockPrisma.sharedReport.update.mockResolvedValue({ id: legacyRow.id });

      const out = await getPublicTearSheetByHandle('amercer');
      expect(out.report.share.token).toBe(token);
      expect(out.report.share.verifiedSeal).toBe(true);
      expect(out.report.share.mentorEnabled).toBe(true);

      mockPrisma.sharedReport.findUnique.mockResolvedValueOnce(legacyRow);
      const direct = await getPublicReportByToken(token);
      expect(direct.report.share.token).toBe(token);
    });
  });

  describe('calendar and edge breakdowns', () => {
    it('computes dailyReturns, strategyBreakdown, and dayOfWeekBreakdown and redacts dollar amounts when hideAmounts=true', () => {
      const visible = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: SAMPLE_TRADES,
        includeCalendar: true,
        includeEquityCurve: true,
        includeBreakdowns: true,
        hideAmounts: false,
      });

      expect(visible.meta.includeCalendar).toBe(true);
      expect(visible.meta.includeEquityCurve).toBe(true);
      expect(visible.meta.includeBreakdowns).toBe(true);
      expect(visible.dailyReturns.length).toBeGreaterThan(0);
      expect(visible.dailyReturns.every((d) => typeof d.netPnl === 'number')).toBe(true);
      expect(visible.strategyBreakdown.length).toBeGreaterThan(0);
      expect(visible.dayOfWeekBreakdown.length).toBeGreaterThan(0);

      const redacted = buildReportCardPayload({
        user: SAMPLE_USER,
        account: SAMPLE_ACCOUNT,
        trades: SAMPLE_TRADES,
        includeCalendar: true,
        includeEquityCurve: false,
        includeBreakdowns: true,
        hideAmounts: true,
      });

      expect(redacted.meta.includeEquityCurve).toBe(false);
      expect(redacted.dailyReturns.every((d) => d.netPnl === null)).toBe(true);
      expect(redacted.strategyBreakdown.every((s) => s.netPnl === null)).toBe(true);
      expect(redacted.dayOfWeekBreakdown.every((d) => d.netPnl === null)).toBe(true);
    });
  });
});
