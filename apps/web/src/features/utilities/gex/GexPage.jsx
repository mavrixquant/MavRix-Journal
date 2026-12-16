import {
  useEffect,
  useLayoutEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpToLine,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  ClipboardCheck,
  Clock,
  Copy,
  Database,
  ExternalLink,
  Flame,
  Layers,
  LineChart,
  Lock,
  MoveVertical,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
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
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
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
    yr: d.getFullYear(),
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
  if (sec <= 0) return 'due now';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function formatChainTimeET(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('en-US', {
    timeZone: 'America/New_York',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }) + ' ET';
}

function parseConverted(str) {
  if (!str) return [];
  return str
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s, i) => {
      const [type = '', price = '', ...rest] = s.split('|');
      return {
        id: i,
        type: type.trim().toUpperCase(),
        priceRaw: price.trim(),
        price: parseFloat(price),
        label: rest.join('|').trim(),
      };
    })
    .filter((l) => !Number.isNaN(l.price));
}

function classify(type) {
  if (type === 'BL') return 'bl';
  if (type.includes('GEX')) return 'gex';
  return 'other';
}

const KIND_META = {
  bl: { label: 'BL / Key', color: '#E4B45A' },
  gex: { label: 'GEX Wall', color: '#4DA6FF' },
  other: { label: 'Other', color: '#949CAB' },
};

const fmt = (n) =>
  Number.isFinite(n)
    ? n.toLocaleString('en-US', { maximumFractionDigits: 2 })
    : '—';

