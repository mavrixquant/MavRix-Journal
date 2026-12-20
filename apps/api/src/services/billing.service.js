import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { writeAudit } from '../lib/audit.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { invalidateSvCache } from '../lib/session.js';
import { getActiveBillingProvider } from '../lib/billing/billingProvider.js';
import { PLAN_TIERS, PLAN_FEATURE_MATRIX } from '@mavrix/shared';

function invalidateBilling(userId) {
  broadcastToUser(userId, 'invalidate', {
    keys: [['billing', 'me'], ['auth', 'me']],
  });
}

export function getPlansCatalog() {
  const provider = getActiveBillingProvider();
  return {
    plans: [PLAN_TIERS.free, PLAN_TIERS.pro],
    featureMatrix: PLAN_FEATURE_MATRIX,
    billingMode: provider.id === 'manual_admin' ? 'free_early_access' : 'live_checkout',
    activeProvider: {
      id: provider.id,
      label: provider.label,
      liveCheckoutEnabled: provider.id !== 'manual_admin',
    },
  };
}

export async function getBillingMe(userId) {
  const [user, sub, redemptions] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, plan: true, planGrantedAt: true, planGrantedBy: true },
    }),
    prisma.billingSubscription.findUnique({ where: { userId } }),
    prisma.promoRedemption.findMany({
      where: { userId },
      include: { promoCode: { select: { code: true, durationDays: true, note: true } } },
      orderBy: { redeemedAt: 'desc' },
      take: 10,
    }),
  ]);

  if (!user) throw new HttpError(404, 'User not found');

  // Auto-expire time-boxed promo subscriptions cleanly on read
  let effectivePlan = user.plan || 'free';
  let currentSub = sub;
  if (
    sub &&
    sub.tier === 'pro' &&
    sub.currentPeriodEnd &&
    sub.currentPeriodEnd.getTime() < Date.now() &&
    sub.provider === 'promo_code'
  ) {
    await prisma.$transaction([
      prisma.billingSubscription.update({
        where: { userId },
        data: { status: 'expired', tier: 'free' },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { plan: 'free' },
      }),
    ]);
    await invalidateSvCache(userId);
    effectivePlan = 'free';
    currentSub = { ...sub, status: 'expired', tier: 'free' };
  }

  const isAdmin = user.role === 'admin' || user.role === 'superadmin';

  return {
    plan: isAdmin ? 'pro' : effectivePlan,
    isAdminOverride: isAdmin,
    planGrantedAt: user.planGrantedAt,
    planGrantedBy: user.planGrantedBy,
    subscription: currentSub,
    redemptions: redemptions.map((r) => ({
      id: r.id,
      code: r.promoCode.code,
      durationDays: r.promoCode.durationDays,
      note: r.promoCode.note,
      redeemedAt: r.redeemedAt,
    })),
    catalog: getPlansCatalog(),
  };
}

export async function redeemPromoCode(userId, rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) throw new HttpError(400, 'Promo code is required');

  const promo = await prisma.promoCode.findUnique({ where: { code } });
  if (!promo || !promo.isActive) {
    throw new HttpError(404, 'Invalid or inactive promo code.');
  }
  if (promo.expiresAt && promo.expiresAt.getTime() < Date.now()) {
    throw new HttpError(400, 'This promo code has expired.');
  }
  if (promo.usedCount >= promo.maxUses) {
    throw new HttpError(400, 'This promo code has reached its redemption limit.');
  }

  const already = await prisma.promoRedemption.findUnique({
    where: { promoCodeId_userId: { promoCodeId: promo.id, userId } },
  });
  if (already) {
    throw new HttpError(409, 'You have already redeemed this code.');
  }

  const now = new Date();
  const periodEnd = promo.durationDays
    ? new Date(now.getTime() + promo.durationDays * 86_400_000)
    : null;

  await prisma.$transaction(async (tx) => {
    const fresh = await tx.promoCode.findUnique({ where: { id: promo.id } });
    if (!fresh || !fresh.isActive || fresh.usedCount >= fresh.maxUses) {
      throw new HttpError(409, 'Promo code is no longer available.');
    }

    await tx.promoCode.update({
      where: { id: promo.id },
      data: { usedCount: { increment: 1 } },
    });

    await tx.promoRedemption.create({
      data: { promoCodeId: promo.id, userId },
    });

    await tx.user.update({
      where: { id: userId },
      data: {
        plan: promo.plan || 'pro',
        planGrantedAt: now,
        planGrantedBy: `promo:${promo.code}`,
      },
    });

    await tx.billingSubscription.upsert({
      where: { userId },
      create: {
        userId,
        provider: 'promo_code',
        tier: promo.plan || 'pro',
        status: promo.durationDays ? 'trialing' : 'active',
        billingCycle: promo.durationDays ? 'monthly' : 'lifetime',
        trialEndsAt: periodEnd,
        currentPeriodEnd: periodEnd,
        promoCodeUsed: promo.code,
      },
      update: {
        provider: 'promo_code',
        tier: promo.plan || 'pro',
        status: promo.durationDays ? 'trialing' : 'active',
        billingCycle: promo.durationDays ? 'monthly' : 'lifetime',
        trialEndsAt: periodEnd,
        currentPeriodEnd: periodEnd,
        promoCodeUsed: promo.code,
        requestedTier: null,
      },
    });
  });

  await invalidateSvCache(userId);
  invalidateBilling(userId);
  return getBillingMe(userId);
}

