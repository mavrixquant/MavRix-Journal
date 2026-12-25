// ============================================================================
// CBOE / Yahoo Delayed Options Chain -> Enriched GEX, DEX & Flow Calculator
//
// Primary source: CBOE delayed JSON feeds (~15m delayed, keyless):
//   https://cdn.cboe.com/api/global/delayed_quotes/options/{TICKER}.json
//
// Methodology & Accuracy Guarantees:
//   - Standard dealer positioning convention:
//       Calls = +GEX (dealers long gamma), Puts = -GEX (dealers short gamma)
//       Dollar GEX per 1% spot move = OI * Gamma * 100 * S^2 * 0.01
//       Dollar DEX notional          = OI * Delta * 100 * S
//   - Full-precision Black-Scholes Gamma (avoids CBOE's 4-decimal rounding
//     that truncates deep SPX/NDX strikes to 0.0000), symbol-aware dividend
//     yield q, and Black-76 convention (q = r) for VIX options.
//   - True DST-aware America/New_York 16:00 ET expiry & calendar-day 0DTE.
//   - Top-level UTC CBOE `timestamp` parsing + `last_trade_time` (ET).
//   - Standard OCC root filtering (excludes non-standard B1SPY/B1QQQ/SPXO).
//   - Excludes expired contracts & corrupt quotes (iv > 300%, dead bid/ask).
//   - Aggregate Spot-Shock Zero-Gamma Flip curve (SpotGamma / SqueezeMetrics
//     method): recalculates total Net GEX across hypothetical spot prices to
//     eliminate noisy single-strike zero crossings.
//   - Front-expiry Max Pain, trading-day-scaled 1D Expected Move, clean 25d
//     IV skew, and explicit `dataQuality` flags.
// ============================================================================

import { cleanGexLabel, serializeGexLevels } from '@mavrix/shared';

const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);
const DEFAULT_RISK_FREE_RATE = 0.045;

// Symbol-aware continuous dividend yields (approximate annual yields)
const SYMBOL_DIV_YIELD = {
  SPX: 0.013,
  _SPX: 0.013,
  SPY: 0.013,
  ES: 0.013,
  NDX: 0.006,
  _NDX: 0.006,
  QQQ: 0.006,
  NQ: 0.006,
  IWM: 0.013,
  DIA: 0.016,
  AAPL: 0.0045,
  MSFT: 0.007,
  NVDA: 0.0003,
  TSLA: 0.0,
  META: 0.0035,
  AMZN: 0.0,
  GOOGL: 0.0045,
  VIX: DEFAULT_RISK_FREE_RATE, // Black-76 style (futures-settled index options)
  _VIX: DEFAULT_RISK_FREE_RATE,
};

// Allowed standard OCC roots per underlying ticker (excludes binary/mini/flex like B1SPY, SPXO)
const ALLOWED_ROOTS = {
  _SPX: new Set(['SPX', 'SPXW']),
  SPX: new Set(['SPX', 'SPXW']),
  _NDX: new Set(['NDX', 'NDXP']),
  NDX: new Set(['NDX', 'NDXP']),
  _VIX: new Set(['VIX', 'VIXW']),
  VIX: new Set(['VIX', 'VIXW']),
  _RUT: new Set(['RUT', 'RUTW']),
  RUT: new Set(['RUT', 'RUTW']),
};

export function normalPdf(x) {
  return INV_SQRT_2PI * Math.exp(-0.5 * x * x);
}

/**
 * Standard normal cumulative distribution function N(x)
 * using Abramowitz & Stegun approximation (accuracy ~7.5e-8).
 */
export function normalCdf(x) {
  if (!Number.isFinite(x)) return 0.5;
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * absX);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-absX * absX);
  return 0.5 * (1 + sign * y);
}

/**
 * Parse OCC option ticker like:
 *   SPXW261218C06000000
 *   NDX261218P21500000
 *   SPY261218C00595000
 *   B1SPY261224C00750000  (root = "B1SPY", filtered out by isStandardOptionRoot)
 */
export function parseCboeOptionSymbol(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  const match = code.match(/^([A-Z0-9^_]+?)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
  if (!match) return null;

  const [, root, yy, mm, dd, cp, strikeInt] = match;
  const monthNum = Number(mm);
  const dayNum = Number(dd);
  if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return null;

  const strike = Number(strikeInt) / 1000;
  if (!Number.isFinite(strike) || strike <= 0) return null;

  return {
    root,
    expiry: `20${yy}-${mm}-${dd}`,
    cp,
    strike,
  };
}

/**
 * Check whether an OCC option root belongs to the standard contract family
 * for the requested underlying (rejecting binary/adjusted roots like B1SPY, SPXO).
 */
export function isStandardOptionRoot(root, underlyingSymbol) {
  const cleanRoot = String(root || '').toUpperCase();
  const cleanSym = String(underlyingSymbol || '').toUpperCase().replace(/^_/, '');
  const allowed = ALLOWED_ROOTS[cleanSym] || ALLOWED_ROOTS[`_${cleanSym}`];
  if (allowed) return allowed.has(cleanRoot);
  return cleanRoot === cleanSym;
}

/**
 * Resolve dividend yield for Black-Scholes pricing.
 */
export function getDividendYieldForSymbol(symbol) {
  const key = String(symbol || '').toUpperCase();
  if (Object.prototype.hasOwnProperty.call(SYMBOL_DIV_YIELD, key)) {
    return SYMBOL_DIV_YIELD[key];
  }
  const stripped = key.replace(/^_/, '');
  if (Object.prototype.hasOwnProperty.call(SYMBOL_DIV_YIELD, stripped)) {
    return SYMBOL_DIV_YIELD[stripped];
  }
  return 0.005;
}

/**
 * Convert an America/New_York wall-clock date + time (YYYY-MM-DD, hour, minute)
 * into an exact UTC epoch timestamp in ms, accurately handling EST (-05:00) vs EDT (-04:00).
 */
export function nyWallClockToUtcMs(dateIso, hour = 16, minute = 0, second = 0) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateIso || ''));
  if (!m) return NaN;
  const [, y, mo, d] = m;
  const hh = String(hour).padStart(2, '0');
  const mi = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');

  // Guess EST (-05:00) first, verify actual NY offset via Intl.DateTimeFormat
  const guessUtc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hour) + 5, Number(minute), Number(second));
  const tzParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(guessUtc));

  const getPart = (type) => Number(tzParts.find((p) => p.type === type)?.value ?? 0);
  const nyH = getPart('hour') === 24 ? 0 : getPart('hour');
  const renderedAsUtc = Date.UTC(
    getPart('year'),
    getPart('month') - 1,
    getPart('day'),
    nyH,
    getPart('minute'),
    getPart('second')
  );
  const targetAsUtc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hour), Number(minute), Number(second));
  const diffMs = targetAsUtc - renderedAsUtc;

  const exact = guessUtc + diffMs;
  // Sanity fallback if Intl ever behaved strangely
  if (!Number.isFinite(exact)) {
    return Date.parse(`${dateIso}T${hh}:${mi}:${ss}-05:00`);
  }
  return exact;
}

