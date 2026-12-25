import {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  ClipboardCheck,
  Download,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Search,
  Terminal,
} from 'lucide-react';
import { toast } from 'sonner';

import {
  useGexDays,
  useGexDay,
  useGexPrefetch,
  useGexStatus,
  useRefreshGex,
} from '@/shared/api/gex';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';
import { PageSkeleton } from '@/shared/ui/page-skeleton';
import EmptyState from '@/shared/components/EmptyState';
import { getScrollBehavior } from '@/shared/appearance/appearance';
import GexLevelChart from './components/GexLevelChart';
import GexStrikeProfileChart from './components/GexStrikeProfileChart';
import GexFlipCurveChart from './components/GexFlipCurveChart';
import GexFlowAndSkewView from './components/GexFlowAndSkewView';
import GexRegimeGuide from './components/GexRegimeGuide';
import {
  GEX_SYMBOLS,
  GEX_SYMBOL_META,
  DEFAULT_GEX_SYMBOL,
  DEFAULT_GEX_SYMBOLS_ENABLED,
  GEX_TRADINGVIEW_URL,
} from '@mavrix/shared';

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function parseIso(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function nyTodayIso() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function formatDateLong(iso) {
  if (!iso) return '';
  return parseIso(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function dateParts(iso) {
  const d = parseIso(iso);
  return {
    wd: d.toLocaleDateString('en-US', { weekday: 'short' }),
    day: d.getDate(),
    mon: d.toLocaleDateString('en-US', { month: 'short' }),
  };
}

function formatRelativeAgo(iso, nowMs) {
  if (!iso) return '—';
  const sec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function formatCountdown(iso, nowMs) {
  if (!iso) return null;
  const sec = Math.max(0, Math.floor((new Date(iso).getTime() - nowMs) / 1000));
  if (sec <= 0) return 'due';
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return min > 0 ? `in ${min}m ${rem}s` : `in ${rem}s`;
}

function fmtPrice(p) {
  return Number.isFinite(Number(p))
    ? Number(p).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : '—';
}

function fmtDollars(n) {
  if (!Number.isFinite(Number(n))) return '—';
  const num = Number(n);
  const abs = Math.abs(num);
  const sign = num < 0 ? '-' : '+';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${Math.round(abs)}`;
}

function fmtCount(n) {
  return Number.isFinite(Number(n)) ? Math.round(Number(n)).toLocaleString('en-US') : '0';
}

function parseConverted(converted) {
  if (!converted) return [];
  return String(converted)
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const parts = entry.split('|');
      if (parts.length < 3) return null;
      const type = parts[0].trim();
      const priceRaw = parts[1].trim();
      const label = parts.slice(2).join('|').trim();
      const price = Number(priceRaw.replace(/,/g, ''));
      if (!Number.isFinite(price)) return null;
      return { type, price, priceRaw, label };
    })
    .filter(Boolean);
}

function classify(type) {
  const t = String(type || '').toUpperCase();
  if (t === 'BL') return 'bl';
  if (t === 'GEX') return 'gex';
  return 'other';
}

function normalizeSymbol(raw, allowed = GEX_SYMBOLS) {
  const up = String(raw || '').trim().toUpperCase();
  if (up && GEX_SYMBOLS.includes(up)) return up;
  if (allowed.includes(DEFAULT_GEX_SYMBOL)) return DEFAULT_GEX_SYMBOL;
  return allowed[0] || DEFAULT_GEX_SYMBOL;
}

const CSS = `
  .gxp-root {
    --gxp-surface: #0F1116;
    --gxp-surface-2: #141720;
    --gxp-border: rgba(255, 255, 255, 0.08);
    --gxp-border-strong: rgba(255, 255, 255, 0.14);
    --gxp-text: #EEF0F5;
    --gxp-text2: #9AA4B4;
    --gxp-muted: #6C7687;
    --gxp-pos: #18D49E;
    --gxp-neg: #F45866;
    --gxp-gold: #E4B45A;
    --gxp-info: #60A5FA;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-bottom: 28px;
    color: var(--gxp-text);
  }
  .gxp-mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .gxp-muted { color: var(--gxp-muted); }
  .gxp-pos { color: var(--gxp-pos); }
  .gxp-neg { color: var(--gxp-neg); }
  .gxp-icon-accent { color: var(--gxp-info); flex-shrink: 0; }
  .gxp-dot-sep { color: rgba(255,255,255,0.22); margin: 0 2px; }
  .gxp-stack { display: flex; flex-direction: column; gap: 16px; }
  .gxp-stack-sm { display: flex; flex-direction: column; gap: 14px; }

  /* Focus accessibility */
  .gxp-root button:focus-visible,
  .gxp-root input:focus-visible,
  .gxp-root select:focus-visible {
    outline: 2px solid rgba(96,165,250,0.65);
    outline-offset: 2px;
  }

  /* Panels — single-elevation neutral dark */
  .gxp-panel {
    background: var(--gxp-surface);
    border: 1px solid var(--gxp-border);
    border-radius: 10px;
    overflow: hidden;
  }
  .gxp-head {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 11px 14px;
    border-bottom: 1px solid var(--gxp-border);
  }
  .gxp-title {
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--gxp-text);
    letter-spacing: -0.01em;
  }
  .gxp-head-sub {
    font-size: 12px;
    color: var(--gxp-muted);
    margin-left: auto;
  }
  .gxp-body { padding: 14px; }

  /* Top toolbar */
  .gxp-topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .gxp-symbols {
    display: flex;
    align-items: center;
    gap: 2px;
    overflow-x: auto;
    padding-bottom: 2px;
    scrollbar-width: none;
  }
  .gxp-symbols::-webkit-scrollbar { display: none; }
  .gxp-sym-btn {
    min-height: 36px;
    padding: 0 11px;
    border: 1px solid transparent;
    border-radius: 7px;
    background: transparent;
    color: var(--gxp-text2);
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: color 0.14s, background 0.14s, border-color 0.14s;
  }
  .gxp-sym-btn:hover { color: var(--gxp-text); background: rgba(255,255,255,0.04); }
  .gxp-sym-btn.is-active {
    color: var(--gxp-text);
    background: var(--gxp-surface-2);
    border-color: var(--gxp-border-strong);
  }
  .gxp-top-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .gxp-meta-line {
    font-size: 12px;
    color: var(--gxp-muted);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 8px;
  }

  /* Buttons */
  .gxp-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 11px;
    border-radius: 7px;
    border: 1px solid var(--gxp-border-strong);
    background: var(--gxp-surface-2);
    color: var(--gxp-text);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.14s, border-color 0.14s;
  }
  .gxp-btn:hover:not(:disabled) {
    background: rgba(255,255,255,0.07);
    border-color: rgba(255,255,255,0.22);
  }
  .gxp-btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .gxp-btn-icon { width: 34px; padding: 0; justify-content: center; }
  .gxp-text-btn {
    background: none;
    border: none;
    color: var(--gxp-info);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    padding: 4px 6px;
  }
  .gxp-text-btn:hover { text-decoration: underline; }
  .gxp-spin { animation: gxp-rot 0.9s linear infinite; }
  @keyframes gxp-rot { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .gxp-spin { animation: none; } }

  /* Quality / notice banner */
  .gxp-notice {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 14px;
    border-radius: 8px;
    border: 1px solid rgba(228,180,90,0.28);
    background: rgba(228,180,90,0.06);
    font-size: 12.5px;
    line-height: 1.45;
    color: #E8D5A8;
  }
  .gxp-error-box {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 20px;
    border-radius: 10px;
    border: 1px solid rgba(244,88,102,0.3);
    background: rgba(244,88,102,0.06);
    color: var(--gxp-text);
    font-size: 13px;
  }

  /* Date strip */
  .gxp-date-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .gxp-date-strip {
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-x: auto;
    flex: 1;
    padding: 2px 0;
    scrollbar-width: none;
  }
  .gxp-date-strip::-webkit-scrollbar { display: none; }
  .gxp-date-chip {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 56px;
    min-height: 46px;
    padding: 4px 8px;
    border-radius: 7px;
    border: 1px solid var(--gxp-border);
    background: var(--gxp-surface);
    color: var(--gxp-text2);
    cursor: pointer;
    flex-shrink: 0;
    transition: border-color 0.14s, color 0.14s, background 0.14s;
  }
  .gxp-date-chip:hover { border-color: var(--gxp-border-strong); color: var(--gxp-text); }
  .gxp-date-chip.is-active {
    border-color: rgba(96,165,250,0.55);
    background: rgba(96,165,250,0.1);
    color: var(--gxp-text);
  }
  .gxp-date-chip span:first-child { font-size: 10px; color: var(--gxp-muted); }
  .gxp-date-chip b { font-size: 12.5px; font-weight: 600; font-family: var(--font-mono); }
  .gxp-date-input {
    min-height: 34px;
    padding: 0 8px;
    border-radius: 7px;
    border: 1px solid var(--gxp-border);
    background: var(--gxp-surface);
    color: var(--gxp-text);
    font-size: 12px;
    font-family: var(--font-mono);
  }

  /* KPI strip — calm single elevation, neutral hairlines */
  .gxp-kpi-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    border: 1px solid var(--gxp-border);
    border-radius: 10px;
    background: var(--gxp-surface);
    overflow: hidden;
  }
  @media (max-width: 1180px) { .gxp-kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 600px) { .gxp-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .gxp-kpi {
    padding: 13px 14px;
    border-right: 1px solid var(--gxp-border);
    border-bottom: 1px solid var(--gxp-border);
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .gxp-kpi-label { font-size: 11.5px; color: var(--gxp-muted); font-weight: 500; }
  .gxp-kpi-val {
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
    font-size: 19px;
    font-weight: 600;
    color: var(--gxp-text);
    letter-spacing: -0.02em;
    line-height: 1.2;
  }
  .gxp-kpi-sub { font-size: 11.5px; color: var(--gxp-text2); font-family: var(--font-mono); }

  /* Tabs */
  .gxp-tabs {
    display: flex;
    align-items: center;
    gap: 20px;
    border-bottom: 1px solid var(--gxp-border);
    overflow-x: auto;
  }
  .gxp-tab {
    position: relative;
    min-height: 40px;
    padding: 0 2px;
    background: none;
    border: none;
    color: var(--gxp-text2);
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }
  .gxp-tab:hover { color: var(--gxp-text); }
  .gxp-tab.is-active { color: var(--gxp-text); font-weight: 600; }
  .gxp-tab.is-active::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    bottom: -1px;
    height: 2px;
    background: var(--gxp-info);
  }

  /* Segmented controls */
  .gxp-seg {
    display: inline-flex;
    align-items: center;
    border: 1px solid var(--gxp-border);
    border-radius: 7px;
    background: var(--gxp-surface-2);
    padding: 2px;
    gap: 1px;
  }
  .gxp-seg-btn {
    min-height: 28px;
    padding: 0 9px;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--gxp-text2);
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
  }
  .gxp-seg-btn:hover { color: var(--gxp-text); }
  .gxp-seg-btn.is-active { background: rgba(255,255,255,0.1); color: var(--gxp-text); font-weight: 600; }

  /* Controls row inside profile */
  .gxp-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 14px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--gxp-border);
  }
  .gxp-whatif {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-left: auto;
    font-size: 12px;
    color: var(--gxp-text2);
  }
  @media (max-width: 900px) { .gxp-whatif { margin-left: 0; width: 100%; } }
  .gxp-whatif input[type="range"] { width: 120px; accent-color: var(--gxp-info); cursor: pointer; }

  /* Main 2-col layout */
  .gxp-main-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 330px;
    gap: 16px;
    align-items: start;
  }
  @media (max-width: 1120px) {
    .gxp-main-grid { grid-template-columns: 1fr; }
  }

  /* Chart helpers */
  .gxp-svg-chart {
    display: block;
    width: 100%;
    height: auto;
    font-family: var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .gxp-readout-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 14px;
    min-height: 28px;
    padding: 0 2px 8px;
    font-size: 11.5px;
    color: var(--gxp-text2);
  }
  .gxp-readout-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
  .gxp-readout-right { flex-shrink: 0; font-size: 11.5px; }
  .gxp-readout-key { color: var(--gxp-muted); font-weight: 500; }
  .gxp-leg-inline { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--gxp-text2); }
  .gxp-leg-inline i { display: inline-block; width: 8px; height: 8px; border-radius: 2px; }

  /* Right sidebar ladder */
  .gxp-ladder-list {
    max-height: 580px;
    overflow-y: auto;
  }
  .gxp-ladder-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 14px;
    border-bottom: 1px solid rgba(255,255,255,0.045);
    font-size: 12px;
    cursor: pointer;
    transition: background 0.12s;
  }
  .gxp-ladder-row:hover { background: rgba(255,255,255,0.035); }
  .gxp-ladder-row.is-pinned { background: rgba(96,165,250,0.1); }
  .gxp-ladder-row:last-child { border-bottom: none; }

  /* Search input */
  .gxp-search {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 32px;
    padding: 0 9px;
    border-radius: 7px;
    border: 1px solid var(--gxp-border);
    background: var(--gxp-surface-2);
    color: var(--gxp-muted);
    min-width: 170px;
  }
  .gxp-search input {
    background: none;
    border: none;
    color: var(--gxp-text);
    font-size: 12px;
    width: 100%;
    outline: none;
  }

  /* Flow & Skew view */
  .gxp-flow-top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.35fr);
    gap: 16px;
  }
  @media (max-width: 980px) { .gxp-flow-top { grid-template-columns: 1fr; } }
  .gxp-bar-caption {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    font-size: 12px;
    color: var(--gxp-text2);
    margin-bottom: 5px;
  }
  .gxp-mix {
    display: flex;
    height: 7px;
    border-radius: 4px;
    overflow: hidden;
    background: rgba(255,255,255,0.05);
  }
  .gxp-flow-mini-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--gxp-border);
  }
  .gxp-mini-k { display: block; font-size: 11px; color: var(--gxp-muted); margin-bottom: 2px; }
  .gxp-mini-v { font-family: var(--font-mono); font-size: 14px; font-weight: 600; color: var(--gxp-text); }
  .gxp-flow-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--gxp-border);
  }
  .gxp-table-wrap { overflow-x: auto; }
  .gxp-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }
  .gxp-table th {
    text-align: left;
    padding: 9px 12px;
    font-size: 11px;
    font-weight: 500;
    color: var(--gxp-muted);
    border-bottom: 1px solid var(--gxp-border);
    white-space: nowrap;
  }
  .gxp-table td {
    padding: 9px 12px;
    border-bottom: 1px solid rgba(255,255,255,0.045);
    white-space: nowrap;
  }
  .gxp-table th.right, .gxp-table td.right { text-align: right; }
  .gxp-tr-click { cursor: pointer; }
  .gxp-tr-click:hover td { background: rgba(255,255,255,0.03); }
  .gxp-inline-side { display: inline-flex; align-items: center; gap: 3px; font-weight: 600; }

  /* Export / TV string */
  .gxp-pre {
    margin: 0;
    padding: 12px;
    border-radius: 7px;
    border: 1px solid var(--gxp-border);
    background: #0A0C10;
    font-family: var(--font-mono);
    font-size: 11.5px;
    color: var(--gxp-text2);
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 220px;
    overflow-y: auto;
  }

  /* Regime guide */
  .gxp-guide-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 11px 14px;
    background: none;
    border: none;
    color: var(--gxp-text);
    cursor: pointer;
    text-align: left;
  }
  .gxp-guide-body { padding: 14px; border-top: 1px solid var(--gxp-border); }
  .gxp-guide-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  @media (max-width: 900px) { .gxp-guide-grid { grid-template-columns: 1fr; } }
  .gxp-guide-item h4 { margin: 0 0 6px; font-size: 12.5px; font-weight: 600; color: var(--gxp-text); }
  .gxp-guide-item p { margin: 0; font-size: 12.5px; line-height: 1.5; color: var(--gxp-text2); }

  .gxp-empty-inline {
    padding: 32px 16px;
    text-align: center;
    font-size: 12.5px;
    color: var(--gxp-muted);
  }
