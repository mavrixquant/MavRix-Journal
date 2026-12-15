// ============================================================================
// CBOE Delayed Options Chain -> Dealer Gamma Exposure (GEX) Calculator
//
// Uses CBOE delayed JSON feeds (keyless, public):
//   https://cdn.cboe.com/api/global/delayed_quotes/options/{TICKER}.json
//
// Computes Black-Scholes option gamma:
//   Gamma = exp(-q * T) * N'(d1) / (S * sigma * sqrt(T))
// Aggregates net dealer GEX across strikes, identifies Call Wall, Put Wall,
// Zero-Gamma Flip, and secondary gamma magnets, and maps futures basis
// (e.g. _NDX -> NQ, _SPX -> ES) cleanly.
// ============================================================================

import { cleanGexLabel, serializeGexLevels } from '@mavrix/shared';

const INV_SQRT_2PI = 1 / Math.sqrt(2 * Math.PI);

export function normalPdf(x) {
  return INV_SQRT_2PI * Math.exp(-0.5 * x * x);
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

function roundForSymbol(price, targetSymbol) {
  if (!Number.isFinite(price)) return price;
  const sym = String(targetSymbol || '').toUpperCase();
  if (sym === 'NQ' || sym === 'ES') {
    return +(Math.round(price * 4) / 4).toFixed(2);
  }
  if (sym === 'SPX' || sym === 'NDX') {
    return +price.toFixed(2);
  }
  return +price.toFixed(2);
}

/**
 * Compute GEX & institutional levels from a CBOE delayed options JSON payload.
 *
 * Returns { ok, spot, scaledSpot, scaleRatio, levels, converted, stats }
 */
export function computeGammaLevelsFromChain(
  cboePayload,
  {
    symbol,
    targetSymbol = symbol,
    futuresSpot = null,
    nowMs = Date.now(),
    maxDteDays = 45,
  } = {}
) {
  const data = cboePayload?.data;
  const spot = Number(data?.current_price);
  const options = Array.isArray(data?.options) ? data.options : [];

  if (!Number.isFinite(spot) || spot <= 0 || options.length === 0) {
    return {
      ok: false,
      reason: 'Missing spot price or options chain in CBOE payload',
      levels: [],
      converted: '',
    };
  }

  const hasTargetScale =
    Number.isFinite(Number(futuresSpot)) && Number(futuresSpot) > 0;
  const scaleRatio = hasTargetScale ? Number(futuresSpot) / spot : 1;
  const scaledSpot = spot * scaleRatio;

  // Aggregate Call GEX, Put GEX, Net GEX, and OI by strike
  const byStrike = new Map();
  const minStrike = spot * 0.85;
  const maxStrike = spot * 1.15;

  for (const opt of options) {
    if (!opt || typeof opt !== 'object') continue;
    const parsed = parseCboeOptionSymbol(opt.option);
    if (!parsed) continue;
    if (parsed.strike < minStrike || parsed.strike > maxStrike) continue;

    const oi = Number(opt.open_interest);
    if (!Number.isFinite(oi) || oi <= 0) continue;

    const expiryMs = Date.parse(`${parsed.expiry}T20:00:00Z`);
    if (Number.isNaN(expiryMs)) continue;
    const dteDays = (expiryMs - nowMs) / 86_400_000;
    if (dteDays < -0.5 || dteDays > maxDteDays) continue;

    const timeYears = Math.max(dteDays / 365, 1 / (252 * 6.5));
    const ivRaw = Number(opt.iv);
    const bsGamma =
      Number.isFinite(ivRaw) && ivRaw > 0.005
        ? computeOptionGamma({
            spot,
            strike: parsed.strike,
            timeYears,
            iv: ivRaw,
          })
        : 0;
    const gamma = bsGamma > 0 ? bsGamma : Math.max(0, Number(opt.gamma) || 0);
    if (gamma <= 0) continue;

    // Dealer GEX per 1% spot move:
    // + for calls (dealers long call gamma assumption), - for puts
    const dollarGamma = oi * gamma * 100 * spot * spot * 0.01;
    const bucket = byStrike.get(parsed.strike) || {
      strike: parsed.strike,
      callGex: 0,
      putGex: 0,
      netGex: 0,
      callOi: 0,
      putOi: 0,
    };

    if (parsed.cp === 'C') {
      bucket.callGex += dollarGamma;
      bucket.netGex += dollarGamma;
      bucket.callOi += oi;
    } else {
      bucket.putGex += dollarGamma;
      bucket.netGex -= dollarGamma;
      bucket.putOi += oi;
    }
    byStrike.set(parsed.strike, bucket);
  }

  const strikes = [...byStrike.values()].sort((a, b) => a.strike - b.strike);
  if (strikes.length < 3) {
    return {
      ok: false,
      reason: 'Insufficient active strikes with open interest in CBOE chain',
      levels: [],
      converted: '',
    };
  }

  // Call Wall (highest positive call GEX), Put Wall (highest put GEX magnitude)
  let callWall = strikes[0];
  let putWall = strikes[0];
  let maxAbsNet = strikes[0];
  for (const row of strikes) {
    if (row.callGex > callWall.callGex) callWall = row;
    if (row.putGex > putWall.putGex) putWall = row;
    if (Math.abs(row.netGex) > Math.abs(maxAbsNet.netGex)) maxAbsNet = row;
  }

  // Zero-Gamma Flip: find nearest crossing of netGex around spot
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

  return {
    ok: levels.length > 0,
    symbol,
    targetSymbol,
    spot,
    scaledSpot: roundForSymbol(scaledSpot, targetSymbol),
    scaleRatio,
    levels,
    converted,
    stats: {
      strikeCount: strikes.length,
      callWall: roundForSymbol(callWall.strike * scaleRatio, targetSymbol),
      putWall: roundForSymbol(putWall.strike * scaleRatio, targetSymbol),
      zeroGamma: roundForSymbol(zeroGammaStrike * scaleRatio, targetSymbol),
    },
  };
}
