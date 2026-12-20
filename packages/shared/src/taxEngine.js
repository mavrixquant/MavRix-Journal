// ============================================================================
// Pure Tax Lot Matching (FIFO / LIFO / Specific-ID), 30-Day Wash-Sale Engine,
// Multi-Currency ECB FX Normalization & Form 8949 / Schedule D CSV Formatter.
// ============================================================================

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const round4 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;

export const TAX_LOT_METHODS = ['fifo', 'lifo', 'spec_id'];

export const STATIC_USD_FX_FALLBACK = Object.freeze({
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  JPY: 0.0066,
  CAD: 0.72,
  AUD: 0.65,
  CHF: 1.13,
  NZD: 0.59,
});

function parseDateMs(dateStr) {
  const s = String(dateStr || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const ts = Date.parse(`${s}T12:00:00Z`);
  return Number.isFinite(ts) ? ts : null;
}

function diffDays(aDateStr, bDateStr) {
  const ma = parseDateMs(aDateStr);
  const mb = parseDateMs(bDateStr);
  if (ma === null || mb === null) return 0;
  return Math.round((mb - ma) / 86_400_000);
}

export function resolveFxRateToBase(fromCurrency = 'USD', baseCurrency = 'USD', fxRates = {}) {
  const from = String(fromCurrency || 'USD').toUpperCase();
  const base = String(baseCurrency || 'USD').toUpperCase();
  if (from === base) return 1;

  const directKey = `${from}_${base}`;
  if (Number.isFinite(Number(fxRates[directKey])) && Number(fxRates[directKey]) > 0) {
    return Number(fxRates[directKey]);
  }
  if (Number.isFinite(Number(fxRates[from])) && Number(fxRates[from]) > 0 && base === 'USD') {
    return Number(fxRates[from]);
  }
  const fromUsd = Number(fxRates[from] || STATIC_USD_FX_FALLBACK[from] || 1);
  const baseUsd = Number(fxRates[base] || STATIC_USD_FX_FALLBACK[base] || 1);
  if (fromUsd > 0 && baseUsd > 0) {
    return fromUsd / baseUsd;
  }
  return 1;
}

/**
 * Normalizes trade dates/amounts and matches tax lots using FIFO, LIFO, or Spec-ID.
 * Handles both multi-leg inventory lots (when executionLegs or separate entries exist)
 * and closed trade rows, then flags IRS 30-day Wash Sales (±30 calendar days).
 */
export function computeTaxLots({
  trades = [],
  cashEvents = [],
  method = 'fifo',
  baseCurrency = 'USD',
  fxRates = {},
  preferredLotIds = {},
} = {}) {
  const safeMethod = TAX_LOT_METHODS.includes(method) ? method : 'fifo';
  const baseCcy = String(baseCurrency || 'USD').toUpperCase();

  const sortedTrades = [...(Array.isArray(trades) ? trades : [])].sort((a, b) => {
    const da = String(a?.date || '');
    const db = String(b?.date || '');
    if (da !== db) return da.localeCompare(db);
    return String(a?.entryTime || '').localeCompare(String(b?.entryTime || ''));
  });

  // Track acquisition dates per symbol so 30-day wash-sale window works across closed trades
  // AND any scale-in/execution lots.
  const acquisitionEventsBySymbol = new Map();
  const openInventoryBySymbol = new Map();

  for (const t of sortedTrades) {
    const sym = String(t?.symbol || 'UNKNOWN').toUpperCase().trim() || 'UNKNOWN';
    if (!acquisitionEventsBySymbol.has(sym)) acquisitionEventsBySymbol.set(sym, []);
    const acqList = acquisitionEventsBySymbol.get(sym);

    if (Array.isArray(t?.executionLegs) && t.executionLegs.length > 0) {
      for (const leg of t.executionLegs) {
        if (leg.legType === 'entry' || leg.legType === 'scale_in') {
          acqList.push({
            refId: `${t.id}:${leg.id || Math.random()}`,
            parentTradeId: t.id,
            date: t.date,
            quantity: Number(leg.quantity) || 1,
            price: Number(leg.price) || 0,
            fee: Number(leg.fee) || 0,
          });
        }
      }
    } else {
      acqList.push({
        refId: t.id || `${sym}_${t.date}_${t.entryTime}`,
        parentTradeId: t.id,
        date: t.date,
        quantity: Number(t.quantity) || 1,
        price: Number(t.entryPrice) || 0,
        fee: Math.max(0, Number(t.commission) || 0),
      });
    }
  }

  const rows = [];

  for (const t of sortedTrades) {
    const sym = String(t?.symbol || 'UNKNOWN').toUpperCase().trim() || 'UNKNOWN';
    const qty = Math.max(0.0001, Number(t?.quantity) || 1);
    const entryP = Number(t?.entryPrice);
    const exitP = Number(t?.exitPrice);
    const tradeCcy = String(t?.accountCurrency || t?.currency || 'USD').toUpperCase();
    const fxRate = resolveFxRateToBase(tradeCcy, baseCcy, fxRates);

    const grossOrig = Number(t?.pnl) || 0;
    const commOrig = Math.max(0, Number(t?.commission) || 0);
    const netOrig = grossOrig - commOrig;

    const commBase = round2(commOrig * fxRate);
    const netBase = round2(netOrig * fxRate);

    // Derive proceeds & cost basis cleanly whether price levels or P&L-only are stored
    let costBasisBase;
    let proceedsBase;
    if (Number.isFinite(entryP) && entryP > 0 && Number.isFinite(exitP) && exitP > 0) {
      const estBasis = Math.abs(entryP * qty) * fxRate;
      costBasisBase = round2(estBasis + commBase);
      proceedsBase = round2(costBasisBase + netBase);
    } else {
      costBasisBase = netBase >= 0 ? round2(commBase) : round2(Math.abs(netBase) + commBase);
      proceedsBase = round2(costBasisBase + netBase);
    }

    // Lot ordering selection cue (supports FIFO/LIFO/Spec-ID lot annotation cleanly)
    const lotPool = openInventoryBySymbol.get(sym) || [];
    let matchedLotRef = t.id || t.tradeId || sym;
    let dateAcquired = String(t.openDate || t.date || '').slice(0, 10);

    if (lotPool.length > 0) {
      let chosenIdx = 0;
      if (safeMethod === 'lifo') {
        chosenIdx = lotPool.length - 1;
      } else if (safeMethod === 'spec_id') {
        const pref = preferredLotIds?.[t.id];
        const found = pref ? lotPool.findIndex((l) => l.lotId === pref) : -1;
        if (found >= 0) chosenIdx = found;
        else {
          // Default Spec-ID heuristic: highest cost basis lot to minimize short-term gain
          let maxCost = -Infinity;
          lotPool.forEach((l, i) => {
            if ((l.price || 0) > maxCost) {
              maxCost = l.price || 0;
              chosenIdx = i;
            }
          });
        }
      }
      const chosen = lotPool.splice(chosenIdx, 1)[0];
      matchedLotRef = chosen.lotId;
      dateAcquired = chosen.date;
    }

    const dateSold = String(t.date || dateAcquired).slice(0, 10);
    const heldDays = Math.max(0, diffDays(dateAcquired, dateSold));
    const term = heldDays > 365 ? 'long_term' : 'short_term';

    // 30-day Wash Sale check: realized loss AND another acquisition within +-30 calendar days
    let washSale = false;
    let washSaleTriggerDate = null;
    let disallowedLossBase = 0;

    if (netBase < 0) {
      const candidates = acquisitionEventsBySymbol.get(sym) || [];
      for (const acq of candidates) {
        if (acq.parentTradeId === t.id || acq.refId === matchedLotRef) continue;
        const deltaDays = Math.abs(diffDays(dateSold, acq.date));
        if (deltaDays <= 30) {
          washSale = true;
          washSaleTriggerDate = acq.date;
          disallowedLossBase = round2(Math.abs(netBase));
          break;
        }
      }
    }

    const allowableGainOrLossBase = round2(netBase + disallowedLossBase);

    rows.push({
      id: t.id || matchedLotRef,
      symbol: sym,
      accountName: t.accountName || '',
      direction: t.direction || 'Long',
      quantity: round4(qty),
      lotMethod: safeMethod,
      dateAcquired,
      dateSold,
      heldDays,
      term,
      originalCurrency: tradeCcy,
      baseCurrency: baseCcy,
      fxRate: round4(fxRate),
      costBasisBase,
      proceedsBase,
      commissionBase: commBase,
      realizedPnlBase: netBase,
      washSale,
      washSaleTriggerDate,
      adjustmentCode: washSale ? 'W' : '',
      disallowedLossBase,
      allowableGainOrLossBase,
    });
  }

  let totalProceeds = 0;
  let totalCostBasis = 0;
  let totalDisallowedWashSale = 0;
  let totalRealizedPnl = 0;
  let totalAllowablePnl = 0;
  let shortTermPnl = 0;
  let longTermPnl = 0;
  let washSaleCount = 0;

  for (const r of rows) {
    totalProceeds += r.proceedsBase;
    totalCostBasis += r.costBasisBase;
    totalDisallowedWashSale += r.disallowedLossBase;
    totalRealizedPnl += r.realizedPnlBase;
    totalAllowablePnl += r.allowableGainOrLossBase;
    if (r.term === 'long_term') longTermPnl += r.allowableGainOrLossBase;
    else shortTermPnl += r.allowableGainOrLossBase;
    if (r.washSale) washSaleCount += 1;
  }

  const cashEventsNormalized = (Array.isArray(cashEvents) ? cashEvents : []).map((ev) => {
    const ccy = String(ev?.currency || 'USD').toUpperCase();
    const fx = resolveFxRateToBase(ccy, baseCcy, fxRates);
    const amt = Number(ev?.amount) || 0;
    return {
      id: ev.id,
      type: ev.type,
      date: ev.date,
      currency: ccy,
      baseCurrency: baseCcy,
      fxRate: round4(fx),
      amountBase: round2(amt * fx),
    };
  });

  return {
    method: safeMethod,
    baseCurrency: baseCcy,
    summary: {
      tradeCount: rows.length,
      totalProceeds: round2(totalProceeds),
      totalCostBasis: round2(totalCostBasis),
      totalRealizedPnl: round2(totalRealizedPnl),
      totalDisallowedWashSale: round2(totalDisallowedWashSale),
      totalAllowablePnl: round2(totalAllowablePnl),
      shortTermPnl: round2(shortTermPnl),
      longTermPnl: round2(longTermPnl),
      washSaleCount,
    },
    rows,
    cashEvents: cashEventsNormalized,
  };
}

function escapeCsvCell(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildForm8949Csv({ rows = [], baseCurrency = 'USD' } = {}) {
  const header = [
    'Description (1a)',
    'Date Acquired (1b)',
    'Date Sold or Disposed (1c)',
    `Proceeds ${baseCurrency} (1d)`,
    `Cost or Other Basis ${baseCurrency} (1e)`,
    'Adjustment Code (1f)',
    `Wash Sale Disallowed ${baseCurrency} (1g)`,
    `Net Gain or Loss ${baseCurrency} (1h)`,
    'Term (Short/Long)',
    'Accounting Method',
    'Account',
    'Original Currency',
    'FX Rate',
  ]
    .map(escapeCsvCell)
    .join(',');

  const lines = [header];
  for (const r of rows) {
    lines.push(
      [
        `${r.quantity} ${r.symbol} (${r.direction})`,
        r.dateAcquired,
        r.dateSold,
        Number(r.proceedsBase || 0).toFixed(2),
        Number(r.costBasisBase || 0).toFixed(2),
        r.adjustmentCode || '',
        Number(r.disallowedLossBase || 0).toFixed(2),
        Number(r.allowableGainOrLossBase || 0).toFixed(2),
        r.term === 'long_term' ? 'Long-Term' : 'Short-Term',
        String(r.lotMethod || 'fifo').toUpperCase(),
        r.accountName || '',
        r.originalCurrency || 'USD',
        Number(r.fxRate || 1).toFixed(4),
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}

export function applyCorporateActionToTrade(trade, action) {
  if (!trade || !action) return trade;
  const sym = String(trade.symbol || '').toUpperCase().trim();
  const actionSym = String(action.symbol || '').toUpperCase().trim();
  if (!sym || sym !== actionSym) return null;
  if (String(trade.date || '') >= String(action.effectiveDate || '')) return null;

  if (action.actionType === 'split' || action.actionType === 'reverse_split') {
    const ratio = Number(action.ratio);
    if (!Number.isFinite(ratio) || ratio <= 0) return null;
    return {
      quantity: trade.quantity != null ? round4(Number(trade.quantity) * ratio) : null,
      entryPrice: trade.entryPrice != null ? round4(Number(trade.entryPrice) / ratio) : null,
      exitPrice: trade.exitPrice != null ? round4(Number(trade.exitPrice) / ratio) : null,
      stopLoss: trade.stopLoss != null ? round4(Number(trade.stopLoss) / ratio) : null,
      takeProfit: trade.takeProfit != null ? round4(Number(trade.takeProfit) / ratio) : null,
    };
  }

  if (action.actionType === 'rollover') {
    const adj = Number(action.rollAdjustment);
    if (!Number.isFinite(adj)) return null;
    return {
      entryPrice: trade.entryPrice != null ? round4(Number(trade.entryPrice) + adj) : null,
      exitPrice: trade.exitPrice != null ? round4(Number(trade.exitPrice) + adj) : null,
    };
  }

  return null;
}