/**
 * Format a UTC epoch timestamp (ms) into America/New_York calendar date YYYY-MM-DD.
 */
export function utcMsToNyDateIso(utcMs) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(utcMs));
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

/**
 * Count approximate trading days (Mon-Fri) between two UTC timestamps.
 */
function countTradingDaysBetween(startMs, endMs) {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0;
  const totalDays = (endMs - startMs) / 86_400_000;
  if (totalDays <= 1.05) return Math.max(0.15, totalDays);
  let weekdays = 0;
  const startDay = new Date(startMs);
  startDay.setUTCHours(12, 0, 0, 0);
  const steps = Math.min(120, Math.ceil(totalDays));
  for (let i = 1; i <= steps; i++) {
    const t = new Date(startDay.getTime() + i * 86_400_000);
    const dow = t.getUTCDay();
    if (dow !== 0 && dow !== 6) weekdays += 1;
  }
  return Math.max(0.5, weekdays);
}

/**
 * Black-Scholes option gamma with continuous dividend yield q.
 */
export function computeOptionGamma({
  spot,
  strike,
  timeYears,
  iv,
  rate = DEFAULT_RISK_FREE_RATE,
  divYield = 0.013,
}) {
  if (
    !Number.isFinite(spot) ||
    !Number.isFinite(strike) ||
    !Number.isFinite(timeYears) ||
    !Number.isFinite(iv) ||
    spot <= 0 ||
    strike <= 0 ||
    iv <= 0
  ) {
    return 0;
  }

  // Clamp minimum T (~1 trading hour) so ultra-short 0DTE contracts don't explode numerically
  const T = Math.max(timeYears, 1 / (252 * 6.5));
  const sqrtT = Math.sqrt(T);
  const volSqrtT = iv * sqrtT;
  if (!Number.isFinite(volSqrtT) || volSqrtT <= 0) return 0;

  const d1 =
    (Math.log(spot / strike) + (rate - divYield + 0.5 * iv * iv) * T) /
    volSqrtT;
  const gamma =
    (Math.exp(-divYield * T) * normalPdf(d1)) / (spot * volSqrtT);

  return Number.isFinite(gamma) && gamma > 0 ? gamma : 0;
}

/**
 * Black-Scholes option delta with continuous dividend yield q.
 */
export function computeOptionDelta({
  spot,
  strike,
  timeYears,
  iv,
  cp = 'C',
  rate = DEFAULT_RISK_FREE_RATE,
  divYield = 0.013,
}) {
  if (
    !Number.isFinite(spot) ||
    !Number.isFinite(strike) ||
    !Number.isFinite(timeYears) ||
    !Number.isFinite(iv) ||
    spot <= 0 ||
    strike <= 0 ||
    iv <= 0
  ) {
    return cp === 'C' ? 0.5 : -0.5;
  }

  const T = Math.max(timeYears, 1 / (252 * 6.5));
  const volSqrtT = iv * Math.sqrt(T);
  if (!Number.isFinite(volSqrtT) || volSqrtT <= 0) {
    return cp === 'C' ? 0.5 : -0.5;
  }

  const d1 =
    (Math.log(spot / strike) + (rate - divYield + 0.5 * iv * iv) * T) /
    volSqrtT;
  const disc = Math.exp(-divYield * T);
  const delta = cp === 'C' ? disc * normalCdf(d1) : disc * (normalCdf(d1) - 1);
  return Number.isFinite(delta) ? delta : cp === 'C' ? 0.5 : -0.5;
}

function roundForSymbol(price, targetSymbol) {
  if (!Number.isFinite(price)) return price;
  const sym = String(targetSymbol || '').toUpperCase();
  if (sym === 'NQ' || sym === 'ES') {
    return +(Math.round(price * 4) / 4).toFixed(2);
  }
  return +price.toFixed(2);
}

/**
 * Parse CBOE top-level `timestamp` (UTC: "YYYY-MM-DD HH:MM:SS") or ISO/epoch.
 */
export function parseChainTimestamp(rawTs, fallbackMs = Date.now()) {
  if (typeof rawTs === 'string' && rawTs.trim()) {
    const trimmed = rawTs.trim();
    const hasTz = trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed);
    const normalized = hasTz
      ? trimmed
      : `${trimmed.replace(' ', 'T')}Z`; // CBOE CDN top-level timestamp is UTC
    const ms = Date.parse(normalized);
    if (Number.isFinite(ms) && ms > 946_684_800_000 && ms < fallbackMs + 12 * 3_600_000) {
      return new Date(ms).toISOString();
    }
  } else if (typeof rawTs === 'number' && Number.isFinite(rawTs)) {
    const ms = rawTs > 1e12 ? rawTs : rawTs * 1000;
    if (ms > 946_684_800_000 && ms < fallbackMs + 12 * 3_600_000) {
      return new Date(ms).toISOString();
    }
  }
  return new Date(fallbackMs).toISOString();
}

/**
 * Parse CBOE `data.last_trade_time` (US Eastern wall-clock "YYYY-MM-DDTHH:MM:SS").
 */
