// ============================================================================
// Wave 3: Opt-In Verified Public Trader Profile & Mentor Coach Cohort Hub
// Enforces strict server-side PII & private note redaction on public endpoints.
// ============================================================================

import crypto from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { tradeNetAmount } from '@mavrix/shared';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export function sanitizeHandle(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
}

function summarizeVerifiedPerformance(trades, accounts, { showDollarAmounts = false } = {}) {
  const sorted = [...trades].sort((a, b) =>
    `${a.date}T${a.entryTime}`.localeCompare(`${b.date}T${b.entryTime}`)
  );

  const totalBaseBalance = accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0) || 10000;
  let cumPnl = 0;
  let wins = 0;
  let losses = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let maxPeak = 0;
  let maxDd = 0;
  const symbolStats = new Map();

  const equityCurve = sorted.map((t, idx) => {
    const net = tradeNetAmount(t);
    cumPnl = round2(cumPnl + net);
    if (cumPnl > maxPeak) maxPeak = cumPnl;
    const dd = maxPeak - cumPnl;
    if (dd > maxDd) maxDd = dd;

    if (net > 0) {
      wins += 1;
      grossProfit += net;
    } else if (net < 0) {
      losses += 1;
      grossLoss += Math.abs(net);
    }

    const sym = String(t.symbol || 'OTHER').toUpperCase();
    const entry = symbolStats.get(sym) || { symbol: sym, trades: 0, wins: 0, netPct: 0, netUsd: 0 };
    entry.trades += 1;
    if (net > 0) entry.wins += 1;
    entry.netUsd = round2(entry.netUsd + net);
    entry.netPct = round2((entry.netUsd / totalBaseBalance) * 100);
    symbolStats.set(sym, entry);

    const point = {
      index: idx + 1,
      date: t.date,
      returnPct: round2((cumPnl / totalBaseBalance) * 100),
    };
    if (showDollarAmounts) point.equityUsd = round2(totalBaseBalance + cumPnl);
    return point;
  });

  const tradeCount = sorted.length;
  const winRate = tradeCount > 0 ? round2((wins / tradeCount) * 100) : 0;
  const profitFactor = grossLoss > 0 ? round2(grossProfit / grossLoss) : grossProfit > 0 ? 99 : 0;
  const totalReturnPct = round2((cumPnl / totalBaseBalance) * 100);
  const maxDrawdownPct = round2((maxDd / totalBaseBalance) * 100);

  // Strictly sanitized trade summary — NEVER exposes notes, email, account IDs, or private tags
  const recentTrades = sorted
    .slice(-25)
    .reverse()
    .map((t) => {
      const net = tradeNetAmount(t);
      const out = {
        date: t.date,
        symbol: t.symbol,
        direction: t.direction,
        executionScore: t.executionScore ?? null,
        outcome: net > 0 ? 'Win' : net < 0 ? 'Loss' : 'BE',
        returnPct: round2((net / totalBaseBalance) * 100),
      };
      if (showDollarAmounts) out.netPnl = round2(net);
      return out;
    });

  const symbols = [...symbolStats.values()]
    .sort((a, b) => b.trades - a.trades)
    .slice(0, 8)
    .map((s) => ({
      symbol: s.symbol,
      trades: s.trades,
      winRate: round2((s.wins / s.trades) * 100),
      netPct: s.netPct,
      ...(showDollarAmounts ? { netUsd: s.netUsd } : {}),
    }));

  return {
    stats: {
      tradeCount,
      wins,
      losses,
      winRate,
      profitFactor,
      totalReturnPct,
      maxDrawdownPct,
      ...(showDollarAmounts
        ? {
            netPnl: round2(cumPnl),
            totalBalance: round2(totalBaseBalance),
            maxDrawdownUsd: round2(maxDd),
          }
        : {}),
    },
    equityCurve,
    symbols,
    recentTrades,
  };
}

// ---------------------------------------------------------------------------
// Public Profile CRUD & Public Unauthenticated Read
// ---------------------------------------------------------------------------
export async function getMyPublicProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, username: true, firstName: true, lastName: true, photoUrl: true },
  });
  const profile = await prisma.publicProfile.findUnique({ where: { userId } });
  const accounts = await prisma.account.findMany({
    where: { userId, type: { in: ['Live', 'Demo'] } },
    select: { id: true, name: true, type: true, balance: true, currency: true },
  });

  return {
    profile: profile || {
      handle: sanitizeHandle(user?.username || `trader_${userId.slice(-6)}`),
      displayName: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.username || 'Trader',
      bio: '',
      isPublic: false,
      showDollarAmounts: false,
      hideNotes: true,
      verifiedAccountIds: accounts.map((a) => a.id),
    },
    accounts,
  };
}

