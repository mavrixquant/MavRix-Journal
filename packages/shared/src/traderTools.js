// ============================================================================
// MavRix Shared Quantitative Analytics, Session Timers, & Rule Engines
// Pure deterministic math shared between @mavrix/api and @mavrix/web.
// ============================================================================

import { computeRealizedR } from './constants.js';
import { tradeNetAmount } from './proRisk.js';

const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
const round4 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 10000) / 10000;

// ---------------------------------------------------------------------------
// 1. ICT Killzones, CME Macros, Power Hour, Quarterly Futures Roll & Holidays
//    All intraday times are expressed in America/New_York minutes from 00:00.
// ---------------------------------------------------------------------------
export const ICT_KILLZONES = [
  { id: 'asia_kz',        name: 'Asia Range KZ',      category: 'killzone', startMin: 20 * 60, endMin: 24 * 60, note: '20:00–00:00 ET · Asian range build' },
  { id: 'london_kz',      name: 'London Open KZ',     category: 'killzone', startMin: 2 * 60,  endMin: 5 * 60,  note: '02:00–05:00 ET · Judasswing / London high-low' },
  { id: 'ny_am_kz',       name: 'NY AM Killzone',     category: 'killzone', startMin: 8 * 60 + 30, endMin: 11 * 60, note: '08:30–11:00 ET · Core US macro + RTH open' },
  { id: 'london_close_kz',name: 'London Close KZ',    category: 'killzone', startMin: 10 * 60, endMin: 12 * 60, note: '10:00–12:00 ET · London fix & AM reversal' },
  { id: 'ny_lunch_avoid', name: 'NY Lunch Deadzone',  category: 'caution',  startMin: 12 * 60, endMin: 13 * 60 + 30, note: '12:00–13:30 ET · Mean-reversion / choppy liquidity' },
  { id: 'ny_pm_kz',       name: 'NY PM Killzone',     category: 'killzone', startMin: 13 * 60 + 30, endMin: 16 * 60, note: '13:30–16:00 ET · Afternoon trend continuation' },
  { id: 'equity_power_hr',name: 'Equity Power Hour',  category: 'power',    startMin: 15 * 60, endMin: 16 * 60, note: '15:00–16:00 ET · MOC imbalance & institutional close' },
];

export const CME_MACRO_WINDOWS = [
  { id: 'macro_0233', name: 'London 02:33 Macro',  startMin: 2 * 60 + 33,  endMin: 3 * 60 },
  { id: 'macro_0850', name: 'Pre-Open 08:50 Macro', startMin: 8 * 60 + 50, endMin: 9 * 60 + 10 },
  { id: 'macro_0950', name: 'RTH 09:50 Macro',      startMin: 9 * 60 + 50,  endMin: 10 * 60 + 10 },
  { id: 'macro_1050', name: 'Mid-AM 10:50 Macro',   startMin: 10 * 60 + 50, endMin: 11 * 60 + 10 },
  { id: 'macro_1150', name: 'London Fix 11:50',     startMin: 11 * 60 + 50, endMin: 12 * 60 + 10 },
  { id: 'macro_1310', name: 'PM Open 13:10 Macro',  startMin: 13 * 60 + 10, endMin: 13 * 60 + 40 },
  { id: 'macro_1450', name: 'Power 14:50 Macro',    startMin: 14 * 60 + 50, endMin: 15 * 60 + 10 },
  { id: 'macro_1515', name: 'MOC 15:15–15:45 Macro',startMin: 15 * 60 + 15, endMin: 15 * 60 + 45 },
];

const CME_QUARTER_CODES = [
  { month: 3,  code: 'H', nextCode: 'M', label: 'March -> June Roll' },
  { month: 6,  code: 'M', nextCode: 'U', label: 'June -> Sept Roll' },
  { month: 9,  code: 'U', nextCode: 'Z', label: 'Sept -> Dec Roll' },
  { month: 12, code: 'Z', nextCode: 'H', label: 'Dec -> March Roll' },
];

function nthWeekdayOfMonth(year, month1Based, weekday0Sun, n) {
  const first = new Date(Date.UTC(year, month1Based - 1, 1));
  const firstDow = first.getUTCDay();
  const offset = (weekday0Sun - firstDow + 7) % 7;
  const day = 1 + offset + (n - 1) * 7;
  return new Date(Date.UTC(year, month1Based - 1, day));
}

function lastWeekdayOfMonth(year, month1Based, weekday0Sun) {
  const last = new Date(Date.UTC(year, month1Based, 0));
  const lastDow = last.getUTCDay();
  const offset = (lastDow - weekday0Sun + 7) % 7;
  return new Date(Date.UTC(year, month1Based - 1, last.getUTCDate() - offset));
}

function formatUtcDate(d) {
  return d.toISOString().slice(0, 10);
}

/**
 * Computes CME Equity Index Quarterly Rollover dates (2nd Thursday before 3rd Friday)
 * and standard US Equity/Futures market holidays + early closes.
 */