`;

export default function GexPage() {
  const [searchParams] = useSearchParams();
  const { data: gexStatus } = useGexStatus();
  const refreshMut = useRefreshGex();

  const availableSymbols = useMemo(() => {
    const list = gexStatus?.enabledSymbols;
    if (Array.isArray(list) && list.length > 0) {
      return list.filter((s) => GEX_SYMBOLS.includes(s));
    }
    return DEFAULT_GEX_SYMBOLS_ENABLED;
  }, [gexStatus?.enabledSymbols]);

  useGexPrefetch(availableSymbols);

  const initialSym = normalizeSymbol(searchParams.get('symbol'), availableSymbols);
  const initialDate = searchParams.get('date');

  const [symbol, setSymbol] = useState(initialSym);
  const [selectedDate, setSelectedDate] = useState(initialDate || null);
  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'flow' | 'export'
  const [dteBucket, setDteBucket] = useState('all'); // 'all' | 'zeroDte' | 'weekly' | 'monthly'
  const [metric, setMetric] = useState('netGex'); // 'netGex' | 'callPutGex' | 'netDex' | 'oi'
  const [zoomPct, setZoomPct] = useState(5);
  const [whatIfPct, setWhatIfPct] = useState(0);
  const [ladderMode, setLadderMode] = useState('strikes'); // 'strikes' | 'levels'
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [pinnedStrike, setPinnedStrike] = useState(null);
  const [copied, setCopied] = useState(null);
  const [localCooldownMap, setLocalCooldownMap] = useState({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeChipRef = useRef(null);
  const meta = GEX_SYMBOL_META[symbol] || GEX_SYMBOL_META[DEFAULT_GEX_SYMBOL];

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const {
    data: days = [],
    isLoading: daysLoading,
    isError: daysError,
    error: daysErrObj,
    refetch: refetchDays,
  } = useGexDays(symbol);

  const {
    data: day = null,
    isLoading: dayLoading,
    isError: dayError,
    error: dayErrObj,
    refetch: refetchDay,
  } = useGexDay(selectedDate, symbol);

  useEffect(() => {
    const rem = Number(gexStatus?.cooldownRemainingBySymbol?.[symbol] || 0);
    if (rem > 0) {
      setLocalCooldownMap((prev) => ({
        ...prev,
        [symbol]: Date.now() + rem * 1000,
      }));
    }
  }, [gexStatus?.cooldownRemainingBySymbol, symbol]);

  const cooldownRemainingSec = useMemo(() => {
    const until = localCooldownMap[symbol] || 0;
    const rem = Math.ceil((until - nowMs) / 1000);
    return rem > 0 ? rem : 0;
  }, [localCooldownMap, symbol, nowMs]);

  useEffect(() => {
    if (days.length === 0) {
      if (selectedDate !== null) setSelectedDate(null);
      return;
    }
    const stillValid = selectedDate && days.some((d) => d.date === selectedDate);
    if (!stillValid) setSelectedDate(days[0].date);
  }, [days, selectedDate]);

  useEffect(() => {
    activeChipRef.current?.scrollIntoView({
      behavior: getScrollBehavior(),
      inline: 'center',
      block: 'nearest',
    });
  }, [selectedDate, symbol]);

  const handleSymbolChange = useCallback(
    (next) => {
      if (next === symbol) return;
      setSymbol(next);
      setSelectedDate(null);
      setCopied(null);
      setKind('all');
      setQuery('');
      setPinnedStrike(null);
      setWhatIfPct(0);
    },
    [symbol]
  );

  const handleRefresh = useCallback(async () => {
    if (refreshMut.isPending || cooldownRemainingSec > 0) return;
    try {
      const res = await refreshMut.mutateAsync(symbol);
      const sec = Number(res?.cooldownRemainingSec || 60);
      setLocalCooldownMap((prev) => ({
        ...prev,
        [symbol]: Date.now() + sec * 1000,
      }));
      if (res?.synced) {
        if (res.date) setSelectedDate(res.date);
        toast.success(`Refreshed ${symbol} options chain`);
      } else {
        toast.info(`${symbol} recently synced — cooldown ${sec}s remaining`);
      }
    } catch (err) {
      toast.error(err?.message || `Failed to refresh ${symbol}`);
    }
  }, [refreshMut, cooldownRemainingSec, symbol]);

  // Day navigation (chronological: ArrowLeft = older, ArrowRight = newer)
  const idx = days.findIndex((d) => d.date === selectedDate);
  const hasNewer = idx > 0;
  const hasOlder = idx >= 0 && idx < days.length - 1;
  const goNewer = useCallback(
    () => hasNewer && setSelectedDate(days[idx - 1].date),
    [hasNewer, days, idx]
  );
  const goOlder = useCallback(
    () => hasOlder && setSelectedDate(days[idx + 1].date),
    [hasOlder, days, idx]
  );

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') goOlder();
      if (e.key === 'ArrowRight') goNewer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goOlder, goNewer]);

  const handleDateJump = useCallback(
    (iso) => {
      if (!iso) return;
      const found = days.find((d) => d.date === iso);
      if (found) setSelectedDate(found.date);
      else toast.info(`No snapshot for ${symbol} on ${iso}`);
    },
    [days, symbol]
  );

  // Derived data
  const levels = useMemo(
    () => parseConverted(day?.converted).map((l) => ({ ...l, kind: classify(l.type) })),
    [day]
  );
  const summary = day?.summary || null;
  const dataQuality = summary?.dataQuality || null;
  const analyticsBuckets = day?.analytics?.buckets || null;
  const bucketRows = useMemo(
    () => analyticsBuckets?.[dteBucket] || analyticsBuckets?.all || [],
    [analyticsBuckets, dteBucket]
  );
  const activeBucketStats = day?.analytics?.bucketStats?.[dteBucket] || null;
  const gexCurve = useMemo(
    () => (Array.isArray(day?.analytics?.gexCurve) ? day.analytics.gexCurve : []),
    [day]
  );
  const flowSignals = useMemo(
    () => (Array.isArray(day?.flowSignals) ? day.flowSignals : []),
    [day]
  );
  const ivSkew = useMemo(
    () => (Array.isArray(day?.analytics?.ivSkew) ? day.analytics.ivSkew : []),
    [day]
  );

  const hasEnrichedProfile = Array.isArray(bucketRows) && bucketRows.length > 0;

  // Scope-aware headline metrics
  const baseSpot = Number(summary?.scaledSpot ?? day?.spotPrice ?? 0);
  const simSpot = baseSpot > 0 ? baseSpot * (1 + whatIfPct / 100) : 0;
  const displaySpot = whatIfPct !== 0 && simSpot > 0 ? simSpot : baseSpot;
  const activeHasFlip =
    activeBucketStats?.hasFlip !== undefined
      ? Boolean(activeBucketStats.hasFlip)
      : summary?.hasGammaFlip !== false && Number.isFinite(Number(summary?.zeroGamma));
  const rawFlip = activeBucketStats?.zeroGamma ?? summary?.zeroGamma;
  const flipPrice = activeHasFlip && Number.isFinite(Number(rawFlip)) ? Number(rawFlip) : null;
  const callWallPrice = Number(activeBucketStats?.callWall ?? summary?.callWall ?? 0) || null;
  const putWallPrice = Number(activeBucketStats?.putWall ?? summary?.putWall ?? 0) || null;
  const activeNetGex = activeBucketStats?.netGexTotal ?? summary?.netGexTotal ?? 0;
  const activeCallOi = activeBucketStats?.totalCallOi ?? summary?.totalCallOi ?? 0;
  const activePutOi = activeBucketStats?.totalPutOi ?? summary?.totalPutOi ?? 0;
  const activeCallVol = activeBucketStats?.totalCallVol ?? summary?.totalCallVol ?? 0;
  const activePutVol = activeBucketStats?.totalPutVol ?? summary?.totalPutVol ?? 0;
  const activePcOi = activeCallOi > 0 ? (activePutOi / activeCallOi).toFixed(2) : null;

  const isPositiveGamma =
    flipPrice != null && displaySpot > 0
      ? displaySpot >= flipPrice
      : Number(activeNetGex) >= 0;

  const filteredLevels = useMemo(() => {
    const q = query.trim().toLowerCase();
    return levels
      .filter((l) => kind === 'all' || l.kind === kind)
      .filter(
        (l) =>
          !q ||
          l.priceRaw.toLowerCase().includes(q) ||
          l.label.toLowerCase().includes(q) ||
          l.type.toLowerCase().includes(q)
      )
      .sort((a, b) => b.price - a.price);
  }, [levels, kind, query]);

  const filteredStrikeRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...bucketRows]
      .sort((a, b) => b.strike - a.strike)
      .filter((r) => !q || String(r.strike).includes(q));
  }, [bucketRows, query]);

  const copyText = useCallback(async (text, key, msg) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1800);
      toast.success(msg);
    } catch {
      toast.error('Copy failed');
    }
  }, []);

  const handleCopyWalls = useCallback(() => {
    const core = levels.filter(
      (l) => /Zero Gamma|Call Wall|Put Wall|Gamma Magnet|Put Support/i.test(l.label) || l.kind === 'bl'
    );
    const list = core.length > 0 ? core : levels.slice(0, 6);
    const str = list.map((l) => `${l.type}|${l.priceRaw}|${l.label}`).join(';');
    copyText(str, 'walls', `Copied ${list.length} TradingView levels`);
  }, [levels, copyText]);

  const handleCopyBriefing = useCallback(() => {
    const lines = [
      `${symbol} GEX Summary (${selectedDate || '—'})`,
      `Spot: ${fmtPrice(baseSpot)} · Regime: ${isPositiveGamma ? 'Positive Gamma' : 'Negative Gamma'}`,
      `Zero-Gamma Flip: ${flipPrice != null ? fmtPrice(flipPrice) : 'No crossing in ±12%'}`,
      `Call Wall: ${fmtPrice(callWallPrice)} · Put Wall: ${fmtPrice(putWallPrice)}`,
      `Net GEX: ${fmtDollars(activeNetGex)} · P/C OI: ${activePcOi ?? '—'}x`,
      summary?.expectedMovePts
        ? `1D Expected Move: ±${fmtPrice(summary.expectedMovePts)} (${summary.expectedMovePct}%)`
        : null,
      summary?.maxPain
        ? `Front Max Pain: ${fmtPrice(summary.maxPain)}${summary.maxPainExpiry ? ` (${summary.maxPainExpiry})` : ''}`
        : null,
    ].filter(Boolean);
    copyText(lines.join('\n'), 'briefing', `Copied ${symbol} desk briefing`);
  }, [symbol, selectedDate, baseSpot, isPositiveGamma, flipPrice, callWallPrice, putWallPrice, activeNetGex, activePcOi, summary, copyText]);

  const handleExportCsv = useCallback(() => {
    if (!bucketRows.length) return;
    const header = ['strike', 'netGex', 'callGex', 'putGex', 'netDex', 'callOi', 'putOi', 'callVol', 'putVol'];
    const csv = [
      header.join(','),
      ...bucketRows
        .slice()
        .sort((a, b) => b.strike - a.strike)
        .map((r) => header.map((k) => r[k] ?? 0).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${symbol}-gex-${dteBucket}-${selectedDate || 'latest'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${bucketRows.length} strikes to CSV`);
  }, [bucketRows, symbol, dteBucket, selectedDate]);

  const handleJumpToStrike = useCallback((strike) => {
    setPinnedStrike(strike);
    setActiveTab('profile');
    setZoomPct(10);
  }, []);

  // Notice banners for honesty/data trust
  const qualityNotices = useMemo(() => {
    const list = [];
    const today = nyTodayIso();
    if (selectedDate && selectedDate !== today) {
      list.push(`Viewing archived session ${selectedDate} (latest New York date is ${today}).`);
    }
    if (day?.sourceProvider === 'yahoo_options') {
      list.push('Loaded from Yahoo options fallback (reduced contract depth vs CBOE).');
    }
    if (Array.isArray(dataQuality?.warnings)) {
      for (const w of dataQuality.warnings) list.push(w);
    }
    return list;
  }, [selectedDate, day?.sourceProvider, dataQuality?.warnings]);

  usePageHeader({
    title: 'GEX & Options Positioning',
    subtitle:
      days.length === 0
        ? `${meta.fullName} · Automated CBOE delayed chain`
        : `${symbol} · ${days.length} archived ${days.length === 1 ? 'session' : 'sessions'} · Free CBOE 15m delayed`,
  });

  useMavePageController('gex', {
    label: 'GEX Analytics',
    getState: () => ({
      symbol,
      availableSymbols,
      selectedDate,
      archivedDatesCount: days.length,
      activeTab,
      dteBucket,
      metric,
      ladderMode,
      spotPrice: displaySpot || null,
      zeroGamma: flipPrice,
      callWall: callWallPrice,
      putWall: putWallPrice,
      regime: isPositiveGamma ? 'positive_gamma' : 'negative_gamma',
      cooldownRemainingSec,
    }),
    actions: {
      set_symbol: ({ symbol: next } = {}) => {
        const clean = String(next || '').trim().toUpperCase();
        if (!clean) return { ok: false, error: 'symbol is required.' };
        if (!GEX_SYMBOLS.includes(clean)) {
          return { ok: false, error: `Unsupported GEX symbol "${clean}". Available: ${availableSymbols.join(', ')}.` };
        }
        handleSymbolChange(clean);
        return { ok: true, summary: `Switched GEX symbol to ${clean}` };
      },
      set_view: ({ view } = {}) => {
        const clean = String(view || '').trim().toLowerCase();
        const valid = ['profile', 'flow', 'export'];
        if (!valid.includes(clean)) {
          return { ok: false, error: `Invalid view "${view}". Choose profile, flow, or export.` };
        }
        setActiveTab(clean);
        return { ok: true, summary: `Switched GEX view to ${clean}` };
      },
      set_dte_bucket: ({ bucket } = {}) => {
        const raw = String(bucket || '').trim().toLowerCase();
        const map = { all: 'all', zerodte: 'zeroDte', '0dte': 'zeroDte', weekly: 'weekly', monthly: 'monthly' };
        const mapped = map[raw];
        if (!mapped) return { ok: false, error: 'bucket must be all, zeroDte, weekly, or monthly.' };
        setDteBucket(mapped);
        return { ok: true, summary: `Filtered GEX strikes to ${mapped}` };
      },
      set_metric: ({ metric: nextMetric } = {}) => {
        const raw = String(nextMetric || '').trim().toLowerCase();
        const map = { netgex: 'netGex', callputgex: 'callPutGex', netdex: 'netDex', oi: 'oi' };
        const mapped = map[raw];
        if (!mapped) return { ok: false, error: 'metric must be netGex, callPutGex, netDex, or oi.' };
        setMetric(mapped);
        return { ok: true, summary: `Set GEX chart metric to ${mapped}` };
      },
      select_date: ({ date } = {}) => {
        const iso = String(date || '').trim();
        if (!iso) return { ok: false, error: 'date (YYYY-MM-DD) is required.' };
        const found = days.find((d) => d.date === iso);
        if (!found) return { ok: false, error: `No archived snapshot for ${symbol} on ${iso}.` };
        setSelectedDate(found.date);
        return { ok: true, summary: `Selected ${symbol} GEX snapshot for ${found.date}` };
      },
      refresh: async () => {
        if (cooldownRemainingSec > 0) {
          return { ok: false, error: `${symbol} GEX refresh cooldown active (${cooldownRemainingSec}s remaining).` };
        }
        await handleRefresh();
        return { ok: true, summary: `Refreshed ${symbol} GEX options chain` };
      },
      copy_levels: () => {
        if (!levels.length) return { ok: false, error: 'No levels loaded to copy.' };
        handleCopyWalls();
        return { ok: true, summary: `Copied ${symbol} key GEX levels to clipboard` };
      },
    },
  });

  if (daysLoading && !day && !daysError) return <PageSkeleton />;

  const sourceLabel = day?.isLocked
    ? 'Admin locked'
    : day?.sourceProvider === 'yahoo_options'
      ? 'Yahoo fallback'
      : day?.sourceType === 'manual'
        ? 'Curated levels'
        : 'CBOE 15m delayed';

  const nextAutoText = gexStatus?.enabled
    ? gexStatus?.marketHoursOnly && !gexStatus?.isUsMarketHoursNow
      ? 'Auto sync paused off-hours'
      : `Next sync ${formatCountdown(gexStatus?.nextSyncAt, nowMs) || `every ${gexStatus?.intervalMinutes || 15}m`}`
    : 'Auto sync paused';

  const dteLabel =
    dteBucket === 'zeroDte'
      ? '0DTE'
      : dteBucket === 'weekly'
        ? 'Weekly'
        : dteBucket === 'monthly'
          ? 'Monthly'
          : 'All DTE';

  return (
    <>
      <style>{CSS}</style>
      <div className="gxp-root">
        {/* Top bar: symbols + actions */}
        <div className="gxp-topbar">
          <nav className="gxp-symbols" aria-label="GEX symbols">
            {availableSymbols.map((s) => (
              <button
                key={s}
                type="button"
                className={`gxp-sym-btn${symbol === s ? ' is-active' : ''}`}
                onClick={() => handleSymbolChange(s)}
              >
                {s}
              </button>
            ))}
          </nav>

          <div className="gxp-top-actions">
            <button
              type="button"
              className="gxp-btn"
              onClick={handleCopyBriefing}
              disabled={!day}
            >
              {copied === 'briefing' ? <ClipboardCheck size={13} /> : <Clipboard size={13} />}
              Briefing
            </button>
            <button
              type="button"
              className="gxp-btn"
              onClick={handleCopyWalls}
              disabled={!levels.length}
            >
              {copied === 'walls' ? <ClipboardCheck size={13} /> : <Terminal size={13} />}
              TV levels
            </button>
            <button
              type="button"
              className="gxp-btn"
              onClick={handleRefresh}
              disabled={refreshMut.isPending || cooldownRemainingSec > 0}
              title={cooldownRemainingSec > 0 ? `Cooldown ${cooldownRemainingSec}s` : `Refresh ${symbol} chain`}
            >
              <RefreshCw size={13} className={refreshMut.isPending ? 'gxp-spin' : ''} />
              {refreshMut.isPending
                ? 'Syncing…'
                : cooldownRemainingSec > 0
                  ? `${cooldownRemainingSec}s`
                  : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Quiet inline metadata (no boxed pills) */}
        <div className="gxp-meta-line">
          <span>{meta.fullName}</span>
          <span className="gxp-dot-sep">·</span>
          <span>{sourceLabel}</span>
          {day?.chainTimestamp && (
            <>
              <span className="gxp-dot-sep">·</span>
              <span>Chain {formatRelativeAgo(day.chainTimestamp, nowMs)}</span>
            </>
          )}
          {summary?.futuresSpot != null && summary?.spot != null && (
            <>
              <span className="gxp-dot-sep">·</span>
              <span className="gxp-mono">
                Basis {((summary.scaleRatio - 1) * 100 >= 0 ? '+' : '')}
                {((summary.scaleRatio - 1) * 100).toFixed(2)}%
              </span>
            </>
          )}
          <span className="gxp-dot-sep">·</span>
          <span>{nextAutoText}</span>
        </div>

        {/* Error states (never masquerade as empty) */}
        {daysError && (
          <div className="gxp-error-box" role="alert">
            <div>
              <strong>Unable to load {symbol} GEX archive.</strong>{' '}
              <span className="gxp-muted">{daysErrObj?.message || 'Request failed.'}</span>
            </div>
            <button type="button" className="gxp-btn" onClick={() => refetchDays()}>
              Retry
            </button>
          </div>
        )}

        {!daysError && days.length === 0 && (
          <EmptyState
            title={`No ${symbol} GEX snapshots yet`}
            description={`Click Refresh to pull the latest free CBOE delayed options chain for ${symbol}.`}
            actionLabel={refreshMut.isPending ? 'Syncing…' : `Sync ${symbol} now`}
            onAction={handleRefresh}
          />
        )}

        {!daysError && days.length > 0 && (
          <>
            {/* Session date strip */}
            <div className="gxp-date-row">
              <button
                type="button"
                className="gxp-btn gxp-btn-icon"
                onClick={goOlder}
                disabled={!hasOlder}
                aria-label="Older session (Left arrow)"
                title="Older session (←)"
              >
                <ChevronLeft size={15} />
              </button>

              <div className="gxp-date-strip" role="tablist" aria-label="Archived GEX sessions">
                {days.slice(0, 30).map((d) => {
                  const p = dateParts(d.date);
                  const active = d.date === selectedDate;
                  return (
                    <button
                      key={d.date}
                      ref={active ? activeChipRef : null}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`gxp-date-chip${active ? ' is-active' : ''}`}
                      onClick={() => setSelectedDate(d.date)}
                      title={formatDateLong(d.date)}
                    >
                      <span>{p.wd}</span>
                      <b>{p.mon} {p.day}</b>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="gxp-btn gxp-btn-icon"
                onClick={goNewer}
                disabled={!hasNewer}
                aria-label="Newer session (Right arrow)"
                title="Newer session (→)"
              >
                <ChevronRight size={15} />
              </button>

              <input
                type="date"
                className="gxp-date-input"
                value={selectedDate || ''}
                onChange={(e) => handleDateJump(e.target.value)}
                aria-label="Jump to archived date"
              />
            </div>

            {dayError && (
              <div className="gxp-error-box" role="alert">
                <div>
                  <strong>Unable to load snapshot for {selectedDate}.</strong>{' '}
                  <span className="gxp-muted">{dayErrObj?.message || 'Request failed.'}</span>
                </div>
                <button type="button" className="gxp-btn" onClick={() => refetchDay()}>
                  Retry
                </button>
              </div>
            )}

            {/* Honest data-quality / staleness notice */}
            {!dayError && qualityNotices.length > 0 && (
              <div className="gxp-notice" role="status">
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2, color: '#E4B45A' }} />
                <div>
                  {qualityNotices.map((n, i) => (
                    <div key={i}>{n}</div>
                  ))}
                </div>
              </div>
            )}

            {dayLoading && !day ? (
              <PageSkeleton />
            ) : !day ? null : (
              <>
                {/* Clean single-elevation KPI strip */}
                <section className="gxp-kpi-grid" aria-label="Key gamma metrics">
                  <div className="gxp-kpi">
                    <span className="gxp-kpi-label">{whatIfPct !== 0 ? 'Simulated spot' : 'Spot'}</span>
                    <span className="gxp-kpi-val">{fmtPrice(displaySpot)}</span>
                    <span className="gxp-kpi-sub" style={{ color: isPositiveGamma ? 'var(--gxp-pos)' : 'var(--gxp-neg)' }}>
                      {isPositiveGamma ? '+GEX regime' : '−GEX regime'}
                    </span>
                  </div>

                  <div className="gxp-kpi">
                    <span className="gxp-kpi-label">Zero-gamma flip ({dteLabel})</span>
                    <span className="gxp-kpi-val" style={{ color: flipPrice != null ? 'var(--gxp-gold)' : 'var(--gxp-muted)' }}>
                      {flipPrice != null ? fmtPrice(flipPrice) : 'None'}
                    </span>
                    <span className="gxp-kpi-sub">
                      {flipPrice != null && baseSpot > 0
                        ? `${displaySpot >= flipPrice ? '+' : ''}${(displaySpot - flipPrice).toFixed(1)} pts`
                        : 'No crossing ±12%'}
                    </span>
                  </div>

                  <div className="gxp-kpi">
                    <span className="gxp-kpi-label">Call wall ({dteLabel})</span>
                    <span className="gxp-kpi-val" style={{ color: 'var(--gxp-pos)' }}>
                      {fmtPrice(callWallPrice)}
                    </span>
                    <span className="gxp-kpi-sub">
                      {activeBucketStats?.majorPosGex != null && activeBucketStats.majorPosGex !== callWallPrice
                        ? `Top +Net ${fmtPrice(activeBucketStats.majorPosGex)}`
                        : 'Peak call gamma'}
                    </span>
                  </div>

                  <div className="gxp-kpi">
                    <span className="gxp-kpi-label">Put wall ({dteLabel})</span>
                    <span className="gxp-kpi-val" style={{ color: 'var(--gxp-neg)' }}>
                      {fmtPrice(putWallPrice)}
                    </span>
                    <span className="gxp-kpi-sub">
                      {activeBucketStats?.majorNegGex != null && activeBucketStats.majorNegGex !== putWallPrice
                        ? `Top −Net ${fmtPrice(activeBucketStats.majorNegGex)}`
                        : 'Peak put gamma'}
                    </span>
                  </div>

                  <div className="gxp-kpi">
                    <span className="gxp-kpi-label">Net GEX ({dteLabel})</span>
                    <span className="gxp-kpi-val" style={{ color: activeNetGex >= 0 ? 'var(--gxp-pos)' : 'var(--gxp-neg)' }}>
                      {fmtDollars(activeNetGex)}
                    </span>
                    <span className="gxp-kpi-sub">
                      P/C OI {activePcOi ? `${activePcOi}x` : '—'}
                    </span>
                  </div>

                  <div className="gxp-kpi">
                    <span className="gxp-kpi-label">1D EM &amp; Max pain</span>
                    <span className="gxp-kpi-val">
                      {summary?.expectedMovePts ? `±${fmtPrice(summary.expectedMovePts)}` : '—'}
                    </span>
                    <span className="gxp-kpi-sub">
                      {summary?.expectedMovePct ? `${summary.expectedMovePct}%` : '—'}
                      {summary?.maxPain ? ` · MP ${fmtPrice(summary.maxPain)}` : ''}
                    </span>
                  </div>
                </section>

                {/* Primary tabs */}
                <div className="gxp-tabs" role="tablist" aria-label="GEX workspace views">
                  {[
                    ['profile', 'Gamma Profile & Levels'],
                    ['flow', `Options Flow & Skew${flowSignals.length ? ` (${flowSignals.length})` : ''}`],
                    ['export', 'TradingView & Export'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === id}
                      className={`gxp-tab${activeTab === id ? ' is-active' : ''}`}
                      onClick={() => setActiveTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {activeTab === 'profile' && (
                  <div className="gxp-stack">
                    <div className="gxp-main-grid">
                      {/* Left column: Strike profile + Flip curve */}
                      <div className="gxp-stack">
                        <section className="gxp-panel">
                          <div className="gxp-head">
                            <h2 className="gxp-title">{symbol} Strike Exposure ({dteLabel})</h2>
                            <span className="gxp-head-sub">
                              {summary?.maxPainExpiry
                                ? `Front MP ${fmtPrice(summary.maxPain)} (${summary.maxPainExpiry})`
                                : formatDateLong(selectedDate)}
                            </span>
                          </div>

                          <div className="gxp-controls">
                            <div className="gxp-seg" role="group" aria-label="Expiration scope">
                              {[
                                ['all', 'All DTE'],
                                ['zeroDte', '0DTE'],
                                ['weekly', 'Weekly'],
                                ['monthly', 'Monthly'],
                              ].map(([k, lbl]) => (
                                <button
                                  key={k}
                                  type="button"
                                  className={`gxp-seg-btn${dteBucket === k ? ' is-active' : ''}`}
                                  onClick={() => setDteBucket(k)}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>

                            <div className="gxp-seg" role="group" aria-label="Exposure metric">
                              {[
                                ['netGex', 'Net GEX'],
                                ['callPutGex', 'Call/Put'],
                                ['netDex', 'Net DEX'],
                                ['oi', 'OI'],
                              ].map(([k, lbl]) => (
                                <button
                                  key={k}
                                  type="button"
                                  className={`gxp-seg-btn${metric === k ? ' is-active' : ''}`}
                                  onClick={() => setMetric(k)}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>

                            <div className="gxp-seg" role="group" aria-label="Strike zoom range">
                              {[
                                [3, '±3%'],
                                [5, '±5%'],
                                [10, '±10%'],
                                [100, 'Full'],
                              ].map(([v, lbl]) => (
                                <button
                                  key={v}
                                  type="button"
                                  className={`gxp-seg-btn${zoomPct === v ? ' is-active' : ''}`}
                                  onClick={() => setZoomPct(v)}
                                >
                                  {lbl}
                                </button>
                              ))}
                            </div>

                            <div className="gxp-whatif">
                              <label htmlFor="gxp-sim-slider">What-If</label>
                              <input
                                id="gxp-sim-slider"
                                type="range"
                                min="-6"
                                max="6"
                                step="0.25"
                                value={whatIfPct}
                                onChange={(e) => setWhatIfPct(Number(e.target.value))}
                              />
                              <span className="gxp-mono" style={{ minWidth: 46 }}>
                                {whatIfPct > 0 ? '+' : ''}{whatIfPct.toFixed(1)}%
                              </span>
                              {whatIfPct !== 0 && (
                                <button
                                  type="button"
                                  className="gxp-text-btn"
                                  onClick={() => setWhatIfPct(0)}
                                  title="Reset spot simulation"
                                >
                                  <RotateCcw size={12} />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="gxp-body">
                            {hasEnrichedProfile ? (
                              <GexStrikeProfileChart
                                rows={bucketRows}
                                summary={summary}
                                bucketStats={activeBucketStats}
                                metric={metric}
                                zoomPct={zoomPct}
                                whatIfPct={whatIfPct}
                                selectedStrike={pinnedStrike}
                                onSelectStrike={(s) => setPinnedStrike((prev) => (prev === s ? null : s))}
                              />
                            ) : (
                              <GexLevelChart levels={levels} />
                            )}
                          </div>
                        </section>

                        {/* Aggregate Zero-Gamma Flip Curve */}
                        {gexCurve.length >= 4 && (
                          <section className="gxp-panel">
                            <div className="gxp-head">
                              <h2 className="gxp-title">Aggregate Zero-Gamma Curve</h2>
                              <span className="gxp-head-sub">
                                Total dealer Net GEX vs hypothetical spot (±12%)
                              </span>
                            </div>
                            <div className="gxp-body">
                              <GexFlipCurveChart
                                curve={gexCurve}
                                spot={baseSpot || null}
                                zeroGamma={summary?.zeroGamma ?? null}
                                hasGammaFlip={summary?.hasGammaFlip !== false && Number.isFinite(Number(summary?.zeroGamma))}
                                whatIfPct={whatIfPct}
                              />
                            </div>
                          </section>
                        )}
                      </div>

                      {/* Right column: clean scrollable strike/level ladder */}
                      <aside className="gxp-panel" aria-label="Strike and level ladder">
                        <div className="gxp-head">
                          <h2 className="gxp-title">Ladder</h2>
                          <div className="gxp-seg" style={{ marginLeft: 'auto' }}>
                            <button
                              type="button"
                              className={`gxp-seg-btn${ladderMode === 'strikes' ? ' is-active' : ''}`}
                              onClick={() => setLadderMode('strikes')}
                            >
                              Strikes
                            </button>
                            <button
                              type="button"
                              className={`gxp-seg-btn${ladderMode === 'levels' ? ' is-active' : ''}`}
                              onClick={() => setLadderMode('levels')}
                            >
                              Levels
                            </button>
                          </div>
                        </div>

                        <div className="gxp-controls" style={{ padding: '8px 12px', gap: 8 }}>
                          <label className="gxp-search" style={{ width: '100%' }}>
                            <Search size={13} />
                            <input
                              type="text"
                              value={query}
                              onChange={(e) => setQuery(e.target.value)}
                              placeholder={ladderMode === 'strikes' ? 'Filter strike…' : 'Filter price or label…'}
                              aria-label="Filter ladder"
                            />
                          </label>
                          {ladderMode === 'levels' && (
                            <div className="gxp-seg" style={{ width: '100%', justifyContent: 'space-between' }}>
                              {['all', 'bl', 'gex'].map((k) => (
                                <button
                                  key={k}
                                  type="button"
                                  className={`gxp-seg-btn${kind === k ? ' is-active' : ''}`}
                                  style={{ flex: 1 }}
                                  onClick={() => setKind(k)}
                                >
                                  {k === 'all' ? 'All' : k.toUpperCase()}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="gxp-ladder-list">
                          {ladderMode === 'strikes' ? (
                            filteredStrikeRows.length === 0 ? (
                              <div className="gxp-empty-inline">No strikes match filter.</div>
                            ) : (
                              filteredStrikeRows.map((r) => {
                                const isPinned = pinnedStrike === r.strike;
                                return (
                                  <div
                                    key={r.strike}
                                    className={`gxp-ladder-row${isPinned ? ' is-pinned' : ''}`}
                                    onClick={() => setPinnedStrike((p) => (p === r.strike ? null : r.strike))}
                                    role="button"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setPinnedStrike((p) => (p === r.strike ? null : r.strike));
                                      }
                                    }}
                                  >
                                    <span className="gxp-mono" style={{ fontWeight: 600 }}>
                                      {fmtPrice(r.strike)}
                                    </span>
                                    <span className="gxp-mono gxp-muted" style={{ fontSize: 11 }}>
                                      {fmtCount(r.callOi)}C / {fmtCount(r.putOi)}P
                                    </span>
                                    <span
                                      className="gxp-mono"
                                      style={{
                                        fontWeight: 600,
                                        color: r.netGex >= 0 ? 'var(--gxp-pos)' : 'var(--gxp-neg)',
                                      }}
                                    >
                                      {fmtDollars(r.netGex)}
                                    </span>
                                  </div>
                                );
                              })
                            )
                          ) : filteredLevels.length === 0 ? (
                            <div className="gxp-empty-inline">No levels match filter.</div>
                          ) : (
                            filteredLevels.map((l, i) => (
                              <div key={`${l.type}-${l.priceRaw}-${i}`} className="gxp-ladder-row">
                                <span className="gxp-mono" style={{ fontWeight: 600 }}>
                                  {fmtPrice(l.price)}
                                </span>
                                <span className="gxp-muted" style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginLeft: 8 }}>
                                  {l.label}
                                </span>
                                <span className="gxp-mono" style={{ fontSize: 11, color: l.kind === 'bl' ? 'var(--gxp-gold)' : 'var(--gxp-info)' }}>
                                  {l.type}
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      </aside>
                    </div>

                    {/* Bucket volume/OI footnote */}
                    {hasEnrichedProfile && (
                      <div className="gxp-meta-line" style={{ paddingLeft: 2 }}>
                        <span>{dteLabel} totals:</span>
                        <span className="gxp-mono">{fmtCount(activeCallOi)} call OI</span>
                        <span className="gxp-dot-sep">·</span>
                        <span className="gxp-mono">{fmtCount(activePutOi)} put OI</span>
                        <span className="gxp-dot-sep">·</span>
                        <span className="gxp-mono">{fmtCount(activeCallVol)} call vol</span>
                        <span className="gxp-dot-sep">·</span>
                        <span className="gxp-mono">{fmtCount(activePutVol)} put vol</span>
                        {summary?.allDteMaxPain != null && summary.allDteMaxPain !== summary.maxPain && (
                          <>
                            <span className="gxp-dot-sep">·</span>
                            <span className="gxp-mono">All-DTE MP {fmtPrice(summary.allDteMaxPain)}</span>
                          </>
                        )}
                      </div>
                    )}

                    <GexRegimeGuide symbol={symbol} summary={summary} />
                  </div>
                )}

                {activeTab === 'flow' && (
                  <GexFlowAndSkewView
                    flowSignals={flowSignals}
                    summary={summary}
                    ivSkew={ivSkew}
                    sourceProvider={day?.sourceProvider || 'cboe_delayed'}
                    onJumpToStrike={handleJumpToStrike}
                  />
                )}

                {activeTab === 'export' && (
                  <div className="gxp-stack">
                    <section className="gxp-panel">
                      <div className="gxp-head">
                        <h2 className="gxp-title">Key Level Map</h2>
                        <span className="gxp-head-sub">{levels.length} levels</span>
                      </div>
                      <div className="gxp-body">
                        <GexLevelChart levels={levels} />
                      </div>
                    </section>

                    <section className="gxp-panel">
                      <div className="gxp-head">
                        <h2 className="gxp-title">Export &amp; TradingView String</h2>
                        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="gxp-btn"
                            onClick={handleExportCsv}
                            disabled={!bucketRows.length}
                          >
                            <Download size={13} />
                            CSV ({dteLabel})
                          </button>
                          <button
                            type="button"
                            className="gxp-btn"
                            onClick={() => copyText(day?.converted || '', 'full', 'Copied TradingView string')}
                            disabled={!day?.converted}
                          >
                            {copied === 'full' ? <ClipboardCheck size={13} /> : <Clipboard size={13} />}
                            Copy all
                          </button>
                          {GEX_TRADINGVIEW_URL && (
                            <a
                              href={GEX_TRADINGVIEW_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="gxp-btn"
                              style={{ textDecoration: 'none' }}
                            >
                              <ExternalLink size={13} />
                              TradingView
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="gxp-body">
                        <pre className="gxp-pre">{day?.converted || 'No level string available.'}</pre>
                      </div>
                    </section>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}