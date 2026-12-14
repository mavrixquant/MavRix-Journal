import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  settings: null,
  users: [
    {
      id: 'user-free',
      email: 'free@test.dev',
      username: 'freeuser',
      firstName: 'Free',
      lastName: 'User',
      role: 'user',
      plan: 'free',
    },
    {
      id: 'user-beta',
      email: 'beta@test.dev',
      username: 'betauser',
      firstName: 'Beta',
      lastName: 'Tester',
      role: 'user',
      plan: 'free',
    },
    {
      id: 'user-admin',
      email: 'admin@test.dev',
      username: 'adminuser',
      firstName: 'Admin',
      lastName: 'User',
      role: 'superadmin',
      plan: 'pro',
    },
  ],
  audits: [],
  broadcasts: [],
}));

vi.mock('../lib/settings.js', async () => {
  const shared = await import('@mavrix/shared');
  return {
    getSettings: vi.fn(async () => {
      if (!mockState.settings) {
        mockState.settings = {
          signupsEnabled: true,
          requireEmailVerification: true,
          maintenanceMode: false,
          maintenanceMessage: 'Scheduled maintenance',
          siteMaintenance: { ...shared.DEFAULT_SITE_MAINTENANCE },
          pageControls: shared.normalizePageControls({}),
        };
      }
      return mockState.settings;
    }),
    updateSettings: vi.fn(async (partial) => {
      const sharedMod = await import('@mavrix/shared');
      const current = mockState.settings || {
        signupsEnabled: true,
        requireEmailVerification: true,
        maintenanceMode: false,
        maintenanceMessage: 'Scheduled maintenance',
        siteMaintenance: { ...sharedMod.DEFAULT_SITE_MAINTENANCE },
        pageControls: sharedMod.normalizePageControls({}),
      };
      const nextSiteMaint = partial.siteMaintenance
        ? sharedMod.normalizeSiteMaintenance(partial.siteMaintenance)
        : current.siteMaintenance;
      mockState.settings = {
        ...current,
        ...partial,
        siteMaintenance: nextSiteMaint,
        maintenanceMode: nextSiteMaint.enabled,
        maintenanceMessage: nextSiteMaint.message,
        pageControls: partial.pageControls
          ? sharedMod.normalizePageControls(partial.pageControls)
          : current.pageControls,
      };
      return mockState.settings;
    }),
  };
});

vi.mock('../lib/prisma.js', () => ({
  prisma: {
    user: {
      findMany: vi.fn(async ({ where }) => {
        const ids = where?.id?.in || [];
        return mockState.users.filter((u) => ids.includes(u.id));
      }),
      findUnique: vi.fn(async ({ where }) => {
        return mockState.users.find((u) => u.id === where?.id) || null;
      }),
    },
  },
}));

vi.mock('../lib/audit.js', () => ({
  writeAudit: vi.fn(async (entry) => {
    mockState.audits.push(entry);
  }),
}));

vi.mock('../lib/broadcaster.js', () => ({
  broadcastToAll: vi.fn((event, data) => {
    mockState.broadcasts.push({ event, data });
  }),
}));

vi.mock('../lib/jwt.js', () => ({
  verifyAccessToken: vi.fn((token) => {
    if (token === 'token-free') return { sub: 'user-free', role: 'user', plan: 'free' };
    if (token === 'token-beta') return { sub: 'user-beta', role: 'user', plan: 'free' };
    if (token === 'token-admin') return { sub: 'user-admin', role: 'superadmin', plan: 'pro' };
    throw new Error('Invalid token');
  }),
}));

vi.mock('../lib/session.js', () => ({
  resolveSessionState: vi.fn(async (userId) => {
    const u = mockState.users.find((x) => x.id === userId);
    return u ? { role: u.role, plan: u.plan } : null;
  }),
}));

vi.mock('../lib/healthCheckMode.js', () => ({
  isValidHealthCheckRun: vi.fn(() => false),
}));

vi.mock('../lib/sseTickets.js', () => ({
  peekSseTicket: vi.fn(async () => null),
}));

import {
  getPageControlsConfig,
  updatePageControlsConfig,
  getUserPageAccess,
  updateUserPageOverride,
} from './pageControls.service.js';
import { maintenanceGate } from '../middleware/maintenance.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    set(k, v) {
      res.headers[k] = v;
      return res;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

