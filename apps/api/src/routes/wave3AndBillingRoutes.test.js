import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';

vi.stubEnv('DATABASE_URL', 'postgresql://test:test@localhost:5432/test');
vi.stubEnv('JWT_ACCESS_SECRET', 'test-access-secret');
vi.stubEnv('JWT_REFRESH_SECRET', 'test-refresh-secret');
vi.stubEnv('NODE_ENV', 'test');

const {
  mockResolveSessionState,
  mockGetSettings,
  mockPrismaUserFindUnique,
  mockPaperSvc,
  mockTaxSvc,
  mockPubCoachSvc,
  mockBillingSvc,
} = vi.hoisted(() => ({
  mockResolveSessionState: vi.fn(),
  mockGetSettings: vi.fn(),
  mockPrismaUserFindUnique: vi.fn(),
  mockPaperSvc: {
    getPaperDeskState: vi.fn(async (uid) => ({ account: { id: 'pa-1', userId: uid }, openOrders: [], pendingOrders: [], closedOrders: [] })),
    getFloatingPropRiskSummary: vi.fn(async (uid) => ({ userId: uid, evaluations: [] })),
    updatePaperAccountSettings: vi.fn(async (uid, id) => ({ id, userId: uid })),
    placePaperOrder: vi.fn(async (uid, body) => ({ order: { id: 'ord-1', userId: uid, symbol: body.symbol, status: 'open', entryPrice: 5000 } })),
    closePaperOrder: vi.fn(async (uid, id) => ({ order: { id, userId: uid, status: 'closed' }, closedSlice: { realizedPnl: 100 } })),
    cancelPaperOrder: vi.fn(async (uid, id) => ({ id, userId: uid, status: 'canceled' })),
  },
  mockTaxSvc: {
    generateTaxReport: vi.fn(async (uid) => ({ userId: uid, summary: {}, rows: [], csv: 'a,b\n1,2' })),
    listCorporateActions: vi.fn(async () => []),
    createAndApplyCorporateAction: vi.fn(async (uid, body) => ({ action: { id: 'ca-1', userId: uid, ...body }, appliedCount: 0 })),
    deleteCorporateAction: vi.fn(async () => ({ ok: true })),
  },
  mockPubCoachSvc: {
    getMyPublicProfile: vi.fn(async (uid) => ({ profile: { userId: uid, handle: 'trader_1' }, accounts: [] })),
    upsertMyPublicProfile: vi.fn(async (uid, body) => ({ profile: { userId: uid, handle: body.handle } })),
    getPublicTraderTrackRecord: vi.fn(async (handle) => ({ trader: { handle } })),
    listUserCohorts: vi.fn(async () => ({ coached: [], joined: [] })),
    createCohort: vi.fn(async (uid, body) => ({ cohort: { id: 'c-1', coachUserId: uid, ...body } })),
    joinCohortByCode: vi.fn(async (uid) => ({ cohort: { id: 'c-1' }, member: { userId: uid } })),
    getCohortDetail: vi.fn(async (_uid, id) => ({ cohort: { id }, isCoach: true, members: [], drills: [] })),
    createCohortDrill: vi.fn(async (_uid, cohortId, body) => ({ drill: { id: 'd-1', cohortId, ...body } })),
    removeCohortMember: vi.fn(async () => ({ ok: true })),
    submitCohortDrill: vi.fn(async (_uid, drillId) => ({ drill: { id: drillId, status: 'submitted' } })),
    gradeCohortDrill: vi.fn(async (_uid, drillId, body) => ({ drill: { id: drillId, status: 'graded', ...body } })),
  },
  mockBillingSvc: {
    getPlansCatalog: vi.fn(() => ({ plans: [], billingMode: 'free_early_access' })),
    getBillingMe: vi.fn(async () => ({ plan: 'free' })),
    redeemPromoCode: vi.fn(async () => ({ plan: 'pro' })),
    submitCheckoutIntent: vi.fn(async () => ({ ok: true })),
    listPromos: vi.fn(async () => []),
    createPromo: vi.fn(async (actor, body) => ({ id: 'promo-1', createdById: actor.id, code: body.code })),
    updatePromo: vi.fn(async (actor, id, patch) => ({ id, updatedBy: actor.id, ...patch })),
    deletePromo: vi.fn(async (actor) => ({ ok: true, deletedBy: actor.id })),
    listUpgradeRequests: vi.fn(async () => []),
    approveUpgradeRequest: vi.fn(async (actor, userId) => ({ ok: true, approvedBy: actor.id, targetUserId: userId })),
  },
}));

vi.mock('../lib/session.js', () => ({
  resolveSessionState: mockResolveSessionState,
  invalidateSessionCache: vi.fn(),
  invalidateSvCache: vi.fn(),
  resolveSv: vi.fn(),
  getCachedSv: vi.fn(),
  setCachedSv: vi.fn(),
}));
vi.mock('../lib/settings.js', () => ({ getSettings: mockGetSettings }));
vi.mock('../lib/prisma.js', () => ({
  prisma: {
    user: { findUnique: mockPrismaUserFindUnique },
  },
}));
vi.mock('../services/paperTrading.service.js', () => mockPaperSvc);
vi.mock('../services/taxAccounting.service.js', () => mockTaxSvc);
vi.mock('../services/publicAndCoach.service.js', () => mockPubCoachSvc);
vi.mock('../services/billing.service.js', () => mockBillingSvc);

import { signAccessToken } from '../lib/jwt.js';
import { errorHandler } from '../middleware/error.js';
import { requireAuth } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/admin.js';
import { paperRoutes } from './paper.routes.js';
import { taxRoutes } from './tax.routes.js';
import { publicRoutes } from './public.routes.js';
import { coachRoutes } from './coach.routes.js';
import * as billingCtrl from '../controllers/billing.controller.js';