export function getFuturesRollCalendar(year = new Date().getUTCFullYear()) {
  const rolls = CME_QUARTER_CODES.map((q) => {
    const thirdFriday = nthWeekdayOfMonth(year, q.month, 5, 3);
    // CME roll date is typically Monday preceding expiration week (8 days before 3rd Friday)
    const rollMonday = new Date(thirdFriday.getTime() - 11 * 86400_000);
    const expiryFriday = thirdFriday;
    const yr2 = String(year).slice(-2);
    const nextYr2 = q.month === 12 ? String(year + 1).slice(-2) : yr2;
    return {
      id: `roll_${year}_${q.code}`,
      label: q.label,
      fromContract: `${q.code}${yr2}`,
      toContract: `${q.nextCode}${nextYr2}`,
      rollDate: formatUtcDate(rollMonday),
      expiryDate: formatUtcDate(expiryFriday),
    };
  });

  const thanksgiving = nthWeekdayOfMonth(year, 11, 4, 4);
  const blackFriday = new Date(thanksgiving.getTime() + 86400_000);
  const july4 = new Date(Date.UTC(year, 6, 4));
  const july3 = new Date(Date.UTC(year, 6, 3));
  const xmasEve = new Date(Date.UTC(year, 11, 24));

  const holidays = [
    { date: `${year}-01-01`, name: "New Year's Day", type: 'closed' },
    { date: formatUtcDate(nthWeekdayOfMonth(year, 1, 1, 3)), name: 'MLK Jr. Day', type: 'closed' },
    { date: formatUtcDate(nthWeekdayOfMonth(year, 2, 1, 3)), name: "Presidents' Day", type: 'closed' },
    { date: formatUtcDate(lastWeekdayOfMonth(year, 5, 1)), name: 'Memorial Day', type: 'closed' },
    { date: `${year}-06-19`, name: 'Juneteenth', type: 'closed' },
    ...(july4.getUTCDay() >= 2 && july4.getUTCDay() <= 5
      ? [{ date: formatUtcDate(july3), name: 'July 3rd Early Close (13:00 ET)', type: 'early_close' }]
      : []),
    { date: formatUtcDate(july4), name: 'Independence Day', type: 'closed' },
    { date: formatUtcDate(nthWeekdayOfMonth(year, 9, 1, 1)), name: 'Labor Day', type: 'closed' },
    { date: formatUtcDate(thanksgiving), name: 'Thanksgiving Day', type: 'closed' },
    { date: formatUtcDate(blackFriday), name: 'Black Friday Early Close (13:00 ET)', type: 'early_close' },
    ...(xmasEve.getUTCDay() >= 1 && xmasEve.getUTCDay() <= 5
      ? [{ date: formatUtcDate(xmasEve), name: 'Christmas Eve Early Close (13:00 ET)', type: 'early_close' }]
      : []),
    { date: `${year}-12-25`, name: 'Christmas Day', type: 'closed' },
  ];

  return { year, rolls, holidays };
}

export function getNewYorkClockMinutes(nowMs = Date.now()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour12: false,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).formatToParts(new Date(nowMs));
    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const hh = Number(map.hour) % 24;
    const mm = Number(map.minute) || 0;
    const ss = Number(map.second) || 0;
    return {
      minutes: hh * 60 + mm,
      secondsInDay: hh * 3600 + mm * 60 + ss,
      dateStr: `${map.year}-${map.month}-${map.day}`,
      weekday: map.weekday,
      hhmm: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    };
  } catch {
    const d = new Date(nowMs);
    const hh = d.getUTCHours();
    const mm = d.getUTCMinutes();
    const ss = d.getUTCSeconds();
    return {
      minutes: hh * 60 + mm,
      secondsInDay: hh * 3600 + mm * 60 + ss,
      dateStr: d.toISOString().slice(0, 10),
      weekday: 'UTC',
      hhmm: `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`,
    };
  }
}

function windowDistance(secondsInDay, startMin, endMin) {
  const startSec = startMin * 60;
  const endSec = (endMin >= 1440 ? 1440 : endMin) * 60;
  const wraps = endMin < startMin;
  let active = false;
  let secLeft = 0;
  let secUntil = 0;

  if (!wraps) {
    if (secondsInDay >= startSec && secondsInDay < endSec) {
      active = true;
      secLeft = endSec - secondsInDay;
    } else {
      secUntil = secondsInDay < startSec ? startSec - secondsInDay : 86400 - secondsInDay + startSec;
    }
  } else {
    if (secondsInDay >= startSec || secondsInDay < endSec) {
      active = true;
      secLeft = secondsInDay >= startSec ? 86400 - secondsInDay + endSec : endSec - secondsInDay;
    } else {
      secUntil = startSec - secondsInDay;
    }
  }

  return { active, secLeft, secUntil };
}

export function computeKillzoneStatus(nowMs = Date.now(), customWindows = []) {
  const ny = getNewYorkClockMinutes(nowMs);
  const allWindows = [
    ...ICT_KILLZONES,
    ...(Array.isArray(customWindows) ? customWindows : []).map((w) => ({
      id: w.id || `custom_${w.name}`,
      name: w.name,
      category: w.category || 'custom',
      startMin: Number(w.startMin) || 0,
      endMin: Number(w.endMin) || 0,
      note: w.note || 'Custom user killzone',
      isCustom: true,
    })),
  ];

  const killzones = allWindows.map((w) => ({
    ...w,
    ...windowDistance(ny.secondsInDay, w.startMin, w.endMin),
  }));

  const macros = CME_MACRO_WINDOWS.map((m) => ({
    ...m,
    ...windowDistance(ny.secondsInDay, m.startMin, m.endMin),
  }));

  const activeMacros = macros.filter((m) => m.active);
  const nextMacro = activeMacros.length
    ? activeMacros[0]
    : [...macros].sort((a, b) => a.secUntil - b.secUntil)[0];

  const cal = getFuturesRollCalendar(Number(ny.dateStr.slice(0, 4)) || new Date().getUTCFullYear());
  const upcomingRolls = cal.rolls
    .filter((r) => r.expiryDate >= ny.dateStr)
    .slice(0, 2);
  const upcomingHolidays = cal.holidays
    .filter((h) => h.date >= ny.dateStr)
    .slice(0, 5);

  return {
    nyClock: ny,
    killzones,
    macros,
    activeKillzones: killzones.filter((k) => k.active),
    nextMacro,
    upcomingRolls,
    upcomingHolidays,
  };
}