describe('pageControls service & maintenanceGate', () => {
  beforeEach(() => {
    mockState.settings = null;
    mockState.audits = [];
    mockState.broadcasts = [];
  });

  it('updates page controls, resolves referenced users, writes audit, and emits SSE events', async () => {
    const actor = { id: 'user-admin', email: 'admin@test.dev' };
    const result = await updatePageControlsConfig(actor, {
      siteMaintenance: {
        enabled: true,
        message: 'Deploy window',
        allowUserIds: ['user-beta'],
      },
      pageControls: {
        'journal.notebook': {
          status: 'in_development',
          visibility: 'all',
          allowUserIds: ['user-beta'],
          blockUserIds: [],
          message: 'Revamping daily checklist',
          showTeaserInNav: true,
        },
      },
    });

    expect(result.siteMaintenance.enabled).toBe(true);
    expect(result.pageControls['journal.notebook'].status).toBe('in_development');
    expect(result.userMap['user-beta']?.email).toBe('beta@test.dev');
    expect(mockState.audits).toHaveLength(1);
    expect(mockState.audits[0].action).toBe('page_controls.update');
    expect(mockState.broadcasts.map((b) => b.event)).toEqual([
      'page-controls:update',
      'maintenance:update',
    ]);
  });

  it('applies user-specific allow/block and emergency maintenance bypass cleanly', async () => {
    const actor = { id: 'user-admin', email: 'admin@test.dev' };
    await updatePageControlsConfig(actor, {
      pageControls: {
        'quant.gex': {
          status: 'maintenance',
          visibility: 'pro',
          message: 'Calibrating dealer gamma feed',
        },
      },
    });

    const updated = await updateUserPageOverride(actor, 'user-beta', {
      pageKey: 'quant.gex',
      mode: 'allow',
      siteEmergencyAllowed: true,
    });

    expect(updated.siteEmergencyAllowed).toBe(true);
    expect(updated.overrides['quant.gex']).toBe('allow');
    expect(updated.effectivePages['quant.gex'].canVisit).toBe(true);

    const fetched = await getUserPageAccess('user-free');
    expect(fetched.overrides['quant.gex']).toBe('default');
    expect(fetched.effectivePages['quant.gex'].state).toBe('maintenance');
  });

  it('enforces exclusive per-page API blocking inside maintenanceGate while allowing bypasses', async () => {
    const actor = { id: 'user-admin', email: 'admin@test.dev' };
    await updatePageControlsConfig(actor, {
      pageControls: {
        'journal.notebook': {
          status: 'in_development',
          visibility: 'all',
          allowUserIds: ['user-beta'],
          message: 'Notebook v2 in QA',
        },
        'workspace.chats': {
          status: 'live',
          visibility: 'admin',
        },
      },
    });

    // 1. Free user hits /api/notebook -> 503 In Development
    const req1 = {
      originalUrl: '/api/notebook/entries',
      headers: { authorization: 'Bearer token-free' },
      query: {},
    };
    const res1 = createMockRes();
    const next1 = vi.fn();
    await maintenanceGate(req1, res1, next1);
    expect(next1).not.toHaveBeenCalled();
    expect(res1.statusCode).toBe(503);
    expect(res1.body.inDevelopment).toBe(true);
    expect(res1.body.pageKey).toBe('journal.notebook');

    // 2. Beta user hits /api/notebook -> allowed via allowlist
    const req2 = {
      originalUrl: '/api/notebook/entries',
      headers: { authorization: 'Bearer token-beta' },
      query: {},
    };
    const res2 = createMockRes();
    const next2 = vi.fn();
    await maintenanceGate(req2, res2, next2);
    expect(next2).toHaveBeenCalledTimes(1);

    // 3. Free user hits admin-only /api/chat -> 403 hidden
    const req3 = {
      originalUrl: '/api/chat/rooms',
      headers: { authorization: 'Bearer token-free' },
      query: {},
    };
    const res3 = createMockRes();
    const next3 = vi.fn();
    await maintenanceGate(req3, res3, next3);
    expect(next3).not.toHaveBeenCalled();
    expect(res3.statusCode).toBe(403);

    // 4. Shared endpoint (/api/trades) stays unaffected when other pages are restricted
    const req4 = {
      originalUrl: '/api/trades',
      headers: { authorization: 'Bearer token-free' },
      query: {},
    };
    const res4 = createMockRes();
    const next4 = vi.fn();
    await maintenanceGate(req4, res4, next4);
    expect(next4).toHaveBeenCalledTimes(1);

    // 5. Public reports remain accessible when default live even under site maintenance
    await updatePageControlsConfig(actor, {
      siteMaintenance: { enabled: true, message: 'Maint' },
    });
    const req5 = {
      originalUrl: '/api/reports/public/abc123',
      headers: {},
      query: {},
    };
    const res5 = createMockRes();
    const next5 = vi.fn();
    await maintenanceGate(req5, res5, next5);
    expect(next5).toHaveBeenCalledTimes(1);

    // 6. getPageControlsConfig returns registry cleanly
    const cfg = await getPageControlsConfig();
    expect(cfg.registry.length).toBeGreaterThan(10);
  });
});
