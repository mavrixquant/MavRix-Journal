import {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  useId,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import navLogo from '@/assets/navLOGO.png';
import { getScrollBehavior } from '@/shared/appearance/appearance';

/* ============================================================================
   MavRix Journal — Landing Page
   - Zero API calls; all analytics demos use a deterministic sample dataset.
   - Compositor-only animations (transform, opacity) + reduced-motion support.
   - Custom accent switcher (--accent / --accent-2 / --accent-soft / --accent-soft2).
   ============================================================================ */

/* ---------- helpers ---------- */
const hexToRgba = (hex, a = 1) => {
  const h = hex.replace('#', '');
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
};

const lighten = (hex, amt = 56) => {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) =>
    Math.min(255, parseInt(h.slice(i, i + 2), 16) + amt)
      .toString(16)
      .padStart(2, '0')
  );
  return `#${c.join('')}`;
};

const rng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const fmtR = (v, d = 1) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}R`;
const fmtUsd = (v) =>
  `${v >= 0 ? '+' : '−'}$${Math.abs(Math.round(v)).toLocaleString('en-US')}`;

const PALETTE = [
  { name: 'Gold', hex: '#E4B45A' },
  { name: 'Glacier', hex: '#2ED8E6' },
  { name: 'Azure', hex: '#4DA6FF' },
  { name: 'Jade', hex: '#18D49E' },
  { name: 'Orchid', hex: '#B388FF' },
  { name: 'Coral', hex: '#F45866' },
];

const WIN = '#18D49E';
const LOSS = '#F45866';
const CYAN = '#2ED8E6';
const ORCHID = '#B388FF';

/* ---------- deterministic sample dataset ---------- */
const SESSIONS = ['Asia', 'London', 'NY Open', 'NY Lunch', 'NY PM'];
const SESS_P = { Asia: 0.38, London: 0.5, 'NY Open': 0.6, 'NY Lunch': 0.32, 'NY PM': 0.45 };
const SESS_W = [0.14, 0.2, 0.3, 0.16, 0.2];
const SESS_STRAT = { Asia: 1, London: 1, 'NY Open': 0, 'NY Lunch': 2, 'NY PM': 0 };
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const DAY_ADJ = [-0.03, 0.02, 0, 0.03, -0.06];
const STRATS = [
  { name: 'Opening Drive Pullback', color: '#E4B45A', meta: 'Long · 1m · NQ' },
  { name: 'VWAP Reclaim', color: '#2ED8E6', meta: 'Long · 5m · ES' },
  { name: 'Lunch Fade', color: '#B388FF', meta: 'Short · 5m · NQ' },
];
const RISK_USD = 150;

function buildSample() {
  const r = rng(20261107);
  const out = [];
  for (let i = 0; i < 300; i++) {
    const x = r();
    let si = 0;
    let acc = 0;
    for (let k = 0; k < SESS_W.length; k++) {
      acc += SESS_W[k];
      if (x <= acc) {
        si = k;
        break;
      }
    }
    const session = SESSIONS[si];
    const di = Math.floor(r() * 5);
    const dir = r() < 0.52 ? 'Long' : 'Short';
    const p = SESS_P[session] + DAY_ADJ[di] + (dir === 'Long' ? 0.02 : -0.02);
    const win = r() < p;
    const R = win ? 1 + r() * 1.2 : -1;
    const strat = r() < 0.25 ? Math.floor(r() * 3) : SESS_STRAT[session];
    const hold = win ? 4 + r() * 14 : 3 + r() * 22;
    out.push({ id: i + 1, session, day: DAYS[di], dir, r: R, strat, hold });
  }
  return out;
}
const SAMPLE = buildSample();

function computeStats(trades) {
  const n = trades.length;
  const curve = [0];
  const dd = [0];
  let eq = 0;
  let peak = 0;
  let maxDD = 0;
  let gw = 0;
  let gl = 0;
  let wins = 0;
  for (const t of trades) {
    eq += t.r;
    curve.push(eq);
    if (eq > peak) peak = eq;
    const d = eq - peak;
    dd.push(d);
    if (d < maxDD) maxDD = d;
    if (t.r > 0) {
      wins++;
      gw += t.r;
    } else {
      gl += -t.r;
    }
  }
  const losses = n - wins;
  return {
    n,
    wins,
    curve,
    dd,
    maxDD,
    net: eq,
    wr: n ? wins / n : 0,
    avgW: wins ? gw / wins : 0,
    avgL: losses ? gl / losses : 1,
    pf: gl ? gw / gl : gw,
    exp: n ? eq / n : 0,
  };
}
const SAMPLE_STATS = computeStats(SAMPLE);

function groupBy(trades, key) {
  const m = new Map();
  for (const t of trades) {
    const k = t[key];
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(t);
  }
  return [...m.entries()].map(([k, arr]) => {
    const s = computeStats(arr);
    return { key: k, n: s.n, wr: s.wr, net: s.net, exp: s.exp };
  });
}

/* ---------- scoped CSS ---------- */
const LD = `
  .ld-root, .ld-root * { box-sizing: border-box; }
  html:not([data-motion="reduced"]) { scroll-behavior: smooth; }
  .ld-root h1, .ld-root h2, .ld-root h3, .ld-root h4, .ld-root p { margin: 0; }
  .ld-root button { font-family: inherit; cursor: pointer; }
  .ld-root a { cursor: pointer; }
  .ld-root :is(a, button, input, select):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .ld-root {
    --f-disp: 'Outfit', ui-sans-serif, system-ui, sans-serif;
    --f-sans: 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif;
    --f-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace;
    --accent: #E4B45A;
    --accent-2: #F6DA98;
    --accent-soft: rgba(228,180,90,.10);
    --accent-soft2: rgba(228,180,90,.30);
    --win: ${WIN};
    --loss: ${LOSS};
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --dim: rgba(242,244,248,.68);
    --faint: rgba(242,244,248,.46);
    --ease-expo: cubic-bezier(.16,1,.3,1);
    position: relative;
    min-height: 100vh;
    color: #F2F4F8;
    overflow-x: clip;
    font-family: var(--f-sans);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    background:
      radial-gradient(960px 520px at 12% -4%, var(--accent-soft), transparent 62%),
      radial-gradient(760px 460px at 88% 6%, rgba(46,216,230,.045), transparent 62%),
      linear-gradient(180deg, #060709 0%, #090B0F 48%, #060709 100%);
  }
  .ld-root::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 820px;
    pointer-events: none;
    background-image:
      linear-gradient(rgba(255,255,255,.024) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,.024) 1px, transparent 1px);
    background-size: 64px 64px;
    -webkit-mask-image: radial-gradient(ellipse 82% 72% at 50% 0%, #000 18%, transparent 74%);
    mask-image: radial-gradient(ellipse 82% 72% at 50% 0%, #000 18%, transparent 74%);
  }

  /* progress */
  .ld-progress {
    position: fixed;
    top: 0;
    left: 0;
    height: 2px;
    z-index: 200;
    background: linear-gradient(90deg, var(--accent), var(--accent-2), var(--accent));
    background-size: 200% 100%;
    animation: ldGrad 4s linear infinite;
    box-shadow: 0 0 12px var(--accent);
    pointer-events: none;
  }

  /* layout */
  .ld-wrap { position: relative; max-width: 1240px; margin: 0 auto; padding: 0 clamp(18px, 4vw, 40px); }
  .ld-sec { padding: 84px 0; scroll-margin-top: 76px; position: relative; }
  .ld-head { max-width: 720px; margin: 0 auto 44px; text-align: center; }
  .ld-eyebrow {
    font-family: var(--f-mono);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: .08em;
    color: var(--accent);
    margin-bottom: 12px;
  }
  .ld-h2 {
    font-family: var(--f-disp);
    font-size: clamp(1.9rem, 3.4vw, 2.85rem);
    font-weight: 700;
    letter-spacing: -.032em;
    line-height: 1.08;
    text-wrap: balance;
  }
  .ld-sub {
    color: var(--dim);
    font-size: 1rem;
    line-height: 1.64;
    margin-top: 14px;
    text-wrap: pretty;
  }
  .ld-gradtext {
    background: linear-gradient(100deg, var(--accent) 0%, var(--accent-2) 44%, #2ED8E6 82%, var(--accent) 100%);
    background-size: 240% 100%;
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: ldGrad 8s linear infinite;
  }
  .ld-divider {
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,.10), transparent);
    max-width: 1160px;
    margin: 0 auto;
  }
  .ld-mono { font-family: var(--f-mono); font-variant-numeric: tabular-nums; }
  .ld-label { font-family: var(--f-mono); font-size: 11px; letter-spacing: .05em; color: var(--faint); }
  .ld-meta-line {
    font-family: var(--f-mono);
    font-size: 12px;
    letter-spacing: .02em;
    color: var(--faint);
    text-align: center;
    margin-top: 22px;
  }

  /* compositor-only reveals */
  .ld-reveal {
    opacity: 0;
    transform: translateY(14px);
    transition: opacity .62s var(--ease-expo), transform .62s var(--ease-expo);
  }
  .ld-reveal[data-revealed="true"], .ld-visible { opacity: 1; transform: translateY(0); }
  .ld-hero-enter { animation: ldHeroEnter .68s var(--ease-expo) both; }
  .ld-hero-enter-d1 { animation: ldHeroEnter .72s .08s var(--ease-expo) both; }

  /* Top Bar (3-zone contract) */
  .ld-nav {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    z-index: 100;
    border-bottom: 1px solid transparent;
    transition: background .28s var(--ease-expo), box-shadow .28s, border-color .28s;
  }
  .ld-nav-in {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 32px;
    padding: 13px clamp(18px, 4vw, 40px);
    max-width: 1360px;
    margin: 0 auto;
  }
  .ld-scrolled {
    background: rgba(6,7,9,.84);
    backdrop-filter: blur(18px) saturate(135%);
    border-bottom-color: var(--line);
    box-shadow: 0 18px 46px -24px rgba(0,0,0,.92);
  }
  .ld-navlinks { display: flex; gap: 28px; align-items: center; }
  .ld-navlink {
    position: relative;
    color: rgba(242,244,248,.70);
    text-decoration: none;
    font-size: 13.5px;
    font-weight: 500;
    padding: 6px 2px;
    white-space: nowrap;
    flex-shrink: 0;
    transition: color .18s;
  }
  .ld-navlink::after {
    content: '';
    position: absolute;
    left: 0;
    right: 100%;
    bottom: 0;
    height: 1.5px;
    background: linear-gradient(90deg, var(--accent), var(--accent-2));
    transition: right .24s var(--ease-expo);
  }
  .ld-navlink:hover { color: #fff; }
  .ld-navlink:hover::after { right: 0; }
  .ld-nav-actions { display: flex; gap: 14px; align-items: center; flex-shrink: 0; }
  .ld-kbd {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-family: var(--f-mono);
    font-size: 11px;
    color: rgba(242,244,248,.58);
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid rgba(255,255,255,.11);
    background: rgba(255,255,255,.03);
    transition: border-color .18s, color .18s, background .18s;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .ld-kbd:hover { color: #fff; border-color: var(--accent); background: var(--accent-soft); }
  .ld-kbd b { font-weight: 600; color: rgba(242,244,248,.88); }
  @media (max-width: 980px) { .ld-navlinks { display: none; } }
  @media (max-width: 680px) { .ld-hide-sm { display: none !important; } }

  /* buttons */
  .ld-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 9px;
    text-decoration: none;
    min-height: 44px;
    padding: 11px 22px;
    border-radius: 11px;
    font-weight: 700;
    overflow: hidden;
    border: none;
    letter-spacing: .005em;
    white-space: nowrap;
    flex-shrink: 0;
    font-size: 14px;
    transition: transform .18s var(--ease-expo), box-shadow .2s var(--ease-expo), background .18s, border-color .18s;
  }
  .ld-btn:hover { transform: translateY(-1.5px); }
  .ld-btn:active { transform: translateY(0) scale(.985); }
  .ld-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    box-shadow: 0 12px 28px -12px var(--accent-soft2), inset 0 1px 0 rgba(255,255,255,.45);
  }
  .ld-primary:hover {
    box-shadow: 0 18px 36px -10px var(--accent-soft2), inset 0 1px 0 rgba(255,255,255,.55);
  }
  .ld-primary::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(105deg, transparent 36%, rgba(255,255,255,.28) 50%, transparent 64%);
    animation: ldShine 5.5s ease-in-out infinite;
  }
  .ld-secondary {
    background: rgba(255,255,255,.04);
    color: #F2F4F8;
    border: 1px solid rgba(255,255,255,.14);
  }
  .ld-secondary:hover { background: rgba(255,255,255,.08); border-color: rgba(255,255,255,.28); }
  .ld-btn-sm { min-height: 38px; padding: 8px 16px; font-size: 13px; border-radius: 9px; }

  /* panels (single-level elevation, spotlight hover) */
  .ld-panel {
    position: relative;
    border-radius: 16px;
    border: 1px solid var(--line);
    background: linear-gradient(180deg, rgba(255,255,255,.034) 0%, rgba(255,255,255,.008) 100%), #0B0D12;
    overflow: hidden;
  }
  .ld-pad { padding: 26px; }
  .ld-panel-title {
    font-family: var(--f-disp);
    font-size: 1.2rem;
    font-weight: 700;
    letter-spacing: -.022em;
    margin-bottom: 6px;
  }
  .ld-panel-copy { color: var(--dim); font-size: 14px; line-height: 1.6; }
  .ld-hover {
    transition: border-color .2s var(--ease-expo), background .2s var(--ease-expo);
  }
  .ld-hover:hover {
    border-color: var(--accent-soft2);
    background: linear-gradient(180deg, var(--accent-soft), rgba(255,255,255,.01)), #0B0D12;
  }
  .ld-spotlight {
    --mx: 50%;
    --my: 0%;
  }
  .ld-spotlight::before {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: 0;
    background: radial-gradient(360px circle at var(--mx) var(--my), var(--accent-soft), transparent 65%);
    transition: opacity .25s ease;
  }
  .ld-spotlight:hover::before { opacity: 1; }

  /* segmented tabs & interactive chips */
  .ld-seg {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: rgba(255,255,255,.03);
    border: 1px solid var(--line);
  }
  .ld-seg-btn {
    min-height: 36px;
    padding: 6px 14px;
    border-radius: 7px;
    border: none;
    background: transparent;
    color: rgba(242,244,248,.66);
    font-family: var(--f-mono);
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    flex-shrink: 0;
    transition: color .16s, background .16s;
  }
  .ld-seg-btn:hover { color: #fff; }
  .ld-seg-btn.on { background: var(--accent); color: #060709; font-weight: 700; }

  .ld-chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .ld-chip {
    font-family: var(--f-mono);
    font-size: 12px;
    min-height: 34px;
    padding: 6px 12px;
    border-radius: 8px;
    color: rgba(242,244,248,.68);
    background: rgba(255,255,255,.03);
    border: 1px solid var(--line);
    white-space: nowrap;
    flex-shrink: 0;
    transition: border-color .16s, color .16s, background .16s;
  }
  .ld-chip:hover { color: #fff; border-color: rgba(255,255,255,.26); }
  .ld-chip.on { color: #060709; background: var(--accent); border-color: var(--accent); font-weight: 700; }

  /* metrics */
  .ld-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 10px; }
  .ld-metric {
    padding: 11px 12px;
    border-radius: 10px;
    border: 1px solid var(--line-soft);
    background: rgba(255,255,255,.022);
    transition: border-color .2s var(--ease-expo), background .2s var(--ease-expo);
  }
  .ld-metric.on { border-color: var(--accent-soft2); background: var(--accent-soft); }
  .ld-metric .v { font-family: var(--f-mono); font-variant-numeric: tabular-nums; font-size: 1.12rem; font-weight: 700; margin-top: 4px; }
  .ld-big { font-family: var(--f-mono); font-variant-numeric: tabular-nums; font-size: 1.8rem; font-weight: 700; letter-spacing: -.02em; line-height: 1; }

  /* sliders & inputs */
  input[type="range"].ld-range {
    -webkit-appearance: none;
    appearance: none;
    width: 100%;
    height: 5px;
    border-radius: 4px;
    background: rgba(255,255,255,.11);
    outline: none;
    cursor: pointer;
  }
  input[type="range"].ld-range::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--accent);
    box-shadow: 0 0 12px var(--accent), 0 0 0 4px var(--accent-soft);
    border: 2px solid #060709;
    transition: transform .16s var(--ease-expo);
  }
  input[type="range"].ld-range::-webkit-slider-thumb:hover { transform: scale(1.14); }
  input[type="range"].ld-range::-moz-range-thumb {
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--accent);
    border: 2px solid #060709;
  }
  .ld-slide { margin-bottom: 18px; }
  .ld-slide-top { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; color: var(--dim); }
  .ld-slide-top b { font-family: var(--f-mono); font-variant-numeric: tabular-nums; font-size: 13px; color: var(--accent); }
  .ld-input {
    width: 100%;
    min-height: 40px;
    background: rgba(255,255,255,.035);
    border: 1px solid var(--line);
    border-radius: 9px;
    padding: 8px 11px;
    color: #F2F4F8;
    font-family: var(--f-mono);
    font-variant-numeric: tabular-nums;
    font-size: 13.5px;
    outline: none;
    transition: border-color .16s;
  }
  .ld-input:focus { border-color: var(--accent); }

  /* hero */
  .ld-hero { position: relative; padding: 124px 0 56px; }
  .ld-hero-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.06fr); gap: 48px; align-items: stretch; }
  .ld-hero-left { display: flex; flex-direction: column; justify-content: center; }
  .ld-hero-kicker {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-family: var(--f-mono);
    font-size: 12px;
    font-weight: 600;
    letter-spacing: .08em;
    color: var(--accent);
  }
  .ld-hero-kicker::before { content: ''; width: 22px; height: 1px; background: var(--accent); }
  .ld-h1 {
    font-family: var(--f-disp);
    font-size: clamp(2.65rem, 5.2vw, 4.55rem);
    line-height: 1.01;
    font-weight: 800;
    letter-spacing: -.042em;
    margin: 18px 0 20px;
    text-wrap: balance;
  }
  .ld-hero-p { max-width: 520px; font-size: 1.06rem; color: var(--dim); line-height: 1.65; margin-bottom: 24px; }
  .ld-hero-canvas { position: absolute; inset: 0; z-index: 0; pointer-events: none; opacity: .72; }
  .ld-rot-slot {
    display: inline-block;
    vertical-align: bottom;
    overflow: hidden;
    height: 1.08em;
    line-height: 1.02;
  }
  .ld-rot-word {
    display: inline-block;
    animation: ldSlotIn .48s var(--ease-expo) both;
  }

  /* responsive grids */
  .ld-split { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; align-items: stretch; }
  .ld-split-panel { display: grid; grid-template-columns: 1fr 1fr; }
  .ld-split-sim { display: grid; grid-template-columns: minmax(260px, 340px) 1fr; }
  .ld-split-left-sep { border-right: 1px solid var(--line-soft); }
  @media (max-width: 980px) {
    .ld-hero-grid { grid-template-columns: 1fr; gap: 36px; }
    .ld-split, .ld-split-panel, .ld-split-sim { grid-template-columns: 1fr; }
    .ld-split-left-sep { border-right: none; border-bottom: 1px solid var(--line-soft); }
  }

  /* interactive workbench frame */
  .ld-win {
    border-radius: 16px;
    border: 1px solid rgba(255,255,255,.10);
    background: linear-gradient(180deg, #11141C, #0A0C10);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    transition: transform .28s var(--ease-expo), border-color .22s;
  }
  .ld-win-bar {
    display: flex;
    gap: 10px;
    padding: 12px 16px;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid var(--line-soft);
    flex-wrap: wrap;
  }
  .ld-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: ldDraw 1.6s .15s var(--ease-expo) forwards; }

  /* stats strip + marquee */
  .ld-stats { display: grid; grid-template-columns: repeat(4, 1fr); }
  @media (max-width: 780px) { .ld-stats { grid-template-columns: repeat(2, 1fr); } }
  .ld-stat { padding: 24px 22px; border-left: 1px solid var(--line-soft); }
  .ld-stat:first-child { border-left: none; }
  @media (max-width: 780px) {
    .ld-stat:nth-child(3) { border-left: none; }
    .ld-stat:nth-child(n+3) { border-top: 1px solid var(--line-soft); }
  }
  .ld-stat .n {
    font-family: var(--f-mono);
    font-variant-numeric: tabular-nums;
    font-size: clamp(1.75rem, 3vw, 2.35rem);
    font-weight: 700;
    letter-spacing: -.03em;
    color: var(--accent);
  }
  .ld-stat .l { color: var(--dim); font-size: 13px; margin-top: 5px; line-height: 1.4; }

  .ld-marquee {
    overflow: hidden;
    border-block: 1px solid var(--line-soft);
    background: rgba(255,255,255,.012);
    -webkit-mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
    mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent);
  }
  .ld-marquee-track {
    display: flex;
    gap: 44px;
    width: max-content;
    padding: 14px 0;
    animation: ldMarquee 36s linear infinite;
  }
  .ld-marquee-track span {
    font-family: var(--f-mono);
    font-size: 12px;
    color: rgba(242,244,248,.48);
    letter-spacing: .09em;
    white-space: nowrap;
  }
  .ld-marquee-track span b { color: var(--accent); font-weight: 500; margin-right: 9px; }

  /* import demo */
  .ld-drop {
    border: 1.5px dashed rgba(255,255,255,.16);
    border-radius: 12px;
    padding: 28px 18px;
    text-align: center;
    background: rgba(255,255,255,.018);
    transition: border-color .2s, background .2s;
  }
  .ld-drop.is-drag, .ld-drop:hover { border-color: var(--accent); background: var(--accent-soft); }
  .ld-file {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: rgba(255,255,255,.025);
    font-family: var(--f-mono);
    font-size: 12px;
  }
  .ld-bar { height: 5px; border-radius: 4px; background: rgba(255,255,255,.08); overflow: hidden; }
  .ld-bar > i {
    display: block;
    height: 100%;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--accent), var(--accent-2));
    transition: width .12s linear;
  }
  .ld-rows { font-family: var(--f-mono); font-size: 11px; color: var(--faint); line-height: 1.75; height: 92px; overflow: hidden; }
  .ld-insight {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 14px;
    padding: 13px 15px;
    border-radius: 11px;
    border: 1px solid var(--line);
    background: rgba(255,255,255,.022);
    animation: ldFadeUp .38s var(--ease-expo) both;
  }
  .ld-insight b { display: block; font-size: 13.5px; margin-bottom: 3px; }
  .ld-insight p { color: var(--dim); font-size: 13px; line-height: 1.5; }

  /* edge explorer bars */
  .ld-eb { display: grid; grid-template-columns: 96px 1fr 84px; align-items: center; gap: 12px; padding: 9px 0; font-size: 13px; position: relative; }
  .ld-eb-track { position: relative; height: 22px; }
  .ld-eb-track::before { content: ''; position: absolute; left: 50%; top: -4px; bottom: -4px; width: 1px; background: rgba(255,255,255,.14); }
  .ld-eb-fill { position: absolute; top: 3px; bottom: 3px; border-radius: 4px; transition: width .45s var(--ease-expo), background .2s; }
  .ld-eb-val { font-family: var(--f-mono); font-variant-numeric: tabular-nums; font-size: 12.5px; text-align: right; font-weight: 600; }
  .ld-eb-tip {
    position: absolute;
    right: 0;
    top: -4px;
    transform: translateY(-100%);
    padding: 7px 11px;
    border-radius: 8px;
    background: #0D1017;
    border: 1px solid var(--accent-soft2);
    font-family: var(--f-mono);
    font-size: 11px;
    white-space: nowrap;
    z-index: 10;
    pointer-events: none;
  }

  /* dashboard panel grid */
  .ld-pgrid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; grid-auto-flow: dense; }
  .ld-pcell {
    border-radius: 11px;
    border: 1px solid var(--line-soft);
    background: rgba(255,255,255,.022);
    padding: 12px 13px;
    min-height: 110px;
    display: flex;
    flex-direction: column;
    animation: ldPop .28s var(--ease-expo) both;
  }
  .ld-pcell .t {
    font-family: var(--f-mono);
    font-size: 10.5px;
    letter-spacing: .04em;
    color: var(--faint);
    margin-bottom: 8px;
    display: flex;
    justify-content: space-between;
  }
  .ld-pcell .t::after { content: '⋮⋮'; letter-spacing: -2px; opacity: .5; }
  .s2 { grid-column: span 2; }
  .s4 { grid-column: span 4; }
  @media (max-width: 860px) { .ld-pgrid { grid-template-columns: repeat(2, 1fr); } .s4 { grid-column: span 2; } }

  .ld-cal7 { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; flex: 1; }
  .ld-cal7 i { border-radius: 3px; min-height: 12px; }
  .ld-bars { display: flex; align-items: flex-end; gap: 4px; flex: 1; min-height: 48px; }
  .ld-bars i { flex: 1; border-radius: 3px 3px 0 0; }

  /* bento */
  .ld-bento { display: grid; grid-template-columns: repeat(6, 1fr); gap: 18px; }
  .b2 { grid-column: span 2; }
  .b3 { grid-column: span 3; }
  .b4 { grid-column: span 4; }
  .b6 { grid-column: span 6; }
  @media (max-width: 980px) { .b2, .b3, .b4 { grid-column: span 6; } }

  .ld-ev {
    display: grid;
    grid-template-columns: 44px 1fr auto;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    border-radius: 9px;
    border: 1px solid var(--line-soft);
    background: rgba(255,255,255,.022);
    font-size: 13px;
  }
  .ld-imp { display: inline-flex; gap: 2px; }
  .ld-imp i { width: 4px; height: 10px; border-radius: 2px; background: rgba(255,255,255,.14); }
  .ld-imp i.on { background: var(--loss); }
  .ld-imp.med i.on { background: var(--accent); }
  .ld-lvl { display: flex; align-items: center; gap: 10px; font-family: var(--f-mono); font-size: 11.5px; padding: 3px 0; }
  .ld-lvl i { flex: 1; height: 0; border-top: 1.5px dashed; opacity: .7; }

  /* security + pricing + faq */
  .ld-sec-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    border: 1px solid var(--line);
    border-radius: 16px;
    overflow: hidden;
    background: rgba(255,255,255,.015);
  }
  .ld-sec-item {
    padding: 24px;
    border-right: 1px solid var(--line-soft);
    border-bottom: 1px solid var(--line-soft);
  }
  .ld-sec-item:nth-child(3n) { border-right: none; }
  .ld-sec-item:nth-child(n+4) { border-bottom: none; }
  @media (max-width: 900px) {
    .ld-sec-grid { grid-template-columns: 1fr; }
    .ld-sec-item { border-right: none; border-bottom: 1px solid var(--line-soft); }
    .ld-sec-item:last-child { border-bottom: none; }
  }

  .ld-plan { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; max-width: 980px; margin: 0 auto; }
  @media (max-width: 800px) { .ld-plan { grid-template-columns: 1fr; } }
  .ld-li { display: flex; gap: 10px; align-items: flex-start; font-size: 14px; color: rgba(242,244,248,.84); padding: 6px 0; line-height: 1.45; }
  .ld-li svg { flex-shrink: 0; margin-top: 2px; }

  .ld-faq {
    border: 1px solid var(--line);
    border-radius: 14px;
    background: rgba(255,255,255,.022);
    margin-bottom: 12px;
    overflow: hidden;
    transition: border-color .22s var(--ease-expo), background .22s var(--ease-expo);
  }
  .ld-faq:hover { border-color: rgba(255,255,255,.16); }
  .ld-faq.open {
    border-color: var(--accent-soft2);
    background: linear-gradient(180deg, var(--accent-soft), rgba(255,255,255,.012)), #0B0D12;
  }
  .ld-faq-btn {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    text-align: left;
    background: none;
    border: none;
    color: rgba(242,244,248,.95);
    font-size: 15.5px;
    font-weight: 600;
    line-height: 1.45;
    padding: 18px 22px;
    gap: 16px;
  }
  .ld-faq-qwrap {
    display: flex;
    align-items: baseline;
    gap: 14px;
    min-width: 0;
  }
  .ld-faq-idx {
    font-family: var(--f-mono);
    font-size: 12px;
    font-weight: 600;
    color: var(--accent);
    flex-shrink: 0;
  }
  .ld-faq .pm {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    border: 1px solid var(--accent-soft2);
    background: rgba(255,255,255,.02);
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: var(--f-mono);
    font-size: 16px;
    line-height: 1;
    transition: transform .24s var(--ease-expo), background .2s;
  }
  .ld-faq.open .pm { transform: rotate(45deg); background: var(--accent-soft); }
  .ld-faq-body {
    display: grid;
    grid-template-rows: 0fr;
    opacity: 0;
    transition: grid-template-rows .3s var(--ease-expo), opacity .24s ease;
  }
  .ld-faq.open .ld-faq-body {
    grid-template-rows: 1fr;
    opacity: 1;
  }
  .ld-faq-body-in { overflow: hidden; }
  .ld-faq .a {
    color: var(--dim);
    font-size: 14.5px;
    line-height: 1.68;
    padding: 0 22px 20px 52px;
  }
  @media (max-width: 600px) {
    .ld-faq-btn { padding: 16px; }
    .ld-faq .a { padding: 0 16px 18px 16px; }
  }

  /* cta & footer */
  .ld-cta {
    text-align: center;
    padding: 64px 28px;
    border-radius: 20px;
    position: relative;
    overflow: hidden;
    border: 1px solid rgba(255,255,255,.11);
  }
  .ld-foot {
    border-top: 1px solid var(--line-soft);
    padding: 32px 0;
    color: rgba(242,244,248,.48);
    font-family: var(--f-mono);
    font-size: 12px;
    background: rgba(255,255,255,.01);
  }
  .ld-foot a { color: rgba(242,244,248,.62); text-decoration: none; transition: color .18s; }
  .ld-foot a:hover { color: #fff; }

  /* command palette + accent picker */
  .ld-cmd-overlay {
    position: fixed;
    inset: 0;
    z-index: 300;
    background: rgba(6,7,9,.78);
    backdrop-filter: blur(12px);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding-top: 14vh;
    animation: ldFadeIn .16s ease;
  }
  .ld-cmd {
    width: 540px;
    max-width: 92vw;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid rgba(255,255,255,.11);
    border-radius: 14px;
    overflow: hidden;
    box-shadow: 0 36px 90px -30px rgba(0,0,0,.92);
    animation: ldCmdIn .2s var(--ease-expo);
  }
  .ld-cmd-input {
    width: 100%;
    padding: 16px 20px;
    background: transparent;
    border: none;
    outline: none;
    color: #F2F4F8;
    font-size: 15px;
    font-family: inherit;
    border-bottom: 1px solid rgba(255,255,255,.06);
  }
  .ld-cmd-input::placeholder { color: rgba(242,244,248,.38); }
  .ld-cmd-list { max-height: 320px; overflow-y: auto; padding: 8px; }
  .ld-cmd-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 13px;
    border-radius: 9px;
    color: rgba(242,244,248,.84);
    cursor: pointer;
    transition: background .14s;
  }
  .ld-cmd-item.is-active { background: var(--accent-soft); color: #fff; }
  .ld-cmd-item svg { color: var(--accent); flex-shrink: 0; }
  .ld-cmd-hint { margin-left: auto; font-family: var(--f-mono); font-size: 11px; color: rgba(242,244,248,.42); }

  .ld-accent-wrap { position: fixed; bottom: 20px; right: 20px; z-index: 90; display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
  .ld-accent-toggle {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    border: 1px solid rgba(255,255,255,.14);
    background: rgba(11,13,18,.90);
    backdrop-filter: blur(12px);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--accent);
    box-shadow: 0 12px 30px -10px rgba(0,0,0,.8);
    transition: transform .22s var(--ease-expo);
  }
  .ld-accent-toggle:hover { transform: rotate(45deg) scale(1.05); }
  .ld-accent-panel {
    background: rgba(11,13,18,.95);
    backdrop-filter: blur(16px);
    border: 1px solid rgba(255,255,255,.12);
    border-radius: 12px;
    padding: 10px;
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    animation: ldCmdIn .18s var(--ease-expo);
  }
  .ld-swatch { width: 28px; height: 28px; border-radius: 7px; border: 2px solid transparent; transition: transform .16s var(--ease-expo), border-color .14s; }
  .ld-swatch:hover { transform: scale(1.1); }
  .ld-swatch.on { border-color: #fff; }

  @keyframes ldHeroEnter { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes ldSlotIn { from { opacity: 0; transform: translateY(65%); } to { opacity: 1; transform: translateY(0); } }
  @keyframes ldShine { 0%,100% { transform: translateX(-130%) skewX(-18deg); } 55% { transform: translateX(230%) skewX(-18deg); } }
  @keyframes ldDraw { to { stroke-dashoffset: 0; } }
  @keyframes ldGrad { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
  @keyframes ldFadeUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes ldFadeIn { from { opacity: 0; } to { opacity: 1; } }
  @keyframes ldPop { from { opacity: 0; transform: scale(.97); } to { opacity: 1; transform: scale(1); } }
  @keyframes ldCmdIn { from { opacity: 0; transform: translateY(-8px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
  @keyframes ldMarquee { to { transform: translateX(-50%); } }

  :root[data-motion="reduced"] .ld-reveal { opacity: 1 !important; transform: none !important; }
  :root[data-motion="reduced"] .ld-root *, :root[data-motion="reduced"] .ld-root *::after, :root[data-motion="reduced"] .ld-root *::before {
    animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition: none !important;
  }
  :root[data-motion="reduced"] .ld-draw { stroke-dashoffset: 0; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .ld-reveal { opacity: 1 !important; transform: none !important; }
    :root:not([data-reduce-motion="off"]) .ld-root *, :root:not([data-reduce-motion="off"]) .ld-root *::after, :root:not([data-reduce-motion="off"]) .ld-root *::before {
      animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition: none !important;
    }
    :root:not([data-reduce-motion="off"]) .ld-draw { stroke-dashoffset: 0; }
  }
`;

/* ---------- inline SVG icons (for affordances only) ---------- */
const ICONS = {
  chart: <path d="M3 17 C8 14 11 8 16 9 20 5 21 4 22 3" />,
  bolt: <path d="M13 2 L6 12 h5 l-1 8 7 -10 h-5 z" />,
  book: <><path d="M5 4 h6 v14 H5 z" /><path d="M14 5 c-.5 4-1 8-1 12" /></>,
  gear: <g><circle cx="11" cy="11" r="4" /><path d="M11 2v2M11 18v2M2 11h2M18 11h2M4.6 4.6l1.4 1.4M16 16l1.4 1.4M17.4 4.6L16 6M6 16l-1.4 1.4" /></g>,
  pulse: <path d="M1 11 h5 l2 -6 l3 12 l2.5 -6 h6.5" />,
  lock: <g><rect x="4" y="9" width="14" height="10" rx="2" /><path d="M7 9V6a4 4 0 0 1 8 0v3" /></g>,
  check: <path d="M4 11.5l4.5 4.5L18 6" />,
  grid: <g><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="12" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="12" width="7" height="7" rx="1.5" /><rect x="12" y="12" width="7" height="7" rx="1.5" /></g>,
  arrow: <path d="M4 11h13M12 5l6 6-6 6" />,
  top: <path d="M11 18V5M5 11l6-6 6 6" />,
};

function Icon({ name, size = 18, sw = 1.9, style }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/* ---------- global & micro-interaction helpers ---------- */
function ScrollProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const on = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      setP(max > 0 ? (h.scrollTop / max) * 100 : 0);
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, []);
  return <div className="ld-progress" style={{ width: `${p}%` }} aria-hidden="true" />;
}

function handleSpotlight(e) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`);
}

function CommandPalette({ open, onClose, items }) {
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((it) => it.label.toLowerCase().includes(q)) : items;
  }, [query, items]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setIdx((v) => Math.min(v + 1, Math.max(0, filtered.length - 1)));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setIdx((v) => Math.max(v - 1, 0));
      }
      if (e.key === 'Enter' && filtered[idx]) {
        filtered[idx].run();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, idx, filtered, onClose]);

  if (!open) return null;
  return (
    <div className="ld-cmd-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Quick navigation">
      <div className="ld-cmd" onClick={(e) => e.stopPropagation()}>
        <input
          ref={inputRef}
          className="ld-cmd-input"
          placeholder="Jump to a section or action…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIdx(0);
          }}
        />
        <div className="ld-cmd-list">
          {filtered.length === 0 && (
            <div style={{ padding: '20px 14px', color: 'rgba(255,255,255,.45)', fontSize: 13.5 }}>
              No results for “{query}”
            </div>
          )}
          {filtered.map((it, i) => (
            <div
              key={it.label}
              className={`ld-cmd-item ${i === idx ? 'is-active' : ''}`}
              onMouseEnter={() => setIdx(i)}
              onClick={() => {
                it.run();
                onClose();
              }}
            >
              <Icon name={it.icon} size={15} />
              <span style={{ fontSize: 14 }}>{it.label}</span>
              <span className="ld-cmd-hint">{it.hint}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AccentPicker({ accent, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ld-accent-wrap">
      {open && (
        <div className="ld-accent-panel" role="group" aria-label="Theme accent color">
          {PALETTE.map((p) => (
            <button
              key={p.name}
              type="button"
              title={p.name}
              aria-label={p.name}
              onClick={() => onChange(p.hex)}
              className={`ld-swatch ${accent === p.hex ? 'on' : ''}`}
              style={{ background: p.hex }}
            />
          ))}
        </div>
      )}
      <button
        type="button"
        className="ld-accent-toggle"
        onClick={() => setOpen((v) => !v)}
        title="Change accent"
        aria-label="Change accent color"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      </button>
    </div>
  );
}

function ParticleCanvas({ accent }) {
  const ref = useRef(null);
  const accentRef = useRef(accent);
  useEffect(() => {
    accentRef.current = accent;
  }, [accent]);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const wrap = canvas.parentElement;
    let w = 0;
    let h = 0;
    let ctx = null;
    let parts = [];
    let raf = 0;
    const mouse = { x: -9999, y: -9999 };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      w = r.width;
      h = r.height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(18, Math.min(48, Math.floor(w / 36)));
      parts = Array.from({ length: count }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.28,
        vy: (Math.random() - 0.5) * 0.28,
        r: Math.random() * 1.3 + 0.7,
      }));
    };

    const onMove = (e) => {
      const r = wrap.getBoundingClientRect();
      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    };

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = () => {
      if (!ctx) return;
      const ac = accentRef.current;
      ctx.clearRect(0, 0, w, h);
      for (const p of parts) {
        if (!reduced) {
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > w) p.vx *= -1;
          if (p.y < 0 || p.y > h) p.vy *= -1;
        }
        ctx.fillStyle = hexToRgba(ac, 0.55);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.283);
        ctx.fill();
      }
      for (let i = 0; i < parts.length; i++) {
        const a = parts[i];
        for (let j = i + 1; j < parts.length; j++) {
          const b = parts[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 14400) {
            ctx.strokeStyle = `rgba(140,160,255,${(1 - Math.sqrt(d2) / 120) * 0.14})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
        const dx = a.x - mouse.x;
        const dy = a.y - mouse.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 26000) {
          ctx.strokeStyle = hexToRgba(ac, (1 - Math.sqrt(d2) / 160) * 0.42);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
      }
      if (!reduced) raf = requestAnimationFrame(tick);
    };

    resize();
    tick();
    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMove);
    };
  }, []);
  return <canvas ref={ref} className="ld-hero-canvas" style={{ width: '100%', height: '100%' }} />;
}

function Counter({ end, suffix = '', duration = 1200 }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let raf = 0;
    let started = false;
    const run = () => {
      if (started) return;
      started = true;
      const t0 = performance.now();
      const step = (now) => {
        const p = Math.min(1, (now - t0) / duration);
        el.textContent = Math.round(end * (1 - Math.pow(1 - p, 4))).toLocaleString('en-US') + suffix;
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    if (!('IntersectionObserver' in window)) {
      el.textContent = `${end.toLocaleString('en-US')}${suffix}`;
      return undefined;
    }
    const io = new IntersectionObserver(
      (es) => {
        es.forEach((en) => {
          if (en.isIntersecting) {
            run();
            io.unobserve(en.target);
          }
        });
      },
      { threshold: 0.25 }
    );
    io.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [end, duration, suffix]);
  return <span ref={ref}>{end.toLocaleString('en-US')}{suffix}</span>;
}

function RotatingWord({ words = ['Verdicts', 'Expectancy', 'Discipline', 'Edge'] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((v) => (v + 1) % words.length), 2400);
    return () => clearInterval(id);
  }, [words.length]);
  return (
    <span className="ld-rot-slot">
      <span key={i} className="ld-rot-word ld-gradtext">
        {words[i]}
      </span>
    </span>
  );
}

function initReveal() {
  const els = Array.from(document.querySelectorAll('.ld-reveal'));
  if (els.length === 0) return undefined;

  const reveal = (el) => {
    el.setAttribute('data-revealed', 'true');
  };

  const checkInView = () => {
    const vh = window.innerHeight || document.documentElement.clientHeight || 900;
    for (const el of els) {
      if (el.getAttribute('data-revealed') === 'true') continue;
      const r = el.getBoundingClientRect();
      if (r.top <= vh + 140) {
        reveal(el);
      }
    }
  };

  checkInView();
  const rafId = requestAnimationFrame(checkInView);
  const timerId = setTimeout(checkInView, 180);

  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(
      (es) => {
        for (const en of es) {
          if (en.isIntersecting) {
            reveal(en.target);
            io.unobserve(en.target);
          }
        }
      },
      { threshold: 0, rootMargin: '140px 0px 140px 0px' }
    );
    for (const el of els) {
      if (el.getAttribute('data-revealed') !== 'true') io.observe(el);
    }
  } else {
    els.forEach(reveal);
  }

  window.addEventListener('scroll', checkInView, { passive: true, capture: true });
  window.addEventListener('resize', checkInView, { passive: true });

  return () => {
    cancelAnimationFrame(rafId);
    clearTimeout(timerId);
    if (io) io.disconnect();
    window.removeEventListener('scroll', checkInView, { capture: true });
    window.removeEventListener('resize', checkInView);
  };
}

/* ---------- interactive SVG equity + scrub chart ---------- */
function EquityChart({ curve, dd, height = 200, accent, draw = false, strokeW = 2.4, scrub = false }) {
  const W = 800;
  const [hoverIdx, setHoverIdx] = useState(null);
  const geo = useMemo(() => {
    if (!curve || curve.length < 2) return null;
    const mn = Math.min(...curve, 0);
    const mx = Math.max(...curve, 1);
    const rg = mx - mn || 1;
    const pad = 14;
    const X = (i) => (i / (curve.length - 1)) * W;
    const Y = (v) => height - pad - ((v - mn) / rg) * (height - pad * 2);
    const line = curve
      .map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`)
      .join(' ');
    const ddMin = dd ? Math.min(...dd, -0.5) : -1;
    const ddPath = dd
      ? dd.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${((v / ddMin) * 34).toFixed(1)}`).join(' ')
      : '';
    return {
      line,
      area: `${line} L${W} ${height} L0 ${height} Z`,
      zero: Y(0),
      X,
      Y,
      last: { x: X(curve.length - 1), y: Y(curve[curve.length - 1]) },
      ddPath,
    };
  }, [curve, dd, height]);

  const gid = useId();
  if (!geo) return <div style={{ height }} />;

  const activeIdx = hoverIdx != null ? Math.min(curve.length - 1, Math.max(0, hoverIdx)) : null;

  const onMove = (e) => {
    if (!scrub) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(frac * (curve.length - 1)));
  };

  return (
    <div style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${height}`}
        width="100%"
        height={height}
        style={{ display: 'block', overflow: 'visible' }}
        onMouseMove={onMove}
        onMouseLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={accent} stopOpacity=".28" />
            <stop offset="1" stopColor={accent} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={height * f} y2={height * f} stroke="rgba(255,255,255,.05)" />
        ))}
        <line x1="0" x2={W} y1={geo.zero} y2={geo.zero} stroke="rgba(255,255,255,.15)" strokeDasharray="4 5" />
        <path d={geo.area} fill={`url(#${gid})`} />
        <path
          d={geo.line}
          fill="none"
          stroke={accent}
          strokeWidth={strokeW}
          strokeLinejoin="round"
          strokeLinecap="round"
          pathLength={draw ? 1 : undefined}
          className={draw ? 'ld-draw' : undefined}
          vectorEffect="non-scaling-stroke"
        />
        {activeIdx != null ? (
          <>
            <line
              x1={geo.X(activeIdx)}
              x2={geo.X(activeIdx)}
              y1={4}
              y2={height - 4}
              stroke="rgba(255,255,255,.28)"
              strokeDasharray="3 3"
            />
            <circle cx={geo.X(activeIdx)} cy={geo.Y(curve[activeIdx])} r="5" fill="#F2F4F8" stroke={accent} strokeWidth="2.2" />
          </>
        ) : (
          <circle cx={geo.last.x} cy={geo.last.y} r="4.5" fill={accent} />
        )}
      </svg>

      {activeIdx != null && (
        <div
          className="ld-mono"
          style={{
            position: 'absolute',
            top: 8,
            right: 8,
            padding: '5px 9px',
            borderRadius: 7,
            background: 'rgba(11,13,18,.94)',
            border: '1px solid var(--accent-soft2)',
            fontSize: 11,
            color: '#F2F4F8',
            pointerEvents: 'none',
          }}
        >
          Trade #{activeIdx} · {fmtR(curve[activeIdx])} ({fmtUsd(curve[activeIdx] * RISK_USD)})
        </div>
      )}

      {dd && (
        <svg viewBox="0 0 800 38" width="100%" height="32" preserveAspectRatio="none" style={{ display: 'block', marginTop: 4 }}>
          <path d={`${geo.ddPath} L800 0 L0 0 Z`} fill="rgba(244,88,102,.24)" />
          <path d={geo.ddPath} fill="none" stroke={LOSS} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </div>
  );
}