export async function submitCheckoutIntent(userId, { tier = 'pro', billingCycle = 'monthly', note = '' }) {
  const provider = getActiveBillingProvider();
  const intent = await provider.createCheckoutIntent({ userId, tier, billingCycle, note });

  const sub = await prisma.billingSubscription.upsert({
    where: { userId },
    create: {
      userId,
      provider: provider.id,
      tier: 'free',
      status: 'pending_activation',
      billingCycle,
      requestedTier: tier,
      requestNote: note || '',
      requestedAt: new Date(),
    },
    update: {
      billingCycle,
      requestedTier: tier,
      requestNote: note || '',
      requestedAt: new Date(),
      status: 'pending_activation',
    },
  });

  invalidateBilling(userId);
  return { ok: true, intent, subscription: sub };
}

/* ----------------------------- Admin Operations ----------------------------- */

export async function listPromos() {
  return prisma.promoCode.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      _count: { select: { redemptions: true } },
    },
  });
}

export async function createPromo(actor, data) {
  if (!actor?.id) throw new HttpError(401, 'Admin actor is required');
  const code = data.code.trim().toUpperCase();
  try {
    const promo = await prisma.promoCode.create({
      data: {
        code,
        plan: data.plan || 'pro',
        durationDays: data.durationDays ?? null,
        maxUses: data.maxUses ?? 25,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        note: data.note || '',
        createdById: actor.id,
      },
    });
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'admin.promo.create',
      targetType: 'promo_code',
      targetId: promo.id,
      metadata: { code, maxUses: promo.maxUses, durationDays: promo.durationDays },
      req: actor.req,
    }).catch(() => {});
    return promo;
  } catch (err) {
    if (err.code === 'P2002') throw new HttpError(409, `Promo code "${code}" already exists.`);
    throw err;
  }
}

export async function updatePromo(actor, id, patch) {
  if (!actor?.id) throw new HttpError(401, 'Admin actor is required');
  const existing = await prisma.promoCode.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, 'Promo code not found');

  const updated = await prisma.promoCode.update({
    where: { id },
    data: {
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      ...(patch.maxUses !== undefined ? { maxUses: patch.maxUses } : {}),
      ...(patch.expiresAt !== undefined ? { expiresAt: patch.expiresAt ? new Date(patch.expiresAt) : null } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
    },
  });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'admin.promo.update',
    targetType: 'promo_code',
    targetId: id,
    metadata: patch,
    req: actor.req,
  }).catch(() => {});
  return updated;
}

export async function deletePromo(actor, id) {
  if (!actor?.id) throw new HttpError(401, 'Admin actor is required');
  const existing = await prisma.promoCode.findUnique({ where: { id } });
  if (!existing) throw new HttpError(404, 'Promo code not found');
  await prisma.promoCode.delete({ where: { id } });
  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'admin.promo.delete',
    targetType: 'promo_code',
    targetId: id,
    metadata: { code: existing.code },
    req: actor.req,
  }).catch(() => {});
  return { ok: true };
}

export async function listUpgradeRequests() {
  return prisma.billingSubscription.findMany({
    where: { status: 'pending_activation' },
    include: {
      user: { select: { id: true, email: true, username: true, firstName: true, lastName: true, plan: true } },
    },
    orderBy: { requestedAt: 'desc' },
    take: 100,
  });
}

export async function approveUpgradeRequest(actor, targetUserId) {
  if (!actor?.id) throw new HttpError(401, 'Admin actor is required');
  const user = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!user) throw new HttpError(404, 'User not found');

  const now = new Date();
  await prisma.$transaction([
    prisma.user.update({
      where: { id: targetUserId },
      data: { plan: 'pro', planGrantedAt: now, planGrantedBy: actor.id },
    }),
    prisma.billingSubscription.upsert({
      where: { userId: targetUserId },
      create: {
        userId: targetUserId,
        provider: 'manual_admin',
        tier: 'pro',
        status: 'active',
        billingCycle: 'lifetime',
      },
      update: {
        provider: 'manual_admin',
        tier: 'pro',
        status: 'active',
        requestedTier: null,
      },
    }),
  ]);

  await writeAudit({
    actorId: actor.id,
    actorEmail: actor.email,
    action: 'admin.billing.approve_pro',
    targetType: 'user',
    targetId: targetUserId,
    req: actor.req,
  }).catch(() => {});

  await invalidateSvCache(targetUserId);
  invalidateBilling(targetUserId);
  return { ok: true };
}
