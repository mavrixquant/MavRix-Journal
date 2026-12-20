// ============================================================================
// Live Paper Trading Service & Floating Prop Drawdown Kill-Switch Evaluation
// 100% Free-Feed Mark-to-Market using Yahoo / Binance / Frankfurter quote cache.
// ============================================================================

import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { getPointValue, evaluateLiveAccountRisk, generateTradeId } from '@mavrix/shared';
import * as marketDataSvc from './marketData.service.js';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

async function resolveSafeQuotePrice(symbol) {
  try {
    const q = await marketDataSvc.fetchQuote({ symbol });
    const p = Number(q?.price);
    if (Number.isFinite(p) && p > 0) return { price: p, provider: q.provider || 'live', delayed: Boolean(q.delayed) };
  } catch {
    // Graceful fallback below if external quote feed is offline
  }
  return null;
}

export function computePaperOrderFloatingPnl(order, markPrice) {
  if (!order || !Number.isFinite(Number(markPrice)) || !Number.isFinite(Number(order.entryPrice))) {
    return 0;
  }
  const qty = Math.max(0, Number(order.quantity) || 0);
  const entry = Number(order.entryPrice);
  const mark = Number(markPrice);
  const rawDiff = order.side === 'short' ? entry - mark : mark - entry;
  let pv;
  try {
    pv = getPointValue(order.symbol, { price: mark });
  } catch {
    pv = 1;
  }
  return round2(rawDiff * qty * pv);
}