export function parseLastTradeTimeEt(rawTs) {
  if (typeof rawTs !== 'string' || !rawTs.trim()) return null;
  const trimmed = rawTs.trim();
  if (trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed)) {
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(trimmed);
  if (!m) return null;
  const ms = nyWallClockToUtcMs(m[1], Number(m[2]), Number(m[3]), Number(m[4] || 0));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function createEmptyBucketRow(strike) {
  return {
    strike,
    callGex: 0,
    putGex: 0,
    netGex: 0,
    netDex: 0,
    callOi: 0,
    putOi: 0,
    callVol: 0,
    putVol: 0,
    callIvWeighted: 0,
    callIvWeight: 0,
    putIvWeighted: 0,
    putIvWeight: 0,
  };
}

function addToBucketMap(map, strike, payload) {
  const row = map.get(strike) || createEmptyBucketRow(strike);
  row.callGex += payload.callGex || 0;
  row.putGex += payload.putGex || 0;
  row.netGex += payload.netGex || 0;
  row.netDex += payload.netDex || 0;
  row.callOi += payload.callOi || 0;
  row.putOi += payload.putOi || 0;
  row.callVol += payload.callVol || 0;
  row.putVol += payload.putVol || 0;
  if (payload.callIv > 0 && payload.ivWeight > 0) {
    row.callIvWeighted += payload.callIv * payload.ivWeight;
    row.callIvWeight += payload.ivWeight;
  }
  if (payload.putIv > 0 && payload.ivWeight > 0) {
    row.putIvWeighted += payload.putIv * payload.ivWeight;
    row.putIvWeight += payload.ivWeight;
  }
  map.set(strike, row);
}

function serializeStrikeRows(map, spot, scaleRatio, targetSymbol, rawSymbol, maxRows = 88) {
  const all = [...map.values()];
  if (all.length === 0) return [];

  let chosen = all;
  if (all.length > maxRows) {
    const byDistance = [...all].sort(
      (a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot)
    );
    const byMagnitude = [...all].sort(
      (a, b) => Math.abs(b.netGex) - Math.abs(a.netGex)
    );
    const keep = new Map();
    for (const r of byMagnitude.slice(0, 14)) keep.set(r.strike, r);
    for (const r of byDistance) {
      if (keep.size >= maxRows) break;
      keep.set(r.strike, r);
    }
    chosen = [...keep.values()];
  }

  chosen.sort((a, b) => a.strike - b.strike);

  return chosen.map((r) => ({
    strike: roundForSymbol(r.strike * scaleRatio, targetSymbol),
    rawStrike: roundForSymbol(r.strike, rawSymbol),
    callGex: Math.round(r.callGex),
    putGex: Math.round(r.putGex),
    netGex: Math.round(r.netGex),
    netDex: Math.round(r.netDex),
    callOi: Math.round(r.callOi),
    putOi: Math.round(r.putOi),
    callVol: Math.round(r.callVol),
    putVol: Math.round(r.putVol),
  }));
}

/**
 * Compute Total Dealer Net GEX across a grid of hypothetical spot prices
 * (SpotGamma / SqueezeMetrics methodology) and extract the true Zero-Gamma Flip.
 */
export function computeZeroGammaCurve(
  contracts,
  {
    spot,
    scaleRatio = 1,
    targetSymbol = '',
    rate = DEFAULT_RISK_FREE_RATE,
    divYield = 0.013,
    spanPct = 0.12,
    steps = 40,
  } = {}
) {
  if (!Array.isArray(contracts) || contracts.length === 0 || !Number.isFinite(spot) || spot <= 0) {
    return { curve: [], zeroGammaRaw: null, hasFlip: false };
  }

  const evalNetGexAt = (testSpot) => {
    const sSqScale = 100 * testSpot * testSpot * 0.01;
    let total = 0;
    for (let i = 0; i < contracts.length; i++) {
      const c = contracts[i];
      let g = 0;
      if (c.iv > 0) {
        g = computeOptionGamma({
          spot: testSpot,
          strike: c.strike,
          timeYears: c.timeYears,
          iv: c.iv,
          rate,
          divYield,
        });
      } else if (c.fallbackGamma > 0 && Math.abs(testSpot - spot) / spot < 0.002) {
        g = c.fallbackGamma;
      }
      if (g > 0) {
        total += c.sign * c.oi * g * sSqScale;
      }
    }
    return total;
  };

  const minS = spot * (1 - spanPct);
  const maxS = spot * (1 + spanPct);
  const stepSize = (maxS - minS) / steps;
  const rawPoints = [];

  for (let i = 0; i <= steps; i++) {
    const s = minS + i * stepSize;
    rawPoints.push({ rawSpot: s, netGex: evalNetGexAt(s) });
  }

  // Find zero crossing closest to current spot, then bisect finely for precision
  let bestCross = null;
  let bestDist = Infinity;

  for (let i = 0; i < rawPoints.length - 1; i++) {
    const a = rawPoints[i];
    const b = rawPoints[i + 1];
    if (a.netGex === 0) {
      const d = Math.abs(a.rawSpot - spot);
      if (d < bestDist) {
        bestDist = d;
        bestCross = a.rawSpot;
      }
      continue;
    }
    if ((a.netGex < 0 && b.netGex > 0) || (a.netGex > 0 && b.netGex < 0)) {
      let lo = a.rawSpot;
      let hi = b.rawSpot;
      let fLo = a.netGex;
      for (let iter = 0; iter < 12; iter++) {
        const mid = (lo + hi) / 2;
        const fMid = evalNetGexAt(mid);
        if ((fLo < 0 && fMid > 0) || (fLo > 0 && fMid < 0)) {
          hi = mid;
        } else {
          lo = mid;
          fLo = fMid;
        }
      }
      const cross = (lo + hi) / 2;
      const d = Math.abs(cross - spot);
      if (d < bestDist) {
        bestDist = d;
        bestCross = cross;
      }
    }
  }

  const curve = rawPoints.map((pt) => ({
    spot: roundForSymbol(pt.rawSpot * scaleRatio, targetSymbol),
    netGex: Math.round(pt.netGex),
  }));

  return {
    curve,
    zeroGammaRaw: bestCross,
    hasFlip: bestCross != null,
  };
}

function computeBucketStats(strikes, contracts, spot, scaleRatio, targetSymbol, rate, divYield) {
  if (!strikes || strikes.length === 0) {
    return {
      callWall: null,
      putWall: null,
      majorPosGex: null,
      majorNegGex: null,
      zeroGamma: null,
      hasFlip: false,
      netGexTotal: 0,
      netDexTotal: 0,
      totalCallOi: 0,
      totalPutOi: 0,
      totalCallVol: 0,
      totalPutVol: 0,
      strikeCount: 0,
    };
  }

  let callWall = strikes[0];
  let putWall = strikes[0];
  let majorPosGex = null;
  let majorNegGex = null;
  let netGexTotal = 0;
  let netDexTotal = 0;
  let totalCallOi = 0;
  let totalPutOi = 0;
  let totalCallVol = 0;
  let totalPutVol = 0;

  for (const row of strikes) {
    if (row.callGex > callWall.callGex) callWall = row;
    if (row.putGex > putWall.putGex) putWall = row;
    if (row.netGex > 0 && (!majorPosGex || row.netGex > majorPosGex.netGex)) {
      majorPosGex = row;
    }
    if (row.netGex < 0 && (!majorNegGex || row.netGex < majorNegGex.netGex)) {
      majorNegGex = row;
    }
    netGexTotal += row.netGex;
    netDexTotal += row.netDex;
    totalCallOi += row.callOi;
    totalPutOi += row.putOi;
    totalCallVol += row.callVol;
    totalPutVol += row.putVol;
  }

  const { zeroGammaRaw, hasFlip } = computeZeroGammaCurve(contracts, {
    spot,
    scaleRatio,
    targetSymbol,
    rate,
    divYield,
    spanPct: 0.12,
    steps: 24,
  });

  return {
    callWall: callWall.callGex > 0 ? roundForSymbol(callWall.strike * scaleRatio, targetSymbol) : null,
    putWall: putWall.putGex > 0 ? roundForSymbol(putWall.strike * scaleRatio, targetSymbol) : null,
    majorPosGex: majorPosGex ? roundForSymbol(majorPosGex.strike * scaleRatio, targetSymbol) : null,
    majorNegGex: majorNegGex ? roundForSymbol(majorNegGex.strike * scaleRatio, targetSymbol) : null,
    zeroGamma: hasFlip ? roundForSymbol(zeroGammaRaw * scaleRatio, targetSymbol) : null,
    hasFlip,
    netGexTotal: Math.round(netGexTotal),
    netDexTotal: Math.round(netDexTotal),
    totalCallOi: Math.round(totalCallOi),
    totalPutOi: Math.round(totalPutOi),
    totalCallVol: Math.round(totalCallVol),
    totalPutVol: Math.round(totalPutVol),
    strikeCount: strikes.length,
  };
}

function computeMaxPainForRows(rows, spot) {
  if (!rows || rows.length === 0) return spot;
  const painCandidates =
    rows.length > 80
      ? [...rows].sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot)).slice(0, 80)
      : rows;
  let maxPainStrike = spot;
  let lowestPayout = Infinity;
  for (const cand of painCandidates) {
    const sTest = cand.strike;
    let totalPayout = 0;
    for (const row of rows) {
      if (sTest > row.strike && row.callOi > 0) {
        totalPayout += (sTest - row.strike) * row.callOi;
      } else if (row.strike > sTest && row.putOi > 0) {
        totalPayout += (row.strike - sTest) * row.putOi;
      }
    }
    if (totalPayout < lowestPayout) {
      lowestPayout = totalPayout;
      maxPainStrike = sTest;
    }
  }
  return maxPainStrike;
}