export async function upsertMyPublicProfile(userId, payload) {
  const handle = sanitizeHandle(payload.handle);
  if (!/^[a-z0-9_-]{3,32}$/.test(handle)) {
    throw new HttpError(400, 'Handle must be 3–32 lowercase letters, numbers, hyphens, or underscores.');
  }

  const taken = await prisma.publicProfile.findFirst({
    where: { handle, userId: { not: userId } },
    select: { id: true },
  });
  if (taken) {
    throw new HttpError(409, `Handle @${handle} is already claimed.`);
  }

  const ownedAccounts = await prisma.account.findMany({
    where: { userId, type: { in: ['Live', 'Demo'] } },
    select: { id: true },
  });
  const ownedSet = new Set(ownedAccounts.map((a) => a.id));
  const verifiedAccountIds = Array.isArray(payload.verifiedAccountIds)
    ? payload.verifiedAccountIds.filter((id) => ownedSet.has(id))
    : [];

  const profile = await prisma.publicProfile.upsert({
    where: { userId },
    create: {
      userId,
      handle,
      displayName: String(payload.displayName || '').trim().slice(0, 80),
      bio: String(payload.bio || '').trim().slice(0, 400),
      isPublic: Boolean(payload.isPublic),
      showDollarAmounts: Boolean(payload.showDollarAmounts),
      hideNotes: true, // Notes stay hidden on public track-record hub
      verifiedAccountIds,
    },
    update: {
      handle,
      displayName: String(payload.displayName || '').trim().slice(0, 80),
      bio: String(payload.bio || '').trim().slice(0, 400),
      isPublic: Boolean(payload.isPublic),
      showDollarAmounts: Boolean(payload.showDollarAmounts),
      hideNotes: true,
      verifiedAccountIds,
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['public-profile']] });
  return { profile };
}

export async function getPublicTraderTrackRecord(rawHandle) {
  const handle = sanitizeHandle(rawHandle);
  if (!handle) throw new HttpError(404, 'Trader profile not found');

  const profile = await prisma.publicProfile.findUnique({
    where: { handle },
    include: {
      user: {
        select: {
          firstName: true,
          lastName: true,
          username: true,
          photoUrl: true,
          createdAt: true,
        },
      },
    },
  });

  if (!profile || !profile.isPublic) {
    throw new HttpError(404, 'Public trader profile not found or private');
  }

  const verifiedIds = Array.isArray(profile.verifiedAccountIds) ? profile.verifiedAccountIds : [];
  const accounts = await prisma.account.findMany({
    where: {
      userId: profile.userId,
      type: { in: ['Live', 'Demo'] },
      ...(verifiedIds.length > 0 ? { id: { in: verifiedIds } } : {}),
    },
    select: { id: true, type: true, balance: true, currency: true },
  });

  const accountIds = accounts.map((a) => a.id);
  const trades = accountIds.length > 0
    ? await prisma.trade.findMany({
        where: { accountId: { in: accountIds } },
        select: {
          date: true,
          entryTime: true,
          symbol: true,
          direction: true,
          pnl: true,
          commission: true,
          executionScore: true,
          source: true,
        },
        orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
      })
    : [];

  const summary = summarizeVerifiedPerformance(trades, accounts, {
    showDollarAmounts: Boolean(profile.showDollarAmounts),
  });

  const verifiedSyncCount = trades.filter((t) => t.source && t.source !== 'manual').length;

  return {
    trader: {
      handle: profile.handle,
      displayName:
        profile.displayName ||
        [profile.user?.firstName, profile.user?.lastName].filter(Boolean).join(' ') ||
        profile.user?.username ||
        profile.handle,
      bio: profile.bio || '',
      photoUrl: profile.user?.photoUrl || null,
      memberSince: profile.user?.createdAt || profile.createdAt,
      showDollarAmounts: Boolean(profile.showDollarAmounts),
      notesRedacted: true,
      verifiedAccountsCount: accounts.length,
      brokerSyncedTradesCount: verifiedSyncCount,
    },
    ...summary,
  };
}