export async function getOrCreatePaperAccount(userId, paperAccountId = null) {
  if (paperAccountId) {
    const found = await prisma.paperAccount.findFirst({
      where: { id: paperAccountId, userId },
    });
    if (!found) throw new HttpError(404, 'Paper account not found');
    return found;
  }

  let acc = await prisma.paperAccount.findFirst({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
  if (!acc) {
    acc = await prisma.paperAccount.create({
      data: {
        userId,
        name: 'Live Paper Desk',
        balance: 100000,
        startingBalance: 100000,
        currency: 'USD',
      },
    });
  }
  return acc;
}

export async function updatePaperAccountSettings(userId, paperAccountId, payload) {
  const acc = await getOrCreatePaperAccount(userId, paperAccountId);
  if (payload.linkedAccountId) {
    const owned = await prisma.account.findFirst({
      where: { id: payload.linkedAccountId, userId },
      select: { id: true },
    });
    if (!owned) throw new HttpError(404, 'Linked journal account not found');
  }

  const nextStart = payload.startingBalance != null ? Math.max(100, Number(payload.startingBalance)) : acc.startingBalance;
  const data = {
    ...(payload.name ? { name: String(payload.name).trim().slice(0, 64) } : {}),
    ...(payload.linkedAccountId !== undefined ? { linkedAccountId: payload.linkedAccountId || null } : {}),
    ...(payload.commissionPerUnit != null ? { commissionPerUnit: Math.max(0, Number(payload.commissionPerUnit) || 0) } : {}),
    ...(payload.startingBalance != null ? { startingBalance: nextStart } : {}),
    ...(payload.reset ? { balance: nextStart } : {}),
  };

  if (payload.reset) {
    await prisma.paperOrder.updateMany({
      where: { paperAccountId: acc.id, userId, status: { in: ['pending', 'open'] } },
      data: { status: 'canceled', closedAt: new Date() },
    });
  }

  const updated = await prisma.paperAccount.update({
    where: { id: acc.id },
    data,
  });

  broadcastToUser(userId, 'invalidate', { keys: [['paper-desk']] });
  return updated;
}

export async function placePaperOrder(userId, payload) {
  const acc = await getOrCreatePaperAccount(userId, payload.paperAccountId);
  const symbol = String(payload.symbol || '').trim().toUpperCase();
  if (!symbol || symbol.length > 24) throw new HttpError(400, 'Valid symbol is required');

  const side = payload.side === 'short' ? 'short' : 'long';
  const orderType = ['market', 'limit', 'stop'].includes(payload.orderType) ? payload.orderType : 'market';
  const quantity = Number(payload.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) throw new HttpError(400, 'Quantity must be greater than 0');

  let requestedPrice = payload.requestedPrice != null ? Number(payload.requestedPrice) : null;
  const stopLoss = payload.stopLoss != null && Number.isFinite(Number(payload.stopLoss)) ? Number(payload.stopLoss) : null;
  const takeProfit = payload.takeProfit != null && Number.isFinite(Number(payload.takeProfit)) ? Number(payload.takeProfit) : null;

  let status = 'pending';
  let entryPrice = null;
  let openedAt = null;
  let quoteSource = 'manual_price';

  if (orderType === 'market') {
    const quote = await resolveSafeQuotePrice(symbol);
    const execPrice = quote?.price || requestedPrice;
    if (!Number.isFinite(execPrice) || execPrice <= 0) {
      throw new HttpError(400, `Live quote unavailable for ${symbol}; supply an explicit fill price to simulate offline.`);
    }
    status = 'open';
    entryPrice = execPrice;
    requestedPrice = execPrice;
    openedAt = new Date();
    quoteSource = quote?.provider || 'manual_price';
  } else {
    if (!Number.isFinite(requestedPrice) || requestedPrice <= 0) {
      throw new HttpError(400, 'Pending limit/stop orders require a valid trigger price.');
    }
  }

  const commission = round2(Math.max(0, Number(acc.commissionPerUnit) || 0) * quantity);

  const created = await prisma.paperOrder.create({
    data: {
      paperAccountId: acc.id,
      userId,
      symbol,
      side,
      orderType,
      status,
      quantity,
      requestedPrice,
      entryPrice,
      stopLoss,
      takeProfit,
      commission,
      notes: String(payload.notes || '').slice(0, 500),
      openedAt,
    },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['paper-desk'], ['live-risk']] });
  return { order: created, quoteSource };
}

export async function closePaperOrder(userId, orderId, { closePrice = null, quantity = null, logToJournal = false } = {}) {
  const order = await prisma.paperOrder.findFirst({
    where: { id: orderId, userId },
    include: { paperAccount: true },
  });
  if (!order) throw new HttpError(404, 'Paper order not found');
  if (order.status !== 'open') throw new HttpError(400, 'Only open positions can be closed.');

  let exitPrice = closePrice != null ? Number(closePrice) : null;
  if (!Number.isFinite(exitPrice) || exitPrice <= 0) {
    const quote = await resolveSafeQuotePrice(order.symbol);
    exitPrice = quote?.price || order.entryPrice;
  }

  const closeQty = quantity != null && Number(quantity) > 0 && Number(quantity) < order.quantity
    ? Number(quantity)
    : order.quantity;
  const isPartial = closeQty < order.quantity;

  const gross = computePaperOrderFloatingPnl({ ...order, quantity: closeQty }, exitPrice);
  const feeShare = round2((order.commission || 0) * (closeQty / Math.max(0.0001, order.quantity)));
  const netRealized = round2(gross - feeShare);

  const result = await prisma.$transaction(async (tx) => {
    await tx.paperAccount.update({
      where: { id: order.paperAccountId },
      data: { balance: round2(order.paperAccount.balance + netRealized) },
    });

    if (isPartial) {
      const remainingQty = round2(order.quantity - closeQty);
      const updatedParent = await tx.paperOrder.update({
        where: { id: order.id },
        data: {
          quantity: remainingQty,
          realizedPnl: round2((order.realizedPnl || 0) + netRealized),
        },
      });
      const closedSlice = await tx.paperOrder.create({
        data: {
          paperAccountId: order.paperAccountId,
          userId,
          symbol: order.symbol,
          side: order.side,
          orderType: order.orderType,
          status: 'closed',
          quantity: closeQty,
          requestedPrice: order.requestedPrice,
          entryPrice: order.entryPrice,
          exitPrice,
          stopLoss: order.stopLoss,
          takeProfit: order.takeProfit,
          realizedPnl: netRealized,
          commission: feeShare,
          notes: `${order.notes ? `${order.notes} · ` : ''}Partial close`,
          openedAt: order.openedAt,
          closedAt: new Date(),
        },
      });
      return { order: updatedParent, closedSlice };
    }

    const closed = await tx.paperOrder.update({
      where: { id: order.id },
      data: {
        status: 'closed',
        exitPrice,
        realizedPnl: round2((order.realizedPnl || 0) + netRealized),
        closedAt: new Date(),
      },
    });
    return { order: closed, closedSlice: closed };
  });

  if (logToJournal && order.paperAccount.linkedAccountId) {
    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    const exitTime = now.toISOString().slice(11, 16);
    const entryDate = order.openedAt || now;
    const entryTime = entryDate.toISOString().slice(11, 16);
    const dir = order.side === 'short' ? 'Short' : 'Long';
    const tradeId = generateTradeId({ date, entryTime, exitTime, direction: dir, symbol: order.symbol });
    await prisma.trade
      .create({
        data: {
          accountId: order.paperAccount.linkedAccountId,
          tradeId,
          date,
          entryTime,
          exitTime,
          direction: dir,
          symbol: order.symbol,
          entryPrice: order.entryPrice,
          exitPrice,
          stopLoss: order.stopLoss,
          takeProfit: order.takeProfit,
          quantity: closeQty,
          commission: feeShare,
          pnl: netRealized + feeShare,
          source: 'paper_desk',
          notes: order.notes || 'Synced from Live Paper Desk',
        },
      })
      .catch(() => {});
  }

  broadcastToUser(userId, 'invalidate', { keys: [['paper-desk'], ['live-risk'], ['trades']] });
  return result;
}

export async function cancelPaperOrder(userId, orderId) {
  const order = await prisma.paperOrder.findFirst({ where: { id: orderId, userId } });
  if (!order) throw new HttpError(404, 'Paper order not found');
  if (order.status !== 'pending') throw new HttpError(400, 'Only pending orders can be canceled.');

  const updated = await prisma.paperOrder.update({
    where: { id: orderId },
    data: { status: 'canceled', closedAt: new Date() },
  });
  broadcastToUser(userId, 'invalidate', { keys: [['paper-desk']] });
  return updated;
}

export async function getPaperDeskState(userId, paperAccountId = null) {
  const acc = await getOrCreatePaperAccount(userId, paperAccountId);
  const allOrders = await prisma.paperOrder.findMany({
    where: { paperAccountId: acc.id, userId },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });

  const activeSymbols = [
    ...new Set(
      allOrders
        .filter((o) => o.status === 'open' || o.status === 'pending')
        .map((o) => o.symbol)
    ),
  ];

  const quotesBySymbol = {};
  if (activeSymbols.length > 0) {
    try {
      const qRes = await marketDataSvc.fetchQuotes({ symbols: activeSymbols });
      for (const q of qRes?.quotes || []) {
        if (q?.symbol && Number.isFinite(Number(q.price))) {
          quotesBySymbol[q.symbol.toUpperCase()] = q;
        }
      }
    } catch {
      // Offline / rate-limited fallback: leave empty, mark falls back to entryPrice
    }
  }

  // Trigger pending limit/stop orders & evaluate SL/TP auto-fills safely
  for (const ord of allOrders) {
    const q = quotesBySymbol[ord.symbol];
    const mark = Number(q?.price);
    if (!Number.isFinite(mark) || mark <= 0) continue;

    if (ord.status === 'pending' && ord.requestedPrice != null) {
      const triggerHit =
        (ord.orderType === 'limit' && ord.side === 'long' && mark <= ord.requestedPrice) ||
        (ord.orderType === 'limit' && ord.side === 'short' && mark >= ord.requestedPrice) ||
        (ord.orderType === 'stop' && ord.side === 'long' && mark >= ord.requestedPrice) ||
        (ord.orderType === 'stop' && ord.side === 'short' && mark <= ord.requestedPrice);
      if (triggerHit) {
        ord.status = 'open';
        ord.entryPrice = ord.requestedPrice;
        ord.openedAt = new Date();
        await prisma.paperOrder.update({
          where: { id: ord.id },
          data: { status: 'open', entryPrice: ord.requestedPrice, openedAt: ord.openedAt },
        });
      }
    } else if (ord.status === 'open') {
      const slHit =
        ord.stopLoss != null &&
        ((ord.side === 'long' && mark <= ord.stopLoss) || (ord.side === 'short' && mark >= ord.stopLoss));
      const tpHit =
        ord.takeProfit != null &&
        ((ord.side === 'long' && mark >= ord.takeProfit) || (ord.side === 'short' && mark <= ord.takeProfit));

      if (slHit || tpHit) {
        const fillPrice = slHit ? ord.stopLoss : ord.takeProfit;
        await closePaperOrder(userId, ord.id, { closePrice: fillPrice }).catch(() => {});
      }
    }
  }

  // Re-read fresh orders after auto-fills
  const orders = await prisma.paperOrder.findMany({
    where: { paperAccountId: acc.id, userId },
    orderBy: { createdAt: 'desc' },
    take: 150,
  });
  const freshAccount = await prisma.paperAccount.findUnique({ where: { id: acc.id } });

  let totalFloatingPnl = 0;
  const enrichedOrders = orders.map((o) => {
    const q = quotesBySymbol[o.symbol];
    const markPrice = Number.isFinite(Number(q?.price)) ? Number(q.price) : o.entryPrice ?? o.requestedPrice;
    const floatingPnl = o.status === 'open' ? computePaperOrderFloatingPnl(o, markPrice) : 0;
    if (o.status === 'open') totalFloatingPnl = round2(totalFloatingPnl + floatingPnl);
    return {
      ...o,
      markPrice,
      floatingPnl,
      quoteProvider: q?.provider || null,
    };
  });

  // Linked prop-firm floating drawdown evaluation
  let linkedRisk = null;
  if (freshAccount?.linkedAccountId) {
    const linked = await prisma.account.findFirst({
      where: { id: freshAccount.linkedAccountId, userId },
    });
    if (linked) {
      const trades = await prisma.trade.findMany({
        where: { accountId: linked.id },
        select: { id: true, date: true, entryTime: true, pnl: true, commission: true },
        orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
      });
      linkedRisk = evaluateLiveAccountRisk(linked, trades, {
        todayDate: new Date().toISOString().slice(0, 10),
        extraPnl: totalFloatingPnl,
      });
    }
  }

  const netEquity = round2((freshAccount?.balance || 0) + totalFloatingPnl);

  return {
    account: freshAccount,
    quotes: quotesBySymbol,
    totalFloatingPnl,
    netEquity,
    openOrders: enrichedOrders.filter((o) => o.status === 'open'),
    pendingOrders: enrichedOrders.filter((o) => o.status === 'pending'),
    closedOrders: enrichedOrders.filter((o) => o.status === 'closed' || o.status === 'canceled'),
    linkedRisk,
  };
}

export async function getFloatingPropRiskSummary(userId, accountId = null) {
  const [paperDesk, accounts] = await Promise.all([
    getPaperDeskState(userId),
    prisma.account.findMany({
      where: {
        userId,
        type: { in: ['Live', 'Demo'] },
        ...(accountId ? { id: accountId } : {}),
      },
    }),
  ]);

  const evaluations = [];
  for (const acc of accounts) {
    const trades = await prisma.trade.findMany({
      where: { accountId: acc.id },
      select: { id: true, date: true, entryTime: true, pnl: true, commission: true },
      orderBy: [{ date: 'asc' }, { entryTime: 'asc' }],
    });
    const floatingExtra =
      paperDesk.account?.linkedAccountId === acc.id ? paperDesk.totalFloatingPnl : 0;
    const evaluation = evaluateLiveAccountRisk(acc, trades, {
      todayDate: new Date().toISOString().slice(0, 10),
      extraPnl: floatingExtra,
    });
    if (evaluation) {
      evaluations.push({
        accountId: acc.id,
        accountName: acc.name,
        type: acc.type,
        floatingExtraPnl: floatingExtra,
        ...evaluation,
      });
    }
  }

  return {
    paperNetEquity: paperDesk.netEquity,
    paperFloatingPnl: paperDesk.totalFloatingPnl,
    linkedAccountId: paperDesk.account?.linkedAccountId || null,
    evaluations,
  };
}
