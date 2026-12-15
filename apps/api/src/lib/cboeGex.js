// ============================================================================
// CBOE / Yahoo Delayed Options Chain -> Enriched GEX, DEX & Flow Calculator
//
// Primary source: CBOE delayed JSON feeds (~15m delayed, keyless):
//   https://cdn.cboe.com/api/global/delayed_quotes/options/{TICKER}.json
//
// Computes:
//   - Black-Scholes Gamma & Delta across active strikes & expirations
//   - Call Wall, Put Wall, Zero-Gamma Flip, Gamma Magnets (All / 0DTE / Weekly / Monthly)
//   - Dealer Delta Exposure (DEX), Max Pain, 1D Straddle Expected Move, IV Skew
//   - Delayed Unusual Options Flow signals (Vol/OI spikes & notional premium)
//   - Clean futures basis scaling (_NDX -> NQ=F, _SPX -> ES=F)
// ============================================================================

import { cleanGexLabel, serializeGexLevels } from '@mavrix/shared';

const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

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
 */
export function parseCboeOptionSymbol(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  const match = code.match(/^([A-Z^_]+?)(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
  if (!match) return null;

  const [, root, yy, mm, dd, cp, strikeInt] = match;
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
 * Black-Scholes option gamma with continuous dividend yield q.
 */
export function computeOptionGamma({
  spot,
  strike,
  timeYears,
  iv,
  rate = 0.045,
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

  // Clamp minimum T (~1 trading hour) so 0DTE contracts do not explode at expiry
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
  rate = 0.045,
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

function parseChainTimestamp(rawTs, fallbackMs) {
  if (typeof rawTs === 'string' && rawTs.trim()) {
    const trimmed = rawTs.trim();
    // CBOE often sends "YYYY-MM-DD HH:MM:SS" in US Eastern or ISO UTC
    const normalized =
      trimmed.includes('T') || trimmed.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(trimmed)
        ? trimmed
        : `${trimmed.replace(' ', 'T')}-05:00`;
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

function computeBucketStats(strikes, spot, scaleRatio, targetSymbol) {
  if (!strikes || strikes.length === 0) {
    return {
      callWall: null,
      putWall: null,
      zeroGamma: roundForSymbol(spot * scaleRatio, targetSymbol),
      netGexTotal: 0,
      netDexTotal: 0,
    };
  }

  let callWall = strikes[0];
  let putWall = strikes[0];
  let netGexTotal = 0;
  let netDexTotal = 0;

  for (const row of strikes) {
    if (row.callGex > callWall.callGex) callWall = row;
    if (row.putGex > putWall.putGex) putWall = row;
    netGexTotal += row.netGex;
    netDexTotal += row.netDex;
  }

  let zeroGammaStrike = null;
  let bestDistToSpot = Infinity;
  for (let i = 0; i < strikes.length - 1; i++) {
    const a = strikes[i];
    const b = strikes[i + 1];
    if ((a.netGex <= 0 && b.netGex >= 0) || (a.netGex >= 0 && b.netGex <= 0)) {
      const denom = b.netGex - a.netGex;
      const frac = denom !== 0 ? Math.abs(a.netGex / denom) : 0.5;
      const cross = a.strike + (b.strike - a.strike) * frac;
      const dist = Math.abs(cross - spot);
      if (dist < bestDistToSpot) {
        bestDistToSpot = dist;
        zeroGammaStrike = cross;
      }
    }
  }
  if (zeroGammaStrike == null) zeroGammaStrike = spot;

  return {
    callWall: roundForSymbol(callWall.strike * scaleRatio, targetSymbol),
    putWall: roundForSymbol(putWall.strike * scaleRatio, targetSymbol),
    zeroGamma: roundForSymbol(zeroGammaStrike * scaleRatio, targetSymbol),
    netGexTotal: Math.round(netGexTotal),
    netDexTotal: Math.round(netDexTotal),
  };
}

/**
 * Compute GEX, DEX, IV Skew, Expected Move, Max Pain & Delayed Flow Signals
 * from a CBOE/Yahoo delayed options JSON payload.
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
  } = {}
) {
  const data = cboePayload?.data;
  const spot = Number(data?.current_price);
  const options = Array.isArray(data?.options) ? data.options : [];
  const sourceProvider = cboePayload?.source || 'cboe_delayed';
  const chainTimestamp = parseChainTimestamp(data?.timestamp, nowMs);

  if (!Number.isFinite(spot) || spot <= 0 || options.length === 0) {
    return {
      ok: false,
      reason: 'Missing spot price or options chain in options payload',
      levels: [],
      converted: '',
    };
  }

  const dteCap = Math.min(90, Math.max(7, Number(maxDteDays) || 45));
  const bandFrac = Math.min(0.3, Math.max(0.05, (Number(strikeBandPct) || 15) / 100));

  const hasTargetScale =
    Number.isFinite(Number(futuresSpot)) && Number(futuresSpot) > 0;
  const scaleRatio = hasTargetScale ? Number(futuresSpot) / spot : 1;
  const scaledSpot = spot * scaleRatio;

  const minStrike = spot * (1 - bandFrac);
  const maxStrike = spot * (1 + bandFrac);

  const byStrikeAll = new Map();
  const byStrike0Dte = new Map();
  const byStrikeWeekly = new Map();
  const byStrikeMonthly = new Map();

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

  // Track nearest ATM quotes for 1D Expected Move straddle pricing
  const atmExpiryMap = new Map(); // expiry -> { dteDays, strikes: Map<strike, { callMid, putMid, atmIv }> }
  const flowCandidates = [];

  for (const opt of options) {
    if (!opt || typeof opt !== 'object') continue;
    const parsed = parseCboeOptionSymbol(opt.option);
    if (!parsed) continue;
    if (parsed.strike < minStrike || parsed.strike > maxStrike) continue;

    const expiryMs = Date.parse(`${parsed.expiry}T20:00:00Z`);
    if (Number.isNaN(expiryMs)) continue;
    const dteDays = (expiryMs - nowMs) / 86_400_000;
    if (dteDays < -0.5 || dteDays > dteCap) continue;

    const oi = Math.max(0, Number(opt.open_interest) || 0);
    const vol = Math.max(0, Number(opt.volume) || 0);
    if (oi <= 0 && vol <= 0) continue;

    contractsScanned += 1;

    const bid = Math.max(0, Number(opt.bid) || 0);
    const ask = Math.max(0, Number(opt.ask) || 0);
    const lastTrade = Math.max(0, Number(opt.last_trade_price) || 0);
    const mid =
      bid > 0 && ask > 0 && ask >= bid
        ? (bid + ask) / 2
        : lastTrade > 0
          ? lastTrade
          : ask > 0
            ? ask
            : bid;

    const notionalUsd = Math.round(vol * mid * 100);
    const bucketKey =
      dteDays <= 1.25 ? '0DTE' : dteDays <= 7.5 ? 'Weekly' : 'Monthly';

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
    const validIv = Number.isFinite(ivRaw) && ivRaw > 0.005 ? ivRaw : 0;

    const bsGamma =
      validIv > 0
        ? computeOptionGamma({
            spot,
            strike: parsed.strike,
            timeYears,
            iv: validIv,
          })
        : 0;
    const gamma = bsGamma > 0 ? bsGamma : Math.max(0, Number(opt.gamma) || 0);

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
          });

    // Collect nearest ATM straddle quotes for Expected Move
    if (dteDays >= -0.25 && Math.abs(parsed.strike - spot) / spot <= 0.03) {
      const expEntry = atmExpiryMap.get(parsed.expiry) || {
        dteDays,
        strikes: new Map(),
      };
      const stEntry = expEntry.strikes.get(parsed.strike) || {};
      if (parsed.cp === 'C') {
        if (mid > 0) stEntry.callMid = mid;
        if (validIv > 0) stEntry.callIv = validIv;
      } else {
        if (mid > 0) stEntry.putMid = mid;
        if (validIv > 0) stEntry.putIv = validIv;
      }
      expEntry.strikes.set(parsed.strike, stEntry);
      atmExpiryMap.set(parsed.expiry, expEntry);
    }

    // Collect delayed flow signals for any contract with traded volume
    if (vol > 0) {
      const volOiRatio = +(vol / Math.max(oi, 1)).toFixed(2);
      const score =
        volOiRatio * Math.log10(Math.max(vol, 10)) +
        Math.log10(Math.max(notionalUsd, 100));
      flowCandidates.push({
        contractSymbol: String(opt.option || '').trim().toUpperCase(),
        side: parsed.cp === 'C' ? 'CALL' : 'PUT',
        strike: roundForSymbol(parsed.strike * scaleRatio, targetSymbol),
        rawStrike: roundForSymbol(parsed.strike, symbol),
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

    // Dealer GEX per 1% spot move; Dealer DEX dollar delta notional
    const dollarGamma = oi * gamma * 100 * spot * spot * 0.01;
    const dollarDelta = oi * delta * 100 * spot;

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
            callIv: validIv,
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
            putIv: validIv,
            ivWeight: oi,
          };

    addToBucketMap(byStrikeAll, parsed.strike, bucketPayload);
    absGexAll += dollarGamma;

    if (bucketKey === '0DTE') {
      addToBucketMap(byStrike0Dte, parsed.strike, bucketPayload);
      absGex0Dte += dollarGamma;
    } else if (bucketKey === 'Weekly') {
      addToBucketMap(byStrikeWeekly, parsed.strike, bucketPayload);
      absGexWeekly += dollarGamma;
    } else {
      addToBucketMap(byStrikeMonthly, parsed.strike, bucketPayload);
      absGexMonthly += dollarGamma;
    }
  }

  const strikes = [...byStrikeAll.values()].sort((a, b) => a.strike - b.strike);
  if (strikes.length < 3) {
    return {
      ok: false,
      reason: 'Insufficient active strikes with open interest in options chain',
      levels: [],
      converted: '',
    };
  }

  // Call Wall (highest positive call GEX), Put Wall (highest put GEX magnitude)
  let callWall = strikes[0];
  let putWall = strikes[0];
  let maxAbsNet = strikes[0];
  let netGexTotal = 0;
  let netDexTotal = 0;

  for (const row of strikes) {
    if (row.callGex > callWall.callGex) callWall = row;
    if (row.putGex > putWall.putGex) putWall = row;
    if (Math.abs(row.netGex) > Math.abs(maxAbsNet.netGex)) maxAbsNet = row;
    netGexTotal += row.netGex;
    netDexTotal += row.netDex;
  }

  // Zero-Gamma Flip: nearest crossing of netGex around spot
  let zeroGammaStrike = null;
  let bestDistToSpot = Infinity;
  for (let i = 0; i < strikes.length - 1; i++) {
    const a = strikes[i];
    const b = strikes[i + 1];
    if ((a.netGex <= 0 && b.netGex >= 0) || (a.netGex >= 0 && b.netGex <= 0)) {
      const denom = b.netGex - a.netGex;
      const frac = denom !== 0 ? Math.abs(a.netGex / denom) : 0.5;
      const cross = a.strike + (b.strike - a.strike) * frac;
      const dist = Math.abs(cross - spot);
      if (dist < bestDistToSpot) {
        bestDistToSpot = dist;
        zeroGammaStrike = cross;
      }
    }
  }
  if (zeroGammaStrike == null) {
    zeroGammaStrike = spot;
  }

  // Max Pain calculation (strike minimizing aggregate intrinsic option payout at expiry)
  const painCandidates =
    strikes.length > 80
      ? [...strikes]
          .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
          .slice(0, 80)
      : strikes;
  let maxPainStrike = spot;
  let lowestPayout = Infinity;
  for (const cand of painCandidates) {
    const sTest = cand.strike;
    let totalPayout = 0;
    for (const row of strikes) {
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

  // 1D Straddle Expected Move (prefer shortest expiry ATM straddle mid; fallback to ATM IV)
  let expectedMoveRawPts = null;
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
        // Scale down multi-day straddle toward 1-day expected move if DTE > 1.5
        const horizonScale =
          expObj.dteDays > 1.5 ? 1 / Math.sqrt(Math.max(1, expObj.dteDays)) : 1;
        expectedMoveRawPts = straddle * 0.85 * horizonScale;
        break;
      }
    }
    if (expectedMoveRawPts != null) break;
  }

  if (expectedMoveRawPts == null) {
    // Fallback to ATM implied volatility daily 1-SD move
    const nearestRows = [...strikes]
      .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
      .slice(0, 4);
    let ivSum = 0;
    let ivW = 0;
    for (const r of nearestRows) {
      ivSum += r.callIvWeighted + r.putIvWeighted;
      ivW += r.callIvWeight + r.putIvWeight;
    }
    const atmIv = ivW > 0 ? ivSum / ivW : 0.2;
    expectedMoveRawPts = spot * atmIv * Math.sqrt(1 / 252);
  }

  const expectedMovePts = roundForSymbol(expectedMoveRawPts * scaleRatio, targetSymbol);
  const roundedScaledSpot = roundForSymbol(scaledSpot, targetSymbol);
  const expectedMovePct =
    roundedScaledSpot > 0
      ? +((expectedMovePts / roundedScaledSpot) * 100).toFixed(2)
      : 0;

  // Select top gamma magnets above and below spot
  const topPositive = [...strikes]
    .filter((s) => s.netGex > 0)
    .sort((a, b) => b.netGex - a.netGex)
    .slice(0, 6);
  const topNegative = [...strikes]
    .filter((s) => s.netGex < 0)
    .sort((a, b) => a.netGex - b.netGex)
    .slice(0, 6);
  const topAbsolute = [...strikes]
    .sort((a, b) => Math.abs(b.netGex) - Math.abs(a.netGex))
    .slice(0, 4);

  const candidates = [];
  const pushLevel = (type, rawSpotPrice, label) => {
    const price = roundForSymbol(rawSpotPrice * scaleRatio, targetSymbol);
    if (!Number.isFinite(price) || price <= 0) return;
    candidates.push({ type, price, label: cleanGexLabel(label) });
  };

  pushLevel('BL', zeroGammaStrike, `Zero Gamma Flip (${targetSymbol})`);
  pushLevel('GEX', callWall.strike, `Call Wall (${targetSymbol})`);
  pushLevel('GEX', putWall.strike, `Put Wall (${targetSymbol})`);
  pushLevel(
    'BL',
    maxAbsNet.strike,
    `Gamma Magnet (${maxAbsNet.netGex >= 0 ? '+GEX' : '-GEX'} · ${targetSymbol})`
  );

  topPositive.forEach((row, idx) => {
    pushLevel('GEX', row.strike, `+GEX Node ${idx + 1} (${targetSymbol})`);
  });
  topNegative.forEach((row, idx) => {
    pushLevel('GEX', row.strike, `-GEX Node ${idx + 1} (${targetSymbol})`);
  });
  topAbsolute.forEach((row, idx) => {
    pushLevel('BL', row.strike, `HVL Key ${idx + 1} (${targetSymbol})`);
  });

  // Deduplicate by rounded price (keeping highest-priority label first)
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

  const scaledZeroGamma = roundForSymbol(zeroGammaStrike * scaleRatio, targetSymbol);
  const scaledCallWall = roundForSymbol(callWall.strike * scaleRatio, targetSymbol);
  const scaledPutWall = roundForSymbol(putWall.strike * scaleRatio, targetSymbol);
  const scaledMaxPain = roundForSymbol(maxPainStrike * scaleRatio, targetSymbol);

  const dteDenom = Math.max(1, absGexAll);
  const dteConcentration = {
    zeroDtePct: +((absGex0Dte / dteDenom) * 100).toFixed(1),
    weeklyPct: +((absGexWeekly / dteDenom) * 100).toFixed(1),
    monthlyPct: +((absGexMonthly / dteDenom) * 100).toFixed(1),
  };

  // Serialize strike buckets & IV skew for the interactive charts
  const buckets = {
    all: serializeStrikeRows(byStrikeAll, spot, scaleRatio, targetSymbol, symbol, 88),
    zeroDte: serializeStrikeRows(byStrike0Dte, spot, scaleRatio, targetSymbol, symbol, 72),
    weekly: serializeStrikeRows(byStrikeWeekly, spot, scaleRatio, targetSymbol, symbol, 72),
    monthly: serializeStrikeRows(byStrikeMonthly, spot, scaleRatio, targetSymbol, symbol, 72),
  };

  const bucketStats = {
    all: computeBucketStats([...byStrikeAll.values()].sort((a, b) => a.strike - b.strike), spot, scaleRatio, targetSymbol),
    zeroDte: computeBucketStats([...byStrike0Dte.values()].sort((a, b) => a.strike - b.strike), spot, scaleRatio, targetSymbol),
    weekly: computeBucketStats([...byStrikeWeekly.values()].sort((a, b) => a.strike - b.strike), spot, scaleRatio, targetSymbol),
    monthly: computeBucketStats([...byStrikeMonthly.values()].sort((a, b) => a.strike - b.strike), spot, scaleRatio, targetSymbol),
  };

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
        strike: roundForSymbol(r.strike * scaleRatio, targetSymbol),
        callIv,
        putIv,
        avgIv,
      };
    });

  const flowSignals = flowCandidates
    .sort((a, b) => b._score - a._score)
    .slice(0, 40)
    .map(({ _score, ...rest }) => rest);

  const summary = {
    spot: roundForSymbol(spot, symbol),
    scaledSpot: roundedScaledSpot,
    scaleRatio: +scaleRatio.toFixed(6),
    futuresSpot: hasTargetScale ? roundForSymbol(Number(futuresSpot), targetSymbol) : null,
    callWall: scaledCallWall,
    putWall: scaledPutWall,
    zeroGamma: scaledZeroGamma,
    maxPain: scaledMaxPain,
    netGexTotal: Math.round(netGexTotal),
    netDexTotal: Math.round(netDexTotal),
    regime: roundedScaledSpot >= scaledZeroGamma ? 'positive_gamma' : 'negative_gamma',
    expectedMovePts,
    expectedMovePct,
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
  };

  return {
    ok: levels.length > 0,
    symbol,
    targetSymbol,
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
    },
    flowSignals,
  };
}