const fmtDollars = (n) => {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '+';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${Math.round(abs)}`;
};

/* ------------------------------------------------------------------ */
/* Styles (Single-elevation dark slate + tabular mono metrics)         */
/* ------------------------------------------------------------------ */

const CSS = `
  .gxp-root {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;
    --panel: #101217;
    --mono: 'JetBrains Mono', ui-monospace, monospace;

    width: 100%;
    margin: 0 auto;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 14px;
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    -webkit-font-smoothing: antialiased;
  }
  .gxp-root *, .gxp-root *::before, .gxp-root *::after { box-sizing: border-box; }
  .gxp-mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
  .gxp-muted { color: var(--ink-3); }

  .gxp-panel {
    border-radius: 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    overflow: hidden;
  }

  /* Command & Freshness Top Bar */
  .gxp-top-wrap {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .gxp-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .gxp-symbar {
    flex: 1 1 auto;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 5px;
    border-radius: 12px;
    background: #0B0D12;
    border: 1px solid var(--line);
  }
  .gxp-sym {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 13px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--ink-2);
    font-family: var(--mono);
    cursor: pointer;
    white-space: nowrap;
    transition: background .16s, border-color .16s, color .16s;
  }
  .gxp-sym:hover:not(.is-active) { color: var(--ink-1); background: rgba(255,255,255,.04); }
  .gxp-sym.is-active {
    background: color-mix(in srgb, var(--sym-color) 14%, transparent);
    border-color: color-mix(in srgb, var(--sym-color) 45%, transparent);
    color: #fff;
  }
  .gxp-sym-dot {
    width: 9px; height: 9px; border-radius: 2px; flex-shrink: 0;
    background: var(--sym-color);
  }
  .gxp-sym-code { font-weight: 700; font-size: 13px; letter-spacing: .03em; }
  .gxp-sym-count { font-size: 10px; color: var(--ink-3); font-weight: 600; }
  .gxp-sym.is-active .gxp-sym-count { color: rgba(255,255,255,.65); }

  .gxp-actions-cluster {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .gxp-action-btn {
    display: inline-flex; align-items: center; gap: 7px;
    height: 38px; padding: 0 14px; border-radius: 10px;
    border: 1px solid var(--line);
    background: #101217; color: var(--ink-1);
    font-family: var(--mono); font-size: 11px; font-weight: 600;
    cursor: pointer; text-decoration: none; white-space: nowrap;
    transition: border-color .16s, background .16s, color .16s;
  }
  .gxp-action-btn:hover:not(:disabled) {
    border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.05);
  }
  .gxp-action-btn:disabled { opacity: .55; cursor: not-allowed; }
  .gxp-action-btn.is-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; border-color: transparent; font-weight: 700;
  }
  .gxp-action-btn.is-primary:hover:not(:disabled) { filter: brightness(1.07); }

  /* Freshness strip */
  .gxp-fresh-bar {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    padding: 9px 14px;
    border-radius: 10px;
    background: #0C0E13;
    border: 1px solid var(--line-soft);
    font-family: var(--mono);
    font-size: 11px;
    color: var(--ink-2);
  }
  .gxp-fresh-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .gxp-fresh-item b { color: var(--ink-1); font-weight: 700; }
  .gxp-fresh-sep { color: var(--ink-3); }

  /* History Strip */
  .gxp-history-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    flex-wrap: wrap;
  }
  .gxp-nav {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 3px; border-radius: 9px;
    background: #090B0F; border: 1px solid var(--line-soft);
    flex-shrink: 0;
  }
  .gxp-nav-btn {
    width: 30px; height: 30px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 7px; border: 1px solid transparent;
    background: transparent; color: var(--ink-2); cursor: pointer;
    transition: background .15s, color .15s;
  }
  .gxp-nav-btn:hover:not(:disabled) { color: var(--accent); background: rgba(255,255,255,.05); }
  .gxp-nav-btn:disabled { opacity: .3; cursor: default; }
  .gxp-nav-pos {
    padding: 0 8px; text-align: center;
    font-family: var(--mono); font-size: 10.5px; color: var(--ink-3);
    white-space: nowrap;
  }
  .gxp-nav-pos b { color: var(--ink-1); }

  .gxp-date-jump {
    height: 36px; padding: 0 10px;
    border-radius: 8px; border: 1px solid var(--line);
    background: #090B0F; color: var(--ink-1);
    font-family: var(--mono); font-size: 11px;
    color-scheme: dark; outline: none; flex-shrink: 0;
  }
  .gxp-date-jump:focus { border-color: var(--accent); }

  .gxp-strip {
    flex: 1 1 320px;
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: thin;
    scrollbar-color: rgba(255,255,255,.1) transparent;
    padding: 2px 0;
  }
  .gxp-chip {
    flex: 0 0 auto;
    min-width: 116px;
    padding: 7px 10px;
    border-radius: 9px;
    border: 1px solid var(--line-soft);
    background: rgba(255,255,255,.02);
    color: var(--ink-2);
    cursor: pointer; text-align: left;
    display: flex; flex-direction: column; gap: 2px;
    transition: border-color .15s, background .15s, color .15s;
  }
  .gxp-chip:hover { color: var(--ink-1); background: rgba(255,255,255,.045); }
  .gxp-chip.is-active {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 50%, transparent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .gxp-chip-top {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    font-family: var(--mono); font-size: 10px; color: var(--ink-3);
  }
  .gxp-chip-date {
    font-family: var(--mono); font-size: 13px; font-weight: 700; color: var(--ink-1);
    font-variant-numeric: tabular-nums;
  }
  .gxp-chip.is-active .gxp-chip-date { color: var(--accent); }
  .gxp-chip-sub {
    font-family: var(--mono); font-size: 10px; color: var(--ink-3);
    font-variant-numeric: tabular-nums;
  }

  /* Summary KPI Strip (5 columns, single elevation) */
  .gxp-stats {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 10px;
  }
  .gxp-stat {
    padding: 13px 14px;
    display: flex; flex-direction: column; gap: 5px;
    border-color: color-mix(in srgb, var(--stat-color, var(--accent)) 22%, var(--line));
  }
  .gxp-stat-top {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3);
  }
  .gxp-stat-top svg { color: var(--stat-color, var(--accent)); }
  .gxp-stat-val {
    font-family: var(--mono); font-size: 19px; font-weight: 700;
    letter-spacing: -.02em; color: var(--ink-1); line-height: 1.15;
    font-variant-numeric: tabular-nums;
  }
  .gxp-stat-sub {
    font-family: var(--mono); font-size: 10.5px; color: var(--ink-2);
    line-height: 1.4; font-variant-numeric: tabular-nums;
  }

  /* View Tabs */
  .gxp-view-tabs {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    border-bottom: 1px solid var(--line);
    padding-bottom: 2px;
  }
  .gxp-tab-list { display: flex; gap: 4px; flex-wrap: wrap; }
  .gxp-tab {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 10px 14px;
    border: 0; border-bottom: 2px solid transparent;
    background: transparent; color: var(--ink-2);
    font-family: var(--mono); font-size: 11.5px; font-weight: 700;
    cursor: pointer; white-space: nowrap;
    transition: color .15s, border-color .15s;
  }
  .gxp-tab:hover { color: var(--ink-1); }
  .gxp-tab.is-active { color: var(--accent); border-bottom-color: var(--accent); }
  .gxp-tab-badge {
    padding: 1px 6px; border-radius: 5px;
    background: rgba(255,255,255,.07); font-size: 10px; color: var(--ink-1);
  }

  /* Interactive Chart Controls Bar */
  .gxp-controls-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 10px 14px;
    border-bottom: 1px solid var(--line-soft);
    background: rgba(0,0,0,.22);
  }
  .gxp-ctrl-group {
    display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
  }
  .gxp-ctrl-label {
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3);
    margin-right: 2px;
  }

  .gxp-whatif {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    padding: 9px 14px;
    border-bottom: 1px solid var(--line-soft);
    background: rgba(167,139,250,.05);
    font-family: var(--mono); font-size: 11px;
  }
  .gxp-whatif input[type="range"] {
    width: 170px; accent-color: #A78BFA; cursor: pointer;
  }

  /* Main Split Grid */
  .gxp-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 365px;
    gap: 14px;
    align-items: start;
  }
  .gxp-col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }

  .gxp-head {
    padding: 12px 16px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  }
  .gxp-title { font-size: 13px; font-weight: 700; color: var(--ink-1); }
  .gxp-pill {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 2px 8px; border-radius: 5px; border: 1px solid;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    text-transform: uppercase;
  }
  .gxp-head-sub {
    margin-left: auto;
    font-family: var(--mono); font-size: 10.5px; font-weight: 600;
    color: var(--ink-2);
  }
  .gxp-body { padding: 12px 14px 16px; }

  .gxp-chart-legend {
    display: flex; flex-wrap: wrap; gap: 6px 14px;
    margin-bottom: 8px;
    font-family: var(--mono); font-size: 10.5px; color: var(--ink-2);
  }
  .gxp-leg-item { display: inline-flex; align-items: center; gap: 6px; }
  .gxp-leg-swatch { width: 10px; height: 10px; border-radius: 2px; display: inline-block; }

  .gxp-hover-bar {
    margin-top: 10px;
    padding: 8px 12px;
    border-radius: 8px;
    background: #090B0F;
    border: 1px solid var(--line);
    display: flex; flex-wrap: wrap; gap: 8px 16px;
    font-family: var(--mono); font-size: 11px; color: var(--ink-2);
  }
  .gxp-hover-bar b { color: var(--ink-1); }

  /* Ladder */
  .gxp-ladder {
    position: sticky; top: 14px;
    display: flex; flex-direction: column;
    max-height: calc(100vh - 28px);
  }
  .gxp-filters {
    padding: 10px 12px;
    display: flex; flex-direction: column; gap: 8px;
    border-bottom: 1px solid var(--line-soft);
  }
  .gxp-search {
    display: flex; align-items: center; gap: 8px;
    padding: 0 10px; height: 33px;
    border-radius: 8px; border: 1px solid var(--line);
    background: #090B0F; color: var(--ink-3);
  }
  .gxp-search:focus-within { border-color: var(--accent); color: var(--accent); }
  .gxp-search input {
    flex: 1; min-width: 0; background: transparent; border: 0; outline: 0;
    color: var(--ink-1); font-family: var(--mono); font-size: 11.5px;
  }
  .gxp-seg { display: flex; gap: 5px; flex-wrap: wrap; }
  .gxp-seg-btn {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 4px 9px; border-radius: 6px;
    border: 1px solid var(--line); background: transparent;
    color: var(--ink-2); cursor: pointer;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .04em; text-transform: uppercase;
    white-space: nowrap;
    transition: background .14s, border-color .14s, color .14s;
  }
  .gxp-seg-btn:hover { color: var(--ink-1); background: rgba(255,255,255,.04); }
  .gxp-seg-btn.is-active {
    color: var(--k, var(--accent));
    border-color: color-mix(in srgb, var(--k, var(--accent)) 55%, transparent);
    background: color-mix(in srgb, var(--k, var(--accent)) 13%, transparent);
  }
  .gxp-seg-btn i { font-style: normal; opacity: .7; }

  .gxp-rows {
    flex: 1 1 auto; min-height: 0; overflow-y: auto;
    padding: 6px; display: flex; flex-direction: column; gap: 2px;
    max-height: 540px;
  }
  .gxp-row {
    display: grid; grid-template-columns: 8px 1fr auto 26px; align-items: center; gap: 9px;
    padding: 7px 9px; border-radius: 7px; border: 1px solid transparent;
    cursor: pointer; transition: background .13s, border-color .13s;
  }
  .gxp-row:hover { background: rgba(255,255,255,.04); }
  .gxp-row.is-pinned {
    background: rgba(77,166,255,.1);
    border-color: rgba(77,166,255,.35);
  }
  .gxp-row-dot { width: 8px; height: 8px; border-radius: 2px; background: var(--k); }
  .gxp-row-price {
    font-family: var(--mono); font-size: 12.5px; font-weight: 700;
    color: var(--ink-1); font-variant-numeric: tabular-nums;
  }
  .gxp-row-type {
    display: block; font-family: var(--mono); font-size: 9.5px;
    font-weight: 700; color: var(--k); margin-top: 1px;
  }
  .gxp-row-label {
    font-family: var(--mono); font-size: 10.5px; color: var(--ink-2);
    max-width: 135px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: right;
  }
  .gxp-row-copy {
    width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
    border-radius: 6px; border: 1px solid transparent; background: transparent;
    color: var(--ink-3); cursor: pointer;
  }
  .gxp-row-copy:hover { color: var(--accent); background: rgba(255,255,255,.06); }

  /* Flow & Skew Tab */
  .gxp-flow-top {
    display: grid; grid-template-columns: 1fr 1fr; gap: 14px;
  }
  .gxp-bar-caption {
    display: flex; justify-content: space-between; align-items: center;
    font-family: var(--mono); font-size: 11px; color: var(--ink-2); margin-bottom: 5px;
  }
  .gxp-mix {
    display: flex; border-radius: 4px; overflow: hidden;
    background: rgba(255,255,255,.06); gap: 2px;
  }
  .gxp-mix > span { display: block; height: 100%; }
  .gxp-flow-mini-grid {
    display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;
    padding-top: 8px; border-top: 1px solid var(--line-soft);
  }
  .gxp-mini-k {
    display: block; font-family: var(--mono); font-size: 9.5px;
    text-transform: uppercase; color: var(--ink-3);
  }
  .gxp-mini-v {
    display: block; font-family: var(--mono); font-size: 14px;
    font-weight: 700; color: var(--ink-1); margin-top: 2px;
  }
  .gxp-flow-toolbar {
    padding: 10px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }

  .gxp-table {
    width: 100%; border-collapse: collapse;
    font-size: 11.5px; font-variant-numeric: tabular-nums;
  }
  .gxp-table th {
    padding: 9px 12px; text-align: left;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .07em; text-transform: uppercase; color: var(--ink-3);
    background: rgba(0,0,0,.22); border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  .gxp-table th.right, .gxp-table td.right { text-align: right; }
  .gxp-table td {
    padding: 9px 12px; border-bottom: 1px solid var(--line-soft);
    color: var(--ink-1); white-space: nowrap;
  }
  .gxp-tr-click { cursor: pointer; transition: background .12s; }
  .gxp-tr-click:hover { background: rgba(255,255,255,.04); }
  .gxp-side-badge {
    display: inline-flex; align-items: center; gap: 3px;
    padding: 2px 7px; border-radius: 5px; border: 1px solid;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
  }
  .gxp-bucket-tag {
    padding: 2px 6px; border-radius: 4px;
    background: rgba(255,255,255,.06);
    font-family: var(--mono); font-size: 10px; color: var(--ink-2);
  }

  /* Regime Guide */
  .gxp-guide-toggle {
    width: 100%; padding: 12px 16px; border: 0; background: transparent;
    color: var(--ink-1); display: flex; align-items: center; justify-content: space-between;
    cursor: pointer; text-align: left;
  }
  .gxp-guide-toggle:hover { background: rgba(255,255,255,.025); }
  .gxp-regime-tag {
    padding: 2px 8px; border-radius: 5px; border: 1px solid;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
  }
  .gxp-guide-body {
    padding: 0 16px 16px; border-top: 1px solid var(--line-soft);
  }
  .gxp-guide-grid {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px; padding-top: 14px;
  }
  .gxp-guide-item h4 {
    margin: 0 0 6px; font-size: 12.5px; font-weight: 700; color: var(--ink-1);
  }
  .gxp-guide-item p {
    margin: 0; font-size: 12px; line-height: 1.55; color: var(--ink-2);
  }

  /* Export & Code Box */
  .gxp-str-actions { margin-left: auto; display: flex; gap: 6px; flex-wrap: wrap; }
  .gxp-btn {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 11px; border-radius: 8px;
    border: 1px solid var(--line); background: rgba(255,255,255,.03);
    color: var(--ink-2); cursor: pointer;
    font-family: var(--mono); font-size: 10.5px; font-weight: 600;
    white-space: nowrap; transition: border-color .15s, color .15s, background .15s;
  }
  .gxp-btn:hover { color: var(--accent); border-color: var(--accent); }
  .gxp-btn.is-copied { color: #18D49E; border-color: rgba(24,212,158,.4); }
  .gxp-btn.is-primary {
    color: #060709; font-weight: 700;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    border-color: transparent;
  }
  .gxp-code {
    margin: 0; padding: 12px 14px; max-height: 220px; overflow-y: auto;
    border-radius: 9px; border: 1px solid var(--line-soft); background: #08090D;
    font-family: var(--mono); font-size: 11.5px; line-height: 1.65;
    color: var(--ink-1); white-space: pre-wrap; word-break: break-all;
  }

  .gxp-empty-inline, .gxp-loading {
    padding: 36px 18px; text-align: center;
    font-family: var(--mono); font-size: 12px; color: var(--ink-3);
  }
  .gxp-spin { animation: gxpSpin 1s linear infinite; }
  @keyframes gxpSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

  /* Responsive */
  @media (max-width: 1200px) {
    .gxp-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .gxp-grid { grid-template-columns: 1fr; }
    .gxp-ladder { position: static; max-height: none; }
    .gxp-rows { max-height: 360px; }
    .gxp-flow-top { grid-template-columns: 1fr; }
    .gxp-guide-grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 720px) {
    .gxp-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 480px) {
    .gxp-stats { grid-template-columns: 1fr; }
  }

  :root[data-motion="reduced"] .gxp-spin { animation: none !important; }
  :root[data-motion="reduced"] .gxp-root * { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    .gxp-spin { animation: none !important; }
    .gxp-root * { transition: none !important; }
  }
`;

/* ------------------------------------------------------------------ */
/* Page Component                                                      */
/* ------------------------------------------------------------------ */

export default function GexPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeChipRef = useRef(null);

  const [symbol, setSymbol] = useState(DEFAULT_GEX_SYMBOL);
  const [selectedDate, setSelectedDate] = useState(null);
  const [activeTab, setActiveTab] = useState('profile'); // 'profile' | 'flow' | 'export'
  const [dteBucket, setDteBucket] = useState('all'); // 'all' | 'zeroDte' | 'weekly' | 'monthly'
  const [metric, setMetric] = useState('netGex'); // 'netGex' | 'callPutGex' | 'netDex' | 'oi'
  const [zoomPct, setZoomPct] = useState(5); // 3 | 5 | 10 | 100
  const [whatIfPct, setWhatIfPct] = useState(0); // -3 .. +3
  const [pinnedStrike, setPinnedStrike] = useState(null);
  const [ladderMode, setLadderMode] = useState('levels'); // 'levels' | 'strikes'
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [localCooldownMap, setLocalCooldownMap] = useState({});

  // Tick every 1s for smooth refresh cooldown & next auto-sync timer
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Deep-link support (?symbol=ES&date=2026-12-10)
  useLayoutEffect(() => {
    const s = searchParams.get('symbol')?.toUpperCase();
    const d = searchParams.get('date');
    if (s && GEX_SYMBOLS.includes(s)) setSymbol(s);
    if (d) setSelectedDate(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: gexStatus } = useGexStatus();
  const refreshMut = useRefreshGex();

  const availableSymbols = useMemo(() => {
    const enabled =
      Array.isArray(gexStatus?.enabledSymbols) && gexStatus.enabledSymbols.length > 0
        ? gexStatus.enabledSymbols
        : DEFAULT_GEX_SYMBOLS_ENABLED;
    if (!enabled.includes(symbol) && GEX_SYMBOLS.includes(symbol)) {
      return [...enabled, symbol];
    }
    return enabled;
  }, [gexStatus?.enabledSymbols, symbol]);

  useGexPrefetch(availableSymbols);

  const { data: days = [], isLoading: daysLoading } = useGexDays(symbol);
  const { data: day, isLoading: dayLoading } = useGexDay(selectedDate, symbol);

  const meta = useMemo(
    () => GEX_SYMBOL_META[symbol] || GEX_SYMBOL_META.NQ,
    [symbol]
  );

  // Sync cooldown countdown from server when status updates
  useEffect(() => {
    const rem = gexStatus?.cooldownRemainingBySymbol?.[symbol];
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

  // Auto-select latest archived date when switching symbol or when list updates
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
        toast.success(`Refreshed ${symbol} delayed options analytics`);
      } else {
        toast.info(`${symbol} recently synced — cooldown ${sec}s remaining`);
      }
    } catch (err) {
      toast.error(err?.message || `Failed to refresh ${symbol}`);
    }
  }, [refreshMut, cooldownRemainingSec, symbol]);

  // Day navigation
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
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') goNewer();
      if (e.key === 'ArrowRight') goOlder();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goOlder, goNewer]);

  const handleDateJump = useCallback(
    (iso) => {
      if (!iso) return;
      const found = days.find((d) => d.date === iso);
      if (found) {
        setSelectedDate(found.date);
      } else {
        toast.info(`No archived snapshot for ${symbol} on ${iso}`);
      }
    },
    [days, symbol]
  );

  // Parsed levels + enriched analytics
  const levels = useMemo(
    () => parseConverted(day?.converted).map((l) => ({ ...l, kind: classify(l.type) })),
    [day]
  );

  const summary = day?.summary || null;
  const analyticsBuckets = day?.analytics?.buckets || null;
  const bucketRows = useMemo(
    () => analyticsBuckets?.[dteBucket] || analyticsBuckets?.all || [],
    [analyticsBuckets, dteBucket]
  );
  const activeBucketStats = day?.analytics?.bucketStats?.[dteBucket] || null;
  const flowSignals = useMemo(
    () => (Array.isArray(day?.flowSignals) ? day.flowSignals : []),
    [day]
  );
  const ivSkew = useMemo(
    () => (Array.isArray(day?.analytics?.ivSkew) ? day.analytics.ivSkew : []),
    [day]
  );

  const hasEnrichedProfile = Array.isArray(bucketRows) && bucketRows.length > 0;

  const counts = useMemo(() => {
    const c = { all: levels.length, bl: 0, gex: 0, other: 0 };
    levels.forEach((l) => {
      c[l.kind] += 1;
    });
    return c;
  }, [levels]);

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

  // What-If Spot Simulation derived readout
  const baseSpot = Number(summary?.scaledSpot ?? day?.spotPrice ?? 0);
  const simSpot = baseSpot > 0 ? baseSpot * (1 + whatIfPct / 100) : 0;
  const flipPrice = Number(activeBucketStats?.zeroGamma ?? summary?.zeroGamma ?? 0);
  const callWallPrice = Number(activeBucketStats?.callWall ?? summary?.callWall ?? 0);
  const putWallPrice = Number(activeBucketStats?.putWall ?? summary?.putWall ?? 0);
  const displaySpot = whatIfPct !== 0 && simSpot > 0 ? simSpot : baseSpot;
  const isPositiveGamma =
    displaySpot > 0 && flipPrice > 0
      ? displaySpot >= flipPrice
      : summary?.regime !== 'negative_gamma';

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
      (l) =>
        /Zero Gamma|Call Wall|Put Wall|Gamma Magnet/i.test(l.label) || l.kind === 'bl'
    );
    const list = core.length > 0 ? core : levels.slice(0, 6);
    const str = list.map((l) => `${l.type}|${l.priceRaw}|${l.label}`).join(';');
    copyText(str, 'walls', `Copied ${list.length} key levels`);
  }, [levels, copyText]);

  const handleJumpToStrike = useCallback((strike) => {
    setPinnedStrike(strike);
    setActiveTab('profile');
    setZoomPct(10);
  }, []);

  usePageHeader({
    title: 'GEX & Delayed Options Analytics',
    subtitle:
      days.length === 0
        ? `${meta.fullName} · Automated CBOE 15m delayed feed`
        : `${symbol} · ${days.length} archived ${days.length === 1 ? 'day' : 'days'} · Free CBOE Delayed Analytics`,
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
      zeroGamma: flipPrice || null,
      callWall: callWallPrice || null,
      putWall: putWallPrice || null,
      regime: summary?.regime || null,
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
        if (!mapped) {
          return { ok: false, error: 'bucket must be all, zeroDte, weekly, or monthly.' };
        }
        setDteBucket(mapped);
        return { ok: true, summary: `Filtered GEX strikes to ${mapped}` };
      },
      set_metric: ({ metric: nextMetric } = {}) => {
        const raw = String(nextMetric || '').trim().toLowerCase();
        const map = { netgex: 'netGex', callputgex: 'callPutGex', netdex: 'netDex', oi: 'oi' };
        const mapped = map[raw];
        if (!mapped) {
          return { ok: false, error: 'metric must be netGex, callPutGex, netDex, or oi.' };
        }
        setMetric(mapped);
        return { ok: true, summary: `Set GEX chart metric to ${mapped}` };
      },
      select_date: ({ date } = {}) => {
        const iso = String(date || '').trim();
        if (!iso) return { ok: false, error: 'date (YYYY-MM-DD) is required.' };
        const found = days.find((d) => d.date === iso);
        if (!found) {
          return { ok: false, error: `No archived snapshot for ${symbol} on ${iso}.` };
        }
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

  if (daysLoading && !day) return <PageSkeleton />;

  const sourceLabel =
    day?.isLocked
      ? 'Admin Locked Snapshot'
      : day?.sourceProvider === 'yahoo_options'
        ? 'Yahoo Options Fallback'
        : day?.sourceType === 'manual'
          ? 'Curated Levels'
          : 'CBOE 15m Delayed';

  const nextAutoText = gexStatus?.enabled
    ? gexStatus?.marketHoursOnly && !gexStatus?.isUsMarketHoursNow
      ? 'Paused (Off-Hours)'
      : formatCountdown(gexStatus?.nextSyncAt, nowMs) || `Every ${gexStatus?.intervalMinutes || 15}m`
    : 'Scheduler Paused';

  return (
    <>
      <style>{CSS}</style>
      <div className="gxp-root page-fade-in">
        {/* ============ TOP COMMAND & FRESHNESS BAR ============ */}
        <div className="gxp-top-wrap">
          <div className="gxp-bar">
            <div className="gxp-symbar" role="tablist" aria-label="Select instrument">
              {availableSymbols.map((sym) => {
                const m = GEX_SYMBOL_META[sym] || { label: sym, color: '#4DA6FF', fullName: sym };
                const active = symbol === sym;
                const storedCount = gexStatus?.storedBySymbol?.[sym]?.count ?? null;
                return (
                  <button
                    key={sym}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`gxp-sym${active ? ' is-active' : ''}`}
                    style={{ '--sym-color': m.color }}
                    onClick={() => handleSymbolChange(sym)}
                    title={m.fullName}
                  >
                    <span className="gxp-sym-dot" aria-hidden />
                    <span className="gxp-sym-code">{m.label}</span>
                    {storedCount != null && (
                      <span className="gxp-sym-count">{storedCount}d</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="gxp-actions-cluster">
              <button
                type="button"
                className="gxp-action-btn is-primary"
                onClick={handleRefresh}
                disabled={refreshMut.isPending || cooldownRemainingSec > 0}
                title="Pull latest free delayed options chain & recompute GEX"
              >
                <RefreshCw
                  size={13}
                  className={refreshMut.isPending ? 'gxp-spin' : ''}
                />
                {refreshMut.isPending
                  ? 'Refreshing…'
                  : cooldownRemainingSec > 0
                    ? `Cooldown ${cooldownRemainingSec}s`
                    : 'Refresh Data'}
              </button>

              <button
                type="button"
                className="gxp-action-btn"
                onClick={() => navigate(`/utilities/chart?symbol=${encodeURIComponent(symbol)}`)}
                title="Open symbol on interactive price chart with GEX overlay"
              >
                <LineChart size={13} />
                Open Chart
              </button>

              <a
                href={GEX_TRADINGVIEW_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="gxp-action-btn"
                title="Open MavRix GEX Pine Script on TradingView"
              >
                <ExternalLink size={13} />
                TradingView
              </a>
            </div>
          </div>

          {/* Live Data Freshness & Storage Telemetry */}
          <div className="gxp-fresh-bar">
            <span className="gxp-fresh-item">
              <Database size={12} style={{ color: 'var(--accent)' }} />
              Source: <b>{sourceLabel}</b>
            </span>
            <span className="gxp-fresh-sep">·</span>
            <span className="gxp-fresh-item">
              <Clock size={12} style={{ color: '#4DA6FF' }} />
              Chain Snapshot: <b>{formatChainTimeET(day?.chainTimestamp) || (day ? day.date : '—')}</b>
            </span>
            <span className="gxp-fresh-sep">·</span>
            <span className="gxp-fresh-item">
              Synced: <b>{formatRelativeAgo(day?.uploadedAt || gexStatus?.lastSuccessAt, nowMs)}</b>
            </span>
            <span className="gxp-fresh-sep">·</span>
            <span className="gxp-fresh-item">
              Next Auto-Sync: <b>{nextAutoText}</b>
            </span>
            <span className="gxp-fresh-sep">·</span>
            <span className="gxp-fresh-item">
              Archive: <b>{days.length} {days.length === 1 ? 'day' : 'days'} stored</b>
            </span>
            {day?.isLocked && (
              <>
                <span className="gxp-fresh-sep">·</span>
                <span className="gxp-fresh-item" style={{ color: '#E4B45A' }}>
                  <Lock size={11} /> Locked by Admin
                </span>
              </>
            )}
          </div>
        </div>

        {/* ============ EMPTY STATE ============ */}
        {days.length === 0 ? (
          <EmptyState
            size="lg"
            icon={CalendarDays}
            eyebrow={`No ${symbol} snapshots stored`}
            title={`No ${meta.fullName} options data archived yet`}
            description={`Click Refresh Data above to fetch today's free ~15m delayed options chain for ${symbol} and compute Call Wall, Put Wall, Flip, and Unusual Flow.`}
          />
        ) : (
          <>
            {/* ============ STORED HISTORY TIMELINE ============ */}
            <div className="gxp-panel gxp-history-wrap">
              <div className="gxp-nav" aria-label="History stepping">
                <button
                  type="button"
                  className="gxp-nav-btn"
                  onClick={goNewer}
                  disabled={!hasNewer}
                  title="Newer day (←)"
                >
                  <ChevronLeft size={15} />
                </button>
                <div className="gxp-nav-pos">
                  <b>{idx >= 0 ? idx + 1 : '–'}</b> / {days.length}{' '}
                  <span>{idx === 0 ? 'Latest' : 'Archive'}</span>
                </div>
                <button
                  type="button"
                  className="gxp-nav-btn"
                  onClick={goOlder}
                  disabled={!hasOlder}
                  title="Older day (→)"
                >
                  <ChevronRight size={15} />
                </button>
              </div>

              <input
                type="date"
                className="gxp-date-jump"
                value={selectedDate || ''}
                max={days[0]?.date || undefined}
                min={days[days.length - 1]?.date || undefined}
                onChange={(e) => handleDateJump(e.target.value)}
                aria-label="Jump to archived date"
                title="Jump to specific archived date"
              />

              <div className="gxp-strip" role="listbox" aria-label="Stored trading days">
                {days.map((d) => {
                  const active = d.date === selectedDate;
                  const p = dateParts(d.date);
                  const reg = d.summary?.regime;
                  return (
                    <button
                      key={`${d.symbol}:${d.date}`}
                      ref={active ? activeChipRef : null}
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={`gxp-chip${active ? ' is-active' : ''}`}
                      onClick={() => setSelectedDate(d.date)}
                    >
                      <span className="gxp-chip-top">
                        <span>{p.wd}</span>
                        {reg && (
                          <span style={{ color: reg === 'positive_gamma' ? '#18D49E' : '#F45866', fontWeight: 700 }}>
                            {reg === 'positive_gamma' ? '+GEX' : '-GEX'}
                          </span>
                        )}
                      </span>
                      <span className="gxp-chip-date">
                        {p.mon} {p.day} <small style={{ fontSize: 10, opacity: 0.65 }}>{String(p.yr).slice(2)}</small>
                      </span>
                      <span className="gxp-chip-sub">
                        {d.summary?.scaledSpot
                          ? `Spot ${fmt(d.summary.scaledSpot)}`
                          : `${d.levelCount} levels`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {dayLoading || !day ? (
              <div className="gxp-panel gxp-loading">Loading {symbol} options analytics…</div>
            ) : (
              <>
                {/* ============ REGIME & KEY METRICS STRIP ============ */}
                <div className="gxp-stats">
                  <div className="gxp-panel gxp-stat" style={{ '--stat-color': meta.color }}>
                    <div className="gxp-stat-top">
                      <span>{whatIfPct !== 0 ? 'Simulated Spot' : 'Spot & Basis'}</span>
                      <Activity size={13} />
                    </div>
                    <div className="gxp-stat-val">{fmt(displaySpot)}</div>
                    <div className="gxp-stat-sub">
                      {day.futuresSpot && day.spotPrice
                        ? `${meta.cboeTicker} ${fmt(day.spotPrice)} · Scale ${Number(day.scaleRatio || 1).toFixed(4)}x`
                        : `${formatDateLong(day.date)}`}
                    </div>
                  </div>

                  <div
                    className="gxp-panel gxp-stat"
                    style={{ '--stat-color': isPositiveGamma ? '#18D49E' : '#F45866' }}
                  >
                    <div className="gxp-stat-top">
                      <span>Gamma Regime</span>
                      <span style={{ color: isPositiveGamma ? '#18D49E' : '#F45866' }}>
                        {isPositiveGamma ? '+GAMMA' : '-GAMMA'}
                      </span>
                    </div>
                    <div className="gxp-stat-val" style={{ color: '#E4B45A' }}>
                      Flip {fmt(flipPrice)}
                    </div>
                    <div className="gxp-stat-sub">
                      {displaySpot > 0 && flipPrice > 0
                        ? `${displaySpot >= flipPrice ? '+' : ''}${(displaySpot - flipPrice).toFixed(1)} pts (${(((displaySpot - flipPrice) / flipPrice) * 100).toFixed(2)}%)`
                        : isPositiveGamma
                          ? 'Mean reversion bias'
                          : 'Volatility expansion bias'}
                    </div>
                  </div>

                  <div className="gxp-panel gxp-stat" style={{ '--stat-color': '#18D49E' }}>
                    <div className="gxp-stat-top">
                      <span>Call Wall / Put Wall</span>
                      <ArrowUpToLine size={13} />
                    </div>
                    <div className="gxp-stat-val">
                      <span style={{ color: '#18D49E' }}>{fmt(callWallPrice)}</span>
                      <span style={{ color: 'var(--ink-3)', margin: '0 5px', fontSize: 14 }}>/</span>
                      <span style={{ color: '#F45866' }}>{fmt(putWallPrice)}</span>
                    </div>
                    <div className="gxp-stat-sub">
                      {displaySpot > 0 && callWallPrice > 0 && putWallPrice > 0
                        ? `+${(callWallPrice - displaySpot).toFixed(0)} up · ${(putWallPrice - displaySpot).toFixed(0)} down`
                        : `${day.blCount} BL · ${day.gexCount} GEX levels`}
                    </div>
                  </div>

                  <div className="gxp-panel gxp-stat" style={{ '--stat-color': '#4DA6FF' }}>
                    <div className="gxp-stat-top">
                      <span>1D Expected Move</span>
                      <MoveVertical size={13} />
                    </div>
                    <div className="gxp-stat-val">
                      {summary?.expectedMovePts ? `±${fmt(summary.expectedMovePts)}` : '—'}
                    </div>
                    <div className="gxp-stat-sub">
                      {summary?.expectedMovePct ? `±${summary.expectedMovePct}%` : 'ATM Straddle'}
                      {summary?.maxPain ? ` · Max Pain ${fmt(summary.maxPain)}` : ''}
                    </div>
                  </div>

                  <div className="gxp-panel gxp-stat" style={{ '--stat-color': '#A78BFA' }}>
                    <div className="gxp-stat-top">
                      <span>Net GEX &amp; P/C</span>
                      <ArrowDownToLine size={13} />
                    </div>
                    <div
                      className="gxp-stat-val"
                      style={{
                        color:
                          (activeBucketStats?.netGexTotal ?? summary?.netGexTotal ?? 0) >= 0
                            ? '#18D49E'
                            : '#F45866',
                      }}
                    >
                      {fmtDollars(activeBucketStats?.netGexTotal ?? summary?.netGexTotal)}
                    </div>
                    <div className="gxp-stat-sub">
                      {summary
                        ? `P/C Vol ${summary.putCallVolRatio}x · OI ${summary.putCallOiRatio}x`
                        : `${day.levelCount} exported levels`}
                    </div>
                  </div>
                </div>

                {/* ============ WORKSPACE TABS ============ */}
                <div className="gxp-view-tabs">
                  <div className="gxp-tab-list" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'profile'}
                      className={`gxp-tab${activeTab === 'profile' ? ' is-active' : ''}`}
                      onClick={() => setActiveTab('profile')}
                    >
                      <Layers size={14} />
                      Gamma Profile &amp; Strike Ladder
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'flow'}
                      className={`gxp-tab${activeTab === 'flow' ? ' is-active' : ''}`}
                      onClick={() => setActiveTab('flow')}
                    >
                      <Flame size={14} />
                      Delayed Options Flow &amp; IV Skew
                      <span className="gxp-tab-badge">{flowSignals.length}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'export'}
                      className={`gxp-tab${activeTab === 'export' ? ' is-active' : ''}`}
                      onClick={() => setActiveTab('export')}
                    >
                      <Terminal size={14} />
                      TradingView &amp; Pine Export
                    </button>
                  </div>
                </div>

                {/* ============ TAB 1: GAMMA PROFILE & STRIKE LADDER ============ */}
                {activeTab === 'profile' && (
                  <>
                    <div className="gxp-grid">
                      <div className="gxp-col">
                        <section className="gxp-panel">
                          <div className="gxp-head">
                            <Layers size={14} style={{ color: 'var(--accent)' }} />
                            <span className="gxp-title">
                              {hasEnrichedProfile
                                ? `Spot-Centered Options Exposure (${symbol})`
                                : `Level Ladder Chart (${symbol})`}
                            </span>
                            <span className="gxp-pill" style={{ color: meta.color, borderColor: `${meta.color}55`, background: `${meta.color}15` }}>
                              {meta.label}
                            </span>
                            <span className="gxp-head-sub">
                              {hasEnrichedProfile
                                ? `${bucketRows.length} strikes · Click bar to pin`
                                : `${day.levelCount} levels`}
                            </span>
                          </div>

                          {hasEnrichedProfile && (
                            <>
                              <div className="gxp-controls-bar">
                                <div className="gxp-ctrl-group">
                                  <span className="gxp-ctrl-label">DTE</span>
                                  {[
                                    ['all', 'All'],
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

                                <div className="gxp-ctrl-group">
                                  <span className="gxp-ctrl-label">Metric</span>
                                  {[
                                    ['netGex', 'Net GEX'],
                                    ['callPutGex', 'Call vs Put'],
                                    ['netDex', 'Delta (DEX)'],
                                    ['oi', 'Open Int'],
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

                                <div className="gxp-ctrl-group">
                                  <span className="gxp-ctrl-label">Zoom</span>
                                  {[
                                    [3, '±3%'],
                                    [5, '±5%'],
                                    [10, '±10%'],
                                    [100, 'Full'],
                                  ].map(([val, lbl]) => (
                                    <button
                                      key={val}
                                      type="button"
                                      className={`gxp-seg-btn${zoomPct === val ? ' is-active' : ''}`}
                                      onClick={() => setZoomPct(val)}
                                    >
                                      {lbl}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              {/* What-If Spot Price Simulator */}
                              {baseSpot > 0 && (
                                <div className="gxp-whatif">
                                  <SlidersHorizontal size={13} style={{ color: '#A78BFA' }} />
                                  <span>What-If Spot Move:</span>
                                  <input
                                    type="range"
                                    min="-3"
                                    max="3"
                                    step="0.25"
                                    value={whatIfPct}
                                    onChange={(e) => setWhatIfPct(Number(e.target.value))}
                                    aria-label="Simulate spot price percentage move"
                                  />
                                  <b style={{ color: whatIfPct === 0 ? 'var(--ink-2)' : '#A78BFA' }}>
                                    {whatIfPct >= 0 ? `+${whatIfPct.toFixed(2)}%` : `${whatIfPct.toFixed(2)}%`} ({fmt(simSpot)})
                                  </b>
                                  {whatIfPct !== 0 && (
                                    <>
                                      <span className="gxp-muted">
                                        → Regime:{' '}
                                        <b style={{ color: isPositiveGamma ? '#18D49E' : '#F45866' }}>
                                          {isPositiveGamma ? '+GAMMA' : '-GAMMA'}
                                        </b>
                                      </span>
                                      <button
                                        type="button"
                                        className="gxp-btn"
                                        style={{ padding: '2px 8px', fontSize: 10 }}
                                        onClick={() => setWhatIfPct(0)}
                                      >
                                        <RotateCcw size={10} /> Reset
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </>
                          )}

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
                                onSelectStrike={(s) =>
                                  setPinnedStrike((prev) => (prev === s ? null : s))
                                }
                              />
                            ) : (
                              <GexLevelChart levels={day.levels} />
                            )}
                          </div>
                        </section>

                        <GexRegimeGuide symbol={symbol} summary={summary} />
                      </div>

                      {/* Right Column: Synchronized Level & Strike Ladder */}
                      <aside className="gxp-panel gxp-ladder">
                        <div className="gxp-head">
                          <span className="gxp-title">Price Ladder</span>
                          <span className="gxp-head-sub">
                            {ladderMode === 'levels'
                              ? `${filteredLevels.length}/${levels.length}`
                              : `${filteredStrikeRows.length} strikes`}
                          </span>
                        </div>

                        <div className="gxp-filters">
                          {hasEnrichedProfile && (
                            <div className="gxp-seg">
                              <button
                                type="button"
                                className={`gxp-seg-btn${ladderMode === 'levels' ? ' is-active' : ''}`}
                                onClick={() => setLadderMode('levels')}
                              >
                                Key Walls &amp; BL ({levels.length})
                              </button>
                              <button
                                type="button"
                                className={`gxp-seg-btn${ladderMode === 'strikes' ? ' is-active' : ''}`}
                                onClick={() => setLadderMode('strikes')}
                              >
                                All Strikes ({bucketRows.length})
                              </button>
                            </div>
                          )}

                          <label className="gxp-search">
                            <Search size={13} />
                            <input
                              type="text"
                              value={query}
                              onChange={(e) => setQuery(e.target.value)}
                              placeholder="Search price or label…"
                              aria-label="Search ladder"
                            />
                          </label>

                          {ladderMode === 'levels' && (
                            <div className="gxp-seg" role="group" aria-label="Filter level types">
                              {[
                                ['all', 'All', 'var(--accent)'],
                                ['bl', 'BL', KIND_META.bl.color],
                                ['gex', 'GEX', KIND_META.gex.color],
                              ].map(([key, label, color]) => (
                                <button
                                  key={key}
                                  type="button"
                                  className={`gxp-seg-btn${kind === key ? ' is-active' : ''}`}
                                  style={{ '--k': color }}
                                  onClick={() => setKind(key)}
                                >
                                  {label} <i>{counts[key]}</i>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="gxp-rows">
                          {ladderMode === 'levels' ? (
                            filteredLevels.length === 0 ? (
                              <div className="gxp-empty-inline">No levels match filter.</div>
                            ) : (
                              filteredLevels.map((l) => {
                                const pinned = pinnedStrike != null && Math.abs(l.price - pinnedStrike) < 0.01;
                                return (
                                  <div
                                    key={l.id}
                                    className={`gxp-row${pinned ? ' is-pinned' : ''}`}
                                    style={{ '--k': KIND_META[l.kind].color }}
                                    onClick={() => setPinnedStrike(pinned ? null : l.price)}
                                  >
                                    <span className="gxp-row-dot" aria-hidden />
                                    <span>
                                      <span className="gxp-row-price">{fmt(l.price)}</span>
                                      <span className="gxp-row-type">{l.type}</span>
                                    </span>
                                    <span className="gxp-row-label" title={l.label}>
                                      {l.label}
                                    </span>
                                    <button
                                      type="button"
                                      className="gxp-row-copy"
                                      title="Copy price"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        copyText(l.priceRaw, null, `Copied ${l.priceRaw}`);
                                      }}
                                    >
                                      <Copy size={12} />
                                    </button>
                                  </div>
                                );
                              })
                            )
                          ) : filteredStrikeRows.length === 0 ? (
                            <div className="gxp-empty-inline">No strikes match filter.</div>
                          ) : (
                            filteredStrikeRows.map((r) => {
                              const pinned = pinnedStrike === r.strike;
                              const color = r.netGex >= 0 ? '#18D49E' : '#F45866';
                              return (
                                <div
                                  key={r.strike}
                                  className={`gxp-row${pinned ? ' is-pinned' : ''}`}
                                  style={{ '--k': color }}
                                  onClick={() => setPinnedStrike(pinned ? null : r.strike)}
                                >
                                  <span className="gxp-row-dot" aria-hidden />
                                  <span>
                                    <span className="gxp-row-price">{fmt(r.strike)}</span>
                                    <span className="gxp-row-type">
                                      OI {(r.callOi + r.putOi).toLocaleString('en-US')}
                                    </span>
                                  </span>
                                  <span className="gxp-row-label" style={{ color }}>
                                    {fmtDollars(r.netGex)}
                                  </span>
                                  <button
                                    type="button"
                                    className="gxp-row-copy"
                                    title="Copy strike"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      copyText(String(r.strike), null, `Copied ${r.strike}`);
                                    }}
                                  >
                                    <Copy size={12} />
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </aside>
                    </div>
                  </>
                )}

                {/* ============ TAB 2: DELAYED OPTIONS FLOW & IV SKEW ============ */}
                {activeTab === 'flow' && (
                  <GexFlowAndSkewView
                    flowSignals={flowSignals}
                    summary={summary}
                    ivSkew={ivSkew}
                    sourceProvider={day.sourceProvider}
                    onJumpToStrike={handleJumpToStrike}
                  />
                )}

                {/* ============ TAB 3: TRADINGVIEW & PINE EXPORT ============ */}
                {activeTab === 'export' && (
                  <section className="gxp-panel">
                    <div className="gxp-head">
                      <Terminal size={14} style={{ color: 'var(--accent)' }} />
                      <span className="gxp-title">
                        TradingView MavRix GEX Export ({symbol} · {day.date})
                      </span>
                      <div className="gxp-str-actions">
                        <button
                          type="button"
                          className={`gxp-btn${copied === 'walls' ? ' is-copied' : ''}`}
                          onClick={handleCopyWalls}
                        >
                          {copied === 'walls' ? (
                            <><ClipboardCheck size={12} /> Copied Walls</>
                          ) : (
                            <><Copy size={12} /> Copy Key Walls &amp; Flip</>
                          )}
                        </button>
                        <button
                          type="button"
                          className={`gxp-btn is-primary${copied === 'all' ? ' is-copied' : ''}`}
                          onClick={() =>
                            copyText(day.converted, 'all', 'Full TradingView string copied')
                          }
                        >
                          {copied === 'all' ? (
                            <><ClipboardCheck size={12} /> Copied All</>
                          ) : (
                            <><Clipboard size={12} /> Copy All ({day.levelCount})</>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="gxp-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <pre className="gxp-code">{day.converted}</pre>

                      <div className="gxp-guide-grid" style={{ paddingTop: 0 }}>
                        <div className="gxp-guide-item">
                          <h4>1. Open MavRix GEX Script</h4>
                          <p>
                            Open your chart on TradingView (or click the <b>TradingView</b> button in
                            the top bar to add the MavRix GEX Pine Script to favorites).
                          </p>
                        </div>
                        <div className="gxp-guide-item">
                          <h4>2. Paste Into Levels Input</h4>
                          <p>
                            Click <b>Copy All</b> above, open the indicator Settings dialog in
                            TradingView, and paste directly into the <code>TYPE|PRICE|LABEL;</code>{' '}
                            input field.
                          </p>
                        </div>
                        <div className="gxp-guide-item">
                          <h4>3. Or View Built-In</h4>
                          <p>
                            Use the <b>Open Chart</b> button at the top of this page to plot these{' '}
                            {symbol} GEX levels directly on MavRix&apos;s interactive chart canvas.
                          </p>
                        </div>
                      </div>
                    </div>
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>
    </>
  );
}