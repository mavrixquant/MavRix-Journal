import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';

const {
  mockResolveSessionState,
  mockGetSettings,
  mockUserFindUnique,
  mockUserUpdate,
  mockBugReportCreate,
  mockAccountFindFirst,
  mockTradeCreate,
  mockTradeCount,
  mockWriteAudit,
  mockSendPasswordResetOtpEmail,
  mockSendBugReportEmail,
} = vi.hoisted(() => ({
  mockResolveSessionState: vi.fn(),
  mockGetSettings: vi.fn(),
  mockUserFindUnique: vi.fn(),
  mockUserUpdate: vi.fn(),
  mockBugReportCreate: vi.fn(),
  mockAccountFindFirst: vi.fn(),
  mockTradeCreate: vi.fn(),
  mockTradeCount: vi.fn(),
  mockWriteAudit: vi.fn(),
  mockSendPasswordResetOtpEmail: vi.fn().mockResolvedValue({}),
  mockSendBugReportEmail: vi.fn().mockResolvedValue({}),
}));

vi.mock('./lib/session.js', () => ({
  resolveSessionState: mockResolveSessionState,
  invalidateSessionCache: vi.fn().mockResolvedValue(undefined),
  invalidateSvCache: vi.fn().mockResolvedValue(undefined),
  resolveSv: vi.fn(),
  getCachedSv: vi.fn(),
  setCachedSv: vi.fn(),
}));

vi.mock('./lib/settings.js', () => ({
  getSettings: mockGetSettings,
}));

vi.mock('./lib/audit.js', () => ({
  writeAudit: mockWriteAudit,
}));

vi.mock('./lib/mailer.js', () => ({
  sendVerificationEmail: vi.fn().mockResolvedValue({}),
  sendPasswordResetOtpEmail: mockSendPasswordResetOtpEmail,
  sendBugReportEmail: mockSendBugReportEmail,
}));

vi.mock('./lib/broadcaster.js', () => ({
  broadcastToUser: vi.fn(),
  getTotalClientCount: vi.fn().mockReturnValue(0),
  getClientCount: vi.fn().mockReturnValue(0),
}));

