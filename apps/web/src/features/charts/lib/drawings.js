import { dashPattern } from './colorUtil';
import { computeVolumeProfileSummary } from '@mavrix/shared';

// Drawing tools + canvas primitives for lightweight-charts v5.
//
// COORDINATE RULE (the cause of the "can't grab it" bug):
// every pixel value in this file is a CSS / media pixel. Never multiply by
// window.devicePixelRatio and never multiply times by 1000 (chart time is SECONDS).
//
// Drawings are stored as { id, type, color, pts: [{ t, p }] } where `t` is a
// UTC unix-second timestamp (display offset removed, so drawings survive a
// timezone change) and `p` is a price. Times beyond the last bar are allowed:
// they are mapped through a fractional bar index, so drawings extend into the
// empty space on the right just like on TradingView.

export const TOOLS = [
  { id: 'cursor', label: 'Cursor', key: 'Esc', pts: 0 },
  { id: 'hline', label: 'Horizontal line', key: 'H', pts: 1 },
  { id: 'trend', label: 'Trend line', key: 'L', pts: 2 },
  { id: 'ray', label: 'Ray', key: 'Y', pts: 2 },
  { id: 'channel', label: 'Parallel channel', key: 'C', pts: 3 },
  { id: 'pitchfork', label: 'Andrews pitchfork', key: 'K', pts: 3 },
  { id: 'rect', label: 'Rectangle', key: 'B', pts: 2 },
  { id: 'fib', label: 'Fib retracement', key: 'G', pts: 2 },
  { id: 'frvp', label: 'Fixed-Range Volume Profile', key: 'V', pts: 2 },
  { id: 'rr', label: 'Risk / reward', key: 'P', pts: 2 },
  { id: 'callout', label: 'Text callout', key: 'T', pts: 2 },
  { id: 'brush', label: 'Freehand brush', key: 'D', pts: 0 },
  { id: 'measure', label: 'Measure', key: 'M', pts: 2 },
];

// Click-to-place position tools (not shown in the rail; hosts such as the
// backtester arm them from their own Long / Short buttons). One click sets the
// entry; stop and target get sensible default distances and are then dragged.
export const POSITION_TOOLS = {
  rrLong: { id: 'rrLong', label: 'Long position', key: '', pts: 1, side: 'long' },
  rrShort: { id: 'rrShort', label: 'Short position', key: '', pts: 1, side: 'short' },
};

export const TOOL_BY_ID = {
  ...Object.fromEntries(TOOLS.map((t) => [t.id, t])),
  ...POSITION_TOOLS,
};

export const TOOL_HINTS = {
  hline: 'Click a price level.',
  trend: 'Click the start, then the end.',
  ray: 'Click the start, then a second point.',
  channel: 'Click start, end of trendline, then channel width.',
  pitchfork: 'Click anchor pivot A, then swing B and swing C.',
  rect: 'Click one corner, then the opposite corner.',
  fib: 'Click the swing start, then the swing end.',
  frvp: 'Click start bar, then end bar for Fixed-Range Volume Profile.',
  rr: 'Click the entry, then the stop. Drag the target to adjust.',
  rrLong: 'Click the entry price. Drag the stop and target to adjust.',
  rrShort: 'Click the entry price. Drag the stop and target to adjust.',
  callout: 'Click target bar/price, then click where to place the note.',
  brush: 'Click and drag to draw freehand on the chart.',
  measure: 'Click a start point, move, then click to finish.',
};

export const DRAW_COLORS = ['#E4B45A', '#4DA6FF', '#B388FF', '#18D49E', '#F45866', '#EEF0F5'];

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

// Levels offered in the settings dialog (the first seven are on by default).
export const FIB_PRESET = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618, 2, 2.618, 3.618, 4.236];

// Enabled fib levels of a drawing: [{ v, color? }] — falls back to the classic seven.
export function fibLevelsOf(d) {
  const custom = d?.style?.fibLevels;
  if (Array.isArray(custom) && custom.length) return custom.filter((l) => l.on !== false);
  return FIB_LEVELS.map((v) => ({ v }));
}

export const INTERVAL_SECONDS = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };

export const tNum = (t) => (typeof t === 'number' ? t : Date.parse(`${t}T00:00:00Z`) / 1000);

export const newId = () => Math.random().toString(36).slice(2, 10);

/* ----------------------- time <-> fractional bar index ---------------------- */
export function buildIndex(bars, interval) {
  const times = bars.map((b) => tNum(b.time));
  const n = times.length;
  let step = INTERVAL_SECONDS[interval] || 60;
  if (n > 2) {
    const diffs = [];
    for (let i = Math.max(1, n - 60); i < n; i++) diffs.push(times[i] - times[i - 1]);
    diffs.sort((a, b) => a - b);
    const med = diffs[Math.floor(diffs.length / 2)];
    if (med > 0) step = med;
  }
  const lower = (sec) => {
    let lo = 0, hi = n - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] <= sec) { ans = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  };
  return {
    length: n,
    step,
    toIdx(sec) {
      if (!n) return 0;
      if (sec >= times[n - 1]) return n - 1 + (sec - times[n - 1]) / step;
      if (sec <= times[0]) return (sec - times[0]) / step;
      const i = lower(sec);
      const span = times[i + 1] - times[i];
      return i + (span > 0 ? (sec - times[i]) / span : 0);
    },
    toSec(idx) {
      if (!n) return 0;
      if (idx >= n - 1) return times[n - 1] + (idx - (n - 1)) * step;
      if (idx <= 0) return times[0] + idx * step;
      const i = Math.floor(idx);
      return times[i] + (times[i + 1] - times[i]) * (idx - i);
    },
  };
}

