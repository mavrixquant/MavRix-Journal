// ============================================================================
// Execution Pairing (FIFO), Timezone Normalization & Deduplication Signatures
// ============================================================================

export function formatIsoToAccountDateTime(isoString, timeZone = 'UTC') {
  const dateObj = new Date(isoString);
  if (Number.isNaN(dateObj.getTime())) {
    return { date: '1970-01-01', time: '00:00:00' };
  }

  let tz = String(timeZone || 'UTC').trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(dateObj);
  } catch {
    tz = 'UTC';
  }

  const dateFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const dateParts = dateFmt.formatToParts(dateObj);
  const y = dateParts.find((p) => p.type === 'year')?.value || '1970';
  const m = dateParts.find((p) => p.type === 'month')?.value || '01';
  const d = dateParts.find((p) => p.type === 'day')?.value || '01';

  const timeParts = timeFmt.formatToParts(dateObj);
  const hh = timeParts.find((p) => p.type === 'hour')?.value || '00';
  const mm = timeParts.find((p) => p.type === 'minute')?.value || '00';
  const ss = timeParts.find((p) => p.type === 'second')?.value || '00';

  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}:${ss}`,
  };
}

function normalizeDirection(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'short' || s === 'sell' || s === 's') return 'Short';
  return 'Long';
}

function cleanSymbol(raw) {
  return String(raw || '').trim().toUpperCase().slice(0, 32) || 'UNKNOWN';
}

function roundMoney(n) {
  return Number.isFinite(Number(n)) ? Number(Number(n).toFixed(2)) : 0;
}

function roundPrice(n) {
  if (n === null || n === undefined || n === '') return null;
  const num = Number(n);
  return Number.isFinite(num) ? Number(num.toFixed(6)) : null;
}

/**
 * Normalizes a closed trade payload provided directly by an adapter or webhook.
 */
export function normalizeClosedTrade(raw, timeZone = 'UTC') {
  if (!raw || typeof raw !== 'object') return null;

  const symbol = cleanSymbol(raw.symbol);
  const direction = normalizeDirection(raw.direction);
  const externalBrokerId = String(raw.externalTradeId || raw.externalBrokerId || '').trim().slice(0, 128);
  if (!externalBrokerId) return null;

  let date = raw.date;
  let entryTime = raw.entryTime;
  let exitTime = raw.exitTime;

  if (raw.openedAt) {
    const start = formatIsoToAccountDateTime(raw.openedAt, timeZone);
    if (!date) date = start.date;
    if (!entryTime) entryTime = start.time;
  }
  if (raw.closedAt) {
    const end = formatIsoToAccountDateTime(raw.closedAt, timeZone);
    if (!date) date = end.date;
    if (!exitTime) exitTime = end.time;
  }

  date = date || formatIsoToAccountDateTime(new Date().toISOString(), timeZone).date;
  entryTime = entryTime || '00:00:00';
  exitTime = exitTime || entryTime;

  const entryPrice = roundPrice(raw.entryPrice);
  const exitPrice = roundPrice(raw.exitPrice);
  const stopLoss = roundPrice(raw.stopLoss);
  const takeProfit = roundPrice(raw.takeProfit);
  const quantity = raw.quantity != null && Number(raw.quantity) > 0 ? Number(raw.quantity) : null;
  const commission = raw.commission != null && Number.isFinite(Number(raw.commission))
    ? Math.abs(roundMoney(raw.commission))
    : null;
  const pnl = roundMoney(raw.pnl);

  return {
    externalBrokerId,
    date,
    entryTime,
    exitTime,
    direction,
    symbol,
    entryPrice,
    exitPrice,
    stopLoss,
    takeProfit,
    quantity,
    pnl,
    commission,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 4000) : '',
  };
}

/**
 * Pairs chronological raw fills into completed round-trip trades using FIFO
 * queues per symbol, carrying unpaired opening lots safely into remainingOpenLots.
 */
export function pairExecutionsFifo(executions = [], existingOpenLots = [], { timeZone = 'UTC' } = {}) {
  const queues = new Map();

  for (const lot of Array.isArray(existingOpenLots) ? existingOpenLots : []) {
    if (!lot || !lot.symbol || !(Number(lot.remainingQty) > 0)) continue;
    const sym = cleanSymbol(lot.symbol);
    if (!queues.has(sym)) queues.set(sym, []);
    queues.get(sym).push({ ...lot, symbol: sym });
  }

  const seenFillIds = new Set(
    (Array.isArray(existingOpenLots) ? existingOpenLots : [])
      .map((l) => l?.externalFillId)
      .filter(Boolean)
  );

  const sorted = [...executions]
    .filter((e) => e && e.externalFillId && !seenFillIds.has(e.externalFillId))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  const closedTrades = [];
  let legCounter = 0;

  for (const exec of sorted) {
    const sym = cleanSymbol(exec.symbol);
    const side = String(exec.side || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY';
    let remainingQty = Number(exec.quantity) || 0;
    const price = Number(exec.price);
    const execComm = Math.abs(Number(exec.commission) || 0);
    const multiplier = Number(exec.multiplier || 1) || 1;
    const execPnl = exec.realizedPnl !== null && exec.realizedPnl !== undefined && Number.isFinite(Number(exec.realizedPnl))
      ? Number(exec.realizedPnl)
      : null;

    if (remainingQty <= 0 || !Number.isFinite(price)) continue;

    if (!queues.has(sym)) queues.set(sym, []);
    const q = queues.get(sym);

    const isOpposite = (lot) => lot.side !== side;

    while (remainingQty > 1e-9 && q.length > 0 && isOpposite(q[0])) {
      const openLot = q[0];
      const matchedQty = Math.min(remainingQty, openLot.remainingQty);
      const openShareRatio = matchedQty / openLot.initialQty;
      const closeShareRatio = matchedQty / (Number(exec.quantity) || matchedQty);

      const entryComm = (openLot.initialCommission || 0) * openShareRatio;
      const exitComm = execComm * closeShareRatio;
      const totalComm = roundMoney(entryComm + exitComm);

      let pnl;
      if (execPnl !== null) {
        pnl = roundMoney(execPnl * closeShareRatio);
      } else {
        const diff = openLot.side === 'BUY' ? (price - openLot.price) : (openLot.price - price);
        pnl = roundMoney(diff * matchedQty * multiplier);
      }

      const start = formatIsoToAccountDateTime(openLot.timestamp, timeZone);
      const end = formatIsoToAccountDateTime(exec.timestamp, timeZone);

      legCounter += 1;
      const extId = `${openLot.externalFillId}__${exec.externalFillId}_${legCounter}`.slice(0, 128);

      closedTrades.push({
        externalBrokerId: extId,
        date: end.date,
        entryTime: start.time,
        exitTime: end.time,
        direction: openLot.side === 'BUY' ? 'Long' : 'Short',
        symbol: sym,
        entryPrice: roundPrice(openLot.price),
        exitPrice: roundPrice(price),
        stopLoss: null,
        takeProfit: null,
        quantity: Number(matchedQty.toFixed(6)),
        pnl,
        commission: totalComm > 0 ? totalComm : null,
        notes: '',
      });

      openLot.remainingQty = Number((openLot.remainingQty - matchedQty).toFixed(8));
      remainingQty = Number((remainingQty - matchedQty).toFixed(8));
      if (openLot.remainingQty <= 1e-9) {
        q.shift();
      }
    }

    if (remainingQty > 1e-9) {
      q.push({
        externalFillId: exec.externalFillId,
        symbol: sym,
        side,
        initialQty: Number(exec.quantity) || remainingQty,
        remainingQty,
        price,
        initialCommission: execComm * (remainingQty / (Number(exec.quantity) || remainingQty)),
        multiplier,
        timestamp: exec.timestamp,
      });
    }
  }

  const remainingOpenLots = [];
  for (const list of queues.values()) {
    for (const lot of list) {
      if (lot.remainingQty > 1e-9) remainingOpenLots.push(lot);
    }
  }

  return {
    closedTrades,
    remainingOpenLots,
  };
}

/**
 * Builds a normalized fuzzy signature used to reconcile pre-existing CSV/manual
 * trades when upgrading an existing MavRix account to live broker sync.
 */
export function buildFuzzyReconcileSignature(trade) {
  const date = String(trade?.date || '').trim();
  const symbol = cleanSymbol(trade?.symbol);
  const direction = normalizeDirection(trade?.direction);
  const pnl = roundMoney(trade?.pnl).toFixed(2);
  const qty = trade?.quantity != null ? Number(trade.quantity).toFixed(4) : '';
  return `${date}|${symbol}|${direction}|${pnl}|${qty}`;
}