describe('Wave 3 & Admin Billing Routes Integration (req.userId / buildActor)', () => {
  const userToken = signAccessToken({ sub: 'trader-1', role: 'user', sv: 0 });
  const adminToken = signAccessToken({ sub: 'admin-1', role: 'admin', sv: 0 });

  function buildApp() {
    const app = express();
    app.use(express.json());
    app.use('/api/paper', paperRoutes);
    app.use('/api/tax', taxRoutes);
    app.use('/api/public', publicRoutes);
    app.use('/api/coach', coachRoutes);

    const adminBilling = express.Router();
    adminBilling.use(requireAuth, requireAdmin);
    adminBilling.post('/promos', billingCtrl.adminCreatePromo);
    adminBilling.patch('/promos/:id', billingCtrl.adminUpdatePromo);
    adminBilling.delete('/promos/:id', billingCtrl.adminDeletePromo);
    adminBilling.post('/billing/requests/:userId/approve', billingCtrl.adminApproveUpgrade);
    app.use('/api/admin', adminBilling);

    app.use(errorHandler);
    return app;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSettings.mockResolvedValue({ requireEmailVerification: true });
    mockResolveSessionState.mockImplementation(async (uid) => ({
      sv: 0,
      isBanned: false,
      emailVerified: true,
      role: uid === 'admin-1' ? 'admin' : 'user',
      plan: 'free',
    }));
    mockPrismaUserFindUnique.mockResolvedValue({ email: 'admin@mavrix.test' });
  });

  it('paper desk routes pass req.userId cleanly (no req.user undefined error)', async () => {
    const app = buildApp();

    const deskRes = await request(app).get('/api/paper').set('Authorization', `Bearer ${userToken}`);
    expect(deskRes.status).toBe(200);
    expect(mockPaperSvc.getPaperDeskState).toHaveBeenCalledWith('trader-1', null);

    const placeRes = await request(app)
      .post('/api/paper/orders')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ symbol: 'NQ', side: 'long', orderType: 'market', quantity: 1 });
    expect(placeRes.status).toBe(201);
    expect(mockPaperSvc.placePaperOrder).toHaveBeenCalledWith('trader-1', expect.objectContaining({ symbol: 'NQ' }));

    const riskRes = await request(app).get('/api/paper/risk/live').set('Authorization', `Bearer ${userToken}`);
    expect(riskRes.status).toBe(200);

    const patchRes = await request(app)
      .patch('/api/paper/account/pa-1')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ startingBalance: 50000 });
    expect(patchRes.status).toBe(200);

    const closeRes = await request(app)
      .post('/api/paper/orders/ord-1/close')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});
    expect(closeRes.status).toBe(200);

    const cancelRes = await request(app)
      .post('/api/paper/orders/ord-1/cancel')
      .set('Authorization', `Bearer ${userToken}`);
    expect(cancelRes.status).toBe(200);
  });

  it('tax, public profile, and coach routes pass req.userId cleanly', async () => {
    const app = buildApp();

    const taxRes = await request(app).get('/api/tax/report').set('Authorization', `Bearer ${userToken}`);
    expect(taxRes.status).toBe(200);
    expect(mockTaxSvc.generateTaxReport).toHaveBeenCalledWith('trader-1', expect.any(Object));

    const caCreateRes = await request(app)
      .post('/api/tax/corporate-actions')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ symbol: 'NVDA', actionType: 'split', ratio: 10, effectiveDate: '2026-06-10' });
    expect(caCreateRes.status).toBe(201);

    const pubGetRes = await request(app).get('/api/public/profile').set('Authorization', `Bearer ${userToken}`);
    expect(pubGetRes.status).toBe(200);
    expect(mockPubCoachSvc.getMyPublicProfile).toHaveBeenCalledWith('trader-1');

    const pubPutRes = await request(app)
      .put('/api/public/profile')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ handle: 'alpha_desk', isPublic: true });
    expect(pubPutRes.status).toBe(200);

    const coachListRes = await request(app).get('/api/coach/cohorts').set('Authorization', `Bearer ${userToken}`);
    expect(coachListRes.status).toBe(200);

    const coachCreateRes = await request(app)
      .post('/api/coach/cohorts')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Futures Desk', maxMembers: 25 });
    expect(coachCreateRes.status).toBe(201);
    expect(mockPubCoachSvc.createCohort).toHaveBeenCalledWith('trader-1', expect.objectContaining({ name: 'Futures Desk' }));
  });

  it('admin billing & promo controller builds actor cleanly for approve PRO and promo CRUD', async () => {
    const app = buildApp();

    const approveRes = await request(app)
      .post('/api/admin/billing/requests/trader-99/approve')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRes.status).toBe(200);
    expect(approveRes.body).toEqual({ ok: true, approvedBy: 'admin-1', targetUserId: 'trader-99' });
    expect(mockBillingSvc.approveUpgradeRequest).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'admin-1', email: 'admin@mavrix.test', role: 'admin' }),
      'trader-99'
    );

    const createPromoRes = await request(app)
      .post('/api/admin/promos')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'PRO30', maxUses: 10 });
    expect(createPromoRes.status).toBe(201);
    expect(createPromoRes.body.promo.createdById).toBe('admin-1');

    const updatePromoRes = await request(app)
      .patch('/api/admin/promos/p-1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(updatePromoRes.status).toBe(200);

    const deletePromoRes = await request(app)
      .delete('/api/admin/promos/p-1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(deletePromoRes.status).toBe(200);
  });
});