// ---------------------------------------------------------------------------
// 2. ORB, Initial Balance, Overnight High/Low, PDH/PDL, Value Area & ADR
// ---------------------------------------------------------------------------
export function computeOrbLevelsManual({
  rangeHigh,
  rangeLow,
  priorHigh,
  priorLow,
  priorClose,
  adrPoints = 0,
}) {
  const h = Number(rangeHigh);
  const l = Number(rangeLow);
  if (!Number.isFinite(h) || !Number.isFinite(l) || h < l) return null;

  const width = round4(h - l);
  const midpoint = round4((h + l) / 2);
  const ph = Number(priorHigh);
  const pl = Number(priorLow);
  const pc = Number(priorClose);
  const adr = Number(adrPoints) > 0 ? Number(adrPoints) : width * 2;

  const extensions = [0.5, 1, 1.5, 2].map((mult) => ({
    mult: `${mult}x`,
    up: round4(h + width * mult),
    down: round4(l - width * mult),
  }));

  // Classic Floor / Camarilla summary when prior H/L/C provided
  let pivot = null;
  if (Number.isFinite(ph) && Number.isFinite(pl) && Number.isFinite(pc) && ph >= pl) {
    const pp = (ph + pl + pc) / 3;
    pivot = {
      pp: round4(pp),
      r1: round4(2 * pp - pl),
      s1: round4(2 * pp - ph),
      r2: round4(pp + (ph - pl)),
      s2: round4(pp - (ph - pl)),
    };
  }

  return {
    rangeHigh: round4(h),
    rangeLow: round4(l),
    width,
    midpoint,
    extensions,
    adrUpper: round4(l + adr),
    adrLower: round4(h - adr),
    pivot,
    keyLevelsPayload: [
      { label: 'ORB High', price: String(round4(h)), note: `Width ${width}` },
      { label: 'ORB Midpoint', price: String(midpoint), note: '50% Equilibrium' },
      { label: 'ORB Low', price: String(round4(l)), note: `Width ${width}` },
      { label: 'ORB +1.0x Ext', price: String(extensions[1].up), note: 'Expansion target' },
      { label: 'ORB -1.0x Ext', price: String(extensions[1].down), note: 'Expansion target' },
    ],
  };
}

/**
 * Computes RTH ORB (5m/15m/30m), 60m Initial Balance, Overnight High/Low, PDH/PDL,
 * Midnight Open, and Session Value Area (POC / VAH / VAL) from ordered OHLCV bars.
 */
export function computeSessionLevelsFromBars(bars, { orbMinutes = 15 } = {}) {
  const list = Array.isArray(bars) ? bars : [];
  if (list.length === 0) return null;

  // Group bars by ET date
  const byDay = new Map();
  for (const b of list) {
    const ts = Number(b.time) * 1000;
    if (!Number.isFinite(ts)) continue;
    const ny = getNewYorkClockMinutes(ts);
    if (!byDay.has(ny.dateStr)) byDay.set(ny.dateStr, []);
    byDay.get(ny.dateStr).push({ ...b, nyMinutes: ny.minutes });
  }

  const dates = [...byDay.keys()].sort();
  if (dates.length === 0) return null;

  const latestDate = dates[dates.length - 1];
  const prevDate = dates.length >= 2 ? dates[dates.length - 2] : null;
  const dayBars = byDay.get(latestDate);
  const prevBars = prevDate ? byDay.get(prevDate) : [];

  const rthOpenMin = 9 * 60 + 30;
  const rthCloseMin = 16 * 60;
  const orbEndMin = rthOpenMin + Number(orbMinutes || 15);
  const ibEndMin = rthOpenMin + 60;

  const orbBars = dayBars.filter((b) => b.nyMinutes >= rthOpenMin && b.nyMinutes < orbEndMin);
  const ibBars = dayBars.filter((b) => b.nyMinutes >= rthOpenMin && b.nyMinutes < ibEndMin);
  const onBars = [
    ...prevBars.filter((b) => b.nyMinutes >= 18 * 60),
    ...dayBars.filter((b) => b.nyMinutes < rthOpenMin),
  ];
  const midnightBar = dayBars.find((b) => b.nyMinutes >= 0 && b.nyMinutes < 60);

  const highOf = (arr) => (arr.length ? Math.max(...arr.map((x) => Number(x.high))) : null);
  const lowOf = (arr) => (arr.length ? Math.min(...arr.map((x) => Number(x.low))) : null);

  const orbHigh = highOf(orbBars);
  const orbLow = lowOf(orbBars);
  const ibHigh = highOf(ibBars);
  const ibLow = lowOf(ibBars);
  const onHigh = highOf(onBars);
  const onLow = lowOf(onBars);
  const pdh = highOf(prevBars);
  const pdl = lowOf(prevBars);
  const pdc = prevBars.length ? Number(prevBars[prevBars.length - 1].close) : null;
  const midnightOpen = midnightBar ? Number(midnightBar.open) : null;

  // Value Area (70% volume profile around POC for active session bars)
  const rthBars = dayBars.filter((b) => b.nyMinutes >= rthOpenMin && b.nyMinutes <= rthCloseMin);
  const vpSource = rthBars.length >= 4 ? rthBars : dayBars;
  const valueArea = computeVolumeProfileSummary(vpSource, 36);

  // Historical ORB breakout vs fakeout rate across all days in dataset
  let orbBreakouts = 0;
  let orbFollowThrough = 0;
  let orbFakeouts = 0;
  for (const d of dates) {
    const db = byDay.get(d);
    const ob = db.filter((b) => b.nyMinutes >= rthOpenMin && b.nyMinutes < orbEndMin);
    const rest = db.filter((b) => b.nyMinutes >= orbEndMin && b.nyMinutes <= rthCloseMin);
    if (!ob.length || !rest.length) continue;
    const oh = Math.max(...ob.map((x) => x.high));
    const ol = Math.min(...ob.map((x) => x.low));
    const width = oh - ol;
    if (width <= 0) continue;
    let firstDir = null;
    for (const bar of rest) {
      if (bar.close > oh) { firstDir = 'up'; break; }
      if (bar.close < ol) { firstDir = 'down'; break; }
    }
    if (!firstDir) continue;
    orbBreakouts += 1;
    const maxAfter = Math.max(...rest.map((x) => x.high));
    const minAfter = Math.min(...rest.map((x) => x.low));
    if (firstDir === 'up') {
      if (maxAfter >= oh + width * 0.5) orbFollowThrough += 1;
      if (minAfter < ol) orbFakeouts += 1;
    } else {
      if (minAfter <= ol - width * 0.5) orbFollowThrough += 1;
      if (maxAfter > oh) orbFakeouts += 1;
    }
  }

  return {
    date: latestDate,
    orbMinutes: Number(orbMinutes || 15),
    orbHigh: orbHigh != null ? round4(orbHigh) : null,
    orbLow: orbLow != null ? round4(orbLow) : null,
    ibHigh: ibHigh != null ? round4(ibHigh) : null,
    ibLow: ibLow != null ? round4(ibLow) : null,
    onHigh: onHigh != null ? round4(onHigh) : null,
    onLow: onLow != null ? round4(onLow) : null,
    pdh: pdh != null ? round4(pdh) : null,
    pdl: pdl != null ? round4(pdl) : null,
    pdc: pdc != null ? round4(pdc) : null,
    midnightOpen: midnightOpen != null ? round4(midnightOpen) : null,
    valueArea,
    orbStats: {
      daysSampled: dates.length,
      breakoutDays: orbBreakouts,
      continuationRatePct: orbBreakouts ? round2((orbFollowThrough / orbBreakouts) * 100) : null,
      fakeoutRatePct: orbBreakouts ? round2((orbFakeouts / orbBreakouts) * 100) : null,
    },
  };
}