// ---------------------------------------------------------------------------
// Mentor Coach Cohort Hub (10–50 Students, Assigned Drills & Grading)
// ---------------------------------------------------------------------------
function makeInviteCode() {
  return `MVX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function assertCohortAccess(userId, cohortId, { requireCoach = false } = {}) {
  const cohort = await prisma.coachCohort.findUnique({
    where: { id: cohortId },
    include: {
      coach: { select: { id: true, username: true, firstName: true, lastName: true } },
    },
  });
  if (!cohort) throw new HttpError(404, 'Cohort not found');
  const isCoach = cohort.coachUserId === userId;
  if (requireCoach && !isCoach) {
    throw new HttpError(403, 'Only the cohort mentor can perform this action.');
  }
  if (!isCoach) {
    const member = await prisma.coachMember.findUnique({
      where: { cohortId_userId: { cohortId, userId } },
    });
    if (!member || member.status !== 'active') {
      throw new HttpError(403, 'You are not a member of this cohort.');
    }
  }
  return { cohort, isCoach };
}

export async function listUserCohorts(userId) {
  const [coached, memberships] = await Promise.all([
    prisma.coachCohort.findMany({
      where: { coachUserId: userId },
      include: { _count: { select: { members: true, drills: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.coachMember.findMany({
      where: { userId, status: 'active' },
      include: {
        cohort: {
          include: {
            coach: { select: { username: true, firstName: true, lastName: true } },
            _count: { select: { members: true, drills: true } },
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
    }),
  ]);

  return {
    coached,
    joined: memberships.map((m) => ({
      ...m.cohort,
      myRole: m.role,
      joinedAt: m.joinedAt,
    })),
  };
}

export async function createCohort(userId, { name, description = '', maxMembers = 50 }) {
  const cleanName = String(name || '').trim().slice(0, 80);
  if (cleanName.length < 2) throw new HttpError(400, 'Cohort name must be at least 2 characters.');
  const cap = Math.max(2, Math.min(50, Number(maxMembers) || 50));

  const cohort = await prisma.coachCohort.create({
    data: {
      coachUserId: userId,
      name: cleanName,
      description: String(description || '').trim().slice(0, 300),
      inviteCode: makeInviteCode(),
      maxMembers: cap,
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['coach-cohorts']] });
  return { cohort };
}

export async function joinCohortByCode(userId, { inviteCode }) {
  const code = String(inviteCode || '').trim().toUpperCase();
  const cohort = await prisma.coachCohort.findUnique({
    where: { inviteCode: code },
    include: { _count: { select: { members: true } } },
  });
  if (!cohort) throw new HttpError(404, 'Invalid cohort invite code.');
  if (cohort.coachUserId === userId) throw new HttpError(400, 'You already own this cohort.');
  if (cohort._count.members >= cohort.maxMembers) {
    throw new HttpError(409, `Cohort is full (${cohort.maxMembers} seats maximum).`);
  }

  const existing = await prisma.coachMember.findUnique({
    where: { cohortId_userId: { cohortId: cohort.id, userId } },
  });
  if (existing) {
    return { cohort, member: existing };
  }

  const member = await prisma.coachMember.create({
    data: { cohortId: cohort.id, userId, role: 'student', status: 'active' },
  });
  broadcastToUser(userId, 'invalidate', { keys: [['coach-cohorts']] });
  return { cohort, member };
}

export async function getCohortDetail(userId, cohortId) {
  const { cohort, isCoach } = await assertCohortAccess(userId, cohortId);

  const [members, drills] = await Promise.all([
    prisma.coachMember.findMany({
      where: { cohortId, status: 'active' },
      include: {
        user: { select: { id: true, username: true, firstName: true, lastName: true, photoUrl: true } },
      },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.coachDrill.findMany({
      where: {
        cohortId,
        ...(isCoach ? {} : { OR: [{ targetUserId: null }, { targetUserId: userId }] }),
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  let studentSummaries;
  if (isCoach && members.length > 0) {
    const memberIds = members.map((m) => m.userId);
    const trades = await prisma.trade.findMany({
      where: { account: { userId: { in: memberIds }, type: { in: ['Live', 'Demo'] } } },
      select: {
        pnl: true,
        commission: true,
        executionScore: true,
        account: { select: { userId: true } },
      },
    });
    const byStudent = new Map();
    for (const t of trades) {
      const uid = t.account?.userId;
      if (!uid) continue;
      if (!byStudent.has(uid)) byStudent.set(uid, []);
      byStudent.get(uid).push(t);
    }

    studentSummaries = members.map((m) => {
      const list = byStudent.get(m.userId) || [];
      const wins = list.filter((t) => tradeNetAmount(t) > 0).length;
      const scored = list.filter((t) => t.executionScore != null);
      const avgScore =
        scored.length > 0
          ? round2(scored.reduce((s, t) => s + t.executionScore, 0) / scored.length)
          : null;
      return {
        memberId: m.id,
        userId: m.userId,
        displayName:
          [m.user?.firstName, m.user?.lastName].filter(Boolean).join(' ') ||
          m.user?.username ||
          'Trader',
        photoUrl: m.user?.photoUrl || null,
        role: m.role,
        joinedAt: m.joinedAt,
        tradeCount: list.length,
        winRate: list.length > 0 ? round2((wins / list.length) * 100) : 0,
        avgExecutionScore: avgScore,
      };
    });
  } else {
    studentSummaries = members.map((m) => ({
      memberId: m.id,
      userId: m.userId,
      displayName:
        [m.user?.firstName, m.user?.lastName].filter(Boolean).join(' ') ||
        m.user?.username ||
        'Trader',
      role: m.role,
      joinedAt: m.joinedAt,
    }));
  }

  return {
    cohort,
    isCoach,
    members: studentSummaries,
    drills,
  };
}

export async function createCohortDrill(userId, cohortId, payload) {
  await assertCohortAccess(userId, cohortId, { requireCoach: true });
  const title = String(payload.title || '').trim().slice(0, 120);
  if (!title) throw new HttpError(400, 'Drill title is required.');

  const drill = await prisma.coachDrill.create({
    data: {
      cohortId,
      coachUserId: userId,
      targetUserId: payload.targetUserId || null,
      title,
      instructions: String(payload.instructions || '').trim().slice(0, 1000),
      dueDate: payload.dueDate || null,
      symbol: payload.symbol ? String(payload.symbol).toUpperCase().slice(0, 24) : null,
      minScore: payload.minScore != null ? Number(payload.minScore) : null,
      status: 'assigned',
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['coach-cohort', cohortId]] });
  return { drill };
}

export async function submitCohortDrill(userId, drillId, { studentNotes = '' }) {
  const drill = await prisma.coachDrill.findUnique({ where: { id: drillId } });
  if (!drill) throw new HttpError(404, 'Drill not found');
  await assertCohortAccess(userId, drill.cohortId);

  if (drill.targetUserId && drill.targetUserId !== userId) {
    throw new HttpError(403, 'This drill is assigned to a different cohort member.');
  }

  const updated = await prisma.coachDrill.update({
    where: { id: drillId },
    data: {
      status: 'submitted',
      studentNotes: String(studentNotes || '').trim().slice(0, 2000),
    },
  });

  broadcastToUser(drill.coachUserId, 'invalidate', { keys: [['coach-cohort', drill.cohortId]] });
  return { drill: updated };
}

export async function gradeCohortDrill(userId, drillId, { grade, coachFeedback = '' }) {
  const drill = await prisma.coachDrill.findUnique({ where: { id: drillId } });
  if (!drill) throw new HttpError(404, 'Drill not found');
  await assertCohortAccess(userId, drill.cohortId, { requireCoach: true });

  const updated = await prisma.coachDrill.update({
    where: { id: drillId },
    data: {
      status: 'graded',
      grade: String(grade || 'B').trim().slice(0, 16),
      coachFeedback: String(coachFeedback || '').trim().slice(0, 1500),
      gradedAt: new Date(),
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['coach-cohort', drill.cohortId]] });
  return { drill: updated };
}

export async function removeCohortMember(userId, cohortId, memberUserId) {
  await assertCohortAccess(userId, cohortId, { requireCoach: true });
  await prisma.coachMember.deleteMany({ where: { cohortId, userId: memberUserId } });
  broadcastToUser(userId, 'invalidate', { keys: [['coach-cohort', cohortId]] });
  return { ok: true };
}
