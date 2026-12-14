import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import {
  evaluateAutoTagRules,
  normalizeBehaviorTags,
  normalizeCustomTagIds,
  tradeNetAmount,
} from '@mavrix/shared';

export const FREE_AUTO_TAG_CAP = 2;

const isPro = (userPlan, userRole) =>
  userPlan === 'pro' || userRole === 'admin' || userRole === 'superadmin';

function parseMin(str) {
  const m = String(str || '').match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export async function listAutoTagRules(userId) {
  return prisma.autoTagRule.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

export async function createAutoTagRule(userId, userPlan, userRole, payload) {
  if (!isPro(userPlan, userRole)) {
    const count = await prisma.autoTagRule.count({ where: { userId } });
    if (count >= FREE_AUTO_TAG_CAP) {
      throw new HttpError(403, `Free plan supports up to ${FREE_AUTO_TAG_CAP} auto-tag rules. Upgrade to Pro for unlimited automation.`);
    }
  }

  if (payload.assignCustomTagId) {
    const tag = await prisma.userTag.findFirst({ where: { id: payload.assignCustomTagId, userId } });
    if (!tag) throw new HttpError(404, 'Custom tag not found');
  }
  if (payload.assignStrategyId) {
    const strat = await prisma.strategy.findFirst({ where: { id: payload.assignStrategyId, userId } });
    if (!strat) throw new HttpError(404, 'Strategy not found');
  }

  const rule = await prisma.autoTagRule.create({
    data: {
      userId,
      name: payload.name,
      conditionType: payload.conditionType,
      thresholdValue: payload.thresholdValue,
      assignBehaviorTag: payload.assignBehaviorTag ?? null,
      assignCustomTagId: payload.assignCustomTagId ?? null,
      assignStrategyId: payload.assignStrategyId ?? null,
      enabled: payload.enabled !== false,
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['auto-tags']] });
  return rule;
}

export async function updateAutoTagRule(userId, ruleId, payload) {
  const existing = await prisma.autoTagRule.findFirst({ where: { id: ruleId, userId } });
  if (!existing) throw new HttpError(404, 'Rule not found');

  const updated = await prisma.autoTagRule.update({
    where: { id: ruleId },
    data: payload,
  });
  broadcastToUser(userId, 'invalidate', { keys: [['auto-tags']] });
  return updated;
}

export async function deleteAutoTagRule(userId, ruleId) {
  const existing = await prisma.autoTagRule.findFirst({ where: { id: ruleId, userId } });
  if (!existing) throw new HttpError(404, 'Rule not found');
  await prisma.autoTagRule.delete({ where: { id: ruleId } });
  broadcastToUser(userId, 'invalidate', { keys: [['auto-tags']] });
  return { ok: true };
}

/**
 * Evaluates all enabled AutoTagRules across an account's trades (or specific targetTradeIds)
 * and persists matched behavior tags, custom tags, and missing strategy assignments.
 */
export async function applyAutoTagsForAccount(userId, accountId, targetTradeIds = null) {
  const rules = await prisma.autoTagRule.findMany({
    where: { userId, enabled: true },
  });
  if (rules.length === 0) return { evaluated: 0, updated: 0 };

  const account = await prisma.account.findFirst({ where: { id: accountId, userId }, select: { id: true } });
  if (!account) throw new HttpError(404, 'Account not found');

  const trades = await prisma.trade.findMany({
    where: { accountId },
    orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
  });
  if (trades.length === 0) return { evaluated: 0, updated: 0 };

  const qtys = trades.map((t) => Number(t.quantity)).filter((q) => Number.isFinite(q) && q > 0).sort((a, b) => a - b);
  const medianQuantity = qtys.length ? qtys[Math.floor(qtys.length / 2)] : null;
  const targetSet = Array.isArray(targetTradeIds) && targetTradeIds.length > 0 ? new Set(targetTradeIds) : null;

  let curDate = null;
  let lossStreak = 0;
  let prevTrade = null;
  const ops = [];

  for (const t of trades) {
    if (t.date !== curDate) {
      curDate = t.date;
      lossStreak = 0;
      prevTrade = null;
    }

    const prevNet = prevTrade ? tradeNetAmount(prevTrade) : 0;
    const prevWasLoss = prevTrade ? prevNet < 0 : false;
    const prevExitMin = prevTrade ? parseMin(prevTrade.exitTime || prevTrade.entryTime) : null;
    const curEntryMin = parseMin(t.entryTime);
    const minutesSinceLastExit =
      prevExitMin != null && curEntryMin != null ? curEntryMin - prevExitMin : null;

    if (!targetSet || targetSet.has(t.id)) {
      const matched = evaluateAutoTagRules(t, rules, {
        lossStreak,
        prevWasLoss,
        minutesSinceLastExit,
        medianQuantity,
      });

      const curBehaviors = Array.isArray(t.behaviorTags) ? t.behaviorTags : [];
      const curCustoms = Array.isArray(t.customTagIds) ? t.customTagIds : [];
      const nextBehaviors = normalizeBehaviorTags([...curBehaviors, ...matched.behaviorTags]);
      const nextCustoms = normalizeCustomTagIds([...curCustoms, ...matched.customTagIds]);
      const nextStrat = t.strategyId || matched.strategyId || null;

      const changed =
        nextBehaviors.length !== curBehaviors.length ||
        nextCustoms.length !== curCustoms.length ||
        nextStrat !== t.strategyId;

      if (changed) {
        ops.push(
          prisma.trade.update({
            where: { id: t.id },
            data: {
              behaviorTags: nextBehaviors,
              customTagIds: nextCustoms,
              strategyId: nextStrat,
            },
          })
        );
      }
    }

    const net = tradeNetAmount(t);
    if (net < 0) lossStreak += 1;
    else if (net > 0) lossStreak = 0;
    prevTrade = t;
  }

  if (ops.length > 0) {
    await prisma.$transaction(ops, { timeout: 30000 });
    broadcastToUser(userId, 'invalidate', { keys: [['trades', accountId], ['trades'], ['strategies']] });
  }

  return { evaluated: targetSet ? targetSet.size : trades.length, updated: ops.length };
}