export function computeVolumeProfileSummary(bars, numBins = 40) {
  const list = Array.isArray(bars) ? bars : [];
  if (list.length === 0) return null;
  let minP = Infinity;
  let maxP = -Infinity;
  for (const b of list) {
    if (Number(b.low) < minP) minP = Number(b.low);
    if (Number(b.high) > maxP) maxP = Number(b.high);
  }
  if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP <= minP) return null;

  const binsCount = Math.max(8, Math.min(120, Number(numBins) || 40));
  const step = (maxP - minP) / binsCount;
  const bins = Array.from({ length: binsCount }, (_, i) => ({
    priceLow: minP + i * step,
    priceHigh: minP + (i + 1) * step,
    priceMid: minP + (i + 0.5) * step,
    volume: 0,
  }));

  let totalVol = 0;
  for (const b of list) {
    const vol = Math.max(1, Number(b.volume) || 1);
    const loIdx = Math.max(0, Math.min(binsCount - 1, Math.floor((Number(b.low) - minP) / step)));
    const hiIdx = Math.max(0, Math.min(binsCount - 1, Math.floor((Number(b.high) - minP) / step)));
    const span = hiIdx - loIdx + 1;
    const perBin = vol / span;
    for (let i = loIdx; i <= hiIdx; i++) {
      bins[i].volume += perBin;
    }
    totalVol += vol;
  }

  let pocIdx = 0;
  for (let i = 1; i < bins.length; i++) {
    if (bins[i].volume > bins[pocIdx].volume) pocIdx = i;
  }

  // Expand 70% Value Area outward from POC
  const targetVol = totalVol * 0.7;
  let accVol = bins[pocIdx].volume;
  let lo = pocIdx;
  let hi = pocIdx;
  while (accVol < targetVol && (lo > 0 || hi < bins.length - 1)) {
    const downVol = lo > 0 ? bins[lo - 1].volume : -1;
    const upVol = hi < bins.length - 1 ? bins[hi + 1].volume : -1;
    if (upVol >= downVol && hi < bins.length - 1) {
      hi += 1;
      accVol += bins[hi].volume;
    } else if (lo > 0) {
      lo -= 1;
      accVol += bins[lo].volume;
    } else {
      break;
    }
  }

  return {
    poc: round4(bins[pocIdx].priceMid),
    vah: round4(bins[hi].priceHigh),
    val: round4(bins[lo].priceLow),
    totalVolume: round2(totalVol),
    bins: bins.map((b) => ({
      price: round4(b.priceMid),
      priceLow: round4(b.priceLow),
      priceHigh: round4(b.priceHigh),
      volume: round2(b.volume),
      inValueArea: b.priceMid >= bins[lo].priceLow && b.priceMid <= bins[hi].priceHigh,
    })),
  };
}