/**
 * Compute GEX, DEX, Zero-Gamma Flip Curve, IV Skew, Expected Move, Max Pain
 * & Delayed Flow Signals from a CBOE/Yahoo delayed options JSON payload.
 */
export function computeGammaLevelsFromChain(
  cboePayload,
  {
    symbol,
    targetSymbol = symbol,
    futuresSpot = null,
    nowMs = Date.now(),
    maxDteDays = 45,
    strikeBandPct = 15,
    rate = DEFAULT_RISK_FREE_RATE,
  } = {}
) {
  const data = cboePayload?.data;
  const spot = Number(data?.current_price);
  const options = Array.isArray(data?.options) ? data.options : [];
  const sourceProvider = cboePayload?.source || 'cboe_delayed';

  // CBOE CDN puts `timestamp` at TOP level (UTC); Yahoo fallback puts it in `data.timestamp`
  const chainTimestamp = parseChainTimestamp(
    cboePayload?.timestamp ?? data?.timestamp,
    nowMs
  );
  const lastTradeTime = parseLastTradeTimeEt(data?.last_trade_time);
  const chainMs = Date.parse(chainTimestamp);
  const chainAgeMinutes = Number.isFinite(chainMs)
    ? Math.max(0, Math.round((nowMs - chainMs) / 60_000))
    : null;

  if (!Number.isFinite(spot) || spot <= 0 || options.length === 0) {
    return {
      ok: false,
      reason: 'Missing spot price or options chain in options payload',
      levels: [],
      converted: '',
    };
  }

  const cleanUnderlying = String(symbol || '').toUpperCase().replace(/^_/, '');
  const cleanTarget = String(targetSymbol || cleanUnderlying).toUpperCase();
  const divYield = getDividendYieldForSymbol(cleanUnderlying);
  const isVolatilityIndex = cleanUnderlying === 'VIX';

  const dteCap = Math.min(90, Math.max(7, Number(maxDteDays) || 45));
  const bandFrac = Math.min(0.3, Math.max(0.05, (Number(strikeBandPct) || 15) / 100));

  // Basis scaling sanity guard (prevents stale/corrupted futures quotes from wrecking ES/NQ)
  const warnings = [];
  let hasTargetScale =
    Number.isFinite(Number(futuresSpot)) && Number(futuresSpot) > 0 && cleanTarget !== cleanUnderlying;
  let scaleRatio = 1;
  let rawFuturesSpot = hasTargetScale ? Number(futuresSpot) : null;

  if (hasTargetScale) {
    const candidateRatio = rawFuturesSpot / spot;
    if (candidateRatio < 0.94 || candidateRatio > 1.08) {
      warnings.push(
        `Ignored out-of-range futures basis (${rawFuturesSpot} vs spot ${spot.toFixed(2)}, ratio ${candidateRatio.toFixed(4)})`
      );
      hasTargetScale = false;
      rawFuturesSpot = null;
      scaleRatio = 1;
    } else {
      scaleRatio = candidateRatio;
    }
  }
  const scaledSpot = spot * scaleRatio;

  const minStrike = spot * (1 - bandFrac);
  const maxStrike = spot * (1 + bandFrac);
  const todayNyDate = utcMsToNyDateIso(nowMs);

  // Use lastTradeTime if available and same-day after close? Actually expire strictly vs nowMs
  // so dead 0DTE contracts after 16:00 ET are excluded rather than polluting IV skew / walls.
  const byStrikeAll = new Map();
  const byStrike0Dte = new Map();
  const byStrikeWeekly = new Map();
  const byStrikeMonthly = new Map();
  const byExpiryOiMap = new Map(); // expiry -> Map<strike, { strike, callOi, putOi }>

  const activeContractsAll = [];
  const activeContracts0Dte = [];
  const activeContractsWeekly = [];
  const activeContractsMonthly = [];

  let totalCallOi = 0;
  let totalPutOi = 0;
  let totalCallVol = 0;
  let totalPutVol = 0;
  let totalCallNotional = 0;
  let totalPutNotional = 0;
  let contractsScanned = 0;

  let absGexAll = 0;
  let absGex0Dte = 0;
  let absGexWeekly = 0;
  let absGexMonthly = 0;

  let usedBsGammaCount = 0;
  let usedCboeGammaCount = 0;
  let filteredExpiredCount = 0;
  let filteredNonStandardCount = 0;
  let filteredBadIvCount = 0;

  const atmExpiryMap = new Map();
  const skew25Candidates = []; // { expiry, dteDays, cp, delta, iv, oi }
  const flowCandidates = [];

  for (const opt of options) {
    if (!opt || typeof opt !== 'object') continue;
    const parsed = parseCboeOptionSymbol(opt.option);
    if (!parsed) continue;

    if (!isStandardOptionRoot(parsed.root, cleanUnderlying)) {
      filteredNonStandardCount += 1;
      continue;
    }

    if (parsed.strike < minStrike || parsed.strike > maxStrike) continue;

    const expiryMs = nyWallClockToUtcMs(parsed.expiry, 16, 0, 0);
    if (!Number.isFinite(expiryMs)) continue;

    const dteDays = (expiryMs - nowMs) / 86_400_000;
    if (dteDays <= -0.001) {
      filteredExpiredCount += 1;
      continue;
    }
    if (dteDays > dteCap) continue;

    const oi = Math.max(0, Number(opt.open_interest) || 0);
    const vol = Math.max(0, Number(opt.volume) || 0);
    if (oi <= 0 && vol <= 0) continue;

    contractsScanned += 1;

    const bid = Math.max(0, Number(opt.bid) || 0);
    const ask = Math.max(0, Number(opt.ask) || 0);
    const lastTrade = Math.max(0, Number(opt.last_trade_price) || 0);
    const hasTwoSidedQuote = bid > 0 && ask > 0 && ask >= bid;
    const mid = hasTwoSidedQuote
      ? (bid + ask) / 2
      : lastTrade > 0
        ? lastTrade
        : ask > 0
          ? ask
          : bid;

    const notionalUsd = Math.round(vol * mid * 100);
    const isZeroDte = parsed.expiry === todayNyDate;
    const bucketKey = isZeroDte ? '0DTE' : dteDays <= 7.5 ? 'Weekly' : 'Monthly';

    if (parsed.cp === 'C') {
      totalCallOi += oi;
      totalCallVol += vol;
      totalCallNotional += notionalUsd;
    } else {
      totalPutOi += oi;
      totalPutVol += vol;
      totalPutNotional += notionalUsd;
    }

    const timeYears = Math.max(dteDays / 365, 1 / (252 * 6.5));
    const ivRaw = Number(opt.iv);
    // Reject bogus blown-up IV (> 300% for equity/index, > 500% for VIX) or near-zero garbage
    const maxSaneIv = isVolatilityIndex ? 5.0 : 3.0;
    const validIv =
      Number.isFinite(ivRaw) && ivRaw >= 0.005 && ivRaw <= maxSaneIv ? ivRaw : 0;
    if (ivRaw > maxSaneIv) filteredBadIvCount += 1;

    // Prefer full-precision BS gamma from sane IV; fall back to CBOE gamma if IV missing/rejected
    const bsGamma =
      validIv > 0
        ? computeOptionGamma({
            spot,
            strike: parsed.strike,
            timeYears,
            iv: validIv,
            rate,
            divYield,
          })
        : 0;
    const fallbackGamma = Math.max(0, Number(opt.gamma) || 0);
    const gamma = bsGamma > 0 ? bsGamma : fallbackGamma;
    if (bsGamma > 0) usedBsGammaCount += 1;
    else if (fallbackGamma > 0) usedCboeGammaCount += 1;

    const rawDelta = Number(opt.delta);
    const delta =
      Number.isFinite(rawDelta) && rawDelta !== 0 && Math.abs(rawDelta) <= 1.05
        ? rawDelta
        : computeOptionDelta({
            spot,
            strike: parsed.strike,
            timeYears,
            iv: validIv || 0.2,
            cp: parsed.cp,
            rate,
            divYield,
          });

    // Quality IV flag for skew (avoid stale/unquoted dead contracts distorting ATM IV)
    const isQualityIvForSkew =
      validIv > 0.01 &&
      validIv < (isVolatilityIndex ? 3.5 : 1.5) &&
      oi > 0 &&
      (hasTwoSidedQuote || lastTrade > 0 || fallbackGamma > 0);

    // Collect nearest ATM straddle quotes for Expected Move (skip nearly-expired < 1h contracts)
    if (dteDays >= 0.04 && Math.abs(parsed.strike - spot) / spot <= 0.03) {
      const expEntry = atmExpiryMap.get(parsed.expiry) || {
        dteDays,
        expiryMs,
        strikes: new Map(),
      };
      const stEntry = expEntry.strikes.get(parsed.strike) || {};
      if (parsed.cp === 'C') {
        if (mid > 0 && (!stEntry.callMid || hasTwoSidedQuote)) {
          stEntry.callMid = mid;
          stEntry.callQuoted = hasTwoSidedQuote;
        }
        if (isQualityIvForSkew) stEntry.callIv = validIv;
      } else {
        if (mid > 0 && (!stEntry.putMid || hasTwoSidedQuote)) {
          stEntry.putMid = mid;
          stEntry.putQuoted = hasTwoSidedQuote;
        }
        if (isQualityIvForSkew) stEntry.putIv = validIv;
      }
      expEntry.strikes.set(parsed.strike, stEntry);
      atmExpiryMap.set(parsed.expiry, expEntry);
    }

    if (isQualityIvForSkew && dteDays >= 1 && dteDays <= 38) {
      skew25Candidates.push({
        expiry: parsed.expiry,
        dteDays,
        cp: parsed.cp,
        delta,
        iv: validIv,
        oi,
      });
    }

    // Collect delayed flow signals for contracts with traded volume
    if (vol > 0) {
      const volOiRatio = +(vol / Math.max(oi, 1)).toFixed(2);
      const score =
        volOiRatio * Math.log10(Math.max(vol, 10)) +
        Math.log10(Math.max(notionalUsd, 100));
      flowCandidates.push({
        contractSymbol: String(opt.option || '').trim().toUpperCase(),
        side: parsed.cp === 'C' ? 'CALL' : 'PUT',
        strike: roundForSymbol(parsed.strike * scaleRatio, cleanTarget),
        rawStrike: roundForSymbol(parsed.strike, cleanUnderlying),
        expiry: parsed.expiry,
        dteDays: Math.max(0, Math.round(dteDays * 10) / 10),
        bucket: bucketKey,
        volume: Math.round(vol),
        openInterest: Math.round(oi),
        volOiRatio,
        bid: +bid.toFixed(2),
        ask: +ask.toFixed(2),
        mid: +mid.toFixed(2),
        last: +lastTrade.toFixed(2),
        notionalUsd,
        iv: validIv > 0 ? +(validIv * 100).toFixed(2) : null,
        delta: +delta.toFixed(3),
        pctFromSpot: +(((parsed.strike - spot) / spot) * 100).toFixed(2),
        _score: score,
      });
    }

    if (oi <= 0 || gamma <= 0) continue;

    // Track per-expiry OI for Front-Expiry Max Pain
    let expOi = byExpiryOiMap.get(parsed.expiry);
    if (!expOi) {
      expOi = new Map();
      byExpiryOiMap.set(parsed.expiry, expOi);
    }
    const expRow = expOi.get(parsed.strike) || { strike: parsed.strike, callOi: 0, putOi: 0 };
    if (parsed.cp === 'C') expRow.callOi += oi;
    else expRow.putOi += oi;
    expOi.set(parsed.strike, expRow);

    // Dealer GEX per 1% spot move; Dealer DEX dollar delta notional
    const dollarGamma = oi * gamma * 100 * spot * spot * 0.01;
    const dollarDelta = oi * delta * 100 * spot;

    const compactContract = {
      strike: parsed.strike,
      timeYears,
      iv: validIv,
      fallbackGamma,
      oi,
      sign: parsed.cp === 'C' ? 1 : -1,
    };
    activeContractsAll.push(compactContract);

    const bucketPayload =
      parsed.cp === 'C'
        ? {
            callGex: dollarGamma,
            putGex: 0,
            netGex: dollarGamma,
            netDex: dollarDelta,
            callOi: oi,
            putOi: 0,
            callVol: vol,
            putVol: 0,
            callIv: isQualityIvForSkew ? validIv : 0,
            putIv: 0,
            ivWeight: oi,
          }
        : {
            callGex: 0,
            putGex: dollarGamma,
            netGex: -dollarGamma,
            netDex: dollarDelta,
            callOi: 0,
            putOi: oi,
            callVol: 0,
            putVol: vol,
            callIv: 0,
            putIv: isQualityIvForSkew ? validIv : 0,
            ivWeight: oi,
          };

    addToBucketMap(byStrikeAll, parsed.strike, bucketPayload);
    absGexAll += dollarGamma;

    if (bucketKey === '0DTE') {
      addToBucketMap(byStrike0Dte, parsed.strike, bucketPayload);
      activeContracts0Dte.push(compactContract);
      absGex0Dte += dollarGamma;
    } else if (bucketKey === 'Weekly') {
      addToBucketMap(byStrikeWeekly, parsed.strike, bucketPayload);
      activeContractsWeekly.push(compactContract);
      absGexWeekly += dollarGamma;
    } else {
      addToBucketMap(byStrikeMonthly, parsed.strike, bucketPayload);
      activeContractsMonthly.push(compactContract);
      absGexMonthly += dollarGamma;
    }
  }

  const strikes = [...byStrikeAll.values()].sort((a, b) => a.strike - b.strike);
  if (strikes.length < 3 || totalCallOi + totalPutOi <= 0) {
    return {
      ok: false,
      reason: 'Insufficient active strikes with open interest in options chain',
      levels: [],
      converted: '',
    };
  }

  // Call Wall (highest Call GEX), Put Wall (highest Put GEX), Major +/- Net GEX Nodes
  let callWall = strikes[0];
  let putWall = strikes[0];
  let majorPosGex = null;
  let majorNegGex = null;
  let maxAbsNet = strikes[0];
  let netGexTotal = 0;
  let netDexTotal = 0;

  for (const row of strikes) {
    if (row.callGex > callWall.callGex) callWall = row;
    if (row.putGex > putWall.putGex) putWall = row;
    if (row.netGex > 0 && (!majorPosGex || row.netGex > majorPosGex.netGex)) majorPosGex = row;
    if (row.netGex < 0 && (!majorNegGex || row.netGex < majorNegGex.netGex)) majorNegGex = row;
    if (Math.abs(row.netGex) > Math.abs(maxAbsNet.netGex)) maxAbsNet = row;
    netGexTotal += row.netGex;
    netDexTotal += row.netDex;
  }

  // True aggregate Zero-Gamma Flip curve (SpotGamma / SqueezeMetrics method)
  const { curve: gexCurve, zeroGammaRaw, hasFlip } = computeZeroGammaCurve(activeContractsAll, {
    spot,
    scaleRatio,
    targetSymbol: cleanTarget,
    rate,
    divYield,
    spanPct: 0.12,
    steps: 40,
  });

  const roundedScaledSpot = roundForSymbol(scaledSpot, cleanTarget);
  const scaledZeroGamma = hasFlip ? roundForSymbol(zeroGammaRaw * scaleRatio, cleanTarget) : null;

  // Accurate regime: if flip exists, compare spot vs flip; if no flip exists, use total Net GEX sign!
  const regime = hasFlip
    ? roundedScaledSpot >= scaledZeroGamma
      ? 'positive_gamma'
      : 'negative_gamma'
    : netGexTotal >= 0
      ? 'positive_gamma'
      : 'negative_gamma';

  if (!hasFlip) {
    warnings.push(
      `No aggregate zero-gamma flip found within ±12% of spot; regime derived from net GEX sign (${netGexTotal >= 0 ? 'positive' : 'negative'})`
    );
  }
  if (isVolatilityIndex) {
    warnings.push('VIX options price off VIX futures; gamma levels use Black-76 approximation against spot VIX index');
  }
  if (chainAgeMinutes != null && chainAgeMinutes > 180) {
    const hrs = Math.round(chainAgeMinutes / 60);
    warnings.push(`Options chain timestamp is ~${hrs}h old (delayed, after-hours, or holiday session)`);
  }

  // Front-expiry Max Pain (nearest active expiry with meaningful OI) + All-DTE Max Pain
  const sortedExpKeys = [...byExpiryOiMap.keys()].sort();
  let frontMaxPainExpiry = null;
  let frontMaxPainRaw = spot;
  for (const expKey of sortedExpKeys) {
    const rows = [...byExpiryOiMap.get(expKey).values()];
    const expTotalOi = rows.reduce((acc, r) => acc + r.callOi + r.putOi, 0);
    if (expTotalOi >= 500 || expKey === sortedExpKeys[sortedExpKeys.length - 1]) {
      frontMaxPainExpiry = expKey;
      frontMaxPainRaw = computeMaxPainForRows(rows, spot);
      break;
    }
  }
  const allDteMaxPainRaw = computeMaxPainForRows(strikes, spot);

  // 1D Straddle Expected Move (nearest active expiry >= 0.04 DTE, trading-day scaled)
  let expectedMoveRawPts = null;
  let expectedMoveExpiry = null;
  let expectedMoveSource = 'atm_iv';
  const sortedExpiries = [...atmExpiryMap.entries()]
    .map(([exp, val]) => ({ exp, ...val }))
    .sort((a, b) => a.dteDays - b.dteDays);

  for (const expObj of sortedExpiries) {
    const candidates = [...expObj.strikes.entries()]
      .map(([k, v]) => ({ strike: k, ...v }))
      .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot));
    for (const cand of candidates) {
      if (cand.callMid > 0 && cand.putMid > 0) {
        const straddle = cand.callMid + cand.putMid;
        if (straddle <= 0 || straddle > spot * 0.25) continue;
        const tradingDays = countTradingDaysBetween(nowMs, expObj.expiryMs);
        const horizonScale = tradingDays > 1.2 ? 1 / Math.sqrt(tradingDays) : 1;
        expectedMoveRawPts = straddle * 0.85 * horizonScale;
        expectedMoveExpiry = expObj.exp;
        expectedMoveSource = cand.callQuoted && cand.putQuoted ? 'straddle_mid' : 'straddle_last';
        break;
      }
    }
    if (expectedMoveRawPts != null) break;
  }

  if (expectedMoveRawPts == null) {
    const nearestRows = [...strikes]
      .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
      .slice(0, 6);
    let ivSum = 0;
    let ivW = 0;
    for (const r of nearestRows) {
      ivSum += r.callIvWeighted + r.putIvWeighted;
      ivW += r.callIvWeight + r.putIvWeight;
    }
    const atmIv = ivW > 0 ? ivSum / ivW : 0.2;
    expectedMoveRawPts = spot * atmIv * Math.sqrt(1 / 252);
    expectedMoveExpiry = sortedExpKeys[0] || null;
    expectedMoveSource = 'atm_iv';
  }

  const expectedMovePts = roundForSymbol(expectedMoveRawPts * scaleRatio, cleanTarget);
  const expectedMovePct =
    roundedScaledSpot > 0
      ? +((expectedMovePts / roundedScaledSpot) * 100).toFixed(2)
      : 0;

  // Build deduplicated key TradingView / Ladder levels
  const topPositive = [...strikes]
    .filter((s) => s.netGex > 0)
    .sort((a, b) => b.netGex - a.netGex)
    .slice(0, 6);
  const topNegative = [...strikes]
    .filter((s) => s.netGex < 0)
    .sort((a, b) => a.netGex - b.netGex)
    .slice(0, 6);

  const candidates = [];
  const pushLevel = (type, rawSpotPrice, label) => {
    if (!Number.isFinite(rawSpotPrice)) return;
    const price = roundForSymbol(rawSpotPrice * scaleRatio, cleanTarget);
    if (!Number.isFinite(price) || price <= 0) return;
    candidates.push({ type, price, label: cleanGexLabel(label) });
  };

  if (hasFlip) {
    pushLevel('BL', zeroGammaRaw, `Zero Gamma Flip (${cleanTarget})`);
  }
  pushLevel('GEX', callWall.strike, `Call Wall (${cleanTarget})`);
  if (putWall.strike !== callWall.strike) {
    pushLevel('GEX', putWall.strike, `Put Wall (${cleanTarget})`);
  } else if (majorNegGex) {
    pushLevel('GEX', majorNegGex.strike, `Put Support (-GEX · ${cleanTarget})`);
  }
  if (majorPosGex && majorPosGex.strike !== callWall.strike) {
    pushLevel('BL', majorPosGex.strike, `Gamma Magnet (+GEX · ${cleanTarget})`);
  } else {
    pushLevel(
      'BL',
      maxAbsNet.strike,
      `Gamma Magnet (${maxAbsNet.netGex >= 0 ? '+GEX' : '-GEX'} · ${cleanTarget})`
    );
  }

  topPositive.forEach((row, idx) => {
    pushLevel('GEX', row.strike, `+GEX Node ${idx + 1} (${cleanTarget})`);
  });
  topNegative.forEach((row, idx) => {
    pushLevel('GEX', row.strike, `-GEX Node ${idx + 1} (${cleanTarget})`);
  });

  const seenPrices = new Set();
  const levels = [];
  for (const lvl of candidates) {
    const k = String(lvl.price);
    if (seenPrices.has(k)) continue;
    seenPrices.add(k);
    levels.push(lvl);
  }
  levels.sort((a, b) => b.price - a.price);

  const converted = serializeGexLevels(levels);

  const scaledCallWall = roundForSymbol(callWall.strike * scaleRatio, cleanTarget);
  const scaledPutWall = roundForSymbol(putWall.strike * scaleRatio, cleanTarget);
  const scaledMajorPosGex = majorPosGex ? roundForSymbol(majorPosGex.strike * scaleRatio, cleanTarget) : null;
  const scaledMajorNegGex = majorNegGex ? roundForSymbol(majorNegGex.strike * scaleRatio, cleanTarget) : null;
  const scaledMaxPain = roundForSymbol(frontMaxPainRaw * scaleRatio, cleanTarget);
  const scaledAllDteMaxPain = roundForSymbol(allDteMaxPainRaw * scaleRatio, cleanTarget);

  const dteDenom = Math.max(1, absGexAll);
  const dteConcentration = {
    zeroDtePct: +((absGex0Dte / dteDenom) * 100).toFixed(1),
    weeklyPct: +((absGexWeekly / dteDenom) * 100).toFixed(1),
    monthlyPct: +((absGexMonthly / dteDenom) * 100).toFixed(1),
  };

  const buckets = {
    all: serializeStrikeRows(byStrikeAll, spot, scaleRatio, cleanTarget, cleanUnderlying, 88),
    zeroDte: serializeStrikeRows(byStrike0Dte, spot, scaleRatio, cleanTarget, cleanUnderlying, 72),
    weekly: serializeStrikeRows(byStrikeWeekly, spot, scaleRatio, cleanTarget, cleanUnderlying, 72),
    monthly: serializeStrikeRows(byStrikeMonthly, spot, scaleRatio, cleanTarget, cleanUnderlying, 72),
  };

  const bucketStats = {
    all: computeBucketStats(strikes, activeContractsAll, spot, scaleRatio, cleanTarget, rate, divYield),
    zeroDte: computeBucketStats(
      [...byStrike0Dte.values()].sort((a, b) => a.strike - b.strike),
      activeContracts0Dte,
      spot,
      scaleRatio,
      cleanTarget,
      rate,
      divYield
    ),
    weekly: computeBucketStats(
      [...byStrikeWeekly.values()].sort((a, b) => a.strike - b.strike),
      activeContractsWeekly,
      spot,
      scaleRatio,
      cleanTarget,
      rate,
      divYield
    ),
    monthly: computeBucketStats(
      [...byStrikeMonthly.values()].sort((a, b) => a.strike - b.strike),
      activeContractsMonthly,
      spot,
      scaleRatio,
      cleanTarget,
      rate,
      divYield
    ),
  };

  // Clean IV Skew across strikes nearest to spot
  const skewRows = [...byStrikeAll.values()]
    .filter((r) => r.callIvWeight > 0 || r.putIvWeight > 0)
    .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
    .slice(0, 36)
    .sort((a, b) => a.strike - b.strike)
    .map((r) => {
      const callIv =
        r.callIvWeight > 0 ? +((r.callIvWeighted / r.callIvWeight) * 100).toFixed(2) : null;
      const putIv =
        r.putIvWeight > 0 ? +((r.putIvWeighted / r.putIvWeight) * 100).toFixed(2) : null;
      const vals = [callIv, putIv].filter((v) => v != null);
      const avgIv = vals.length > 0 ? +(vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2) : null;
      return {
        strike: roundForSymbol(r.strike * scaleRatio, cleanTarget),
        callIv,
        putIv,
        avgIv,
      };
    });

  // 25-delta Put-Call IV Skew summary (pick expiry closest to ~14-30 DTE)
  let ivSkewSummary = null;
  if (skew25Candidates.length > 0) {
    const byExp = new Map();
    for (const c of skew25Candidates) {
      if (!byExp.has(c.expiry)) byExp.set(c.expiry, []);
      byExp.get(c.expiry).push(c);
    }
    const chosenExp = [...byExp.keys()].sort((a, b) => {
      const da = Math.abs(byExp.get(a)[0].dteDays - 21);
      const db = Math.abs(byExp.get(b)[0].dteDays - 21);
      return da - db;
    })[0];
    const list = byExp.get(chosenExp) || [];
    const pickClosest = (cp, targetDelta) =>
      list
        .filter((x) => x.cp === cp)
        .sort((a, b) => Math.abs(a.delta - targetDelta) - Math.abs(b.delta - targetDelta))[0] || null;
    const p25 = pickClosest('P', -0.25);
    const c25 = pickClosest('C', 0.25);
    const atm = pickClosest('C', 0.5) || pickClosest('P', -0.5);
    if (p25 && c25 && Math.abs(p25.delta + 0.25) < 0.2 && Math.abs(c25.delta - 0.25) < 0.2) {
      ivSkewSummary = {
        expiry: chosenExp,
        atmIv: atm ? +(atm.iv * 100).toFixed(2) : null,
        put25Iv: +(p25.iv * 100).toFixed(2),
        call25Iv: +(c25.iv * 100).toFixed(2),
        skew25d: +((p25.iv - c25.iv) * 100).toFixed(2),
      };
    }
  }

  const flowSignals = flowCandidates
    .sort((a, b) => b._score - a._score)
    .slice(0, 40)
    .map(({ _score, ...rest }) => rest);

  const basisPct = hasTargetScale ? +((scaleRatio - 1) * 100).toFixed(3) : 0;

  const dataQuality = {
    status: warnings.length > 0 ? 'warn' : 'ok',
    warnings,
    chainTimestamp,
    lastTradeTime,
    chainAgeMinutes,
    isStale: chainAgeMinutes != null && chainAgeMinutes > 180,
    hasGammaFlip: hasFlip,
    usedBsGammaCount,
    usedCboeGammaCount,
    filteredExpiredCount,
    filteredNonStandardCount,
    filteredBadIvCount,
    basisPct,
    isVolatilityIndex,
    zeroDteDate: todayNyDate,
  };

  const summary = {
    spot: roundForSymbol(spot, cleanUnderlying),
    scaledSpot: roundedScaledSpot,
    scaleRatio: +scaleRatio.toFixed(6),
    futuresSpot: hasTargetScale ? roundForSymbol(rawFuturesSpot, cleanTarget) : null,
    callWall: scaledCallWall,
    putWall: scaledPutWall,
    majorPosGex: scaledMajorPosGex,
    majorNegGex: scaledMajorNegGex,
    zeroGamma: scaledZeroGamma,
    hasGammaFlip: hasFlip,
    maxPain: scaledMaxPain,
    maxPainExpiry: frontMaxPainExpiry,
    allDteMaxPain: scaledAllDteMaxPain,
    netGexTotal: Math.round(netGexTotal),
    netDexTotal: Math.round(netDexTotal),
    regime,
    expectedMovePts,
    expectedMovePct,
    expectedMoveExpiry,
    expectedMoveSource,
    totalCallOi: Math.round(totalCallOi),
    totalPutOi: Math.round(totalPutOi),
    putCallOiRatio: +(totalPutOi / Math.max(1, totalCallOi)).toFixed(2),
    totalCallVol: Math.round(totalCallVol),
    totalPutVol: Math.round(totalPutVol),
    putCallVolRatio: +(totalPutVol / Math.max(1, totalCallVol)).toFixed(2),
    totalCallNotional: Math.round(totalCallNotional),
    totalPutNotional: Math.round(totalPutNotional),
    contractsScanned,
    activeStrikes: strikes.length,
    dteConcentration,
    ivSkewSummary,
    dataQuality,
  };

  return {
    ok: levels.length > 0,
    symbol: cleanUnderlying,
    targetSymbol: cleanTarget,
    sourceProvider,
    chainTimestamp,
    spot: summary.spot,
    scaledSpot: roundedScaledSpot,
    futuresSpot: summary.futuresSpot,
    scaleRatio,
    levels,
    converted,
    stats: {
      strikeCount: strikes.length,
      callWall: scaledCallWall,
      putWall: scaledPutWall,
      zeroGamma: scaledZeroGamma,
    },
    summary,
    analytics: {
      buckets,
      bucketStats,
      ivSkew: skewRows,
      gexCurve,
    },
    flowSignals,
  };
}