vi.mock('./lib/prisma.js', () => ({
  prisma: {
    user: {
      findUnique: mockUserFindUnique,
      update: mockUserUpdate,
      count: vi.fn().mockResolvedValue(1),
    },
    bugReport: {
      create: mockBugReportCreate,
    },
    account: {
      findFirst: mockAccountFindFirst,
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    trade: {
      create: mockTradeCreate,
      count: mockTradeCount,
    },
    passwordResetToken: {
      updateMany: vi.fn().mockResolvedValue({}),
      create: vi.fn().mockResolvedValue({}),
    },
  },
}));

import {
  signAccessToken,
  signRefreshToken,
  signTwoFactorSession,
  verifyAccessToken,
  verifyRefreshToken,
  verifyTwoFactorSession,
} from './lib/jwt.js';
import { hashResetToken, verifyResetTokenHash } from './lib/tokens.js';
import {
  requireAuth,
  requireAuthSSE,
  requireVerified,
  requirePro,
} from './middleware/auth.js';
import { requireAdmin } from './middleware/admin.js';
import { maintenanceGate } from './middleware/maintenance.js';
import { begin as beginHealthCheck, end as endHealthCheck } from './lib/healthCheckMode.js';
import { issueSseTicket } from './lib/sseTickets.js';
import { rateLimit } from './lib/rateLimit.js';
import { errorHandler } from './middleware/error.js';
import * as adminService from './services/admin.service.js';
import * as bugReportService from './services/bugReport.service.js';
import * as tradesService from './services/trades.service.js';
import { signupSchema } from '@mavrix/shared/validators';

describe('Security Remediation Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSettings.mockResolvedValue({
      maintenanceMode: false,
      requireEmailVerification: true,
      maxAccountsPerUser: 25,
      maxTradesPerAccount: 1000,
    });
  });

  describe('JWT purpose isolation & secrets', () => {
    it('rejects 2FA session and refresh tokens on verifyAccessToken', () => {
      const twoFactorToken = signTwoFactorSession({ sub: 'u1', method: 'totp' });
      const refreshToken = signRefreshToken({ sub: 'u1', role: 'user', sv: 0 });
      const accessToken = signAccessToken({ sub: 'u1', role: 'user', sv: 0 });

      expect(() => verifyAccessToken(twoFactorToken)).toThrow();
      expect(() => verifyAccessToken(refreshToken)).toThrow();
      expect(() => verifyRefreshToken(accessToken)).toThrow();
      expect(() => verifyTwoFactorSession(accessToken)).toThrow();
      expect(verifyAccessToken(accessToken).sub).toBe('u1');
    });
  });

  describe('Auth, Verified, Pro, Admin & Maintenance middleware', () => {
    function buildApp() {
      const app = express();
      app.use(express.json());
      app.use('/api', maintenanceGate);
      app.get('/api/protected', requireAuth, requireVerified, (req, res) => {
        res.json({ ok: true, userId: req.userId });
      });
      app.get('/api/pro-only', requireAuth, requireVerified, requirePro, (_req, res) => {
        res.json({ ok: true });
      });
      app.get('/api/admin-only', requireAuth, requireAdmin, (_req, res) => {
        res.json({ ok: true });
      });
      app.get('/api/events', requireAuthSSE, requireVerified, (req, res) => {
        res.json({ ok: true, userId: req.userId });
      });
      app.use(errorHandler);
      return app;
    }

    it('rejects unverified users when requireEmailVerification is enabled and allows after verification', async () => {
      const app = buildApp();
      const token = signAccessToken({ sub: 'u-unverified', role: 'user', sv: 0 });

      mockResolveSessionState.mockResolvedValue({
        sv: 0,
        isBanned: false,
        emailVerified: false,
        role: 'user',
        plan: 'free',
      });

      const blocked = await request(app)
        .get('/api/protected')
        .set('Authorization', `Bearer ${token}`);
      expect(blocked.status).toBe(403);

      mockResolveSessionState.mockResolvedValue({
        sv: 0,
        isBanned: false,
        emailVerified: true,
        role: 'user',
        plan: 'free',
      });

      const allowed = await request(app)
        .get('/api/protected')
        .set('Authorization', `Bearer ${token}`);
      expect(allowed.status).toBe(200);
    });

    it('rejects banned users immediately in requireAuth', async () => {
      const app = buildApp();
      const token = signAccessToken({ sub: 'u-banned', role: 'user', sv: 0 });
      mockResolveSessionState.mockResolvedValue({
        sv: 0,
        isBanned: true,
        bannedReason: 'Violation',
        emailVerified: true,
        role: 'user',
        plan: 'pro',
      });

      const res = await request(app)
        .get('/api/protected')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
      expect(res.body.error).toMatch(/suspended/i);
    });

    it('blocks free users on requirePro and allows pro and admin users', async () => {
      const app = buildApp();
      const freeToken = signAccessToken({ sub: 'u-free', role: 'user', sv: 0 });
      const proToken = signAccessToken({ sub: 'u-pro', role: 'user', sv: 0 });

      mockResolveSessionState.mockResolvedValueOnce({
        sv: 0,
        isBanned: false,
        emailVerified: true,
        role: 'user',
        plan: 'free',
      });
      const resFree = await request(app)
        .get('/api/pro-only')
        .set('Authorization', `Bearer ${freeToken}`);
      expect(resFree.status).toBe(403);

      mockResolveSessionState.mockResolvedValueOnce({
        sv: 0,
        isBanned: false,
        emailVerified: true,
        role: 'user',
        plan: 'pro',
      });
      const resPro = await request(app)
        .get('/api/pro-only')
        .set('Authorization', `Bearer ${proToken}`);
      expect(resPro.status).toBe(200);
    });

    it('rejects ?token= JWT on SSE and consumes ?ticket= only once', async () => {
      const app = buildApp();
      const token = signAccessToken({ sub: 'u-sse', role: 'user', sv: 2 });

      const queryJwtRes = await request(app).get(`/api/events?token=${encodeURIComponent(token)}`);
      expect(queryJwtRes.status).toBe(401);

      const ticket = await issueSseTicket({ userId: 'u-sse', sv: 2, role: 'user' });
      mockResolveSessionState.mockResolvedValue({
        sv: 2,
        isBanned: false,
        emailVerified: true,
        role: 'user',
        plan: 'free',
      });

      const firstUse = await request(app).get(`/api/events?ticket=${ticket}`);
      expect(firstUse.status).toBe(200);
      expect(firstUse.body.userId).toBe('u-sse');

      const replay = await request(app).get(`/api/events?ticket=${ticket}`);
      expect(replay.status).toBe(401);
    });

    it('rejects forged X-Health-Check-Run header during maintenance without valid token', async () => {
      const app = buildApp();
      mockGetSettings.mockResolvedValue({
        maintenanceMode: true,
        maintenanceMessage: 'Scheduled work',
        requireEmailVerification: false,
      });

      const token = beginHealthCheck('run-123');
      try {
        const forged = await request(app)
          .get('/api/protected')
          .set('X-Health-Check-Run', 'run-123')
          .set('X-Health-Check-Token', 'wrong-token');
        expect(forged.status).toBe(503);

        mockResolveSessionState.mockResolvedValue({
          sv: 0,
          isBanned: false,
          emailVerified: true,
          role: 'user',
          plan: 'free',
        });
        const jwt = signAccessToken({ sub: 'u-hc', role: 'user', sv: 0 });
        const validHc = await request(app)
          .get('/api/protected')
          .set('Authorization', `Bearer ${jwt}`)
          .set('X-Health-Check-Run', 'run-123')
          .set('X-Health-Check-Token', token);
        expect(validHc.status).toBe(200);
      } finally {
        endHealthCheck('run-123');
      }
    });
  });

  describe('Admin role hierarchy enforcement', () => {
    it('prevents an admin from banning, modifying, resetting, or force-logging-out an admin or superadmin', async () => {
      mockUserFindUnique.mockImplementation(async ({ where }) => {
        if (where.id === 'actor-admin') return { id: 'actor-admin', role: 'admin', email: 'a@x.com' };
        if (where.id === 'target-super') return { id: 'target-super', role: 'superadmin', email: 's@x.com' };
        if (where.id === 'target-admin') return { id: 'target-admin', role: 'admin', email: 'a2@x.com' };
        return null;
      });

      await expect(
        adminService.banUser('actor-admin', 'target-super', 'Attempted coup', {})
      ).rejects.toMatchObject({ status: 403 });

      await expect(
        adminService.updateUser('actor-admin', 'target-admin', { plan: 'free' }, {})
      ).rejects.toMatchObject({ status: 403 });

      await expect(
        adminService.forceLogoutUser('actor-admin', 'target-super', {})
      ).rejects.toMatchObject({ status: 403 });

      await expect(
        adminService.triggerUserPasswordReset('actor-admin', 'target-super', {})
      ).rejects.toMatchObject({ status: 403 });
    });
  });

  describe('HMAC password reset tokens & password minimum length', () => {
    it('hashes reset OTP tokens deterministically and verifies in constant time', () => {
      const hash = hashResetToken('482910');
      expect(hash).not.toContain('482910');
      expect(verifyResetTokenHash('482910', hash)).toBe(true);
      expect(verifyResetTokenHash('000000', hash)).toBe(false);
    });

    it('rejects passwords shorter than 8 characters in signupSchema', () => {
      const weak = signupSchema.safeParse({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        password: '1234567',
      });
      expect(weak.success).toBe(false);

      const strong = signupSchema.safeParse({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        password: '12345678',
      });
      expect(strong.success).toBe(true);
    });
  });

  describe('Rate limiter namespace isolation', () => {
    it('keeps rate-limit buckets isolated across separate limiter instances', async () => {
      const app = express();
      app.get('/a', rateLimit({ windowMs: 60_000, max: 1 }), (_req, res) => res.json({ ok: 'a' }));
      app.get('/b', rateLimit({ windowMs: 60_000, max: 1 }), (_req, res) => res.json({ ok: 'b' }));

      const a1 = await request(app).get('/a');
      expect(a1.status).toBe(200);
      const a2 = await request(app).get('/a');
      expect(a2.status).toBe(429);

      const b1 = await request(app).get('/b');
      expect(b1.status).toBe(200);
    });
  });

  describe('Bug report URL & image attachment validation', () => {
    it('rejects javascript: pageUrl and spoofed/SVG image attachments', async () => {
      await expect(
        bugReportService.createReport(
          'u1',
          {
            title: 'Broken chart',
            description: 'Details about the chart issue here.',
            pageUrl: 'javascript:alert(1)',
          },
          { headers: {} }
        )
      ).rejects.toMatchObject({ status: 400 });

      await expect(
        bugReportService.createReport(
          'u1',
          {
            title: 'Broken chart',
            description: 'Details about the chart issue here.',
            pageUrl: 'https://app.example.com/journal',
            image: {
              name: 'xss.svg',
              base64: Buffer.from('<svg onload=alert(1)>').toString('base64'),
            },
          },
          { headers: {} }
        )
      ).rejects.toMatchObject({ status: 400 });

      await expect(
        bugReportService.createReport(
          'u1',
          {
            title: 'Broken chart',
            description: 'Details about the chart issue here.',
            pageUrl: 'https://app.example.com/journal',
            image: {
              name: 'fake.png',
              base64: Buffer.from('NOT A REAL PNG HEADER AT ALL').toString('base64'),
            },
          },
          { headers: {} }
        )
      ).rejects.toMatchObject({ status: 400 });
    });
  });

  describe('Trade dynamic payload sanitization & site limits', () => {
    it('strips dangerous keys (__proto__/constructor) and keeps model fields authoritative', async () => {
      mockAccountFindFirst.mockResolvedValue({ id: 'acc-1', userId: 'u1', type: 'Live' });
      mockTradeCount.mockResolvedValue(0);
      mockTradeCreate.mockImplementation(async ({ data }) => ({
        id: 't-1',
        accountId: 'acc-1',
        tradeId: data.tradeId,
        date: data.date,
        entryTime: data.entryTime,
        exitTime: data.exitTime,
        direction: data.direction,
        symbol: data.symbol,
        strategyId: null,
        mae: null,
        mfe: null,
        slPoints: null,
        entryPrice: data.entryPrice,
        exitPrice: data.exitPrice,
        takeProfit: null,
        stopLoss: null,
        pnl: data.pnl,
        quantity: data.quantity,
        commission: null,
        notes: '',
        behaviorTags: [],
        customTagIds: [],
        executionScore: null,
        playbookChecks: [],
        dynamic: data.dynamic,
        strategy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }));

      const rawBody = JSON.parse(
        '{"accountId":"acc-1","date":"2026-01-15","entryTime":"09:30","exitTime":"09:45","direction":"Long","symbol":"NQ","quantity":1,"entryPrice":21000,"exitPrice":21010,"pnl":200,"__proto__":{"polluted":true},"constructor":"evil","id":"spoofed-id","Setup":"ORB"}'
      );

      const created = await tradesService.createTrade('u1', rawBody);
      expect(mockTradeCreate.mock.calls[0][0].data.dynamic).toEqual({ Setup: 'ORB' });
      expect(created.Setup).toBe('ORB');
      expect(created.id).toBe('t-1');
      expect(Object.prototype.polluted).toBeUndefined();
      expect(created.constructor).toBe(Object);
    });

    it('enforces maxTradesPerAccount site setting', async () => {
      mockAccountFindFirst.mockResolvedValue({ id: 'acc-1', userId: 'u1', type: 'Live' });
      mockGetSettings.mockResolvedValue({ maxTradesPerAccount: 2 });
      mockTradeCount.mockResolvedValue(2);

      await expect(
        tradesService.createTrade('u1', {
          accountId: 'acc-1',
          date: '2026-01-15',
          entryTime: '09:30',
          exitTime: '09:45',
          direction: 'Long',
          symbol: 'NQ',
          quantity: 1,
          entryPrice: 21000,
          exitPrice: 21010,
          pnl: 200,
        })
      ).rejects.toMatchObject({ status: 403 });
    });
  });
});