/* ---------- Hero Interactive Workbench ---------- */
function HeroWorkbench({ accent }) {
  const [tab, setTab] = useState('equity');
  const [activeMetric, setActiveMetric] = useState(3);
  const S = SAMPLE_STATS;

  const metrics = [
    ['Net P&L', fmtUsd(S.net * RISK_USD), WIN],
    ['Win Rate', `${(S.wr * 100).toFixed(1)}%`, WIN],
    ['Profit Factor', S.pf.toFixed(2), '#F2F4F8'],
    ['Expectancy', fmtR(S.exp, 2), accent],
    ['Max DD', fmtR(S.maxDD), LOSS],
    ['Payoff', (S.avgW / S.avgL).toFixed(2), CYAN],
  ];

  const replayCandles = useMemo(() => {
    const r = rng(712);
    let p = 21460;
    return Array.from({ length: 34 }, () => {
      const o = p;
      p += (r() - 0.45) * 18;
      const c = p;
      return { o, c, h: Math.max(o, c) + r() * 9, l: Math.min(o, c) - r() * 9 };
    });
  }, []);

  const fxFeed = [
    { ccy: 'USD', score: 78, delta: '+0.42%' },
    { ccy: 'EUR', score: 61, delta: '+0.15%' },
    { ccy: 'GBP', score: 54, delta: '-0.08%' },
    { ccy: 'AUD', score: 47, delta: '-0.21%' },
    { ccy: 'JPY', score: 26, delta: '-0.58%' },
  ];

  return (
    <div
      className="ld-win"
      style={{
        boxShadow: `0 38px 80px -36px rgba(0,0,0,.92), 0 0 56px -28px ${hexToRgba(accent, 0.28)}`,
      }}
    >
      <div className="ld-win-bar">
        <div className="ld-seg" role="tablist" aria-label="Workspace preview mode">
          {[
            ['equity', 'Journal'],
            ['replay', 'Replay Backtester'],
            ['macro', 'FX & Macro'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`ld-seg-btn ${tab === id ? 'on' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="ld-label">Sample data</span>
      </div>

      {tab === 'equity' && (
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
          <div className="ld-metrics">
            {metrics.map(([label, val, color], i) => (
              <button
                key={label}
                type="button"
                onClick={() => setActiveMetric(i)}
                className={`ld-metric ${i === activeMetric ? 'on' : ''}`}
                style={{ textAlign: 'left' }}
              >
                <div className="ld-label">{label}</div>
                <div className="v" style={{ color }}>{val}</div>
              </button>
            ))}
          </div>
          <div>
            <div className="ld-label" style={{ marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}>
              <span>Hover curve to inspect · 300 sample trades</span>
              <span style={{ color: WIN }}>{fmtR(S.net)}</span>
            </div>
            <EquityChart curve={S.curve} dd={S.dd} height={195} accent={accent} draw scrub />
          </div>
        </div>
      )}

      {tab === 'replay' && (
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
          <div className="ld-metrics">
            <div className="ld-metric on">
              <div className="ld-label">Session</div>
              <div className="v" style={{ color: accent }}>NQ 1m Replay</div>
            </div>
            <div className="ld-metric">
              <div className="ld-label">Position</div>
              <div className="v" style={{ color: WIN }}>+2.4R Long</div>
            </div>
            <div className="ld-metric">
              <div className="ld-label">Prop Target</div>
              <div className="v">68% Complete</div>
            </div>
          </div>
          <div style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line-soft)', background: 'rgba(255,255,255,.02)' }}>
            {(() => {
              const mn = Math.min(...replayCandles.map((k) => k.l));
              const mx = Math.max(...replayCandles.map((k) => k.h));
              const rg = mx - mn || 1;
              const Y = (v) => 154 - ((v - mn) / rg) * 138 - 8;
              const bw = 600 / replayCandles.length;
              const entry = replayCandles[12].c;
              return (
                <svg viewBox="0 0 600 160" width="100%" height="165" aria-hidden="true">
                  {replayCandles.map((k, idx) => (
                    <g key={idx}>
                      <line
                        x1={idx * bw + bw / 2}
                        x2={idx * bw + bw / 2}
                        y1={Y(k.h)}
                        y2={Y(k.l)}
                        stroke={k.c >= k.o ? WIN : LOSS}
                        strokeWidth="1.5"
                      />
                      <rect
                        x={idx * bw + 3}
                        width={Math.max(3, bw - 6)}
                        y={Y(Math.max(k.o, k.c))}
                        height={Math.max(2, Math.abs(Y(k.o) - Y(k.c)))}
                        fill={k.c >= k.o ? WIN : LOSS}
                        rx="1"
                      />
                    </g>
                  ))}
                  <rect
                    x={12 * bw}
                    width={10 * bw}
                    y={Y(entry + 28)}
                    height={Math.max(12, Y(entry) - Y(entry + 28))}
                    fill="rgba(24,212,158,.14)"
                    stroke={WIN}
                    strokeDasharray="4 3"
                  />
                  <rect
                    x={12 * bw}
                    width={10 * bw}
                    y={Y(entry)}
                    height={Math.max(10, Y(entry - 14) - Y(entry))}
                    fill="rgba(244,88,102,.14)"
                    stroke={LOSS}
                    strokeDasharray="4 3"
                  />
                  <line x1={12 * bw} x2={22 * bw} y1={Y(entry)} y2={Y(entry)} stroke={accent} strokeWidth="1.8" />
                </svg>
              );
            })()}
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }} className="ld-mono">
              <span className="ld-label">FTMO / Topstep EOD Trailing Drawdown Buffer</span>
              <span style={{ fontSize: 11.5, color: WIN }}>$2,740 remaining</span>
            </div>
            <div className="ld-bar"><i style={{ width: '76%' }} /></div>
          </div>
        </div>
      )}

      {tab === 'macro' && (
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, flex: 1 }}>
          <div style={{ display: 'grid', gap: 10 }}>
            {fxFeed.map((row) => (
              <div key={row.ccy} style={{ display: 'grid', gridTemplateColumns: '48px 1fr 72px', alignItems: 'center', gap: 12 }}>
                <span className="ld-mono" style={{ fontWeight: 700, fontSize: 13 }}>{row.ccy}</span>
                <div className="ld-bar" style={{ height: 8 }}>
                  <i
                    style={{
                      width: `${row.score}%`,
                      background: row.score >= 55 ? WIN : row.score >= 45 ? accent : LOSS,
                    }}
                  />
                </div>
                <span className="ld-mono" style={{ fontSize: 12, textAlign: 'right', color: row.delta.startsWith('+') ? WIN : LOSS }}>
                  {row.delta}
                </span>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 'auto', padding: 12, borderRadius: 10, border: '1px solid var(--line-soft)', background: 'rgba(255,255,255,.02)', display: 'grid', gap: 6 }}>
            <div className="ld-label">Cross-Asset Overlap Guard</div>
            <div className="ld-mono" style={{ fontSize: 12.5, display: 'flex', justifyContent: 'space-between' }}>
              <span>NQ + ES (60d Pearson)</span>
              <span style={{ color: accent }}>+0.96 · High Beta Overlap</span>
            </div>
            <div className="ld-mono" style={{ fontSize: 12.5, display: 'flex', justifyContent: 'space-between' }}>
              <span>EUR/USD + DXY</span>
              <span style={{ color: LOSS }}>−0.94 · Inverse Mirror</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Section 1: Import, Edge Explorer & 12-Panel Dashboard ---------- */
const BROKER_SOURCES = [
  { id: 'csv', label: 'CSV / XLSX', file: 'nq_broker_export.csv' },
  { id: 'tradovate', label: 'Tradovate Sync', file: 'tradovate_fills_live.json' },
  { id: 'ibkr', label: 'IBKR Flex', file: 'ibkr_flex_statement.xml' },
  { id: 'projectx', label: 'ProjectX', file: 'projectx_eval_fills.json' },
];

function ImportAndSyncPanel({ accent }) {
  const [source, setSource] = useState('csv');
  const [phase, setPhase] = useState('done');
  const [rows, setRows] = useState(SAMPLE.length);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (phase !== 'parsing') return undefined;
    let raf = 0;
    const t0 = performance.now();
    const dur = 1400;
    const step = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      setRows(Math.floor(SAMPLE.length * (1 - Math.pow(1 - p, 2))));
      if (p < 1) raf = requestAnimationFrame(step);
      else {
        setRows(SAMPLE.length);
        setPhase('done');
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const slice = useMemo(() => SAMPLE.slice(0, rows), [rows]);
  const st = useMemo(() => computeStats(slice), [slice]);
  const sessions = useMemo(() => groupBy(SAMPLE, 'session'), []);
  const leak = useMemo(() => sessions.reduce((a, b) => (b.net < a.net ? b : a)), [sessions]);
  const best = useMemo(() => sessions.reduce((a, b) => (b.exp > a.exp ? b : a)), [sessions]);
  const lastRows = slice
    .slice(-5)
    .map((t, i) => `${String(Math.max(1, rows - 4 + i)).padStart(3, '0')} · ${t.day} · ${t.session.padEnd(8)} · ${t.dir.padEnd(5)} · ${fmtR(t.r, 2)}`);

  const activeFile = BROKER_SOURCES.find((b) => b.id === source)?.file || 'broker_export.csv';

  const startDemo = () => {
    setRows(0);
    setPhase('parsing');
  };

  return (
    <div className="ld-panel">
      <div className="ld-split-panel">
        <div className="ld-pad ld-split-left-sep">
          <div className="ld-eyebrow">Step 1 · Import or auto-sync</div>
          <h3 className="ld-panel-title" style={{ fontSize: '1.45rem' }}>Bring trades from any desk.</h3>
          <p className="ld-panel-copy" style={{ marginBottom: 16 }}>
            Drop CSV / XLSX exports with custom column mapping, or connect Tradovate, IBKR Flex, ProjectX, and Crypto webhooks.
          </p>

          <div className="ld-chips" style={{ marginBottom: 16 }}>
            {BROKER_SOURCES.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`ld-chip ${source === b.id ? 'on' : ''}`}
                onClick={() => {
                  setSource(b.id);
                  startDemo();
                }}
              >
                {b.label}
              </button>
            ))}
          </div>

          <div
            className={`ld-drop ${dragging ? 'is-drag' : ''}`}
            style={{ padding: '18px 16px' }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              startDemo();
            }}
          >
            <div style={{ display: 'grid', gap: 10, textAlign: 'left' }}>
              <div className="ld-file">
                <span style={{ color: 'var(--accent)' }}><Icon name="book" size={16} /></span>
                <span style={{ flex: 1 }}>{activeFile}</span>
                <span style={{ color: phase === 'done' ? WIN : 'var(--faint)' }}>{rows}/{SAMPLE.length}</span>
              </div>
              <div className="ld-bar"><i style={{ width: `${(rows / SAMPLE.length) * 100}%` }} /></div>
              <div className="ld-rows">
                {lastRows.map((l, i) => (
                  <div key={`${rows}-${i}`} style={{ opacity: 0.45 + i * 0.14, whiteSpace: 'pre' }}>{l}</div>
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingTop: 4 }}>
                <span className="ld-mono" style={{ fontSize: 11, color: 'var(--faint)' }}>
                  Drop any CSV/XLSX here to simulate
                </span>
                <button type="button" className="ld-btn ld-primary ld-btn-sm" onClick={startDemo}>
                  {phase === 'parsing' ? 'Parsing fills…' : 'Replay import stream'}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="ld-pad">
          <div className="ld-eyebrow">Step 2 · Instant verdict</div>
          <div className="ld-metrics" style={{ marginBottom: 14 }}>
            <div className="ld-metric">
              <div className="ld-label">Net Return</div>
              <div className="v" style={{ color: st.net >= 0 ? WIN : LOSS }}>{fmtR(st.net)}</div>
            </div>
            <div className="ld-metric">
              <div className="ld-label">Win Rate</div>
              <div className="v">{(st.wr * 100).toFixed(1)}%</div>
            </div>
            <div className="ld-metric">
              <div className="ld-label">Expectancy</div>
              <div className="v" style={{ color: accent }}>{fmtR(st.exp, 2)}</div>
            </div>
          </div>

          {rows > 1 ? (
            <EquityChart curve={st.curve} height={155} accent={accent} strokeW={2.2} />
          ) : (
            <div
              style={{
                height: 155,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--faint)',
                fontFamily: 'var(--f-mono)',
                fontSize: 12,
                border: '1px dashed var(--line)',
                borderRadius: 12,
              }}
            >
              Run sample import to stream equity curve
            </div>
          )}

          {phase === 'done' && (
            <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
              <div className="ld-insight">
                <div>
                  <b style={{ color: WIN }}>Strongest edge · {best.key}</b>
                  <p>{fmtR(best.exp, 2)} per trade across {best.n} trades ({(best.wr * 100).toFixed(0)}% win rate).</p>
                </div>
                <span className="ld-mono" style={{ fontSize: 12, color: WIN, whiteSpace: 'nowrap' }}>{fmtR(best.net)}</span>
              </div>
              <div className="ld-insight" style={{ animationDelay: '.08s' }}>
                <div>
                  <b style={{ color: LOSS }}>Biggest leak · {leak.key}</b>
                  <p>{fmtR(leak.net)} ({fmtUsd(leak.net * RISK_USD)}) across {leak.n} trades.</p>
                </div>
                <span className="ld-mono" style={{ fontSize: 12, color: LOSS, whiteSpace: 'nowrap' }}>{fmtR(leak.net)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EdgeExplorerPanel() {
  const dims = [
    ['session', 'Session'],
    ['day', 'Weekday'],
    ['dir', 'Direction'],
    ['strat', 'Playbook'],
  ];
  const [dim, setDim] = useState('session');
  const [hover, setHover] = useState(null);

  const data = useMemo(() => {
    const g =
      dim === 'strat'
        ? groupBy(SAMPLE.map((t) => ({ ...t, strat: STRATS[t.strat].name })), 'strat')
        : groupBy(SAMPLE, dim);
    const order = dim === 'session' ? SESSIONS : dim === 'day' ? DAYS : null;
    if (order) g.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    return g;
  }, [dim]);
  const maxAbs = Math.max(...data.map((d) => Math.abs(d.exp)), 0.1);

  const insights = useMemo(() => {
    const sess = groupBy(SAMPLE, 'session');
    const best = sess.filter((s) => s.n >= 15).reduce((a, b) => (b.exp > a.exp ? b : a));
    const leak = sess.reduce((a, b) => (b.net < a.net ? b : a));
    const S = SAMPLE_STATS;
    const wins = SAMPLE.filter((t) => t.r > 0).map((t) => t.r).sort((a, b) => b - a);
    const gw = wins.reduce((a, b) => a + b, 0);
    const top = wins.slice(0, Math.ceil(SAMPLE.length * 0.1)).reduce((a, b) => a + b, 0);
    const holdW = SAMPLE.filter((t) => t.r > 0);
    const holdL = SAMPLE.filter((t) => t.r <= 0);
    const hw = holdW.reduce((a, t) => a + t.hold, 0) / holdW.length;
    const hl = holdL.reduce((a, t) => a + t.hold, 0) / holdL.length;
    return [
      { tone: WIN, label: `Best window · ${best.key}`, detail: `${fmtR(best.exp, 2)} expectancy over ${best.n} trades.` },
      { tone: LOSS, label: `Primary leak · ${leak.key}`, detail: `${fmtR(leak.net)} (${fmtUsd(leak.net * RISK_USD)}) lost across ${leak.n} trades.` },
      { tone: CYAN, label: 'Payoff asymmetry', detail: `${(S.wr * 100).toFixed(0)}% win rate paired with a ${(S.avgW / S.avgL).toFixed(2)} payoff ratio.` },
      { tone: ORCHID, label: 'Hold-time leak', detail: `Losers are held ${(hl / hw).toFixed(1)}× longer than winners (${hl.toFixed(0)}m vs ${hw.toFixed(0)}m).` },
      { tone: '#E4B45A', label: 'Profit concentration', detail: `Top 10% of trades generate ${((top / gw) * 100).toFixed(0)}% of gross profit.` },
    ];
  }, []);

  return (
    <div className="ld-split" style={{ gridTemplateColumns: '1.1fr 1fr' }}>
      <div className="ld-panel ld-pad">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
          <div>
            <div className="ld-panel-title" style={{ marginBottom: 2 }}>Edge Explorer</div>
            <div className="ld-label">Expectancy per trade · slice by dimension</div>
          </div>
          <span className="ld-label">300 sample trades</span>
        </div>
        <div className="ld-chips" style={{ marginBottom: 14 }}>
          {dims.map(([k, l]) => (
            <button key={k} type="button" className={`ld-chip ${dim === k ? 'on' : ''}`} onClick={() => setDim(k)}>
              {l}
            </button>
          ))}
        </div>
        {data.map((d) => {
          const w = (Math.abs(d.exp) / maxAbs) * 50;
          const pos = d.exp >= 0;
          return (
            <div
              key={d.key}
              className="ld-eb"
              onMouseEnter={() => setHover(d.key)}
              onMouseLeave={() => setHover(null)}
            >
              <span style={{ color: 'rgba(255,255,255,.82)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={d.key}>
                {d.key}
              </span>
              <div className="ld-eb-track">
                <div
                  className="ld-eb-fill"
                  style={{
                    width: `${w}%`,
                    [pos ? 'left' : 'right']: '50%',
                    background: pos ? WIN : LOSS,
                  }}
                />
              </div>
              <span className="ld-eb-val" style={{ color: pos ? WIN : LOSS }}>{fmtR(d.exp, 2)}</span>
              {hover === d.key && (
                <div className="ld-eb-tip">
                  {d.n} trades · {(d.wr * 100).toFixed(0)}% win · net {fmtR(d.net)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
        {insights.map((it) => (
          <div key={it.label} className="ld-insight ld-hover" style={{ animation: 'none' }}>
            <div>
              <b style={{ color: it.tone }}>{it.label}</b>
              <p>{it.detail}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 12-panel dashboard showcase ---------- */
function MiniViz({ kind }) {
  const S = SAMPLE_STATS;
  const r = useMemo(() => rng(kind.length * 977 + kind.charCodeAt(0)), [kind]);
  const vals = useMemo(() => Array.from({ length: 35 }, () => r()), [r]);
  const sp = (arr, h = 44, w = 200) => {
    const mn = Math.min(...arr);
    const mx = Math.max(...arr);
    const rg = mx - mn || 1;
    return arr.map((v, i) => `${i ? 'L' : 'M'}${(i / (arr.length - 1)) * w} ${h - ((v - mn) / rg) * (h - 6) - 3}`).join(' ');
  };
  switch (kind) {
    case 'ribbon':
      return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 8 }}>
          {[['Net', fmtR(S.net, 0)], ['Win', `${(S.wr * 100).toFixed(0)}%`], ['PF', S.pf.toFixed(2)], ['Exp', fmtR(S.exp, 2)], ['Max DD', fmtR(S.maxDD, 0)], ['Streak', 'W4']].map(([l, v]) => (
            <div key={l}>
              <div className="ld-label" style={{ fontSize: 9.5 }}>{l}</div>
              <div className="ld-mono" style={{ fontWeight: 700, fontSize: 13.5 }}>{v}</div>
            </div>
          ))}
        </div>
      );
    case 'equity': {
      const c = S.curve.filter((_, i) => i % 6 === 0);
      return (
        <svg viewBox="0 0 200 44" width="100%" height="58" preserveAspectRatio="none">
          <path d={sp(c)} fill="none" stroke="var(--accent)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
        </svg>
      );
    }
    case 'calendar':
      return (
        <div className="ld-cal7">
          {vals.map((v, i) => (
            <i key={i} style={{ background: v < 0.14 ? 'rgba(255,255,255,.05)' : v < 0.5 ? hexToRgba(LOSS, 0.2 + v * 0.45) : hexToRgba(WIN, 0.2 + v * 0.5) }} />
          ))}
        </div>
      );
    case 'monthly':
      return (
        <div className="ld-bars">
          {vals.slice(0, 9).map((v, i) => (
            <i key={i} style={{ height: `${25 + v * 70}%`, background: v > 0.3 ? WIN : LOSS, opacity: 0.85 }} />
          ))}
        </div>
      );
    case 'rolling':
      return (
        <svg viewBox="0 0 200 44" width="100%" height="50" preserveAspectRatio="none">
          <path d={sp(vals.slice(0, 20).map((v, i) => v + i * 0.02))} fill="none" stroke={CYAN} strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
        </svg>
      );
    case 'hist':
      return (
        <div className="ld-bars">
          {[2, 4, 8, 14, 22, 30, 26, 18, 12, 8, 5, 3].map((h, i) => (
            <i key={i} style={{ height: `${h * 3}%`, background: i < 4 ? LOSS : WIN, opacity: 0.82 }} />
          ))}
        </div>
      );
    case 'heat':
      return (
        <div className="ld-cal7" style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}>
          {vals.slice(0, 30).map((v, i) => (
            <i key={i} style={{ background: hexToRgba(v > 0.45 ? WIN : LOSS, 0.16 + Math.abs(v - 0.45)) }} />
          ))}
        </div>
      );
    case 'cats':
      return (
        <div style={{ display: 'grid', gap: 7 }}>
          {['Session', 'Weekday', 'Side'].map((l, i) => (
            <div key={l} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className="ld-label" style={{ width: 50, fontSize: 9.5 }}>{l}</span>
              <div className="ld-bar" style={{ flex: 1 }}><i style={{ width: `${40 + vals[i] * 55}%` }} /></div>
            </div>
          ))}
        </div>
      );
    case 'rr':
      return (
        <div className="ld-bars">
          {['1:1', '1:2', '1:3', '1:4'].map((l, i) => (
            <div key={l} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
              <i style={{ width: '100%', height: `${30 + [0.3, 0.75, 1, 0.6][i] * 58}%`, background: 'var(--accent)', borderRadius: '3px 3px 0 0', opacity: 0.85 }} />
              <span className="ld-mono" style={{ fontSize: 9, color: 'var(--faint)' }}>{l}</span>
            </div>
          ))}
        </div>
      );
    case 'ratios':
      return (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {[['Sharpe', '2.1'], ['Sortino', '3.4'], ['Calmar', '4.2'], ['Kelly', '14%']].map(([l, v]) => (
            <div key={l}>
              <div className="ld-label" style={{ fontSize: 9.5 }}>{l}</div>
              <div className="ld-mono" style={{ fontWeight: 700, fontSize: 14, color: CYAN }}>{v}</div>
            </div>
          ))}
        </div>
      );
    case 'habits': {
      const w = SAMPLE.filter((t) => t.r > 0);
      const l = SAMPLE.filter((t) => t.r <= 0);
      return (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {[
            ['Avg Hold W', `${(w.reduce((a, t) => a + t.hold, 0) / w.length).toFixed(0)}m`],
            ['Avg Hold L', `${(l.reduce((a, t) => a + t.hold, 0) / l.length).toFixed(0)}m`],
            ['Payoff', (S.avgW / S.avgL).toFixed(2)],
            ['Best Trade', fmtR(Math.max(...SAMPLE.map((t) => t.r)), 1)],
          ].map(([k, v]) => (
            <div key={k}>
              <div className="ld-label" style={{ fontSize: 9.5 }}>{k}</div>
              <div className="ld-mono" style={{ fontWeight: 700, fontSize: 13.5 }}>{v}</div>
            </div>
          ))}
        </div>
      );
    }
    default:
      return (
        <div style={{ display: 'grid', gap: 5 }}>
          {STRATS.map((s, i) => (
            <div key={s.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11 }}>
              <span style={{ color: 'rgba(255,255,255,.78)' }}>{s.name}</span>
              <span className="ld-mono" style={{ color: i === 2 ? LOSS : WIN }}>
                {i === 2 ? '−' : '+'}
                {(8 + vals[i] * 20).toFixed(0)}R
              </span>
            </div>
          ))}
        </div>
      );
  }
}

const PANELS = [
  { id: 'kpi', label: 'Key metrics ribbon', kind: 'ribbon', span: 's4' },
  { id: 'hero', label: 'Equity & drawdown', kind: 'equity', span: 's2' },
  { id: 'cal', label: 'P&L calendar', kind: 'calendar', span: 's2' },
  { id: 'monthly', label: 'Monthly performance', kind: 'monthly' },
  { id: 'rolling', label: 'Rolling expectancy', kind: 'rolling' },
  { id: 'dist', label: 'Trade distribution', kind: 'hist' },
  { id: 'time', label: 'Edge by time', kind: 'heat' },
  { id: 'cats', label: 'Session / day / side', kind: 'cats' },
  { id: 'rr', label: 'R:R sweep', kind: 'rr' },
  { id: 'adv', label: 'Risk ratios', kind: 'ratios' },
  { id: 'habits', label: 'Habits & payoff', kind: 'habits' },
  { id: 'strat', label: 'Playbooks', kind: 'strat' },
];
const PRESETS = [
  ['Daily', ['kpi', 'hero', 'cal', 'habits', 'strat', 'cats']],
  ['Weekly Review', ['kpi', 'hero', 'monthly', 'rolling', 'dist', 'time', 'adv', 'rr']],
  ['Everything', PANELS.map((p) => p.id)],
];

function DashboardPanels() {
  const [on, setOn] = useState(() => new Set(PRESETS[0][1]));
  const [preset, setPreset] = useState(0);
  const toggle = (id) => {
    setPreset(-1);
    setOn((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  return (
    <div className="ld-panel ld-pad">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <div className="ld-chips">
          {PRESETS.map(([n, ids], i) => (
            <button
              key={n}
              type="button"
              className={`ld-chip ${preset === i ? 'on' : ''}`}
              onClick={() => {
                setPreset(i);
                setOn(new Set(ids));
              }}
            >
              Preset {i + 1} · {n}
            </button>
          ))}
        </div>
        <span className="ld-label">Tap panels to toggle visibility</span>
      </div>
      <div className="ld-chips" style={{ marginBottom: 18 }}>
        {PANELS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`ld-chip ${on.has(p.id) ? 'on' : ''}`}
            style={{ fontSize: 11 }}
            onClick={() => toggle(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="ld-pgrid">
        {PANELS.filter((p) => on.has(p.id)).map((p) => (
          <div key={p.id} className={`ld-pcell ${p.span || ''}`}>
            <div className="t">{p.label}</div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <MiniViz kind={p.kind} />
            </div>
          </div>
        ))}
      </div>
      {on.size === 0 && (
        <div style={{ textAlign: 'center', padding: 32, color: 'var(--faint)', fontFamily: 'var(--f-mono)', fontSize: 12 }}>
          All panels hidden — select a preset or toggle a panel above.
        </div>
      )}
    </div>
  );
}

function WorkflowSection({ accent }) {
  const [tab, setTab] = useState('import');
  return (
    <section id="workflow" className="ld-sec">
      <div className="ld-wrap">
        <div className="ld-head ld-reveal">
          <div className="ld-eyebrow">01. Import &amp; Edge Discovery</div>
          <h2 className="ld-h2">
            Upload your history. Isolate your <span className="ld-gradtext">edge</span>.
          </h2>
          <p className="ld-sub">
            Sync directly from supported brokers or drop a CSV/XLSX sheet, then slice performance across 12 customizable dashboard panels.
          </p>
          <div style={{ marginTop: 22 }}>
            <div className="ld-seg" role="tablist" aria-label="Workflow views">
              {[
                ['import', 'Broker Import & Sync'],
                ['explorer', 'Edge Explorer'],
                ['panels', '12-Panel Grid'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  className={`ld-seg-btn ${tab === k ? 'on' : ''}`}
                  onClick={() => setTab(k)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="ld-reveal">
          {tab === 'import' && <ImportAndSyncPanel accent={accent} />}
          {tab === 'explorer' && <EdgeExplorerPanel />}
          {tab === 'panels' && <DashboardPanels />}
        </div>

        <div className="ld-meta-line ld-reveal">
          Custom columns · Auto-tag rules · Daily notebook &amp; pre-trade checklists · Verified shareable tear sheets
        </div>
      </div>
    </section>
  );
}

/* ---------- Section 2: Quant Lab (Backtester R:R + Monte Carlo) ---------- */
function genEquity(winRate, rr, n, seed) {
  const r = rng(seed * 7919 + 13);
  const pts = [0];
  let eq = 0;
  for (let i = 0; i < n; i++) {
    eq += r() < winRate ? rr : -1;
    pts.push(eq);
  }
  return pts;
}

const PROP_MODES = [
  { id: 'none', label: 'Standard', targetR: null, maxDdR: null },
  { id: 'ftmo', label: 'FTMO 10%', targetR: 10, maxDdR: 10 },
  { id: 'topstep', label: 'Topstep EOD', targetR: 12, maxDdR: 8 },
];

function RrSimulator({ accent }) {
  const [wr, setWr] = useState(55);
  const [rr, setRr] = useState(1.8);
  const [n, setN] = useState(200);
  const [seed, setSeed] = useState(7);
  const [propId, setPropId] = useState('ftmo');

  const stats = useMemo(() => {
    const p = wr / 100;
    return {
      exp: p * rr - (1 - p),
      pf: (p * rr) / Math.max(1e-4, 1 - p),
      kelly: p - (1 - p) / Math.max(1e-4, rr),
    };
  }, [wr, rr]);

  const curve = useMemo(() => genEquity(wr / 100, rr, n, seed), [wr, rr, n, seed]);
  const st = useMemo(() => computeStats(curve.slice(1).map((_, i) => ({ r: curve[i + 1] - curve[i] }))), [curve]);
  const prop = PROP_MODES.find((m) => m.id === propId) || PROP_MODES[0];

  let propStatus = 'No prop cap';
  let propColor = 'var(--dim)';
  if (prop.targetR != null) {
    const breached = Math.abs(st.maxDD) >= prop.maxDdR;
    const passed = !breached && st.net >= prop.targetR;
    if (breached) {
      propStatus = `Breached −${prop.maxDdR}R limit`;
      propColor = LOSS;
    } else if (passed) {
      propStatus = `Passed +${prop.targetR}R target`;
      propColor = WIN;
    } else {
      propStatus = `In progress (${fmtR(st.net)})`;
      propColor = accent;
    }
  }

  const col = stats.exp >= 0 ? WIN : LOSS;

  return (
    <div className="ld-panel">
      <div className="ld-split-sim">
        <div className="ld-pad ld-split-left-sep">
          <div className="ld-eyebrow">Backtester &amp; Prop Rules · Pro</div>
          <h3 className="ld-panel-title" style={{ fontSize: '1.35rem', marginBottom: 18 }}>
            Stress-test R:R before risking capital
          </h3>
          <div className="ld-slide">
            <div className="ld-slide-top"><span>Win Rate</span><b>{wr}%</b></div>
            <input className="ld-range" type="range" min="20" max="85" value={wr} onChange={(e) => setWr(+e.target.value)} />
          </div>
          <div className="ld-slide">
            <div className="ld-slide-top"><span>Risk : Reward</span><b>{rr.toFixed(1)}R</b></div>
            <input className="ld-range" type="range" min="0.5" max="5" step="0.1" value={rr} onChange={(e) => setRr(+e.target.value)} />
          </div>
          <div className="ld-slide">
            <div className="ld-slide-top"><span>Sample Size</span><b>{n} trades</b></div>
            <input className="ld-range" type="range" min="50" max="500" step="10" value={n} onChange={(e) => setN(+e.target.value)} />
          </div>
          <div style={{ marginBottom: 16 }}>
            <div className="ld-label" style={{ marginBottom: 8 }}>Prop Firm Rule Overlay</div>
            <div className="ld-chips">
              {PROP_MODES.map((m) => (
                <button key={m.id} type="button" className={`ld-chip ${propId === m.id ? 'on' : ''}`} onClick={() => setPropId(m.id)}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="ld-btn ld-secondary ld-btn-sm" style={{ width: '100%' }} onClick={() => setSeed((s) => s + 1)}>
            <Icon name="gear" size={14} /> Reroll path
          </button>
        </div>

        <div className="ld-pad">
          <div className="ld-metrics" style={{ marginBottom: 18 }}>
            <div>
              <div className="ld-label">Expectancy</div>
              <div className="ld-big" style={{ color: col, marginTop: 6 }}>{fmtR(stats.exp, 2)}</div>
              <div className="ld-mono" style={{ fontSize: 11.5, color: 'var(--faint)', marginTop: 6 }}>
                {fmtUsd(stats.exp * 100)} per $100 risk
              </div>
            </div>
            <div>
              <div className="ld-label">Profit Factor</div>
              <div className="ld-big" style={{ marginTop: 6 }}>{stats.pf.toFixed(2)}</div>
              <div className="ld-mono" style={{ fontSize: 11.5, color: 'var(--faint)', marginTop: 6 }}>
                {stats.pf >= 2 ? 'Elite edge' : stats.pf >= 1.5 ? 'Solid edge' : stats.pf >= 1 ? 'Marginal' : 'Negative EV'}
              </div>
            </div>
            <div>
              <div className="ld-label">Kelly Fraction</div>
              <div className="ld-big" style={{ color: stats.kelly >= 0 ? CYAN : LOSS, marginTop: 6 }}>
                {(stats.kelly * 100).toFixed(1)}%
              </div>
              <div className="ld-mono" style={{ fontSize: 11.5, color: propColor, marginTop: 6 }}>
                {propStatus}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, flexWrap: 'wrap', gap: 8 }} className="ld-mono">
            <span className="ld-label">Simulated sequence · hover to inspect</span>
            <span style={{ fontSize: 12 }}>
              <span style={{ color: 'var(--faint)' }}>End </span>
              <b style={{ color: col }}>{fmtR(st.net)}</b>
              <span style={{ color: 'var(--faint)', marginLeft: 12 }}>Max DD </span>
              <b style={{ color: LOSS }}>{fmtR(st.maxDD)}</b>
            </span>
          </div>
          <EquityChart curve={curve} height={215} accent={accent} scrub />
        </div>
      </div>
    </div>
  );
}

const MC_METHODS = [
  ['perm', 'Permutation', 'Same trades, shuffled order. Isolates sequence drawdown risk with identical final R.'],
  ['boot', 'Bootstrap', 'Resampled with replacement. Reveals the full probability cone of future returns.'],
  ['block', 'Block Bootstrap', '5-trade blocks preserved. Retains winning and losing streak clustering.'],
];

function runMC(method, runs, seed) {
  const r = rng(seed);
  const src = SAMPLE.map((t) => t.r);
  const n = src.length;
  const finals = new Float32Array(runs);
  const dds = new Float32Array(runs);
  const keep = 240;
  const paths = [];
  const buf = new Float32Array(n);
  for (let k = 0; k < runs; k++) {
    if (method === 'perm') {
      for (let i = 0; i < n; i++) buf[i] = src[i];
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        const t = buf[i];
        buf[i] = buf[j];
        buf[j] = t;
      }
    } else if (method === 'boot') {
      for (let i = 0; i < n; i++) buf[i] = src[Math.floor(r() * n)];
    } else {
      let i = 0;
      while (i < n) {
        const s = Math.floor(r() * n);
        for (let b = 0; b < 5 && i < n; b++, i++) buf[i] = src[(s + b) % n];
      }
    }
    let eq = 0;
    let peak = 0;
    let dd = 0;
    const path = k < keep ? new Float32Array(n + 1) : null;
    for (let i = 0; i < n; i++) {
      eq += buf[i];
      if (eq > peak) peak = eq;
      if (eq - peak < dd) dd = eq - peak;
      if (path) path[i + 1] = eq;
    }
    finals[k] = eq;
    dds[k] = -dd;
    if (path) paths.push(path);
  }
  const sf = Float32Array.from(finals).sort();
  const sd = Float32Array.from(dds).sort();
  const q = (a, p) => a[Math.min(a.length - 1, Math.floor(a.length * p))];
  const p5 = [];
  const p95 = [];
  for (let i = 0; i <= n; i++) {
    const col = paths.map((p) => p[i]).sort((a, b) => a - b);
    p5.push(col[Math.floor(col.length * 0.05)]);
    p95.push(col[Math.floor(col.length * 0.95)]);
  }
  const maxDDv = sd[sd.length - 1] || 1;
  const bins = Array(20).fill(0);
  for (const v of dds) bins[Math.min(19, Math.floor((v / (maxDDv + 1e-6)) * 20))]++;
  return {
    paths,
    p5,
    p95,
    dds: sd,
    finals: sf,
    med: q(sf, 0.5),
    lo: q(sf, 0.05),
    hi: q(sf, 0.95),
    medDD: q(sd, 0.5),
    bins,
    maxDDv,
    n,
  };
}

function MonteCarloPanel({ accent }) {
  const [method, setMethod] = useState('boot');
  const [runs, setRuns] = useState(5000);
  const [seed, setSeed] = useState(4217);
  const [limit, setLimit] = useState(12);
  const res = useMemo(() => runMC(method, runs, seed), [method, runs, seed]);

  const W = 800;
  const H = 230;
  const geo = useMemo(() => {
    const all = [...res.p5, ...res.p95, ...res.paths.slice(0, 45).flatMap((p) => Array.from(p))];
    const mn = Math.min(...all, 0);
    const mx = Math.max(...all, 1);
    const rg = mx - mn || 1;
    const Y = (v) => H - ((v - mn) / rg) * (H - 22) - 11;
    const X = (i) => (i / res.n) * W;
    const mk = (arr) => Array.from(arr).map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
    return { lines: res.paths.slice(0, 45).map(mk), p5: mk(res.p5), p95: mk(res.p95), zero: Y(0) };
  }, [res]);

  const probDD = useMemo(() => {
    let c = 0;
    for (const v of res.dds) if (v >= limit) c++;
    return c / res.dds.length;
  }, [res, limit]);

  const probProfit = useMemo(() => {
    let c = 0;
    for (const v of res.finals) if (v > 0) c++;
    return c / res.finals.length;
  }, [res]);

  const bm = Math.max(...res.bins, 1);
  const limitX = Math.min(100, (limit / (res.maxDDv + 1e-6)) * 100);

  return (
    <div className="ld-panel ld-pad">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16, marginBottom: 18 }}>
        <div>
          <div className="ld-eyebrow">Monte Carlo Engine · Pro</div>
          <h3 className="ld-panel-title" style={{ fontSize: '1.45rem' }}>
            {runs.toLocaleString('en-US')} possible futures in one pass
          </h3>
          <p className="ld-panel-copy" style={{ maxWidth: 560 }}>
            {MC_METHODS.find((m) => m[0] === method)?.[2]}
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="ld-mono" style={{ fontSize: 11.5, color: 'var(--faint)' }}>seed {seed}</span>
          <button type="button" className="ld-btn ld-primary ld-btn-sm" onClick={() => setSeed((s) => s + 1)}>
            Re-run
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginBottom: 18 }}>
        <div className="ld-chips">
          {MC_METHODS.map(([k, l]) => (
            <button key={k} type="button" className={`ld-chip ${method === k ? 'on' : ''}`} onClick={() => setMethod(k)}>
              {l}
            </button>
          ))}
        </div>
        <div className="ld-chips">
          {[1000, 5000, 10000].map((v) => (
            <button key={v} type="button" className={`ld-chip ${runs === v ? 'on' : ''}`} onClick={() => setRuns(v)}>
              {v.toLocaleString('en-US')} runs
            </button>
          ))}
        </div>
      </div>

      <div className="ld-metrics" style={{ marginBottom: 18 }}>
        {[
          ['Median Final', fmtR(res.med), res.med >= 0 ? WIN : LOSS],
          ['5th Percentile', fmtR(res.lo), LOSS],
          ['95th Percentile', fmtR(res.hi), WIN],
          ['P(Profit)', `${(probProfit * 100).toFixed(1)}%`, '#fff'],
          [`P(DD ≥ ${limit}R)`, `${(probDD * 100).toFixed(1)}%`, probDD > 0.25 ? LOSS : accent],
          ['Median Max DD', `−${res.medDD.toFixed(1)}R`, LOSS],
        ].map(([l, v, c]) => (
          <div key={l} className="ld-metric">
            <div className="ld-label">{l}</div>
            <div className="v" style={{ color: c }}>{v}</div>
          </div>
        ))}
      </div>

      <div className="ld-split" style={{ gridTemplateColumns: '1.65fr 1fr', gap: 20 }}>
        <div>
          <div className="ld-label" style={{ marginBottom: 6 }}>Simulated paths · 5th–95th percentile cone</div>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" height="225" preserveAspectRatio="none" style={{ display: 'block' }}>
            {[0.25, 0.5, 0.75].map((f) => (
              <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="rgba(255,255,255,.05)" />
            ))}
            <line x1="0" x2={W} y1={geo.zero} y2={geo.zero} stroke="rgba(255,255,255,.16)" strokeDasharray="4 5" />
            {geo.lines.map((d, i) => (
              <path key={`${method}-${seed}-${i}`} d={d} fill="none" stroke={hexToRgba(accent, 0.16)} strokeWidth="1" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={geo.p95} fill="none" stroke={hexToRgba(accent, 0.85)} strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
            <path d={geo.p5} fill="none" stroke="rgba(244,88,102,.85)" strokeWidth="2" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>

        <div>
          <div className="ld-label" style={{ marginBottom: 6 }}>Max drawdown distribution</div>
          <div style={{ position: 'relative', height: 225, display: 'flex', alignItems: 'flex-end', gap: 3, paddingBottom: 18 }}>
            {res.bins.map((b, i) => (
              <i
                key={i}
                style={{
                  flex: 1,
                  height: `${(b / bm) * 100}%`,
                  minHeight: 2,
                  background: ((i + 0.5) / 20) * 100 >= limitX ? LOSS : hexToRgba(accent, 0.7),
                  borderRadius: '3px 3px 0 0',
                  transition: 'height .4s var(--ease-expo)',
                }}
              />
            ))}
            <div style={{ position: 'absolute', left: `${limitX}%`, top: 0, bottom: 18, width: 1.5, background: '#fff', opacity: 0.65 }} />
            <span className="ld-mono" style={{ position: 'absolute', bottom: 0, left: 0, fontSize: 10, color: 'var(--faint)' }}>0R</span>
            <span className="ld-mono" style={{ position: 'absolute', bottom: 0, right: 0, fontSize: 10, color: 'var(--faint)' }}>
              −{res.maxDDv.toFixed(0)}R
            </span>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 360, marginTop: 14 }}>
        <div className="ld-slide-top"><span>Drawdown Threshold</span><b>{limit}R</b></div>
        <input className="ld-range" type="range" min="4" max="30" value={limit} onChange={(e) => setLimit(+e.target.value)} />
      </div>
    </div>
  );
}

/* ---------- Section 3: Markets, Macro & Desk Bento ---------- */
const INSTR = [
  { s: 'NQ', pv: 20 },
  { s: 'MNQ', pv: 2 },
  { s: 'ES', pv: 50 },
  { s: 'MES', pv: 5 },
  { s: 'GC', pv: 100 },
  { s: 'CL', pv: 1000 },
];

function PositionCalc() {
  const [ins, setIns] = useState(1);
  const [bal, setBal] = useState(25000);
  const [risk, setRisk] = useState(1);
  const [stop, setStop] = useState(20);
  const [tr, setTr] = useState(2);

  const pv = INSTR[ins].pv;
  const riskUsd = (bal * risk) / 100;
  const per = Math.max(0.0001, stop * pv);
  const contracts = Math.floor(riskUsd / per);
  const real = contracts * per;

  return (
    <div>
      <div className="ld-chips" style={{ marginBottom: 12 }}>
        {INSTR.map((x, i) => (
          <button key={x.s} type="button" className={`ld-chip ${ins === i ? 'on' : ''}`} onClick={() => setIns(i)}>
            {x.s}
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginBottom: 12 }}>
        {[
          ['Balance $', bal, setBal, 500],
          ['Risk %', risk, setRisk, 0.25],
          ['Stop (pts)', stop, setStop, 1],
          ['Target (R)', tr, setTr, 0.5],
        ].map(([l, v, f, st]) => (
          <label key={l}>
            <div className="ld-label" style={{ marginBottom: 4 }}>{l}</div>
            <input
              className="ld-input"
              type="number"
              min="0"
              step={st}
              value={v}
              onChange={(e) => f(Math.max(0, +e.target.value))}
            />
          </label>
        ))}
      </div>
      <div className="ld-metrics">
        <div className="ld-metric on">
          <div className="ld-label">Contracts</div>
          <div className="v" style={{ fontSize: '1.5rem', color: 'var(--accent)' }}>{contracts}</div>
        </div>
        <div className="ld-metric">
          <div className="ld-label">Real Risk</div>
          <div className="v">${Math.round(real).toLocaleString('en-US')}</div>
        </div>
        <div className="ld-metric">
          <div className="ld-label">Target</div>
          <div className="v" style={{ color: WIN }}>+${Math.round(real * tr).toLocaleString('en-US')}</div>
        </div>
      </div>
    </div>
  );
}

function EconCalendar() {
  const [elapsedSec, setElapsedSec] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const evs = [
    { ccy: 'USD', name: 'CPI y/y', off: 47 * 60 + 18, imp: 3 },
    { ccy: 'USD', name: 'Non-Farm Payrolls', off: 3 * 3600 + 12 * 60, imp: 3 },
    { ccy: 'EUR', name: 'ECB Rate Decision', off: 5 * 3600 + 30 * 60, imp: 3 },
    { ccy: 'GBP', name: 'UK GDP m/m', off: 8 * 3600 + 45, imp: 2 },
  ];

  const fmt = (s) => {
    const v = Math.max(0, s);
    return `${String(Math.floor(v / 3600)).padStart(2, '0')}:${String(Math.floor((v % 3600) / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
  };

  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {evs.map((e) => (
        <div key={e.name} className="ld-ev">
          <span className="ld-mono" style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600 }}>{e.ccy}</span>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className={`ld-imp ${e.imp === 2 ? 'med' : ''}`}>
              {[0, 1, 2].map((k) => (
                <i key={k} className={k < e.imp ? 'on' : ''} />
              ))}
            </span>
            <span>{e.name}</span>
          </span>
          <span className="ld-mono" style={{ fontSize: 12, color: 'var(--dim)' }}>{fmt(e.off - elapsedSec)}</span>
        </div>
      ))}
    </div>
  );
}

function SessionRing({ accent }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);
  const hr = now.getUTCHours() + now.getUTCMinutes() / 60;
  const pol = (h, r) => {
    const a = (h / 24) * 2 * Math.PI - Math.PI / 2;
    return [100 + r * Math.cos(a), 100 + r * Math.sin(a)];
  };
  const arc = (a, b, r) => {
    const [x1, y1] = pol(a, r);
    const [x2, y2] = pol(b, r);
    return `M${x1} ${y1} A${r} ${r} 0 ${b - a > 12 ? 1 : 0} 1 ${x2} ${y2}`;
  };
  const S = [
    ['Asia', 0, 9, 76, ORCHID],
    ['London', 7, 16, 62, CYAN],
    ['New York', 12, 21, 48, accent],
  ];
  const live = S.filter(([, a, b]) => hr >= a && hr < b).map((s) => s[0]);
  const [hx, hy] = pol(hr, 84);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <svg viewBox="0 0 200 200" width="128" height="128" aria-hidden="true" style={{ flexShrink: 0 }}>
        <circle cx="100" cy="100" r="86" fill="none" stroke="rgba(255,255,255,.07)" />
        {S.map(([n, a, b, r, c]) => (
          <path key={n} d={arc(a, b, r)} fill="none" stroke={c} strokeWidth="9" strokeLinecap="round" opacity={live.includes(n) ? 1 : 0.34} />
        ))}
        <line x1="100" y1="100" x2={hx} y2={hy} stroke="#fff" strokeWidth="1.6" />
        <circle cx="100" cy="100" r="4" fill="#fff" />
      </svg>
      <div style={{ display: 'grid', gap: 7, fontSize: 12.5 }}>
        {S.map(([n, , , , c]) => (
          <div key={n} style={{ display: 'flex', gap: 8, alignItems: 'center', color: live.includes(n) ? '#fff' : 'var(--faint)' }}>
            <span style={{ color: c, fontWeight: 700 }}>{n}</span>
            {live.includes(n) && <span className="ld-mono" style={{ fontSize: 10.5, color: WIN }}>Active</span>}
          </div>
        ))}
        <span className="ld-mono" style={{ fontSize: 11, color: 'var(--faint)' }}>
          {String(now.getUTCHours()).padStart(2, '0')}:{String(now.getUTCMinutes()).padStart(2, '0')} UTC
        </span>
      </div>
    </div>
  );
}

function GexLevelsCard() {
  const [sym, setSym] = useState('NQ');
  const [mode, setMode] = useState('chart');
  const [visibleLvls, setVisibleLvls] = useState(() => new Set(['Call Resistance', 'Gamma Wall', 'HVL Pivot', 'Put Support']));
  const levels =
    sym === 'NQ'
      ? [
          ['Call Resistance', 21640, LOSS],
          ['Gamma Wall', 21580, '#E4B45A'],
          ['0DTE High', 21540, ORCHID],
          ['HVL Pivot', 21490, CYAN],
          ['0DTE Low', 21440, ORCHID],
          ['Put Support', 21360, WIN],
        ]
      : [
          ['Call Resistance', 6095, LOSS],
          ['Gamma Wall', 6065, '#E4B45A'],
          ['0DTE High', 6045, ORCHID],
          ['HVL Pivot', 6025, CYAN],
          ['0DTE Low', 6000, ORCHID],
          ['Put Support', 5970, WIN],
        ];

  const base = sym === 'NQ' ? 21490 : 6025;
  const step = sym === 'NQ' ? 22 : 6.5;
  const candles = useMemo(() => {
    const offsets = [-1.8, -0.9, -1.3, 0.2, 1.4, 2.3, 1.7, 3.1, 4.1, 3.4, 2.1, 0.8, -0.6, -2.1, -3.4, -1.6, 0.4, 1.9];
    return offsets.map((o, idx) => {
      const prev = idx > 0 ? offsets[idx - 1] : o - 0.5;
      const open = base + prev * step;
      const close = base + o * step;
      const high = Math.max(open, close) + step * 0.85;
      const low = Math.min(open, close) - step * 0.75;
      return { o: open, h: high, l: low, c: close };
    });
  }, [base, step]);

  const toggleLvl = (name) => {
    setVisibleLvls((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const lo = levels[levels.length - 1][1] - step;
  const hi = levels[0][1] + step;
  const rg = hi - lo || 1;
  const Y = (v) => 136 - ((v - lo) / rg) * 124 - 6;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div className="ld-chips">
          {['NQ', 'ES'].map((s) => (
            <button key={s} type="button" className={`ld-chip ${sym === s ? 'on' : ''}`} onClick={() => setSym(s)}>
              {s}
            </button>
          ))}
        </div>
        <div className="ld-chips">
          <button type="button" className={`ld-chip ${mode === 'chart' ? 'on' : ''}`} style={{ fontSize: 10.5, minHeight: 28, padding: '3px 9px' }} onClick={() => setMode('chart')}>
            Chart Overlay
          </button>
          <button type="button" className={`ld-chip ${mode === 'levels' ? 'on' : ''}`} style={{ fontSize: 10.5, minHeight: 28, padding: '3px 9px' }} onClick={() => setMode('levels')}>
            Ladder
          </button>
        </div>
      </div>

      {mode === 'chart' ? (
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {levels.filter(([l]) => !l.startsWith('0DTE')).map(([l, , c]) => {
              const on = visibleLvls.has(l);
              return (
                <button
                  key={l}
                  type="button"
                  onClick={() => toggleLvl(l)}
                  className="ld-mono"
                  style={{
                    fontSize: 10,
                    padding: '2px 7px',
                    borderRadius: 5,
                    border: `1px solid ${on ? c : 'rgba(255,255,255,.1)'}`,
                    background: on ? hexToRgba(c, 0.14) : 'transparent',
                    color: on ? c : 'var(--faint)',
                  }}
                >
                  {l.replace(' Resistance', '').replace(' Support', '')}
                </button>
              );
            })}
          </div>
          <svg viewBox="0 0 360 140" width="100%" height="142" style={{ borderRadius: 8, border: '1px solid var(--line-soft)', background: 'rgba(255,255,255,.018)' }} aria-label="GEX levels overlay chart">
            {levels.filter(([l]) => visibleLvls.has(l)).map(([l, p, c]) => (
              <g key={l}>
                <line x1="0" x2="310" y1={Y(p)} y2={Y(p)} stroke={c} strokeWidth="1.2" strokeDasharray="4 3" opacity="0.85" />
                <text x="314" y={Y(p) + 3.5} fill={c} fontSize="9" fontFamily="JetBrains Mono, monospace">
                  {p.toLocaleString('en-US')}
                </text>
              </g>
            ))}
            {candles.map((k, idx) => {
              const x = 10 + idx * 16.5;
              const up = k.c >= k.o;
              return (
                <g key={idx}>
                  <line x1={x + 4} x2={x + 4} y1={Y(k.h)} y2={Y(k.l)} stroke={up ? WIN : LOSS} strokeWidth="1.2" />
                  <rect x={x} width="8" y={Y(Math.max(k.o, k.c))} height={Math.max(2, Math.abs(Y(k.o) - Y(k.c)))} fill={up ? WIN : LOSS} rx="1" />
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        levels.map(([l, p, c]) => (
          <div key={l} className="ld-lvl">
            <span style={{ width: 116, color: 'rgba(242,244,248,.76)' }}>{l}</span>
            <i style={{ borderColor: c }} />
            <b style={{ color: c }}>{p.toLocaleString('en-US')}</b>
          </div>
        ))
      )}
    </div>
  );
}

function ReplaySandboxPanel({ accent }) {
  const candles = useMemo(() => {
    const r = rng(88421);
    const out = [];
    let p = 21460;
    for (let i = 0; i < 42; i++) {
      const drift = i > 14 && i < 28 ? 4.2 : i >= 28 ? -2.4 : 1.1;
      const delta = (r() - 0.47) * 18 + drift;
      const o = p;
      const c = o + delta;
      const h = Math.max(o, c) + 4 + r() * 8;
      const l = Math.min(o, c) - 4 - r() * 8;
      out.push({ o, h, l, c });
      p = c;
    }
    return out;
  }, []);

  const [cursor, setCursor] = useState(18);
  const [ticket, setTicket] = useState({ side: 'long', entryIdx: 12, slPts: 18, tpPts: 36 });
  const visible = candles.slice(0, cursor + 1);
  const currentClose = visible[visible.length - 1]?.c ?? candles[0].c;
  const entryBar = candles[Math.min(ticket.entryIdx, cursor)] || candles[0];
  const entryPx = entryBar.c;
  const isLong = ticket.side === 'long';
  const slPx = isLong ? entryPx - ticket.slPts : entryPx + ticket.slPts;
  const tpPx = isLong ? entryPx + ticket.tpPts : entryPx - ticket.tpPts;
  const diffPts = (currentClose - entryPx) * (isLong ? 1 : -1);
  const openR = ticket.slPts > 0 ? diffPts / ticket.slPts : 0;

  const mn = Math.min(...visible.map((c) => c.l), slPx) - 6;
  const mx = Math.max(...visible.map((c) => c.h), tpPx) + 6;
  const rg = mx - mn || 1;
  const Y = (v) => 176 - ((v - mn) / rg) * 160 - 8;
  const bw = 640 / candles.length;

  return (
    <div className="ld-panel ld-pad" style={{ marginBottom: 22 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div>
          <div className="ld-eyebrow" style={{ marginBottom: 4 }}>Interactive Candle Replay Sandbox · Free Preview</div>
          <h3 className="ld-panel-title" style={{ marginBottom: 0 }}>Scrub candles bar-by-bar &amp; test an instant Long/Short ticket</h3>
        </div>
        <div className="ld-chips">
          <button
            type="button"
            className="ld-chip"
            onClick={() => setTicket({ side: 'long', entryIdx: cursor, slPts: 18, tpPts: 36 })}
            style={{ color: WIN, borderColor: hexToRgba(WIN, 0.35) }}
          >
            Simulated Long @ Bar {cursor + 1}
          </button>
          <button
            type="button"
            className="ld-chip"
            onClick={() => setTicket({ side: 'short', entryIdx: cursor, slPts: 18, tpPts: 36 })}
            style={{ color: LOSS, borderColor: hexToRgba(LOSS, 0.35) }}
          >
            Simulated Short @ Bar {cursor + 1}
          </button>
          <button
            type="button"
            className="ld-chip on"
            onClick={() => setCursor((c) => (c >= candles.length - 1 ? 10 : c + 1))}
          >
            +1 Bar
          </button>
        </div>
      </div>

      <div className="ld-split-sim" style={{ gap: 18 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="ld-metrics" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <div className="ld-metric on">
              <div className="ld-label">Replay Bar</div>
              <div className="v" style={{ color: accent }}>{cursor + 1} / {candles.length}</div>
            </div>
            <div className="ld-metric">
              <div className="ld-label">Sim P&amp;L ({ticket.side.toUpperCase()})</div>
              <div className="v" style={{ color: openR >= 0 ? WIN : LOSS }}>{fmtR(openR, 2)}</div>
            </div>
            <div className="ld-metric">
              <div className="ld-label">Entry Price</div>
              <div className="v">{entryPx.toFixed(1)}</div>
            </div>
            <div className="ld-metric">
              <div className="ld-label">Last Close</div>
              <div className="v">{currentClose.toFixed(1)}</div>
            </div>
          </div>

          <div className="ld-slide" style={{ marginBottom: 4 }}>
            <div className="ld-slide-top"><span>Replay Bar Scrubber</span><b>{Math.round(((cursor + 1) / candles.length) * 100)}%</b></div>
            <input
              className="ld-range"
              type="range"
              min={Math.max(4, ticket.entryIdx)}
              max={candles.length - 1}
              value={cursor}
              onChange={(e) => setCursor(Number(e.target.value))}
              aria-label="Replay candle scrubber"
            />
          </div>

          <Link to="/pricing" className="ld-btn ld-secondary ld-btn-sm" style={{ marginTop: 'auto' }}>
            Unlock Multi-Asset Replay &amp; 3-Pane Split <Icon name="arrow" size={14} />
          </Link>
        </div>

        <div style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid var(--line-soft)', background: 'rgba(255,255,255,.018)' }}>
          <svg viewBox="0 0 640 180" width="100%" height="186" aria-label="Interactive replay candlestick preview">
            <rect
              x={ticket.entryIdx * bw}
              width={Math.max(bw, (cursor - ticket.entryIdx + 1) * bw)}
              y={Math.min(Y(entryPx), Y(tpPx))}
              height={Math.max(4, Math.abs(Y(tpPx) - Y(entryPx)))}
              fill="rgba(24,212,158,.11)"
              stroke={WIN}
              strokeDasharray="4 3"
            />
            <rect
              x={ticket.entryIdx * bw}
              width={Math.max(bw, (cursor - ticket.entryIdx + 1) * bw)}
              y={Math.min(Y(entryPx), Y(slPx))}
              height={Math.max(4, Math.abs(Y(slPx) - Y(entryPx)))}
              fill="rgba(244,88,102,.11)"
              stroke={LOSS}
              strokeDasharray="4 3"
            />
            <line x1={ticket.entryIdx * bw} x2="640" y1={Y(entryPx)} y2={Y(entryPx)} stroke={accent} strokeWidth="1.4" strokeDasharray="3 3" />
            {visible.map((k, idx) => {
              const up = k.c >= k.o;
              return (
                <g key={idx}>
                  <line x1={idx * bw + bw / 2} x2={idx * bw + bw / 2} y1={Y(k.h)} y2={Y(k.l)} stroke={up ? WIN : LOSS} strokeWidth="1.5" />
                  <rect
                    x={idx * bw + 2.5}
                    width={Math.max(3, bw - 5)}
                    y={Y(Math.max(k.o, k.c))}
                    height={Math.max(2, Math.abs(Y(k.o) - Y(k.c)))}
                    fill={up ? WIN : LOSS}
                    rx="1"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
}

function MacroMatrixCard({ accent }) {
  const [preset, setPreset] = useState('riskon');
  const bars =
    preset === 'riskon'
      ? [
          ['AUD', 82, WIN],
          ['NZD', 74, WIN],
          ['EUR', 61, CYAN],
          ['GBP', 55, CYAN],
          ['CAD', 44, accent],
          ['USD', 31, LOSS],
          ['CHF', 24, LOSS],
          ['JPY', 18, LOSS],
        ]
      : [
          ['USD', 86, WIN],
          ['JPY', 76, WIN],
          ['CHF', 68, CYAN],
          ['CAD', 51, accent],
          ['EUR', 39, LOSS],
          ['GBP', 34, LOSS],
          ['AUD', 22, LOSS],
          ['NZD', 19, LOSS],
        ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div className="ld-chips">
          <button type="button" className={`ld-chip ${preset === 'riskon' ? 'on' : ''}`} onClick={() => setPreset('riskon')}>
            Risk-On Regime
          </button>
          <button type="button" className={`ld-chip ${preset === 'riskoff' ? 'on' : ''}`} onClick={() => setPreset('riskoff')}>
            USD Bid Regime
          </button>
        </div>
        <span className="ld-label">8-Currency Relative Strength</span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 14 }}>
        {bars.map(([ccy, val, col]) => (
          <div key={ccy} style={{ padding: '9px 10px', borderRadius: 9, border: '1px solid var(--line-soft)', background: 'rgba(255,255,255,.02)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }} className="ld-mono">
              <span style={{ fontSize: 12, fontWeight: 700 }}>{ccy}</span>
              <span style={{ fontSize: 11.5, color: col }}>{val}</span>
            </div>
            <div className="ld-bar" style={{ height: 5 }}>
              <i style={{ width: `${val}%`, background: col }} />
            </div>
          </div>
        ))}
      </div>

      <div className="ld-mono" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, fontSize: 12, color: 'var(--dim)', paddingTop: 10, borderTop: '1px solid var(--line-soft)' }}>
        <span>NQ · ES: <b style={{ color: WIN }}>+0.96</b></span>
        <span>GC · DXY: <b style={{ color: LOSS }}>−0.74</b></span>
        <span>EUR/USD · USD/CHF: <b style={{ color: LOSS }}>−0.91</b></span>
      </div>
    </div>
  );
}

/* ---------- static copy (accurate to the full current app) ---------- */
const SECURITY_ITEMS = [
  ['Two-Factor Authentication', 'TOTP via Google Authenticator, 1Password, or Authy, plus Email OTP, 10 backup codes, and a 12-hour re-auth window.'],
  ['Encrypted Broker Credentials', 'Tradovate, IBKR Flex, and ProjectX API tokens are encrypted at rest before storage.'],
  ['Instant Session Revocation', 'Changing 2FA or password bumps token versions and revokes every other session immediately.'],
  ['Google SSO & Email OTP Reset', 'One-click Google sign-in alongside password auth and 5-attempt capped 6-digit recovery codes.'],
  ['Behavioral Guardrails', 'Built-in Cool-Down reset timer, Quick Position Sizer, and revenge-trading streak alerts.'],
  ['Reproducible Raw-Trade Math', 'Every statistic, drawdown, and Monte Carlo path recomputes directly from your raw trade fills.'],
];

const FREE_PLAN = [
  'Journal Dashboard, Analyse, Trade Logs & Daily Notebook',
  'CSV / XLSX import with custom column mapping & auto-tag rules',
  'Broker Auto-Sync (Tradovate, IBKR Flex, ProjectX, Crypto webhooks)',
  '25+ calculators across 8 categories (Risk, Futures, Forex, Options)',
  'Sessions clock & Economic Calendar with live countdowns',
  'Accounts, Strategy Playbooks, Alerts & Direct / Group Chats',
  '2FA, Google SSO & Verified Public Tear Sheet links',
];

const PRO_PLAN = [
  'Everything in Free',
  'Candle Replay Backtester with order ticket & SL/TP execution',
  'Prop firm rule engine (FTMO, Topstep, Apex, MFF, Lucid & more)',
  'Monte Carlo Simulator — 3 methods, up to 100k runs & seed pinning',
  'Automated 8-Currency Strength & Cross-Asset Macro Matrix',
  'GEX Levels for NQ & ES + Trade-Aware Multi-Chart workspace',
];

const FAQ_ITEMS = [
  ['How is MavRix different from a spreadsheet?', 'Spreadsheets record history; MavRix computes verdicts. Expectancy, drawdown, R:R sweeps, behavioral leaks, and Monte Carlo confidence cones recompute on every filter or import.'],
  ['Which brokers and file formats are supported?', 'Import any CSV or XLSX broker export with custom column mapping, or connect Tradovate, IBKR Flex, ProjectX, and Crypto webhooks for automatic fill syncing.'],
  ['Can I practice with prop firm evaluation rules?', 'Yes. The Backtester includes evaluation rule templates for FTMO, Topstep, Apex, FundedNext, MFF, The5ers, Lucid, and more—tracking trailing drawdown and profit targets as you replay candles.'],
  ['What does the Currency & Macro Matrix do?', 'It tracks live 8-currency relative strength alongside a cross-asset Pearson correlation matrix and double-risk overlap checker so you never unknowingly stack correlated beta.'],
  ['What is Free vs Pro?', 'Daily journaling, Analyse, Notebook, Broker Sync, 25+ calculators, Sessions, Economic Calendar, Playbooks, and Chats are free. Pro unlocks Replay Backtester, Monte Carlo (100k runs), Macro Matrix, GEX Levels, and Trade-Box Charts.'],
];

const TICKERS = ['NQ', 'MNQ', 'ES', 'MES', 'YM', 'MYM', 'GC', 'CL', 'EUR/USD', 'GBP/USD', 'XAU/USD', 'BTC/USD'];

function SecHead({ eyebrow, title, sub }) {
  return (
    <div className="ld-head ld-reveal">
      <div className="ld-eyebrow">{eyebrow}</div>
      <h2 className="ld-h2">{title}</h2>
      {sub && <p className="ld-sub">{sub}</p>}
    </div>
  );
}

/* ============================== PAGE ============================== */
export default function Landing() {
  const navigate = useNavigate();
  const [accent, setAccent] = useState(PALETTE[0].hex);
  const [scrolled, setScrolled] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);
  const [cmdOpen, setCmdOpen] = useState(false);

  const vars = useMemo(
    () => ({
      '--accent': accent,
      '--accent-2': lighten(accent),
      '--accent-soft': hexToRgba(accent, 0.1),
      '--accent-soft2': hexToRgba(accent, 0.3),
    }),
    [accent]
  );

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    const cleanupReveal = initReveal();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (cleanupReveal) cleanupReveal();
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const scrollTo = useCallback((sel) => {
    document.querySelector(sel)?.scrollIntoView({ behavior: getScrollBehavior(), block: 'start' });
  }, []);

  const cmdItems = useMemo(
    () => [
      { label: '01. Import & Edge Discovery', hint: 'Workflow', icon: 'top', run: () => scrollTo('#workflow') },
      { label: '02. Backtester & Prop Simulator', hint: 'Quant', icon: 'bolt', run: () => scrollTo('#quant') },
      { label: '02b. Monte Carlo Engine', hint: 'Quant', icon: 'gear', run: () => scrollTo('#mc') },
      { label: '03. Markets, Macro & Calculators', hint: 'Markets', icon: 'chart', run: () => scrollTo('#markets') },
      { label: '04. Security & Plans', hint: 'Plans', icon: 'lock', run: () => scrollTo('#pricing') },
      { label: 'Frequently Asked Questions', hint: 'FAQ', icon: 'book', run: () => scrollTo('#faq') },
      { label: 'Create free account', hint: 'Sign up', icon: 'arrow', run: () => navigate('/signup') },
      { label: 'Sign in', hint: 'Login', icon: 'arrow', run: () => navigate('/login') },
      { label: 'Back to top', hint: 'Top', icon: 'top', run: () => window.scrollTo({ top: 0, behavior: getScrollBehavior() }) },
    ],
    [scrollTo, navigate]
  );

  return (
    <div className="ld-root" style={vars}>
      <style>{LD}</style>
      <ScrollProgress />
      <AccentPicker accent={accent} onChange={setAccent} />
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} items={cmdItems} />

      {/* 3-ZONE TOP BAR */}
      <header className={`ld-nav ${scrolled ? 'ld-scrolled' : ''}`}>
        <div className="ld-nav-in">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: getScrollBehavior() })}
            style={{ background: 'none', border: 'none', display: 'flex', alignItems: 'center', padding: 0, flexShrink: 0 }}
            aria-label="MavRix Journal — top"
          >
            <img src={navLogo} alt="MavRix Journal" style={{ height: 32 }} />
          </button>

          <nav className="ld-navlinks" aria-label="Primary navigation">
            <a href="#workflow" className="ld-navlink">Workflow</a>
            <a href="#quant" className="ld-navlink">Quant Lab</a>
            <a href="#markets" className="ld-navlink">Markets</a>
            <a href="#pricing" className="ld-navlink">Plans</a>
            <a href="#faq" className="ld-navlink">FAQ</a>
          </nav>

          <div className="ld-nav-actions">
            <button type="button" className="ld-kbd ld-hide-sm" onClick={() => setCmdOpen(true)} aria-label="Open quick navigation">
              <b>⌘K</b>
            </button>
            <Link to="/login" className="ld-navlink" style={{ fontWeight: 600 }}>
              Sign in
            </Link>
            <Link to="/signup" className="ld-btn ld-primary ld-btn-sm">
              Start free
            </Link>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="ld-hero">
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
          <ParticleCanvas accent={accent} />
        </div>
        <div className="ld-wrap ld-hero-grid">
          <div className="ld-hero-left ld-hero-enter" style={{ position: 'relative', zIndex: 2 }}>
            <div className="ld-hero-kicker">Math-First Trading Analytics</div>
            <h1 className="ld-h1">
              Trades in.
              <br />
              <RotatingWord /> out.
            </h1>
            <p className="ld-hero-p">
              Import broker exports or sync fills automatically. MavRix recomputes expectancy, drawdown, candle replay, and 100k-run Monte Carlo ranges in real time.
            </p>

            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 24 }}>
              <Link to="/signup" className="ld-btn ld-primary" style={{ padding: '13px 26px', fontSize: 15 }}>
                Create free account <Icon name="arrow" size={16} />
              </Link>
              <button
                type="button"
                className="ld-btn ld-secondary"
                style={{ padding: '13px 22px', fontSize: 15 }}
                onClick={() => scrollTo('#workflow')}
              >
                Explore live demo
              </button>
            </div>

            <div className="ld-mono" style={{ fontSize: 12, color: 'var(--faint)', letterSpacing: '.03em' }}>
              CSV &amp; XLSX · Tradovate, IBKR &amp; ProjectX · Replay Backtester · No credit card
            </div>
          </div>

          <div className="ld-hero-enter-d1" style={{ position: 'relative', zIndex: 1 }}>
            <HeroWorkbench accent={accent} />
          </div>
        </div>
      </section>

      {/* PROOF BAR + TICKER MARQUEE */}
      <div className="ld-wrap" style={{ paddingBottom: 42 }}>
        <div className="ld-panel ld-stats ld-reveal">
          {[
            [25, '+', 'trading calculators across 8 asset & risk categories'],
            [100, 'k', 'Monte Carlo simulation paths per test run'],
            [12, '', 'drag-and-resize journal dashboard panels'],
            [11, '+', 'built-in prop firm evaluation rule templates'],
          ].map(([end, suf, label]) => (
            <div key={label} className="ld-stat">
              <div className="n"><Counter end={end} suffix={suf} /></div>
              <div className="l">{label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="ld-marquee" aria-label="Supported instruments">
        <div className="ld-marquee-track">
          {[...TICKERS, ...TICKERS].map((t, i) => (
            <span key={i}>
              <b>◆</b>
              {t}
            </span>
          ))}
        </div>
      </div>

      {/* SECTION 01: WORKFLOW (IMPORT / EDGE EXPLORER / 12-PANEL GRID) */}
      <WorkflowSection accent={accent} />

      <div className="ld-divider" />

      {/* SECTION 02: QUANT LAB */}
      <section id="quant" className="ld-sec">
        <div className="ld-wrap">
          <SecHead
            eyebrow="02. Quant Lab & Replay"
            title={
              <>
                Test the math before you <span className="ld-gradtext">risk</span> a dollar.
              </>
            }
            sub="Replay historical candles with SL/TP orders, simulate prop-firm drawdown rules, and run 100k-path Monte Carlo stress tests on your actual edge."
          />

          <div className="ld-reveal">
            <ReplaySandboxPanel accent={accent} />
          </div>

          <div className="ld-reveal" style={{ marginBottom: 22 }}>
            <RrSimulator accent={accent} />
          </div>

          <div id="mc" className="ld-reveal" style={{ scrollMarginTop: 84 }}>
            <MonteCarloPanel accent={accent} />
          </div>
        </div>
      </section>

      <div className="ld-divider" />

      {/* SECTION 03: MARKETS, MACRO & UTILITIES BENTO */}
      <section id="markets" className="ld-sec">
        <div className="ld-wrap">
          <SecHead
            eyebrow="03. Markets, Macro & Desk Tools"
            title="Every market lens in one workspace."
            sub="Track live currency momentum, cross-asset correlations, high-impact releases, gamma walls, and exact contract sizing without leaving your journal."
          />

          <div className="ld-bento">
            <div className="ld-panel ld-pad ld-hover ld-spotlight ld-reveal b3" onMouseMove={handleSpotlight}>
              <div className="ld-eyebrow" style={{ marginBottom: 6 }}>Markets · Macro</div>
              <div className="ld-panel-title">Currency Strength &amp; Macro Matrix</div>
              <p className="ld-panel-copy" style={{ marginBottom: 16 }}>
                Automated 8-currency strength rankings paired with cross-asset Pearson correlations and double-risk overlap warnings.
              </p>
              <MacroMatrixCard accent={accent} />
            </div>

            <div className="ld-panel ld-pad ld-hover ld-spotlight ld-reveal b3" onMouseMove={handleSpotlight}>
              <div className="ld-eyebrow" style={{ marginBottom: 6 }}>Markets · Schedule</div>
              <div className="ld-panel-title">Economic Calendar &amp; Live Sessions</div>
              <p className="ld-panel-copy" style={{ marginBottom: 16 }}>
                Real-time Asia, London, and New York session windows alongside high-impact macro countdowns.
              </p>
              <div style={{ display: 'grid', gap: 14 }}>
                <SessionRing accent={accent} />
                <EconCalendar />
              </div>
            </div>

            <div className="ld-panel ld-pad ld-hover ld-spotlight ld-reveal b2" onMouseMove={handleSpotlight}>
              <div className="ld-eyebrow" style={{ marginBottom: 6 }}>Quant &amp; Tools</div>
              <div className="ld-panel-title">Position Sizing Calculator</div>
              <p className="ld-panel-copy" style={{ marginBottom: 14 }}>
                Instant contract sizing for futures, forex, options, and crypto—part of 25+ calculators.
              </p>
              <PositionCalc />
            </div>

            <div className="ld-panel ld-pad ld-hover ld-spotlight ld-reveal b2" onMouseMove={handleSpotlight}>
              <div className="ld-eyebrow" style={{ marginBottom: 6 }}>Quant &amp; Tools · Pro</div>
              <div className="ld-panel-title">GEX Levels &amp; Trade-Box Charts</div>
              <p className="ld-panel-copy" style={{ marginBottom: 14 }}>
                Daily gamma exposure levels for NQ and ES plus multi-timeframe charts with logged trade boxes overlaid.
              </p>
              <GexLevelsCard />
            </div>

            <div className="ld-panel ld-pad ld-hover ld-spotlight ld-reveal b2" onMouseMove={handleSpotlight}>
              <div className="ld-eyebrow" style={{ marginBottom: 6 }}>Workspace</div>
              <div className="ld-panel-title">Playbooks, Notebook &amp; Tear Sheets</div>
              <p className="ld-panel-copy" style={{ marginBottom: 16 }}>
                Define entry checklists, track rule adherence per setup, write EOD reviews, and publish verified share links.
              </p>
              <div style={{ display: 'grid', gap: 10 }}>
                {STRATS.map((s, i) => {
                  const st = computeStats(SAMPLE.filter((t) => t.strat === i));
                  return (
                    <div key={s.name} style={{ padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line-soft)', background: 'rgba(255,255,255,.02)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{s.name}</div>
                        <div className="ld-mono" style={{ fontSize: 11, color: 'var(--faint)' }}>{s.meta} · {st.n} trades</div>
                      </div>
                      <span className="ld-mono" style={{ fontWeight: 700, fontSize: 13, color: st.net >= 0 ? WIN : LOSS }}>
                        {fmtR(st.net, 0)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="ld-divider" />

      {/* SECTION 04: SECURITY & PLANS */}
      <section id="pricing" className="ld-sec">
        <div className="ld-wrap">
          <SecHead
            eyebrow="04. Security & Plans"
            title="Start free. Unlock the quant lab when ready."
            sub="Your trade history is protected by modern session security and encrypted broker sync—with full journaling free forever."
          />

          <div className="ld-sec-grid ld-reveal" style={{ marginBottom: 46 }}>
            {SECURITY_ITEMS.map(([title, desc]) => (
              <div key={title} className="ld-sec-item">
                <div className="ld-panel-title" style={{ fontSize: '1.05rem', marginBottom: 8 }}>{title}</div>
                <p className="ld-panel-copy" style={{ fontSize: 13.5 }}>{desc}</p>
              </div>
            ))}
          </div>

          <div className="ld-plan">
            <div className="ld-panel ld-pad ld-reveal">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                <div className="ld-panel-title" style={{ fontSize: '1.5rem', marginBottom: 0 }}>Free</div>
                <span className="ld-mono" style={{ fontSize: 11.5, color: WIN, fontWeight: 600 }}>No card required</span>
              </div>
              <p className="ld-panel-copy" style={{ marginBottom: 18 }}>
                Complete daily trading journal, broker sync, calculators, and trader chat.
              </p>
              {FREE_PLAN.map((f) => (
                <div key={f} className="ld-li">
                  <span style={{ color: WIN }}><Icon name="check" size={16} sw={2.3} /></span>
                  <span>{f}</span>
                </div>
              ))}
              <div style={{ marginTop: 22 }}>
                <Link to="/signup" className="ld-btn ld-secondary" style={{ width: '100%' }}>
                  Create free account
                </Link>
              </div>
            </div>

            <div
              className="ld-panel ld-pad ld-reveal"
              style={{
                borderColor: 'var(--accent-soft2)',
                background: 'linear-gradient(180deg, var(--accent-soft), rgba(255,255,255,.01)), #0B0D12',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
                <div className="ld-panel-title" style={{ fontSize: '1.5rem', marginBottom: 0 }}>Pro</div>
                <span className="ld-mono" style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 600 }}>Quant &amp; Replay Suite</span>
              </div>
              <p className="ld-panel-copy" style={{ marginBottom: 18 }}>
                For traders validating edges with historical replay and Monte Carlo math.
              </p>
              {PRO_PLAN.map((f, i) => (
                <div key={f} className="ld-li">
                  <span style={{ color: 'var(--accent)' }}><Icon name="check" size={16} sw={2.3} /></span>
                  <span style={{ fontWeight: i === 0 ? 600 : 400 }}>{f}</span>
                </div>
              ))}
              <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <Link to="/pricing" className="ld-btn ld-primary" style={{ width: '100%' }}>
                  Compare Plans &amp; Redeem Code
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="ld-sec" style={{ paddingTop: 16 }}>
        <div className="ld-wrap" style={{ maxWidth: 880 }}>
          <SecHead
            eyebrow="Questions"
            title={
              <>
                Answers before you <span className="ld-gradtext">import</span>.
              </>
            }
          />
          {FAQ_ITEMS.map(([q, a], i) => {
            const open = openFaq === i;
            return (
              <div key={q} className={`ld-faq ld-reveal ${open ? 'open' : ''}`}>
                <button
                  type="button"
                  className="ld-faq-btn"
                  onClick={() => setOpenFaq(open ? -1 : i)}
                  aria-expanded={open}
                >
                  <span className="ld-faq-qwrap">
                    <span className="ld-faq-idx">{String(i + 1).padStart(2, '0')}</span>
                    <span>{q}</span>
                  </span>
                  <span className="pm" aria-hidden="true">+</span>
                </button>
                <div className="ld-faq-body" aria-hidden={!open}>
                  <div className="ld-faq-body-in">
                    <div className="a">{a}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* FINAL CTA */}
      <section style={{ padding: '12px 0 88px' }}>
        <div className="ld-wrap" style={{ maxWidth: 1080 }}>
          <div
            className="ld-cta ld-reveal"
            style={{
              background: `radial-gradient(640px 300px at 50% 0%, ${hexToRgba(accent, 0.18)}, transparent 72%), linear-gradient(180deg, rgba(255,255,255,.04), rgba(255,255,255,.01))`,
            }}
          >
            <h2 className="ld-h2" style={{ fontSize: 'clamp(1.95rem, 3.8vw, 3rem)', marginBottom: 14 }}>
              Your next 100 trades deserve a <span className="ld-gradtext">verdict</span>.
            </h2>
            <p className="ld-sub" style={{ maxWidth: 500, margin: '0 auto 30px' }}>
              Import a broker sheet or connect your account and surface your real expectancy in under a minute.
            </p>
            <Link to="/signup" className="ld-btn ld-primary" style={{ padding: '15px 34px', fontSize: 16 }}>
              Create your free account <Icon name="arrow" size={16} />
            </Link>
          </div>
        </div>
      </section>

      {/* QUIET FOOTER */}
      <footer className="ld-foot">
        <div className="ld-wrap" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src={navLogo} alt="MavRix Journal" style={{ height: 22, opacity: 0.6 }} />
            <span>© {new Date().getFullYear()} MavRix Journal</span>
          </div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            <a href="#workflow">Workflow</a>
            <a href="#quant">Quant Lab</a>
            <a href="#markets">Markets</a>
            <a href="#pricing">Plans</a>
            <a href="#faq">FAQ</a>
            <Link to="/login">Sign in</Link>
            <Link to="/signup">Start free</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}