// ---------------------------------------------------------------------------
// 3. News Event Blackout Forensics
// ---------------------------------------------------------------------------
function parseHhmmToMin(str) {
  const m = String(str || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function eventDateTimeToUtcMs(ev) {
  if (ev?.timestamp) {
    const ms = new Date(ev.timestamp).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  if (ev?.date) {
    const hhmm = String(ev.time || '12:00').slice(0, 5);
    const ms = new Date(`${ev.date}T${hhmm}:00Z`).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

export function findNewsBlackoutMatches(trades, events, windowMin = 15) {
  const tradeList = Array.isArray(trades) ? trades : [];
  const highImpact = (Array.isArray(events) ? events : []).filter(
    (e) => String(e.impact || '').toLowerCase() === 'high'
  );

  // Index high-impact events by YYYY-MM-DD (UTC) and minute of day
  const evByDate = new Map();
  for (const ev of highImpact) {
    const ms = eventDateTimeToUtcMs(ev);
    if (!ms) continue;
    const iso = new Date(ms).toISOString();
    const d = iso.slice(0, 10);
    const min = Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
    if (!evByDate.has(d)) evByDate.set(d, []);
    evByDate.get(d).push({
      id: ev.id || `${d}_${ev.title}`,
      title: ev.title || ev.event || 'High Impact News',
      currency: ev.currency || 'USD',
      date: d,
      minuteOfDay: min,
      time: iso.slice(11, 16),
    });
  }

  let newsWindowTrades = 0;
  let newsWindowPnl = 0;
  let cleanTrades = 0;
  let cleanPnl = 0;
  const byEventTitle = new Map();
  const flaggedTradeIds = [];

  for (const t of tradeList) {
    const net = tradeNetAmount(t);
    const dayEvents = evByDate.get(String(t?.date || '').slice(0, 10)) || [];
    const entryMin = parseHhmmToMin(t?.entryTime || t?.entry);
    let matched = null;
    if (entryMin != null && dayEvents.length > 0) {
      for (const ev of dayEvents) {
        if (Math.abs(entryMin - ev.minuteOfDay) <= windowMin) {
          matched = ev;
          break;
        }
      }
    }

    if (matched) {
      newsWindowTrades += 1;
      newsWindowPnl = round2(newsWindowPnl + net);
      if (t.id) flaggedTradeIds.push({ tradeId: t.id, event: matched });
      const prev = byEventTitle.get(matched.title) || { title: matched.title, currency: matched.currency, trades: 0, wins: 0, pnl: 0 };
      prev.trades += 1;
      if (net > 0) prev.wins += 1;
      prev.pnl = round2(prev.pnl + net);
      byEventTitle.set(matched.title, prev);
    } else {
      cleanTrades += 1;
      cleanPnl = round2(cleanPnl + net);
    }
  }

  return {
    windowMin,
    newsWindowTrades,
    newsWindowPnl,
    newsWindowAvgPnl: newsWindowTrades ? round2(newsWindowPnl / newsWindowTrades) : 0,
    cleanTrades,
    cleanPnl,
    cleanAvgPnl: cleanTrades ? round2(cleanPnl / cleanTrades) : 0,
    flaggedTradeIds: flaggedTradeIds.slice(0, 100),
    byEvent: [...byEventTitle.values()].sort((a, b) => a.pnl - b.pnl),
  };
}

// ---------------------------------------------------------------------------
// 4. Volatility & Market Regime Classifier
// ---------------------------------------------------------------------------
export const MARKET_REGIMES = [
  { id: 'trend_high_vol', label: 'Trend · High Vol' },
  { id: 'trend_low_vol',  label: 'Trend · Low Vol' },
  { id: 'range_high_vol', label: 'Range · High Vol' },
  { id: 'range_low_vol',  label: 'Range · Low Vol' },
];

export function classifyMarketRegimeFromBars(bars) {
  const list = Array.isArray(bars) ? bars : [];
  if (list.length < 10) {
    return { regime: 'range_low_vol', trendScore: 0, atrPct: 0, openingDriveRatio: 0 };
  }

  const trueRanges = [];
  for (let i = 1; i < list.length; i++) {
    const cur = list[i];
    const prev = list[i - 1];
    const tr = Math.max(
      Number(cur.high) - Number(cur.low),
      Math.abs(Number(cur.high) - Number(prev.close)),
      Math.abs(Number(cur.low) - Number(prev.close))
    );
    trueRanges.push(tr);
  }
  const avgTr = trueRanges.reduce((a, b) => a + b, 0) / Math.max(1, trueRanges.length);
  const firstClose = Number(list[0].open || list[0].close || 1);
  const lastClose = Number(list[list.length - 1].close || firstClose);
  const fullHigh = Math.max(...list.map((b) => Number(b.high)));
  const fullLow = Math.min(...list.map((b) => Number(b.low)));
  const totalRange = Math.max(1e-6, fullHigh - fullLow);
  const netMove = Math.abs(lastClose - firstClose);
  const efficiencyRatio = netMove / totalRange; // 0..1 directional efficiency
  const atrPct = round4((avgTr / Math.max(1e-6, firstClose)) * 100);

  const isTrending = efficiencyRatio >= 0.35;
  const isHighVol = totalRange / Math.max(1e-6, avgTr) >= 4.5 || atrPct >= 0.25;

  let regime = 'range_low_vol';
  if (isTrending && isHighVol) regime = 'trend_high_vol';
  else if (isTrending) regime = 'trend_low_vol';
  else if (isHighVol) regime = 'range_high_vol';

  return {
    regime,
    trendScore: round2(efficiencyRatio * 100),
    atrPct,
    openingDriveRatio: round2(totalRange / Math.max(1e-6, avgTr)),
  };
}

export function computeRegimePerformanceBreakdown(trades, dayRegimeMap = {}) {
  const buckets = new Map(
    MARKET_REGIMES.map((r) => [r.id, { regime: r.id, label: r.label, trades: 0, wins: 0, pnl: 0, rSum: 0, rCount: 0 }])
  );

  for (const t of Array.isArray(trades) ? trades : []) {
    const customRegime = t?.dynamic?.marketRegime || t?.marketRegime;
    const dateKey = String(t?.date || '').slice(0, 10);
    const derived = dayRegimeMap[dateKey] || null;
    const regimeId = buckets.has(customRegime)
      ? customRegime
      : buckets.has(derived)
      ? derived
      : inferTradeRegimeHeuristic(t);

    const b = buckets.get(regimeId);
    const net = tradeNetAmount(t);
    b.trades += 1;
    if (net > 0) b.wins += 1;
    b.pnl = round2(b.pnl + net);
    const r = computeRealizedR(t);
    if (r != null) {
      b.rSum += r;
      b.rCount += 1;
    }
  }

  return [...buckets.values()].map((b) => ({
    ...b,
    winRatePct: b.trades ? round2((b.wins / b.trades) * 100) : 0,
    avgR: b.rCount ? round2(b.rSum / b.rCount) : null,
  }));
}

function inferTradeRegimeHeuristic(trade) {
  const mae = Number(trade?.mae) || 0;
  const mfe = Number(trade?.mfe) || 0;
  const sl = Number(trade?.slPoints) || 0;
  const volHigh = sl > 0 ? (mae + mfe) / sl >= 2.8 : Math.abs(Number(trade?.pnl) || 0) >= 400;
  const trending = mfe > mae * 1.4;
  if (trending && volHigh) return 'trend_high_vol';
  if (trending) return 'trend_low_vol';
  if (volHigh) return 'range_high_vol';
  return 'range_low_vol';
}

// ---------------------------------------------------------------------------
// 5. Currency Strength Meter & Cross-Asset Correlation Matrix
// ---------------------------------------------------------------------------
export const MAJOR_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD'];

export function computeCurrencyStrength(pairChanges = []) {
  const scores = Object.fromEntries(MAJOR_CURRENCIES.map((c) => [c, { sum: 0, count: 0 }]));
  for (const item of Array.isArray(pairChanges) ? pairChanges : []) {
    const pair = String(item?.pair || '').toUpperCase().replace(/[^A-Z]/g, '');
    const chg = Number(item?.changePct);
    if (pair.length !== 6 || !Number.isFinite(chg)) continue;
    const base = pair.slice(0, 3);
    const quote = pair.slice(3, 6);
    if (scores[base]) {
      scores[base].sum += chg;
      scores[base].count += 1;
    }
    if (scores[quote]) {
      scores[quote].sum -= chg;
      scores[quote].count += 1;
    }
  }

  return MAJOR_CURRENCIES.map((cur) => {
    const s = scores[cur];
    const avg = s.count > 0 ? s.sum / s.count : 0;
    // Normalize into -100..+100 score assuming typical daily cross change +-1.5%
    const normalized = Math.max(-100, Math.min(100, round2((avg / 1.2) * 100)));
    return {
      currency: cur,
      avgPctChange: round4(avg),
      strengthScore: normalized,
      pairsSampled: s.count,
    };
  }).sort((a, b) => b.strengthScore - a.strengthScore);
}

export function pearsonCorrelation(arrA, arrB) {
  const n = Math.min(arrA.length, arrB.length);
  if (n < 3) return null;
  let sumA = 0, sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += arrA[i];
    sumB += arrB[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let num = 0, denA = 0, denB = 0;
  for (let i = 0; i < n; i++) {
    const da = arrA[i] - meanA;
    const db = arrB[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const denom = Math.sqrt(denA * denB);
  if (denom <= 1e-12) return 0;
  return round4(num / denom);
}

export function computeCorrelationMatrix(seriesMap = {}) {
  const symbols = Object.keys(seriesMap);
  const returnsMap = {};

  for (const sym of symbols) {
    const prices = Array.isArray(seriesMap[sym]) ? seriesMap[sym].map(Number).filter(Number.isFinite) : [];
    const rets = [];
    for (let i = 1; i < prices.length; i++) {
      if (prices[i - 1] !== 0) {
        rets.push((prices[i] - prices[i - 1]) / prices[i - 1]);
      }
    }
    returnsMap[sym] = rets;
  }

  const matrix = symbols.map((rowSym) =>
    symbols.map((colSym) => {
      if (rowSym === colSym) return 1;
      const corr = pearsonCorrelation(returnsMap[rowSym], returnsMap[colSym]);
      return corr == null ? 0 : corr;
    })
  );

  const highCorrelations = [];
  for (let i = 0; i < symbols.length; i++) {
    for (let j = i + 1; j < symbols.length; j++) {
      const c = matrix[i][j];
      if (Math.abs(c) >= 0.75) {
        highCorrelations.push({
          pairA: symbols[i],
          pairB: symbols[j],
          correlation: c,
          direction: c > 0 ? 'positive' : 'inverse',
        });
      }
    }
  }

  return {
    symbols,
    matrix,
    highCorrelations: highCorrelations.sort((a, b) => Math.abs(b.correlation) - Math.abs(a.correlation)),
  };
}

// ---------------------------------------------------------------------------
// 6. What-If Counterfactual Equity Lab
// ---------------------------------------------------------------------------
export function simulateCounterfactualEquity(trades, rules = {}) {
  const list = [...(Array.isArray(trades) ? trades : [])].sort((a, b) => {
    const da = String(a?.date || '');
    const db = String(b?.date || '');
    if (da !== db) return da.localeCompare(db);
    return String(a?.entryTime || '').localeCompare(String(b?.entryTime || ''));
  });

  const maxDailyLosses = Number(rules.stopAfterConsecutiveLosses) > 0 ? Number(rules.stopAfterConsecutiveLosses) : null;
  const maxDailyLossAmount = Number(rules.dailyLossCapAmount) > 0 ? Number(rules.dailyLossCapAmount) : null;
  const excludeTags = new Set(Array.isArray(rules.excludeBehaviorTags) ? rules.excludeBehaviorTags : []);
  const cutoffAfterMin = rules.cutoffAfterTime ? parseHhmmToMin(rules.cutoffAfterTime) : null;
  const fixedRiskAmount = Number(rules.fixedRiskPerTrade) > 0 ? Number(rules.fixedRiskPerTrade) : null;

  let actualEquity = 0;
  let simEquity = 0;
  let skippedTrades = 0;
  let skippedPnl = 0;

  let curDay = null;
  let dayLossStreak = 0;
  let daySimPnl = 0;
  let dayLocked = false;

  const curve = [];

  for (let i = 0; i < list.length; i++) {
    const t = list[i];
    const day = String(t?.date || '').slice(0, 10);
    if (day !== curDay) {
      curDay = day;
      dayLossStreak = 0;
      daySimPnl = 0;
      dayLocked = false;
    }

    const net = tradeNetAmount(t);
    actualEquity = round2(actualEquity + net);

    let skipReason = null;
    if (dayLocked) {
      skipReason = 'daily_rule_lock';
    } else {
      const tags = Array.isArray(t?.behaviorTags) ? t.behaviorTags : [];
      if (excludeTags.size > 0 && tags.some((tg) => excludeTags.has(tg))) {
        skipReason = 'excluded_behavior_tag';
      }
      const entryMin = parseHhmmToMin(t?.entryTime || t?.entry);
      if (!skipReason && cutoffAfterMin != null && entryMin != null && entryMin > cutoffAfterMin) {
        skipReason = 'after_cutoff_time';
      }
    }

    if (skipReason) {
      skippedTrades += 1;
      skippedPnl = round2(skippedPnl + net);
    } else {
      let tradeSimPnl = net;
      if (fixedRiskAmount != null) {
        const r = computeRealizedR(t);
        if (r != null) {
          tradeSimPnl = round2(r * fixedRiskAmount);
        }
      }

      simEquity = round2(simEquity + tradeSimPnl);
      daySimPnl = round2(daySimPnl + tradeSimPnl);

      if (tradeSimPnl < 0) dayLossStreak += 1;
      else if (tradeSimPnl > 0) dayLossStreak = 0;

      if (maxDailyLosses != null && dayLossStreak >= maxDailyLosses) {
        dayLocked = true;
      }
      if (maxDailyLossAmount != null && daySimPnl <= -maxDailyLossAmount) {
        dayLocked = true;
      }
    }

    curve.push({
      index: i + 1,
      date: day,
      actualEquity,
      simulatedEquity: simEquity,
      skipped: !!skipReason,
    });
  }

  return {
    totalTrades: list.length,
    simulatedTrades: list.length - skippedTrades,
    skippedTrades,
    actualFinalPnl: actualEquity,
    simulatedFinalPnl: simEquity,
    netDelta: round2(simEquity - actualEquity),
    avoidedPnl: round2(-skippedPnl),
    curve,
  };
}

// ---------------------------------------------------------------------------
// 7. Optimal Stop & Target Optimizer (MFE / MAE R-Multiple Matrix)
// ---------------------------------------------------------------------------
export function computeOptimalStopTarget(trades) {
  const eligible = (Array.isArray(trades) ? trades : []).filter((t) => {
    const sl = Number(t?.slPoints);
    const mae = Number(t?.mae);
    const mfe = Number(t?.mfe);
    return Number.isFinite(sl) && sl > 0 && Number.isFinite(mae) && Number.isFinite(mfe);
  });

  const stopMultipliers = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
  const targetRs = [1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0];

  if (eligible.length === 0) {
    return {
      sampleSize: 0,
      baselineExpectancyR: 0,
      bestCell: null,
      grid: [],
      stopMultipliers,
      targetRs,
    };
  }

  const cells = [];
  let bestCell = null;
  let baselineCell = null;

  for (const sm of stopMultipliers) {
    for (const tr of targetRs) {
      let totalR = 0;
      let wins = 0;

      for (const t of eligible) {
        const maeR = Number(t.mae) / Number(t.slPoints);
        const mfeR = Number(t.mfe) / Number(t.slPoints);
        // Conservative ordering: if MAE breaches adjusted stop, treat as -1 adjusted R
        if (maeR >= sm) {
          totalR -= 1;
        } else if (mfeR >= tr) {
          totalR += tr / sm; // normalized to 1R of the new stop width
          wins += 1;
        } else {
          // Realized R normalized to new stop width
          const realized = computeRealizedR(t);
          const norm = realized != null ? realized / sm : 0;
          totalR += norm;
          if (norm > 0) wins += 1;
        }
      }

      const expectancyR = round4(totalR / eligible.length);
      const cell = {
        stopMultiplier: sm,
        targetR: tr,
        expectancyR,
        totalR: round2(totalR),
        winRatePct: round2((wins / eligible.length) * 100),
      };
      cells.push(cell);
      if (sm === 1.0 && tr === 2.0) baselineCell = cell;
      if (!bestCell || cell.expectancyR > bestCell.expectancyR) {
        bestCell = cell;
      }
    }
  }

  return {
    sampleSize: eligible.length,
    baselineExpectancyR: baselineCell ? baselineCell.expectancyR : 0,
    bestCell,
    grid: cells,
    stopMultipliers,
    targetRs,
  };
}

// ---------------------------------------------------------------------------
// 8. Live vs Backtest Strategy Drift
// ---------------------------------------------------------------------------
function summarizeSet(trades) {
  const list = Array.isArray(trades) ? trades : [];
  if (!list.length) {
    return { count: 0, winRatePct: 0, avgR: null, expectancy: 0, netPnl: 0, commissionDragPct: 0 };
  }
  let wins = 0;
  let grossSum = 0;
  let netSum = 0;
  let commSum = 0;
  let rSum = 0;
  let rCount = 0;

  for (const t of list) {
    const gross = Number(t?.pnl) || 0;
    const comm = Math.max(0, Number(t?.commission) || 0);
    const net = round2(gross - comm);
    if (net > 0) wins += 1;
    grossSum += gross;
    netSum += net;
    commSum += comm;
    const r = computeRealizedR(t);
    if (r != null) {
      rSum += r;
      rCount += 1;
    }
  }

  return {
    count: list.length,
    winRatePct: round2((wins / list.length) * 100),
    avgR: rCount ? round2(rSum / rCount) : null,
    expectancy: round2(netSum / list.length),
    netPnl: round2(netSum),
    commissionDragPct: Math.abs(grossSum) > 0 ? round2((commSum / Math.abs(grossSum)) * 100) : 0,
  };
}

export function computeStrategyDrift(liveTrades = [], backtestTrades = [], strategies = []) {
  const stratMap = new Map((Array.isArray(strategies) ? strategies : []).map((s) => [s.id, s]));
  const ids = new Set();
  for (const t of liveTrades) if (t.strategyId) ids.add(t.strategyId);
  for (const t of backtestTrades) if (t.strategyId) ids.add(t.strategyId);

  const items = [];
  for (const sid of ids) {
    const live = summarizeSet(liveTrades.filter((t) => t.strategyId === sid));
    const bt = summarizeSet(backtestTrades.filter((t) => t.strategyId === sid));
    const strat = stratMap.get(sid);
    items.push({
      strategyId: sid,
      strategyName: strat?.name || 'Strategy',
      color: strat?.color || '#E4B45A',
      live,
      backtest: bt,
      winRateDriftPct: round2(live.winRatePct - bt.winRatePct),
      expectancyDrift: round2(live.expectancy - bt.expectancy),
      avgRDrift: live.avgR != null && bt.avgR != null ? round2(live.avgR - bt.avgR) : null,
      needsAudit: live.count >= 5 && bt.count >= 5 && (live.winRatePct - bt.winRatePct <= -10 || live.expectancy < 0 && bt.expectancy > 0),
    });
  }

  return {
    overallLive: summarizeSet(liveTrades),
    overallBacktest: summarizeSet(backtestTrades),
    strategies: items.sort((a, b) => (a.winRateDriftPct || 0) - (b.winRateDriftPct || 0)),
  };
}

// ---------------------------------------------------------------------------
// 9. Automated Tilt Forensics Engine
// ---------------------------------------------------------------------------
export function detectTiltPatterns(trades = []) {
  const list = [...(Array.isArray(trades) ? trades : [])].sort((a, b) => {
    const da = String(a?.date || '');
    const db = String(b?.date || '');
    if (da !== db) return da.localeCompare(db);
    return String(a?.entryTime || '').localeCompare(String(b?.entryTime || ''));
  });

  const qtys = list.map((t) => Number(t?.quantity)).filter((q) => Number.isFinite(q) && q > 0).sort((a, b) => a - b);
  const medianQty = qtys.length ? qtys[Math.floor(qtys.length / 2)] : null;

  const incidents = [];
  let totalTiltCost = 0;

  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1];
    const cur = list[i];
    if (String(prev.date) !== String(cur.date)) continue;

    const prevNet = tradeNetAmount(prev);
    const curNet = tradeNetAmount(cur);
    const prevExitMin = parseHhmmToMin(prev.exitTime || prev.entryTime);
    const curEntryMin = parseHhmmToMin(cur.entryTime);
    const gapMin = prevExitMin != null && curEntryMin != null ? curEntryMin - prevExitMin : null;

    const reasons = [];
    if (prevNet < 0 && gapMin != null && gapMin >= 0 && gapMin <= 5) {
      reasons.push(`Re-entered ${gapMin}m after a loss`);
    }
    if (
      prevNet < 0 &&
      medianQty != null &&
      Number(cur.quantity) >= medianQty * 1.5
    ) {
      reasons.push(`Size spike (${cur.quantity} vs median ${medianQty}) after loss`);
    }
    const tags = Array.isArray(cur.behaviorTags) ? cur.behaviorTags : [];
    if (tags.includes('revenge_trade') || tags.includes('fomo') || tags.includes('overtraded')) {
      reasons.push('Tagged emotional mistake');
    }

    if (reasons.length > 0) {
      if (curNet < 0) totalTiltCost = round2(totalTiltCost + Math.abs(curNet));
      incidents.push({
        tradeId: cur.id || null,
        date: cur.date,
        entryTime: cur.entryTime || '',
        symbol: cur.symbol || '',
        pnl: curNet,
        reasons,
      });
    }
  }

  return {
    totalIncidents: incidents.length,
    totalTiltCost,
    medianQuantity: medianQty,
    incidents: incidents.slice(-50).reverse(),
  };
}

// ---------------------------------------------------------------------------
// 10. Auto-Tagging Rule Engine & Alert Evaluator
// ---------------------------------------------------------------------------
export const AUTO_TAG_CONDITIONS = [
  'loss_streak_gte',
  'reentry_within_min',
  'qty_gt_median_mult',
  'entry_after_hhmm',
  'entry_before_hhmm',
  'hold_minutes_lt',
  'mae_gt_mfe',
  'symbol_equals',
];

export function evaluateAutoTagRules(trade, rules = [], context = {}) {
  const activeRules = (Array.isArray(rules) ? rules : []).filter((r) => r && r.enabled !== false);
  const addBehaviorTags = new Set();
  const addCustomTagIds = new Set();
  let overrideStrategyId = null;

  const entryMin = parseHhmmToMin(trade?.entryTime || trade?.entry);
  const exitMin = parseHhmmToMin(trade?.exitTime || trade?.exit);
  const holdMin = entryMin != null && exitMin != null && exitMin >= entryMin ? exitMin - entryMin : null;

  for (const rule of activeRules) {
    let matched = false;
    const val = rule.thresholdValue;

    switch (rule.conditionType) {
      case 'loss_streak_gte':
        matched = Number(context.lossStreak || 0) >= Number(val || 2);
        break;
      case 'reentry_within_min':
        matched =
          context.prevWasLoss &&
          context.minutesSinceLastExit != null &&
          context.minutesSinceLastExit >= 0 &&
          context.minutesSinceLastExit <= Number(val || 5);
        break;
      case 'qty_gt_median_mult':
        matched =
          context.medianQuantity > 0 &&
          Number(trade?.quantity) >= context.medianQuantity * Number(val || 1.5);
        break;
      case 'entry_after_hhmm': {
        const limitMin = parseHhmmToMin(val);
        matched = limitMin != null && entryMin != null && entryMin >= limitMin;
        break;
      }
      case 'entry_before_hhmm': {
        const limitMin = parseHhmmToMin(val);
        matched = limitMin != null && entryMin != null && entryMin <= limitMin;
        break;
      }
      case 'hold_minutes_lt':
        matched = holdMin != null && holdMin < Number(val || 2);
        break;
      case 'mae_gt_mfe':
        matched =
          Number(trade?.mae) > 0 &&
          Number(trade?.mfe) >= 0 &&
          Number(trade.mae) > Number(trade.mfe) * Number(val || 1);
        break;
      case 'symbol_equals':
        matched =
          String(trade?.symbol || '').toUpperCase() === String(val || '').trim().toUpperCase();
        break;
      default:
        break;
    }

    if (matched) {
      if (rule.assignBehaviorTag) addBehaviorTags.add(rule.assignBehaviorTag);
      if (rule.assignCustomTagId) addCustomTagIds.add(rule.assignCustomTagId);
      if (rule.assignStrategyId && !trade?.strategyId) overrideStrategyId = rule.assignStrategyId;
    }
  }

  return {
    behaviorTags: [...addBehaviorTags],
    customTagIds: [...addCustomTagIds],
    strategyId: overrideStrategyId,
  };
}

export function evaluatePriceIndicatorAlert(rule, marketState = {}) {
  if (!rule || rule.enabled === false) return false;
  const price = Number(marketState.price);
  const prevPrice = Number(marketState.prevPrice);
  const target = Number(rule.threshold);

  switch (rule.conditionType) {
    case 'price_above':
      return Number.isFinite(price) && Number.isFinite(target) && price >= target;
    case 'price_below':
      return Number.isFinite(price) && Number.isFinite(target) && price <= target;
    case 'price_cross_above':
      return (
        Number.isFinite(price) &&
        Number.isFinite(prevPrice) &&
        Number.isFinite(target) &&
        prevPrice < target &&
        price >= target
      );
    case 'price_cross_below':
      return (
        Number.isFinite(price) &&
        Number.isFinite(prevPrice) &&
        Number.isFinite(target) &&
        prevPrice > target &&
        price <= target
      );
    case 'rsi_above':
      return Number.isFinite(marketState.rsi) && Number.isFinite(target) && marketState.rsi >= target;
    case 'rsi_below':
      return Number.isFinite(marketState.rsi) && Number.isFinite(target) && marketState.rsi <= target;
    case 'vwap_cross_above':
      return (
        Number.isFinite(price) &&
        Number.isFinite(marketState.vwap) &&
        price >= Number(marketState.vwap) &&
        (Number.isFinite(prevPrice) ? prevPrice < Number(marketState.vwap) : true)
      );
    case 'vwap_cross_below':
      return (
        Number.isFinite(price) &&
        Number.isFinite(marketState.vwap) &&
        price <= Number(marketState.vwap) &&
        (Number.isFinite(prevPrice) ? prevPrice > Number(marketState.vwap) : true)
      );
    case 'gex_touch':
      return (
        Number.isFinite(price) &&
        Number.isFinite(target) &&
        Math.abs(price - target) <= Math.max(0.25, Number(rule.tolerance || 2))
      );
    case 'daily_loss_pct_gte':
      return Number.isFinite(marketState.dailyLossPct) && Number.isFinite(target) && marketState.dailyLossPct >= target;
    case 'news_blackout_mins_lte':
      return Number.isFinite(marketState.minutesToHighImpactNews) && Number.isFinite(target) && marketState.minutesToHighImpactNews <= target;
    default:
      return false;
  }
}