/* --------------------------------- helpers --------------------------------- */
const fmtP = (n, prec = 2) => Number(n).toLocaleString('en-US', { minimumFractionDigits: prec, maximumFractionDigits: prec });

export function fmtDur(sec) {
  if (!sec) return '0m';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, (m || (!d && !h)) && `${m}m`].filter(Boolean).join(' ');
}

function withAlpha(color, a) {
  if (color.startsWith('#') && color.length === 7) {
    const r = parseInt(color.slice(1, 3), 16), g = parseInt(color.slice(3, 5), 16), b = parseInt(color.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${a})`;
  }
  return color;
}

function distToSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function pill(ctx, text, x, y, { fg = '#060709', bg = '#E4B45A', align = 'left' } = {}) {
  ctx.font = "600 10.5px 'JetBrains Mono', monospace";
  const w = ctx.measureText(text).width + 12;
  const h = 18;
  const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(left, y - h / 2, w, h, 5);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, left + 6, y + 0.5);
}

/* ------------------------ geometry for one drawing ------------------------- */
// Resolves a drawing into pixel space. Returns null if it can't be placed.
function resolve(d, env) {
  const { X, Y, W } = env;
  if (d.type === 'brush') {
    const raw = d.strokePts || d.pts || [];
    if (!raw.length) return null;
    const stroke = raw.map((q) => ({ x: X(q.t), y: Y(q.p), t: q.t, p: q.p })).filter((q) => q.x != null && q.y != null);
    if (stroke.length < 2) return null;
    return { px: [stroke[0], stroke[stroke.length - 1]], stroke, W };
  }
  const pts = d.cursor ? [...(d.pts || []), d.cursor] : (d.pts || []);
  if (!pts.length) return null;
  const px = pts.map((q) => ({ x: X(q.t), y: Y(q.p), t: q.t, p: q.p }));
  if (px.some((q) => q.x == null || q.y == null)) return null;
  return { px, W };
}

function rrParts(a, b, c) {
  // a = entry, b = stop, c = target (optional). Legacy 2-point drawings mirror the stop at 2R.
  const risk = a.p - b.p;
  const long = c ? (risk !== 0 ? risk > 0 : c.p > a.p) : risk > 0;
  const target = c ? c.p : a.p + risk * 2;
  const reward = Math.abs(target - a.p);
  const rAbs = Math.abs(risk);
  return { long, risk: rAbs, reward, target, rr: rAbs > 0 ? reward / rAbs : 0 };
}

// Keeps a 3-point position coherent after an anchor drag:
// the target always sits on the profit side of the entry; flipping the stop flips the side.
export function rrNormalize(pts, moved) {
  if (!pts || pts.length < 3) return pts;
  const [e, s, t] = pts;
  const long = e.p !== s.p ? e.p > s.p : t.p > e.p;
  const dir = long ? 1 : -1;
  const min = Math.max(Math.abs(e.p - s.p) * 0.05, 1e-9);
  let tp = t.p;
  if (moved === 2) {
    if ((tp - e.p) * dir < min) tp = e.p + dir * min;
  } else {
    tp = e.p + dir * Math.max(Math.abs(tp - e.p), min);
  }
  return [e, s, { t: t.t, p: tp }];
}


/* --------------------------------- drawing --------------------------------- */
// Every drawing can carry `style` (see the settings dialog):
//   width, dash ('solid'|'dashed'|'dotted'), fillOpacity, label (bool), extendLeft / extendRight,
//   fibLevels [{ v, on, color }], fibPrices, fibPercent, fibTrend,
//   rr: profitColor / lossColor / entryColor / alwaysLabels, measure: upColor / downColor.
function drawOne(ctx, d, env, { selected = false, ghost = false, hovered = false } = {}) {
  const g = resolve(d, env);
  if (!g) return;
  const { px, W } = g;
  const { H, prec, Y } = env;
  const color = d.color || '#E4B45A';
  const st = d.style || {};
  const a = px[0];
  const b = px[1] || null;
  const lw = (def) => (st.width != null ? st.width : def) + (selected ? 0.5 : 0);
  const dash = (def = 'solid') => dashPattern(st.dash || def, lw(1.5));
  const fillA = (def) => (st.fillOpacity != null ? st.fillOpacity : def);
  ctx.save();
  ctx.lineWidth = lw(1.5);
  ctx.strokeStyle = ghost ? withAlpha(color, 0.7) : color;
  ctx.fillStyle = color;
  ctx.setLineDash(dash());

  const handle = (q) => {
    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = '#0B0D12';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  };

  // Label summarising a two-point move (used by trend line + measure).
  const moveText = (p1, p2) => {
    const dp = p2.p - p1.p;
    const pct = p1.p ? (dp / p1.p) * 100 : 0;
    const bars = Math.abs(Math.round(env.toIdx(p2.t) - env.toIdx(p1.t)));
    return `${dp >= 0 ? '+' : ''}${fmtP(dp, prec)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${bars} bars · ${fmtDur(Math.abs(p2.t - p1.t))}`;
  };

  if (d.type === 'hline') {
    ctx.beginPath(); ctx.moveTo(0, a.y); ctx.lineTo(W, a.y); ctx.stroke();
    if (st.label !== false) pill(ctx, fmtP(a.p, prec), W - 6, a.y, { bg: color, align: 'right' });
    if (selected) handle({ x: W * 0.5, y: a.y });
  } else if (d.type === 'trend' && b) {
    let x1 = a.x, y1 = a.y, x2 = b.x, y2 = b.y;
    const dx = b.x - a.x, dy = b.y - a.y;
    if ((st.extendLeft || st.extendRight) && Math.abs(dx) > 0.5) {
      const slope = dy / dx;
      const [lx, rx] = a.x <= b.x ? [a, b] : [b, a];
      const yAt = (x) => lx.y + slope * (x - lx.x);
      x1 = st.extendLeft ? -W : lx.x; y1 = yAt(x1);
      x2 = st.extendRight ? W * 3 : rx.x; y2 = yAt(x2);
    }
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    if (selected || ghost) { handle(a); handle(b); }
    if (st.label) pill(ctx, moveText(d.pts[0], d.pts[1] || d.cursor || d.pts[0]), (a.x + b.x) / 2, Math.min(a.y, b.y) - 14, { bg: b.p >= a.p ? '#18D49E' : '#F45866', align: 'center' });
  } else if (d.type === 'ray' && b) {
    let dx = b.x - a.x;
    const dy = b.y - a.y;
    if (dx === 0 && dy === 0) dx = 1;
    const adx = Math.max(Math.abs(dx), 0.5);
    const ext = (W * 2 + Math.abs(a.x)) / adx;
    const ex = a.x + Math.sign(dx || 1) * adx * ext;
    const ey = a.y + (dy / (dx || 1)) * (ex - a.x);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(ex, ey); ctx.stroke();
    if (selected || ghost) { handle(a); handle(b); }
  } else if (d.type === 'rect' && b) {
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    ctx.fillStyle = withAlpha(color, fillA(0.1));
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    if (selected) { handle(a); handle(b); }
  } else if (d.type === 'fib' && b) {
    const left = Math.min(a.x, b.x);
    const levels = fibLevelsOf(d);
    const ordered = [...levels].sort((p, q) => p.v - q.v);
    let prevY = null;
    ordered.forEach((lvl, i) => {
      const price = b.p - (b.p - a.p) * lvl.v;
      const y = Y(price);
      if (y == null) return;
      const lc = lvl.color || color;
      if (prevY != null) {
        ctx.fillStyle = withAlpha(lc, fillA(i % 2 ? 0.05 : 0.09));
        ctx.fillRect(left, Math.min(prevY, y), Math.max(W - left, 0), Math.abs(y - prevY));
      }
      prevY = y;
      const edge = lvl.v === 0 || lvl.v === 1;
      ctx.strokeStyle = withAlpha(lc, edge ? 0.95 : 0.6);
      ctx.lineWidth = st.width != null ? st.width : 1;
      ctx.setLineDash(st.dash ? dashPattern(st.dash, ctx.lineWidth) : edge ? [] : [5, 4]);
      ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(W, y); ctx.stroke();
      ctx.setLineDash([]);
      if (st.label !== false) {
        const parts = [`${lvl.v}`];
        if (st.fibPercent) parts[0] = `${(lvl.v * 100).toFixed(1)}%`;
        if (st.fibPrices !== false) parts.push(`(${fmtP(price, prec)})`);
        ctx.font = "600 10px 'JetBrains Mono', monospace";
        ctx.fillStyle = withAlpha(lc, 0.95);
        ctx.textBaseline = 'bottom';
        ctx.textAlign = 'left';
        ctx.fillText(parts.join(' '), left + 6, y - 3);
      }
    });
    if (st.fibTrend !== false) {
      ctx.strokeStyle = withAlpha(color, 0.5);
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (selected) { handle(a); handle(b); }
  } else if (d.type === 'rr' && b) {
    const c3 = px[2] || null;
    const { long, risk, reward, target, rr } = rrParts(a, b, c3 ? { p: c3.p } : null);
    const yT = c3 ? c3.y : Y(target);
    if (yT == null) { ctx.restore(); return; }
    const win = st.profitColor || '#18D49E';
    const loss = st.lossColor || '#F45866';
    const entry = st.entryColor || '#EEF0F5';
    const left = c3 ? a.x : Math.min(a.x, b.x);
    const right = c3 ? Math.max(b.x, left + 70) : Math.max(Math.max(a.x, b.x), left + 70);
    const w = right - left;
    const active = selected || hovered || ghost;
    const fa = fillA(0.14) * (active ? 1.4 : 1);
    ctx.fillStyle = withAlpha(win, Math.min(fa, 0.6));
    ctx.fillRect(left, Math.min(a.y, yT), w, Math.abs(yT - a.y));
    ctx.fillStyle = withAlpha(loss, Math.min(fa, 0.6));
    ctx.fillRect(left, Math.min(a.y, b.y), w, Math.abs(b.y - a.y));
    ctx.setLineDash(dashPattern(st.dash));
    ctx.lineWidth = lw(1.5) + (active ? 0.5 : 0);
    ctx.strokeStyle = win; ctx.beginPath(); ctx.moveTo(left, yT); ctx.lineTo(right, yT); ctx.stroke();
    ctx.strokeStyle = loss; ctx.beginPath(); ctx.moveTo(left, b.y); ctx.lineTo(right, b.y); ctx.stroke();
    ctx.strokeStyle = entry; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(left, a.y); ctx.lineTo(right, a.y); ctx.stroke(); ctx.setLineDash([]);

    // Details (side, R:R, SL / TP distances) only while hovering or selected — or when pinned in settings.
    if (active || st.alwaysLabels) {
      const pct = (v) => (a.p ? `${((v / a.p) * 100).toFixed(2)}%` : '');
      pill(ctx, `${long ? 'Long' : 'Short'} · R:R 1:${rr.toFixed(2)}`, left + 6, a.y - 12, { bg: 'rgba(11,13,18,.94)', fg: '#EEF0F5' });
      pill(ctx, `TP ${fmtP(target, prec)} · +${fmtP(reward, prec)} (${pct(reward)})`, right - 4, yT + (long ? 12 : -12), { bg: win, align: 'right' });
      pill(ctx, `SL ${fmtP(b.p, prec)} · −${fmtP(risk, prec)} (${pct(risk)})`, right - 4, b.y + (long ? -12 : 12), { bg: loss, align: 'right' });
    }
    if (selected) { handle({ x: left, y: a.y }); handle({ x: left, y: b.y }); if (c3) handle({ x: left, y: c3.y }); }
  } else if (d.type === 'measure' && b) {
    const up = b.p >= a.p;
    const c = up ? (st.upColor || '#18D49E') : (st.downColor || '#F45866');
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    ctx.fillStyle = withAlpha(c, fillA(0.12));
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = withAlpha(c, 0.7);
    ctx.lineWidth = 1;
    ctx.setLineDash(dashPattern(st.dash || 'dashed', 1));
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    ctx.strokeStyle = c;
    ctx.lineWidth = lw(1.5);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    if (st.label !== false) pill(ctx, moveText(d.pts[0], d.pts[1] || d.cursor || d.pts[0]), x + w / 2, Math.max(16, y - 14), { bg: c, align: 'center' });
  } else if (d.type === 'channel' && b) {
    const c3 = px[2] || b;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const slope = Math.abs(dx) > 0.5 ? dy / dx : 0;
    const baseAtC = a.y + slope * (c3.x - a.x);
    const offY = c3.y - baseAtC;
    const a2 = { x: a.x, y: a.y + offY };
    const b2 = { x: b.x, y: b.y + offY };
    ctx.fillStyle = withAlpha(color, fillA(0.1));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(b2.x, b2.y);
    ctx.lineTo(a2.x, a2.y);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(a2.x, a2.y); ctx.lineTo(b2.x, b2.y); ctx.stroke();
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = withAlpha(color, 0.55);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y + offY / 2);
    ctx.lineTo(b.x, b.y + offY / 2);
    ctx.stroke();
    ctx.restore();
    if (selected || ghost) { handle(a); handle(b); if (px[2]) handle(c3); }
  } else if (d.type === 'pitchfork' && b) {
    const c3 = px[2] || b;
    const mid = { x: (b.x + c3.x) / 2, y: (b.y + c3.y) / 2 };
    const vx = mid.x - a.x;
    const vy = mid.y - a.y;
    const scale = Math.max(1.5, (W + Math.abs(a.x)) / Math.max(Math.abs(vx), 12));
    const extendRay = (origin) => ({ x: origin.x + vx * scale, y: origin.y + vy * scale });
    const mEnd = extendRay(a);
    const bEnd = extendRay(b);
    const cEnd = extendRay(c3);
    ctx.fillStyle = withAlpha(color, fillA(0.06));
    ctx.beginPath();
    ctx.moveTo(b.x, b.y); ctx.lineTo(bEnd.x, bEnd.y);
    ctx.lineTo(cEnd.x, cEnd.y); ctx.lineTo(c3.x, c3.y);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(c3.x, c3.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mEnd.x, mEnd.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(bEnd.x, bEnd.y); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c3.x, c3.y); ctx.lineTo(cEnd.x, cEnd.y); ctx.stroke();
    if (selected || ghost) { handle(a); handle(b); if (px[2]) handle(c3); }
  } else if (d.type === 'callout' && b) {
    const text = String(st.text || 'Key Note').trim() || 'Note';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(a.x, a.y, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.font = "600 11px 'Plus Jakarta Sans', sans-serif";
    const tw = Math.max(54, ctx.measureText(text).width + 18);
    const th = 24;
    const bx = b.x - tw / 2;
    const by = b.y - th / 2;
    ctx.fillStyle = 'rgba(11,13,18,.94)';
    ctx.strokeStyle = color;
    ctx.lineWidth = lw(1.2);
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, th, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#EEF0F5';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(text, b.x, b.y + 0.5);
    ctx.restore();
    if (selected || ghost) { handle(a); handle(b); }
  } else if (d.type === 'brush' && g.stroke?.length >= 2) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(g.stroke[0].x, g.stroke[0].y);
    for (let i = 1; i < g.stroke.length; i++) ctx.lineTo(g.stroke[i].x, g.stroke[i].y);
    ctx.stroke();
    ctx.restore();
    if (selected) { handle(g.stroke[0]); handle(g.stroke[g.stroke.length - 1]); }
  } else if (d.type === 'frvp' && b) {
    const x1 = Math.min(a.x, b.x);
    const x2 = Math.max(a.x, b.x);
    const boxW = Math.max(18, x2 - x1);
    const p1 = d.pts[0];
    const p2 = d.pts[1] || d.cursor || d.pts[0];
    const tMin = Math.min(p1.t, p2.t) + (env.offset || 0);
    const tMax = Math.max(p1.t, p2.t) + (env.offset || 0);
    const rangeBars = (env.bars || []).filter((bar) => {
      const bt = tNum(bar.time);
      return bt >= tMin && bt <= tMax;
    });

    ctx.save();
    ctx.fillStyle = withAlpha(color, fillA(0.06));
    ctx.fillRect(x1, 0, boxW, H);
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = withAlpha(color, 0.45);
    ctx.beginPath();
    ctx.moveTo(x1, 0); ctx.lineTo(x1, H);
    ctx.moveTo(x2, 0); ctx.lineTo(x2, H);
    ctx.stroke();
    ctx.setLineDash([]);

    const vp = rangeBars.length >= 2 ? computeVolumeProfileSummary(rangeBars, 26) : null;
    if (vp && vp.bins?.length) {
      const maxVol = Math.max(1e-9, ...vp.bins.map((bin) => bin.volume));
      const maxBarW = Math.max(14, boxW * 0.86);
      for (const bin of vp.bins) {
        const yTop = Y(bin.priceHigh);
        const yBot = Y(bin.priceLow);
        if (yTop == null || yBot == null) continue;
        const bh = Math.max(2, Math.abs(yBot - yTop) - 1);
        const by = Math.min(yTop, yBot);
        const bw = (bin.volume / maxVol) * maxBarW;
        ctx.fillStyle = bin.inValueArea ? 'rgba(77, 166, 255, 0.36)' : 'rgba(148, 156, 171, 0.16)';
        ctx.fillRect(x1, by, bw, bh);
      }
      const keyLevels = [
        { price: vp.poc, c: '#E4B45A', lbl: `POC ${fmtP(vp.poc, prec)}`, dashArr: [] },
        { price: vp.vah, c: '#18D49E', lbl: `VAH ${fmtP(vp.vah, prec)}`, dashArr: [3, 3] },
        { price: vp.val, c: '#F45866', lbl: `VAL ${fmtP(vp.val, prec)}`, dashArr: [3, 3] },
      ];
      for (const kl of keyLevels) {
        const ky = Y(kl.price);
        if (ky == null) continue;
        ctx.strokeStyle = kl.c;
        ctx.lineWidth = 1.25;
        ctx.setLineDash(kl.dashArr);
        ctx.beginPath(); ctx.moveTo(x1, ky); ctx.lineTo(x2, ky); ctx.stroke();
        ctx.setLineDash([]);
        if (selected || hovered || kl.lbl.startsWith('POC')) {
          pill(ctx, kl.lbl, x1 + 4, ky - 10, { bg: 'rgba(11,13,18,.9)', fg: kl.c });
        }
      }
    } else {
      pill(ctx, 'FRVP (select >=2 bars)', x1 + boxW / 2, Math.min(a.y, b.y), { bg: 'rgba(11,13,18,.9)', fg: color, align: 'center' });
    }
    ctx.restore();
    if (selected || ghost) { handle(a); handle(b); }
  }
  ctx.restore();
  void H;
}

/* ------------------------------ hit-testing -------------------------------- */
function hit(d, px, py, env) {
  if (d.hidden) return false;
  const g = resolve(d, env);
  if (!g) return false;
  const { px: q, W } = g;
  const a = q[0], b = q[1];
  const T = 7;
  switch (d.type) {
    case 'hline': return Math.abs(py - a.y) <= T;
    case 'trend': return !!b && distToSeg(px, py, a.x, a.y, b.x, b.y) <= T;
    case 'ray': {
      if (!b) return false;
      const dx = b.x - a.x, dy = b.y - a.y;
      const adx = Math.max(Math.abs(dx), 0.5);
      const k = (W * 2 + Math.abs(a.x)) / adx;
      return distToSeg(px, py, a.x, a.y, a.x + dx * k, a.y + dy * k) <= T;
    }
    case 'channel': {
      if (!b) return false;
      const c3 = q[2] || b;
      const dx = b.x - a.x, dy = b.y - a.y;
      const slope = Math.abs(dx) > 0.5 ? dy / dx : 0;
      const offY = c3.y - (a.y + slope * (c3.x - a.x));
      return (
        distToSeg(px, py, a.x, a.y, b.x, b.y) <= T ||
        distToSeg(px, py, a.x, a.y + offY, b.x, b.y + offY) <= T
      );
    }
    case 'pitchfork': {
      if (!b || !q[2]) return false;
      const c3 = q[2];
      const mid = { x: (b.x + c3.x) / 2, y: (b.y + c3.y) / 2 };
      const vx = mid.x - a.x, vy = mid.y - a.y;
      const scale = Math.max(1.5, (W + Math.abs(a.x)) / Math.max(Math.abs(vx), 12));
      return (
        distToSeg(px, py, b.x, b.y, c3.x, c3.y) <= T ||
        distToSeg(px, py, a.x, a.y, a.x + vx * scale, a.y + vy * scale) <= T ||
        distToSeg(px, py, b.x, b.y, b.x + vx * scale, b.y + vy * scale) <= T ||
        distToSeg(px, py, c3.x, c3.y, c3.x + vx * scale, c3.y + vy * scale) <= T
      );
    }
    case 'callout': {
      if (!b) return false;
      return distToSeg(px, py, a.x, a.y, b.x, b.y) <= T || (Math.abs(px - b.x) <= 55 && Math.abs(py - b.y) <= 18);
    }
    case 'brush': {
      const s = g.stroke || [];
      for (let i = 1; i < s.length; i++) {
        if (distToSeg(px, py, s[i - 1].x, s[i - 1].y, s[i].x, s[i].y) <= T + 2) return true;
      }
      return false;
    }
    case 'frvp': {
      if (!b) return false;
      const x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x);
      return px >= x1 - T && px <= x2 + T;
    }
    case 'rect': {
      if (!b) return false;
      const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
      return px >= x - T && px <= x + w + T && py >= y - T && py <= y + h + T;
    }
    case 'fib': {
      if (!b) return false;
      const left = Math.min(a.x, b.x);
      if (px < left - T) return false;
      return fibLevelsOf(d).some((l) => {
        const y = env.Y(b.p - (b.p - a.p) * l.v);
        return y != null && Math.abs(py - y) <= T;
      });
    }
    case 'rr': {
      if (!b) return false;
      const c3 = q[2] || null;
      const yT = c3 ? c3.y : env.Y(rrParts(a, b).target);
      const left = c3 ? a.x : Math.min(a.x, b.x);
      const right = c3 ? Math.max(b.x, left + 70) : Math.max(Math.max(a.x, b.x), left + 70);
      const top = Math.min(a.y, b.y, yT ?? a.y), bot = Math.max(a.y, b.y, yT ?? a.y);
      return px >= left - T && px <= right + T && py >= top - T && py <= bot + T;
    }
    default: return false;
  }
}

// Draggable anchor handles for a drawing, in pixel space. `i` is the index into d.pts.
function handlePoints(d, env) {
  if (d.hidden) return [];
  const g = resolve(d, env);
  if (!g) return [];
  const { px: q, W } = g;
  const a = q[0], b = q[1];
  if (d.type === 'hline') return [{ x: W * 0.5, y: a.y, i: 0 }];
  if (d.type === 'brush') return [];
  if (!b) return [];
  if ((d.type === 'channel' || d.type === 'pitchfork') && q[2]) {
    return [{ x: a.x, y: a.y, i: 0 }, { x: b.x, y: b.y, i: 1 }, { x: q[2].x, y: q[2].y, i: 2 }];
  }
  if (d.type === 'rr') {
    const c3 = q[2] || null;
    const left = c3 ? a.x : Math.min(a.x, b.x);
    const hs = [{ x: left, y: a.y, i: 0 }, { x: left, y: b.y, i: 1 }];
    if (c3) hs.push({ x: left, y: c3.y, i: 2 });
    return hs;
  }
  return [{ x: a.x, y: a.y, i: 0 }, { x: b.x, y: b.y, i: 1 }];
}

/* -------------------------- series primitives ----------------------------- */
// getState() => { index, offset, drawings, draft, selectedId, precision }
export class DrawingsPrimitive {
  constructor(getState) {
    this._get = getState;
    this._chart = null;
    this._series = null;
    this._req = null;
    this._hoverId = null;
    this._size = null;
    this._onMove = (p) => {
      if (!this._chart || !this._series) return;
      let id = null;
      if (p?.point && this._size) {
        const st = this._get();
        if (st?.index?.length && !st.draft) id = this.hit(p.point.x, p.point.y, this._size);
      }
      if (id !== this._hoverId) { this._hoverId = id; if (this._chart && this._series) this._req?.(); }
    };
    this._view = { zOrder: () => 'top', renderer: () => ({ draw: (t) => this._draw(t) }) };
  }
  attached({ chart, series, requestUpdate }) {
    this._chart = chart; this._series = series; this._req = requestUpdate;
    chart.subscribeCrosshairMove(this._onMove);
  }
  detached() {
    try { this._chart?.unsubscribeCrosshairMove(this._onMove); } catch { /* chart already gone */ }
    this._chart = null; this._series = null; this._req = null; this._hoverId = null;
  }
  updateAllViews() {}
  paneViews() { return [this._view]; }
  redraw() { if (this._chart && this._series) this._req?.(); }

  _env(W, H) {
    const st = this._get();
    const ts = this._chart.timeScale();
    const series = this._series;
    const toIdx = (t) => st.index.toIdx(t + st.offset);
    return {
      W, H, prec: st.precision ?? 2, toIdx,
      offset: st.offset || 0,
      bars: st.bars || [],
      X: (t) => ts.logicalToCoordinate(toIdx(t)),
      Y: (p) => series.priceToCoordinate(p),
    };
  }

  _draw(target) {
    if (!this._chart || !this._series) return;
    const st = this._get();
    if (!st?.index?.length) return;
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      this._size = { width: mediaSize.width, height: mediaSize.height };
      const env = this._env(mediaSize.width, mediaSize.height);
      for (const d of st.drawings || []) {
        if (d.hidden) continue;
        drawOne(ctx, d, env, { selected: d.id === st.selectedId, hovered: d.id === this._hoverId });
      }
      if (st.draft) drawOne(ctx, st.draft, env, { ghost: true });
    });
  }

  // Anchor handle of the SELECTED drawing under (x, y), or null.
  // x, y are CSS pixels relative to the chart container (same space the drawing is painted in).
  hitHandle(x, y, size, radius = 9) {
    if (!this._chart || !this._series) return null;
    const st = this._get();
    if (!st?.index?.length || !st.selectedId) return null;
    const d = (st.drawings || []).find((v) => v.id === st.selectedId);
    if (!d) return null;
    const env = this._env(size.width, size.height);
    let best = null, bd = radius;
    for (const h of handlePoints(d, env)) {
      const dist = Math.hypot(h.x - x, h.y - y);
      if (dist <= bd) { bd = dist; best = h.i; }
    }
    return best == null ? null : { id: d.id, index: best };
  }

  // Hit-test for drawings under (x, y), or null. CSS pixels.
  hit(x, y, size) {
    if (!this._chart || !this._series) return null;
    const st = this._get();
    if (!st?.index?.length) return null;
    const env = this._env(size.width, size.height);
    const list = st.drawings || [];
    for (let i = list.length - 1; i >= 0; i--) if (hit(list[i], x, y, env)) return list[i].id;
    return null;
  }
}

// Trade lines for journal trades, OPEN positions and PENDING orders.
//
//  * Open / pending trades: entry line + SL line + TP line stretching to the right edge.
//    The SL and TP lines are DRAGGABLE. Drop = save.
//  * No SL / TP yet? A small "+ SL" / "+ TP" chip sits at the right edge.
//    Drag the chip to a price and let go: the line is created and saved.
//  * Closed trades: a box from entry to exit (not draggable).
//
// getState() => { trades, show, labels, precision, editable }
// trade: { id, entryTimeSec, exitTimeSec, entryPrice, stopLoss, takeProfit,
//          label?, slLabel?, tpLabel?, win?, pending?, closed?, long? }
export class TradesPrimitive {
  constructor(getState) {
    this._get = getState;
    this._chart = null;
    this._series = null;
    this._req = null;
    this._rects = [];       // closed-trade boxes (hit-testing)
    this._spots = [];       // draggable SL / TP lines and "+ SL / + TP" chips (hit-testing)
    this._W = 0;
    this._H = 0;
    this._hover = null;
    this._selected = null;
    this._dragRef = null;   // { hit, onDragEnd, moved }
    this._override = null;  // keeps the dropped price on screen until the save finishes
    this._onMove = (p) => {
      if (!this._chart || !this._series) return;
      const key = p?.point ? this.hit(p.point.x, p.point.y) : null;
      if (key !== this._hover) { this._hover = key; if (this._chart && this._series) this._req?.(); }
    };
    this._view = { zOrder: () => 'bottom', renderer: () => ({ draw: (t) => this._draw(t) }) };
  }
  attached({ chart, series, requestUpdate }) {
    this._chart = chart; this._series = series; this._req = requestUpdate;
    chart.subscribeCrosshairMove(this._onMove);
  }
  detached() {
    try { this._chart?.unsubscribeCrosshairMove(this._onMove); } catch { /* chart already gone */ }
    this._chart = null; this._series = null; this._req = null; this._rects = []; this._spots = [];
    this._dragRef = null; this._override = null;
  }
  updateAllViews() {}
  paneViews() { return [this._view]; }
  redraw() { if (this._chart && this._series) this._req?.(); }

  select(key) {
    const next = key ?? null;
    if (next === this._selected) return;
    this._selected = next;
    if (this._chart && this._series) this._req?.();
  }

  // Closed-trade box under (x, y) (CSS pixels), or null.
  hit(x, y) {
    for (let i = this._rects.length - 1; i >= 0; i -= 1) {
      const r = this._rects[i];
      if (x >= r.x1 - 4 && x <= r.x2 + 4 && y >= r.y1 - 4 && y <= r.y2 + 4) return r.key;
    }
    return null;
  }

  hitSLTPForDrag(x, y) { return this.hitSLTP(x, y); }

  // SL / TP line or "+ SL / + TP" chip under (x, y).
  // Returns { key, line: 'sl' | 'tp', y, price, ghost } or null.
  hitSLTP(x, y, radius = 7) {
    const st = this._get();
    if (!st?.show) return null;
    let best = null;
    let bd = Infinity;
    for (const sp of this._spots) {
      if (sp.ghost) {
        if (x >= sp.x1 && x <= sp.x2 && Math.abs(y - sp.y) <= 10) {
          return { key: sp.key, line: sp.line, y: sp.y, price: sp.price, ghost: true };
        }
        continue;
      }
      if (x < sp.x1 - 2 || x > this._W) continue;
      const d = Math.abs(y - sp.y);
      if (d <= radius && d < bd) { bd = d; best = sp; }
    }
    return best ? { key: best.key, line: best.line, y: best.y, price: best.price, ghost: false } : null;
  }

  // Start dragging. `onDragEnd(tradeId, { sl } | { tp })` is called on drop (only if the line moved).
  // It may return a promise: the dropped price stays on screen until the save finishes.
  beginDragSLTP(x, y, hitInfo, onDragEnd) {
    this._dragRef = { hit: { ...hitInfo }, startY: hitInfo.y, onDragEnd, moved: false };
    this._req?.();
    return this._dragRef;
  }

  dragSLTP(x, y) {
    const d = this._dragRef;
    if (!d || !this._series) return null;
    const price = this._series.coordinateToPrice(y);
    if (price == null) return null;
    if (Math.abs(y - d.startY) >= 3) d.moved = true;
    if (d.moved) d.hit.price = price;
    this._req?.();
    return { tradeId: d.hit.key, line: d.hit.line, price: d.hit.price };
  }

  endDragSLTP() {
    const d = this._dragRef;
    if (!d) return;
    this._dragRef = null;
    if (!d.moved) { this._req?.(); return; } // just a click on a chip: do nothing
    const { hit, onDragEnd } = d;
    let base = null;
    (this._get()?.trades || []).forEach((t, n) => {
      if ((t.id ?? `i${n}`) === hit.key) base = (hit.line === 'sl' ? t.stopLoss : t.takeProfit) ?? null;
    });
    const ov = { key: hit.key, line: hit.line, price: hit.price, base };
    this._override = ov;
    const clearNow = () => { if (this._override === ov) { this._override = null; this._req?.(); } };
    const clearLater = () => setTimeout(clearNow, 3000);
    let res;
    try { res = onDragEnd(hit.key, { [hit.line]: hit.price }); } catch (e) { res = Promise.reject(e); }
    Promise.resolve(res).then(clearLater, clearNow); // rejected (wrong side / API error) -> snap back at once
    this._req?.();
  }

  _draw(target) {
    if (!this._chart || !this._series) return;
    const st = this._get();
    if (!st?.show || !st.trades?.length) { this._rects = []; this._spots = []; return; }
    const ts = this._chart.timeScale();
    const s = this._series;
    const prec = st.precision ?? 2;
    const fp = (v) => Number(v).toFixed(prec);

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const W = mediaSize.width;
      const H = mediaSize.height;
      this._W = W;
      this._H = H;
      const rects = [];
      const spots = [];
      const ov = this._override;
      const drag = this._dragRef ? this._dragRef.hit : null;

      const stroke = (x1, x2, y, color, width, dash) => {
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
        ctx.setLineDash([]);
      };

      st.trades.forEach((t, n) => {
        const key = t.id ?? `i${n}`;
        const pend = !!t.pending;
        const closed = !!t.closed || t.exitTimeSec != null;
        const long = t.long !== false;
        const entryPrice = t.entryPrice ?? t.orderPrice;
        const d = drag && drag.key === key ? drag : null;

        // Price to show for SL / TP:  being dragged > just dropped (saving) > saved.
        const eff = (line, field) => {
          if (d && d.line === line) return d.price;
          if (ov && ov.key === key && ov.line === line && (t[field] ?? null) === ov.base) return ov.price;
          return t[field] ?? null;
        };
        const slP = eff('sl', 'stopLoss');
        const tpP = eff('tp', 'takeProfit');
        const yE = entryPrice != null ? s.priceToCoordinate(entryPrice) : null;
        const yS = slP != null ? s.priceToCoordinate(slP) : null;
        const yT = tpP != null ? s.priceToCoordinate(tpP) : null;
        if (yE == null && yS == null && yT == null) return;

        // chart time is in SECONDS
        const x1 = t.entryTimeSec != null ? ts.timeToCoordinate(t.entryTimeSec) : null;
        let left;
        let right = W;
        if (closed) {
          const x2 = t.exitTimeSec != null ? ts.timeToCoordinate(t.exitTimeSec) : null;
          if (x2 == null) return;
          left = Math.min(x1 ?? -10, x2);
          right = x2;
        } else {
          left = x1 == null ? -10 : Math.max(x1, -10);
        }

        const active = key === this._hover || key === this._selected;
        const winBg = t.win === false ? '#F45866' : t.win ? '#18D49E' : '#E4B45A';

        // entry line (+ summary pill for open / pending trades) - only for open/pending trades
        if (yE != null && !closed) {
          stroke(left, right, yE, '#E4B45A', active ? 1.5 : 1, [4, 4]);
          if (t.label) pill(ctx, t.label, right - 4, yE, { bg: winBg, align: 'right' });
        }

        // Closed trade signal markers only (entry and exit)
        if (closed) {
          const x2 = t.exitTimeSec != null ? ts.timeToCoordinate(t.exitTimeSec) : null;
          if (x2 == null) return;

          // Entry marker (small square)
          if (yE != null) {
            ctx.fillStyle = winBg;
            ctx.fillRect(x1 + 1, yE - 3, 6, 6);
            if (t.label) pill(ctx, t.label, x1 + 10, yE - 12, { bg: winBg, align: 'left' });
          }
          // Exit marker (small square)
          if (yE != null) {
            ctx.fillStyle = winBg;
            ctx.fillRect(x2 - 3, yE - 3, 6, 6);
          }
        }

        // take profit - only for open/pending trades
        if (yT != null && !closed) {
          stroke(left, right, yT, '#18D49E', active || d?.line === 'tp' ? 2.5 : 2, []);
          const text = tpP === (t.takeProfit ?? null) && t.tpLabel ? t.tpLabel : `TP ${fp(tpP)}`;
          pill(ctx, text, right - 4, yT, { bg: '#18D49E', align: 'right' });
          spots.push({ key, line: 'tp', y: yT, x1: left, price: tpP });
        }
        // stop loss - only for open/pending trades
        if (yS != null && !closed) {
          stroke(left, right, yS, '#F45866', active || d?.line === 'sl' ? 2.5 : 2, []);
          const text = slP === (t.stopLoss ?? null) && t.slLabel ? t.slLabel : `SL ${fp(slP)}`;
          pill(ctx, text, right - 4, yS, { bg: '#F45866', align: 'right' });
          spots.push({ key, line: 'sl', y: yS, x1: left, price: slP });
        }

        // "+ SL" / "+ TP" chips for trades that have none yet
        if (!closed && yE != null && st.editable !== false) {
          const clampY = (v) => Math.max(14, Math.min(H - 14, v));
          const defs = [
            ['sl', slP, clampY(long ? yE + 34 : yE - 34), '#F45866', '+ SL'],
            ['tp', tpP, clampY(long ? yE - 34 : yE + 34), '#18D49E', '+ TP'],
          ];
          for (const [line, val, y, color, text] of defs) {
            if (val != null) continue;
            pill(ctx, text, W - 8, y, { bg: 'rgba(11,13,18,.94)', fg: color, align: 'right' });
            spots.push({ key, line, ghost: true, y, x1: W - 8 - 44, x2: W - 8, price: entryPrice });
          }
        }
        void pend;
      });
      this._rects = rects;
      this._spots = spots;
    });
  }
}