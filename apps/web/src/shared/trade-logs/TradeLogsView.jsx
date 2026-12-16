import { useState, useMemo, useCallback, useEffect, useId } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FaFileUpload,
  FaFileExport,
  FaFolderOpen,
  FaPlus,
  FaDownload,
  FaColumns,
  FaEdit,
  FaTrash,
  FaChartLine,
  FaClipboardCheck,
  FaShareAlt,
  FaTimes,
  FaSyncAlt,
  FaPlug,
  FaHistory,
  FaBolt,
  FaLink,
  FaUnlink,
  FaCamera,
} from 'react-icons/fa';
import { toast } from 'sonner';

import { useAccounts } from '@/shared/api/accounts';
import { useTrades, useDeleteTrade, useBulkUpdateTrades } from '@/shared/api/trades';
import { useSyncBrokerLink } from '@/shared/api/brokers';
import { useEnrichMfeMae, useGroupTradeLegs } from '@/shared/api/proFeatures';
import { useStrategies } from '@/shared/api/strategies';
import { useTags } from '@/shared/api/tags';
import { enrichTradesFromDB } from '@/shared/trading/enrich';
import { resolveActiveAccount } from '@/shared/trading/portfolio';
import { tradeTimeToUtcSeconds } from '@/shared/trading/tradeTime';
import { resolveTimezone } from '@/shared/format/datetime';
import { useMavePageController } from '@/shared/lib/mavePageRegistry';
import RiskGuardianStrip from '@/shared/components/RiskGuardianStrip';
import ShareModal from '@/shared/reports/ShareModal';
import BrokerConnectModal from '@/shared/brokers/BrokerConnectModal';
import BrokerSyncDrawer from '@/shared/brokers/BrokerSyncDrawer';
import UploadModal from './UploadModal';
import ExportModal from './ExportModal';
import AddTradeModal from './AddTradeModal';
import TradeReviewDrawer from './TradeReviewDrawer';
import ColumnManagerModal from './ColumnManagerModal';
import { downloadTradeTemplate } from './downloadTemplate';
import { pendingDeletes, showUndoToast, usePendingDeleteIds } from '@/shared/lib/undo';
import DataTable from '@/shared/ui/data-table';
import { PageSkeleton } from '@/shared/ui/page-skeleton';
import EmptyState from '@/shared/components/EmptyState';
import {
  EXECUTION_SCORES,
  TRADE_BEHAVIOR_TAGS,
  computePlaybookAdherence,
  formatExecutionScoreLabel,
  getBehaviorTagMeta,
  getBrokerProviderMeta,
} from '@mavrix/shared';
import './tradeLogsModals.css';

const RESERVED_TRADE_FIELDS = new Set([
  'id','accountId','accountName','accountCurrency','tradeId','strategyId','date','entryTime','exitTime','direction','symbol',
  'mae','mfe','slPoints','entryPrice','exitPrice','takeProfit','stopLoss','initialStopLoss','initialRiskAmount','slippagePoints',
  'mfeSource','maeSource','pnl','quantity','commission','notes','behaviorTags','customTagIds','executionScore','playbookChecks',
  'source','externalBrokerId','parentTradeGroupId','attachmentsCount','netPnl','durationMinutes','dynamic','strategy','createdAt','updatedAt',
]);

/* ────────────────────────────────────────────────────────────────
   Styles
   ──────────────────────────────────────────────────────────────── */
const CSS = `
  .jm-root {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;
    --win: #18D49E;
    --loss: #F45866;
    --glass: linear-gradient(180deg, rgba(21,24,32,.84), rgba(11,13,18,.72));

    width: 100%;
    max-width: 1680px;
    margin: 0 auto;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 16px;
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif);
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
  }
  .jm-root * { box-sizing: border-box; }
  .jm-mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }

  /* ── Command bar ───────────────────────────────── */
  .jm-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }
  .jm-acct {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    padding: 8px 16px 8px 8px;
    border-radius: 14px;
    background: var(--glass);
    border: 1px solid var(--line);
    box-shadow: inset 0 1px 0 rgba(255,255,255,.03);
  }
  .jm-acct-icon {
    width: 38px; height: 38px;
    border-radius: 10px;
    display: grid; place-items: center;
    color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border: 1px solid var(--accent-soft2);
    flex-shrink: 0;
  }
  .jm-acct-meta { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .jm-acct-name {
    font-size: calc(13.5px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.01em;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 260px;
  }
  .jm-acct-sub {
    display: flex; align-items: center; gap: 8px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); color: var(--ink-3); letter-spacing: .04em; text-transform: uppercase;
  }
  .jm-badge {
    padding: 1px 8px; border-radius: 5px; border: 1px solid;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .1em;
  }
  .jm-badge.is-live { color: #18D49E; background: rgba(24,212,158,.10); border-color: rgba(24,212,158,.35); }
  .jm-badge.is-demo { color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); border-color: var(--accent-soft2); }
  .jm-badge.is-backtest { color: #4DA6FF; background: rgba(77,166,255,.10); border-color: rgba(77,166,255,.32); }
  .jm-sym-cell { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
  .jm-leg-badge {
    display: inline-flex; align-items: center; gap: 4px;
    padding: 1px 6px; border-radius: 5px;
    border: 1px solid color-mix(in srgb, var(--accent) 42%, transparent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700;
    white-space: nowrap;
  }
  .jm-att-badge {
    display: inline-flex; align-items: center; gap: 3px;
    color: var(--ink-3); font-size: calc(10px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .jm-btn:disabled { opacity: .45; cursor: not-allowed; transform: none !important; }

  .jm-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .jm-btn {
    display: inline-flex; align-items: center; gap: 7px;
    height: 40px; padding: 0 14px;
    border-radius: 11px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em;
    cursor: pointer; white-space: nowrap;
    transition: all .2s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .jm-btn:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 7%, transparent); border-color: var(--accent-soft2); transform: translateY(-1px); }
  .jm-btn:focus-visible, .jm-btn-primary:focus-visible, .jm-seg button:focus-visible {
    outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 26%, transparent);
  }
  .jm-btn-primary {
    position: relative; overflow: hidden;
    display: inline-flex; align-items: center; gap: 8px;
    height: 40px; padding: 0 20px;
    border-radius: 11px; border: none;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .02em;
    cursor: pointer; white-space: nowrap;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent), inset 0 1px 0 rgba(255,255,255,.4);
    transition: transform .25s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)), box-shadow .3s;
  }
  .jm-btn-primary::after {
    content: ''; position: absolute; inset: 0; pointer-events: none;
    background: linear-gradient(105deg, transparent 32%, rgba(255,255,255,.3) 50%, transparent 68%);
    animation: jmShine 4.6s ease-in-out infinite;
  }
  .jm-btn-primary:hover { transform: translateY(-2px); box-shadow: 0 16px 42px -10px color-mix(in srgb, var(--accent) 70%, transparent), inset 0 1px 0 rgba(255,255,255,.5); }
  .jm-btn-primary:active { transform: translateY(0) scale(.98); }

  /* ── Hero stats ───────────────────────────────── */
  .jm-hero {
    position: relative;
    display: grid;
    grid-template-columns: minmax(300px, 1.5fr) auto minmax(320px, 1.1fr);
    gap: 0;
    border-radius: 20px;
    background: var(--glass);
    backdrop-filter: blur(18px) saturate(140%);
    -webkit-backdrop-filter: blur(18px) saturate(140%);
    border: 1px solid var(--line);
    box-shadow: 0 24px 60px -34px rgba(0,0,0,.95), inset 0 1px 0 rgba(255,255,255,.03);
    overflow: hidden;
  }
  .jm-hero::before {
    content: ''; position: absolute; inset: 0 0 auto 0; height: 2px; pointer-events: none;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent-2), transparent);
    opacity: .7;
  }
  .jm-hero-cell { padding: 22px 26px; min-width: 0; }
  .jm-hero-cell + .jm-hero-cell { border-left: 1px solid var(--line-soft); }

  .jm-eyebrow {
    display: block;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .16em; text-transform: uppercase;
    color: var(--ink-3);
  }
  .jm-pnl {
    display: block; margin: 8px 0 4px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(clamp(28px, 3.2vw, 42px) * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.03em; line-height: 1.05;
  }
  .jm-pnl.pos { color: var(--win); text-shadow: 0 0 40px rgba(24,212,158,.25); }
  .jm-pnl.neg { color: var(--loss); text-shadow: 0 0 40px rgba(244,88,102,.25); }
  .jm-pnl.zero { color: var(--ink-1); }
  .jm-pnl-sub {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); color: var(--ink-2);
  }
  .jm-delta { padding: 2px 8px; border-radius: 6px; font-weight: 700; font-size: calc(11px * var(--font-scale, 1)); }
  .jm-delta.pos { color: #18D49E; background: rgba(24,212,158,.10); }
  .jm-delta.neg { color: #F45866; background: rgba(244,88,102,.10); }
  .jm-spark { display: block; width: 100%; height: 88px; margin-top: 14px; overflow: visible; }
  .jm-spark-empty {
    height: 88px; margin-top: 14px; border-radius: 10px;
    display: grid; place-items: center;
    border: 1px dashed rgba(255,255,255,.1);
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-3);
  }

  .jm-ring-cell { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; }
  .jm-ring { position: relative; width: 132px; height: 132px; }
  .jm-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
  .jm-ring-center {
    position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  .jm-ring-val { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(24px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.02em; }
  .jm-ring-lab { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(9px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .16em; color: var(--ink-3); margin-top: 2px; }
  .jm-wl { display: flex; gap: 14px; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700; }
  .jm-wl span { display: inline-flex; align-items: center; gap: 6px; }
  .jm-wl i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }

  .jm-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; align-content: center; }
  .jm-stat {
    padding: 12px 14px; border-radius: 12px;
    background: rgba(255,255,255,.022); border: 1px solid var(--line-soft);
    transition: border-color .2s, background-color .2s;
  }
  .jm-stat:hover { border-color: rgba(255,255,255,.12); background: rgba(255,255,255,.035); }
  .jm-stat-val {
    display: block; margin-top: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(15px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.01em;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .jm-stat-val.pos { color: var(--win); }
  .jm-stat-val.neg { color: var(--loss); }

  /* ── Table card ───────────────────────────────── */
  .jm-card {
    border-radius: 20px;
    background: var(--glass);
    backdrop-filter: blur(18px) saturate(140%);
    -webkit-backdrop-filter: blur(18px) saturate(140%);
    border: 1px solid var(--line);
    box-shadow: 0 24px 60px -34px rgba(0,0,0,.95), inset 0 1px 0 rgba(255,255,255,.03);
    overflow: hidden;
  }
  .jm-card-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
    padding: 16px 20px; border-bottom: 1px solid var(--line-soft);
  }
  .jm-card-title { display: flex; align-items: baseline; gap: 10px; }
  .jm-card-title h3 { margin: 0; font-size: calc(14px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.01em; }
  .jm-card-count { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-3); }
  .jm-filters { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .jm-filter-select {
    height: 32px; padding: 0 26px 0 10px; border-radius: 8px;
    background: rgba(0,0,0,.38); border: 1px solid rgba(255,255,255,.09);
    color: var(--ink-1); font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; outline: none; cursor: pointer;
    appearance: none; -webkit-appearance: none;
    background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 20 20' fill='%23949CAB'><path d='M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z'/></svg>");
    background-repeat: no-repeat; background-position: right 8px center;
  }
  .jm-filter-select:focus { border-color: var(--accent); }
  .jm-filter-select option { background: #12151C; color: var(--ink-1); }
  .jm-filter-clear {
    height: 32px; padding: 0 10px; border-radius: 8px;
    border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.04);
    color: var(--ink-2); font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; cursor: pointer;
    display: inline-flex; align-items: center; gap: 5px;
  }
  .jm-filter-clear:hover { color: var(--ink-1); border-color: rgba(255,255,255,.22); }
  .jm-bulk-bar {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    padding: 10px 20px; border-bottom: 1px solid var(--line-soft);
    background: color-mix(in srgb, var(--accent) 7%, rgba(12,14,19,.92));
  }
  .jm-bulk-count {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700; color: var(--accent); margin-right: 4px;
  }
  .jm-bulk-group { display: inline-flex; align-items: center; gap: 5px; }
  .jm-bulk-apply {
    height: 32px; padding: 0 11px; border-radius: 8px; border: none;
    background: var(--accent); color: #060709;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 700; cursor: pointer;
  }
  .jm-bulk-apply:disabled { opacity: .45; cursor: not-allowed; }
  .jm-check {
    width: 15px; height: 15px; accent-color: var(--accent); cursor: pointer;
  }
  .jm-seg {
    display: inline-flex; gap: 2px; padding: 3px;
    border-radius: 10px; background: rgba(0,0,0,.34); border: 1px solid rgba(255,255,255,.06);
  }
  .jm-seg button {
    padding: 6px 12px; border-radius: 7px; border: none; background: transparent;
    color: var(--ink-2); cursor: pointer; white-space: nowrap;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(11px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em;
    transition: all .18s;
  }
  .jm-seg button:hover:not(.on) { color: var(--ink-1); background: rgba(255,255,255,.05); }
  .jm-seg button.on {
    color: #060709; font-weight: 700;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    box-shadow: 0 6px 16px -8px color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .jm-body { padding: 4px 20px 20px; }

  /* ── Row actions ──────────────────────────────── */
  .jm-row-actions { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
  .jm-row-btn {
    width: 28px; height: 28px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 8px; border: 1px solid rgba(255,255,255,.09);
    background: rgba(255,255,255,.025); color: var(--ink-2);
    cursor: pointer; flex-shrink: 0; transition: all .18s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }
  .jm-row-btn:hover { color: var(--accent); background: color-mix(in srgb, var(--accent) 10%, transparent); border-color: var(--accent-soft2); transform: translateY(-1px); }
  .jm-row-btn:active { transform: scale(.94); }
  .jm-row-btn.is-danger:hover { color: #F45866; background: rgba(244,88,102,.10); border-color: rgba(244,88,102,.42); }
  .jm-row-btn:focus-visible { outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }

  .jm-dir {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 2px 9px; border-radius: 5px; font-size: calc(11px * var(--font-scale, 1)); font-weight: 700;
    font-family: 'JetBrains Mono', ui-monospace, monospace; letter-spacing: .03em;
  }
  .jm-dir.long { color: #18D49E; background: rgba(24,212,158,.10); }
  .jm-dir.short { color: #F45866; background: rgba(244,88,102,.10); }

  .jm-strat-chip {
    display: inline-flex; align-items: center; gap: 6px; padding: 2px 9px; border-radius: 5px;
    border: 1px solid; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); font-weight: 600; max-width: 100%; overflow: hidden; white-space: nowrap;
  }
  .jm-strat-chip-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
  .jm-strat-chip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .jm-score {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700; font-variant-numeric: tabular-nums;
  }
  .jm-score.is-high { color: var(--win); }
  .jm-score.is-mid { color: var(--ink-1); }
  .jm-score.is-low { color: var(--loss); }
  .jm-beh-list {
    display: inline-flex; align-items: center; gap: 5px;
    max-width: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(11px * var(--font-scale, 1));
  }
  .jm-beh-sep { color: var(--ink-3); }
  .jm-beh-item.is-positive { color: var(--win); font-weight: 600; }
  .jm-beh-item.is-mistake { color: var(--loss); font-weight: 600; }

  @keyframes jmShine {
    0%,100% { transform: translateX(-130%) skewX(-18deg); }
    55% { transform: translateX(230%) skewX(-18deg); }
  }
  :root[data-motion="reduced"] .jm-btn-primary::after { animation: none !important; }
  :root[data-motion="reduced"] .jm-btn,
  :root[data-motion="reduced"] .jm-btn-primary,
  :root[data-motion="reduced"] .jm-row-btn,
  :root[data-motion="reduced"] .jm-stat,
  :root[data-motion="reduced"] .jm-seg button { transition: none !important; }
  :root[data-motion="reduced"] .jm-btn:hover,
  :root[data-motion="reduced"] .jm-btn-primary:hover,
  :root[data-motion="reduced"] .jm-row-btn:hover { transform: none !important; }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .jm-btn-primary::after { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .jm-btn,
    :root:not([data-reduce-motion="off"]) .jm-btn-primary,
    :root:not([data-reduce-motion="off"]) .jm-row-btn,
    :root:not([data-reduce-motion="off"]) .jm-stat { transition: none !important; }
  }

  :root[data-density="compact"] .jm-root { gap: 10px; }
  :root[data-density="compact"] .jm-acct { padding: 6px 12px 6px 6px; gap: 9px; border-radius: 11px; }
  :root[data-density="compact"] .jm-acct-icon { width: 32px; height: 32px; border-radius: 8px; }
  :root[data-density="compact"] .jm-btn { height: 32px; padding: 0 11px; border-radius: 9px; }
  :root[data-density="compact"] .jm-btn-primary { height: 32px; padding: 0 14px; border-radius: 9px; }
  :root[data-density="compact"] .jm-hero { border-radius: 14px; }
  :root[data-density="compact"] .jm-hero-cell { padding: 14px 18px; }
  :root[data-density="compact"] .jm-stat { padding: 8px 10px; border-radius: 9px; }
  :root[data-density="compact"] .jm-card { border-radius: 14px; }
  :root[data-density="compact"] .jm-card-head { padding: 10px 14px; gap: 8px; }
  :root[data-density="compact"] .jm-bulk-bar { padding: 7px 14px; }
  :root[data-density="compact"] .jm-body { padding: 4px 14px 14px; }
  :root[data-density="compact"] .jm-row-btn { width: 24px; height: 24px; border-radius: 6px; }
  :root[data-density="compact"] .jm-seg button { padding: 4px 9px; }

  /* ── Responsive ───────────────────────────────── */
  @media (max-width: 1180px) {
    .jm-hero { grid-template-columns: 1fr auto; }
    .jm-hero-cell.stats { grid-column: 1 / -1; border-left: none; border-top: 1px solid var(--line-soft); }
  }
  @media (max-width: 900px) {
    .jm-btn span { display: none; }
    .jm-btn { padding: 0; width: 40px; justify-content: center; }
  }
  @media (max-width: 720px) {
    .jm-hero { grid-template-columns: 1fr; }
    .jm-hero-cell + .jm-hero-cell { border-left: none; border-top: 1px solid var(--line-soft); }
    .jm-ring-cell { flex-direction: row; justify-content: space-around; }
    .jm-stats { grid-template-columns: repeat(2, 1fr); }
    .jm-bar { flex-direction: column; align-items: stretch; }
    .jm-actions { justify-content: flex-end; }
    .jm-acct-name { max-width: 190px; }
    .jm-card-head { padding: 14px; }
    .jm-body { padding: 4px 12px 14px; }
  }
`;

/* ────────────────────────────────────────────────────────────────
   Formatters
   ──────────────────────────────────────────────────────────────── */
function formatTimeWithAMPM(timeStr) {
  if (!timeStr) return '—';
  if (/^\d{2}:\d{2}/.test(timeStr)) {
    const [h, m] = timeStr.split(':').map(Number);
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
  }
  return timeStr;
}

function formatMoney(v, currency = 'USD') {
  if (v == null || Number.isNaN(Number(v))) return '—';
  const n = Number(v);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;
  }
}

function formatNum(v, decimals = 2) {
  if (v == null || Number.isNaN(Number(v))) return '—';
  return Number(v).toFixed(decimals);
}

/* ────────────────────────────────────────────────────────────────
   Small visual components
   ──────────────────────────────────────────────────────────────── */
function DirText({ value }) {
  if (!value) return '—';
  const isLong = value === 'Long';
  return (
    <span className={`jm-dir ${isLong ? 'long' : 'short'}`}>
      {isLong ? '▲' : '▼'} {value}
    </span>
  );
}

function StrategyCell({ strategy }) {
  if (!strategy) return <span style={{ color: 'var(--ink-3)' }}>—</span>;
  const color = strategy.color || '#949CAB';
  return (
    <span
      className="jm-strat-chip"
      style={{ color, background: `${color}18`, borderColor: `${color}44` }}
      title={strategy.name}
    >
      <span
        className="jm-strat-chip-dot"
        style={{ background: color, boxShadow: `0 0 6px ${color}aa` }}
      />
      <span className="jm-strat-chip-name">{strategy.name}</span>
    </span>
  );
}

function ScoreCell({ value }) {
  if (value == null) return <span style={{ color: 'var(--ink-3)' }}>—</span>;
  const cls = value >= 4 ? 'is-high' : value <= 2 ? 'is-low' : 'is-mid';
  const label = formatExecutionScoreLabel(value);
  return (
    <span className={`jm-score ${cls}`} title={label ? `${value}/5 · ${label}` : `${value}/5`}>
      {value}/5
    </span>
  );
}

function BehaviorTagsCell({ behaviorTags, customTagIds, userTagMap }) {
  const bList = Array.isArray(behaviorTags) ? behaviorTags : [];
  const cList = Array.isArray(customTagIds) ? customTagIds : [];
  const items = [
    ...bList.map((id) => {
      const m = getBehaviorTagMeta(id) || { id, label: id, tone: 'positive' };
      return { key: `b:${id}`, label: m.label, tone: m.tone, color: null };
    }),
    ...cList
      .map((id) => userTagMap?.[id])
      .filter(Boolean)
      .map((t) => ({ key: `c:${t.id}`, label: t.name, tone: t.tone, color: t.color })),
  ];
  if (items.length === 0) return <span style={{ color: 'var(--ink-3)' }}>—</span>;
  const title = items.map((m) => m.label).join(', ');
  return (
    <span className="jm-beh-list" title={title}>
      {items.map((m, i) => (
        <span key={m.key}>
          {i > 0 && <span className="jm-beh-sep" aria-hidden="true"> · </span>}
          <span
            className={`jm-beh-item is-${m.tone}`}
            style={m.color ? { color: m.color, fontWeight: 600 } : undefined}
          >
            {m.label}
          </span>
        </span>
      ))}
    </span>
  );
}

function EquitySpark({ values }) {
  const uid = useId().replace(/:/g, '');
  if (values.length < 2) {
    return <div className="jm-spark-empty">Equity curve appears after 2 trades</div>;
  }
  const W = 360;
  const H = 88;
  const pad = 5;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const range = max - min || 1;
  const step = W / (values.length - 1);
  const y = (v) => H - pad - ((v - min) / range) * (H - pad * 2);
  const pts = values.map((v, i) => [i * step, y(v)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${line} L${W},${H} L0,${H} Z`;
  const up = values[values.length - 1] >= 0;
  const color = up ? '#18D49E' : '#F45866';
  const zeroY = y(0);
  const last = pts[pts.length - 1];

  return (
    <svg className="jm-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="Cumulative P&L">
      <defs>
        <linearGradient id={`g${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" x2={W} y1={zeroY} y2={zeroY} stroke="rgba(255,255,255,.14)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
      <path d={area} fill={`url(#g${uid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function WinRing({ winRate, hasData }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const dash = (Math.max(0, Math.min(100, winRate)) / 100) * c;
  const tone = !hasData ? 'var(--ink-1)' : winRate >= 50 ? 'var(--win)' : 'var(--loss)';
  return (
    <div className="jm-ring">
      <svg viewBox="0 0 132 132" aria-hidden>
        <circle cx="66" cy="66" r={r} fill="none" stroke={hasData ? 'rgba(244,88,102,.28)' : 'rgba(255,255,255,.07)'} strokeWidth="10" />
        {hasData && (
          <circle
            cx="66" cy="66" r={r} fill="none" stroke="#18D49E" strokeWidth="10" strokeLinecap="round"
            strokeDasharray={`${dash} ${c - dash}`}
            style={{ filter: 'drop-shadow(0 0 8px rgba(24,212,158,.45))', transition: 'stroke-dasharray .6s cubic-bezier(.16,1,.3,1)' }}
          />
        )}
      </svg>
      <div className="jm-ring-center">
        <span className="jm-ring-val" style={{ color: tone }}>{hasData ? `${winRate.toFixed(1)}%` : '—'}</span>
        <span className="jm-ring-lab">WIN RATE</span>
      </div>
    </div>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className="jm-stat">
      <span className="jm-eyebrow">{label}</span>
      <span className={`jm-stat-val ${tone || ''}`} title={String(value)}>{value}</span>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────
   Table columns
   ──────────────────────────────────────────────────────────────── */
function buildColumns(
  dynamicKeys,
  currency,
  isBacktest,
  {
    isPortfolio,
    groupSummaryMap,
    userTagMap,
    selectedIds,
    allVisibleSelected,
    onToggleAll,
    onToggleRow,
    onReview,
    onShare,
    onEdit,
    onDelete,
    onViewChart,
  }
) {
  const price = (ctx) => {
    const v = ctx.getValue();
    if (v == null || v === '') return '—';
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return (
      <span style={{ fontVariantNumeric: 'tabular-nums' }} title={String(n)}>
        {n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 8 })}
      </span>
    );
  };

  const selectCol = {
    id: '__select',
    header: () => (
      <input
        type="checkbox"
        className="jm-check"
        checked={allVisibleSelected}
        onChange={onToggleAll}
        aria-label="Select all visible trades"
      />
    ),
    meta: { label: 'Select' },
    size: 42,
    enableSorting: false,
    enableResizing: false,
    enableHiding: false,
    cell: (ctx) => {
      const id = ctx.row.original.id;
      return (
        <input
          type="checkbox"
          className="jm-check"
          checked={selectedIds.has(id)}
          onChange={() => onToggleRow(id)}
          onClick={(e) => e.stopPropagation()}
          aria-label="Select trade"
        />
      );
    },
  };

  const common = [
    ...(isPortfolio
      ? [
          {
            id: 'accountName',
            accessorKey: 'accountName',
            header: 'Account',
            meta: { label: 'Account' },
            size: 140,
            cell: (ctx) => ctx.getValue() || '—',
          },
        ]
      : []),
    { id: 'date', accessorKey: 'date', header: 'Date', meta: { label: 'Date' }, size: 110, cell: (ctx) => ctx.getValue() || '—' },
    { id: 'entry', accessorKey: 'entry', header: 'Entry', meta: { label: 'Entry' }, size: 96, cell: (ctx) => formatTimeWithAMPM(ctx.getValue()) },
    { id: 'exit', accessorKey: 'exit', header: 'Exit', meta: { label: 'Exit' }, size: 96, cell: (ctx) => formatTimeWithAMPM(ctx.getValue()) },
    { id: 'dir', accessorKey: 'dir', header: 'Dir', meta: { label: 'Direction' }, size: 90, cell: (ctx) => <DirText value={ctx.getValue()} /> },
    {
      id: 'symbol',
      accessorKey: 'symbol',
      header: 'Symbol',
      meta: { label: 'Symbol' },
      size: 150,
      cell: (ctx) => {
        const row = ctx.row.original;
        const sym = ctx.getValue() || '—';
        const grp = row.parentTradeGroupId ? groupSummaryMap?.get(row.parentTradeGroupId) : null;
        return (
          <span className="jm-sym-cell">
            <span>{sym}</span>
            {grp && (
              <span
                className="jm-leg-badge"
                title={`Scale group (${grp.count} legs · Combined ${formatMoney(grp.netPnl, row.accountCurrency || currency)})`}
              >
                <FaLink size={8} />
                {grp.count}L
              </span>
            )}
            {row.attachmentsCount > 0 && (
              <span className="jm-att-badge" title={`${row.attachmentsCount} screenshot(s)`}>
                <FaCamera size={9} />
                {row.attachmentsCount}
              </span>
            )}
          </span>
        );
      },
    },
    {
      id: 'strategy',
      accessorFn: (row) => row.strategy?.name || '',
      header: 'Strategy',
      meta: { label: 'Strategy' },
      size: 150,
      cell: (ctx) => <StrategyCell strategy={ctx.row.original.strategy} />,
    },
  ];

  const modeSpecific = isBacktest
    ? [
        { id: 'mae', accessorKey: 'mae', header: 'MAE', meta: { label: 'MAE' }, size: 70, cell: (ctx) => formatNum(ctx.getValue()) },
        { id: 'mfe', accessorKey: 'mfe', header: 'MFE', meta: { label: 'MFE' }, size: 70, cell: (ctx) => formatNum(ctx.getValue()) },
        { id: 'slPoints', accessorKey: 'slPoints', header: 'SL', meta: { label: 'SL (points)' }, size: 80, cell: (ctx) => formatNum(ctx.getValue()) },
      ]
    : [
        { id: 'entryPrice', accessorKey: 'entryPrice', header: 'Entry Price', meta: { label: 'Entry Price' }, size: 110, cell: price },
        { id: 'exitPrice', accessorKey: 'exitPrice', header: 'Exit Price', meta: { label: 'Exit Price' }, size: 110, cell: price },
        { id: 'takeProfit', accessorKey: 'takeProfit', header: 'Take Profit', meta: { label: 'Take Profit' }, size: 110, cell: price },
        { id: 'stopLoss', accessorKey: 'stopLoss', header: 'Stop Loss', meta: { label: 'Stop Loss' }, size: 110, cell: price },
        {
          id: 'realizedR',
          accessorKey: 'realizedR',
          header: 'R',
          meta: { label: 'Realized R' },
          size: 76,
          cell: (ctx) => {
            const v = ctx.getValue();
            if (v == null) return <span style={{ color: 'var(--ink-3)' }}>—</span>;
            return (
              <span className={v >= 0 ? 'dt-cell-pos' : 'dt-cell-neg'}>
                {v >= 0 ? '+' : ''}{v.toFixed(2)}R
              </span>
            );
          },
        },
      ];

  const common2 = [
    {
      id: 'pnl',
      accessorKey: 'pnl',
      header: 'P&L',
      meta: { label: 'P&L' },
      size: 120,
      cell: (ctx) => {
        const v = Number(ctx.getValue() ?? 0);
        return <span className={v >= 0 ? 'dt-cell-pos' : 'dt-cell-neg'}>{formatMoney(v, currency)}</span>;
      },
    },
    {
      id: 'commission',
      accessorKey: 'commission',
      header: 'Commission',
      meta: { label: 'Commission' },
      size: 110,
      cell: (ctx) => {
        const v = ctx.getValue();
        if (v == null) return <span style={{ color: 'var(--ink-3)' }}>—</span>;
        return <span style={{ color: '#949CAB' }}>{formatMoney(Number(v), currency)}</span>;
      },
    },
    {
      id: 'quantity',
      accessorKey: 'quantity',
      header: 'Qty',
      meta: { label: 'Quantity' },
      size: 70,
      cell: (ctx) => {
        const v = ctx.getValue();
        return v == null ? '—' : String(v);
      },
    },
    {
      id: 'adherence',
      accessorFn: (row) => computePlaybookAdherence(row.strategy, row.playbookChecks)?.pct ?? null,
      header: 'Adherence',
      meta: { label: 'Playbook Adherence' },
      size: 92,
      cell: (ctx) => {
        const v = ctx.getValue();
        if (v == null) return <span style={{ color: 'var(--ink-3)' }}>—</span>;
        const cls = v >= 80 ? 'is-high' : v < 50 ? 'is-low' : 'is-mid';
        return <span className={`jm-score ${cls}`}>{v}%</span>;
      },
    },
    {
      id: 'executionScore',
      accessorKey: 'executionScore',
      header: 'Score',
      meta: { label: 'Execution Score' },
      size: 80,
      cell: (ctx) => <ScoreCell value={ctx.getValue()} />,
    },
    {
      id: 'behaviorTags',
      accessorFn: (row) => {
        const b = (row.behaviorTags || []).map((id) => getBehaviorTagMeta(id)?.label || id);
        const c = (row.customTagIds || []).map((id) => userTagMap?.[id]?.name).filter(Boolean);
        return [...b, ...c].join(', ');
      },
      header: 'Tags',
      meta: { label: 'Tags' },
      size: 230,
      cell: (ctx) => (
        <BehaviorTagsCell
          behaviorTags={ctx.row.original.behaviorTags}
          customTagIds={ctx.row.original.customTagIds}
          userTagMap={userTagMap}
        />
      ),
    },
    { id: 'notes', accessorKey: 'notes', header: 'Notes', meta: { label: 'Notes' }, size: 220, cell: (ctx) => ctx.getValue() || '—' },
  ];

  const dynamicCols = dynamicKeys.map((key) => ({
    id: key,
    accessorFn: (row) => row.dynamic?.[key] ?? '—',
    header: key,
    meta: { label: key },
    size: 130,
    cell: (ctx) => String(ctx.getValue() ?? '—'),
  }));

  const actionsCol = {
    id: '__actions',
    header: '',
    meta: { label: 'Actions' },
    size: 184,
    enableSorting: false,
    enableResizing: false,
    enableHiding: false,
    cell: (ctx) => {
      const row = ctx.row.original;
      return (
        <div className="jm-row-actions">
          <button type="button" className="jm-row-btn" onClick={() => onReview(row)} title="Review trade" aria-label="Review trade">
            <FaClipboardCheck size={11} />
          </button>
          {onShare && (
            <button type="button" className="jm-row-btn" onClick={() => onShare(row)} title="Share trade" aria-label="Share trade">
              <FaShareAlt size={11} />
            </button>
          )}
          {onViewChart && (
            <button type="button" className="jm-row-btn" onClick={() => onViewChart(row)} title="View on Chart" aria-label="View on Chart">
              <FaChartLine size={11} />
            </button>
          )}
          <button type="button" className="jm-row-btn" onClick={() => onEdit(row)} title="Edit" aria-label="Edit">
            <FaEdit size={11} />
          </button>
          <button type="button" className="jm-row-btn is-danger" onClick={() => onDelete(row)} title="Delete" aria-label="Delete">
            <FaTrash size={11} />
          </button>
        </div>
      );
    },
  };

  return [selectCol, ...common, ...modeSpecific, ...common2, ...dynamicCols, actionsCol];
}

/* ────────────────────────────────────────────────────────────────
   Page
   ──────────────────────────────────────────────────────────────── */
export default function TradeLogsView({
  accountId,
  currentR = 1,
  user = null,
  allowedTypes = [],
  noAccountsTitle,
  noAccountsMessage,
}) {
  const navigate = useNavigate();
  const userTz = useMemo(
    () => resolveTimezone('auto'),
    []
  );
  const { data: accounts = [], isLoading: accountsLoading } = useAccounts();
  const [searchParams, setSearchParams] = useSearchParams();

  const [uploadOpen, setUploadOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [shareState, setShareState] = useState(null);
  const [brokerConnectOpen, setBrokerConnectOpen] = useState(false);
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [addTradeOpen, setAddTradeOpen] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState(null);
  const [reviewingTrade, setReviewingTrade] = useState(null);
  const [resultFilter, setResultFilter] = useState('all');
  const [dirFilter, setDirFilter] = useState('all');
  const [behaviorFilter, setBehaviorFilter] = useState('all');
  const [strategyFilter, setStrategyFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState('all');
  const [symbolFilter, setSymbolFilter] = useState('all');
  const [scoreFilter, setScoreFilter] = useState('all');

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkStrategy, setBulkStrategy] = useState('');
  const [bulkTag, setBulkTag] = useState('');
  const [bulkScore, setBulkScore] = useState('');

  const deleteTrade = useDeleteTrade();
  const bulkUpdate = useBulkUpdateTrades();
  const syncBrokerLinkMut = useSyncBrokerLink();
  const enrichMfeMut = useEnrichMfeMae();
  const groupLegsMut = useGroupTradeLegs();
  const pendingTradeIds = usePendingDeleteIds('trade:');

  const selectedAccount = useMemo(
    () => resolveActiveAccount(accounts, accountId),
    [accounts, accountId]
  );
  const isPortfolio = Boolean(selectedAccount?.isPortfolio);
  const isBacktest = selectedAccount?.type === 'Backtest';

  const { data: rawTrades = [], isLoading: tradesLoading } = useTrades(accountId);
  const { data: strategies = [] } = useStrategies();
  const { data: userTags = [] } = useTags();

  const userTagMap = useMemo(
    () => Object.fromEntries(userTags.map((t) => [t.id, t])),
    [userTags]
  );

  const [dataTableMaxHeight, setDataTableMaxHeight] = useState(620);
  useEffect(() => {
    const updateHeight = () => {
      const w = window.innerWidth;
      setDataTableMaxHeight(w >= 2560 ? 960 : w >= 1920 ? 840 : w >= 1440 ? 720 : 620);
    };
    updateHeight();
    window.addEventListener('resize', updateHeight);
    return () => window.removeEventListener('resize', updateHeight);
  }, []);

  const visibleRawTrades = useMemo(
    () => rawTrades.filter((t) => !pendingTradeIds.has(t.id)),
    [rawTrades, pendingTradeIds]
  );

  const { enrichedTrades, dynamicKeys } = useMemo(
    () => enrichTradesFromDB(visibleRawTrades),
    [visibleRawTrades]
  );

  useEffect(() => {
    const valid = new Set(enrichedTrades.map((t) => t.id));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => valid.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [enrichedTrades]);

  const selectedTrades = useMemo(
    () => enrichedTrades.filter((t) => selectedIds.has(t.id)),
    [enrichedTrades, selectedIds]
  );

  const groupSummaryMap = useMemo(() => {
    const map = new Map();
    for (const t of enrichedTrades) {
      if (!t.parentTradeGroupId) continue;
      if (!map.has(t.parentTradeGroupId)) {
        map.set(t.parentTradeGroupId, { count: 0, netPnl: 0, totalQty: 0 });
      }
      const g = map.get(t.parentTradeGroupId);
      g.count += 1;
      g.netPnl += Number(t.pnl) || 0;
      g.totalQty += Number(t.quantity) || 0;
    }
    return map;
  }, [enrichedTrades]);

  const hasGroupedSelected = useMemo(
    () => selectedTrades.some((t) => Boolean(t.parentTradeGroupId)),
    [selectedTrades]
  );

  const editingAccount = useMemo(() => {
    if (!isPortfolio) return selectedAccount;
    if (editingTrade?.accountId) {
      return accounts.find((a) => a.id === editingTrade.accountId) || selectedAccount;
    }
    return selectedAccount;
  }, [isPortfolio, editingTrade, accounts, selectedAccount]);

  const symbolOptions = useMemo(() => {
    const s = new Set();
    enrichedTrades.forEach((t) => {
      if (t.symbol && t.symbol !== '—') s.add(t.symbol);
    });
    return [...s].sort();
  }, [enrichedTrades]);

  const currency = selectedAccount?.currency || 'USD';

  useEffect(() => {
    if (accountsLoading) return;
    const wantAddTrade = searchParams.get('addTrade') === '1';
    const wantShare = searchParams.get('share') === '1';
    if (!wantAddTrade && !wantShare) return;
    if (wantAddTrade) setAddTradeOpen(true);
    if (wantShare && !isBacktest) setShareState({ mode: 'performance' });
    const next = new URLSearchParams(searchParams);
    next.delete('addTrade');
    next.delete('share');
    setSearchParams(next, { replace: true });
  }, [accountsLoading, searchParams, setSearchParams, isBacktest]);

  const handleEdit = useCallback((row) => {
    setEditingTrade(row);
    setAddTradeOpen(true);
  }, []);

  const handleReview = useCallback((row) => {
    setReviewingTrade(row);
  }, []);

  const handleDeleteRequest = useCallback(
    (row) => {
      if (!row?.id) return;
      const key = `trade:${row.id}`;
      pendingDeletes.schedule({
        key,
        commit: () => deleteTrade.mutateAsync(row.id),
        keepaliveRequest: {
          path: `/api/trades/${encodeURIComponent(row.id)}`,
          options: { method: 'DELETE' },
        },
        onError: (err) => toast.error(err?.message || 'Could not delete trade'),
      });
      const label = [row.dir, row.symbol].filter(Boolean).join(' ');
      showUndoToast({
        message: label ? `Deleted ${label} trade` : 'Trade deleted',
        description: row.date ? `${row.date}${row.entry ? ` at ${row.entry}` : ''}` : undefined,
        onUndo: () => pendingDeletes.cancel(key),
      });
    },
    [deleteTrade]
  );

  const handleAddModalClose = useCallback(() => {
    setAddTradeOpen(false);
    setEditingTrade(null);
  }, []);

  const handleViewOnChart = useCallback((row) => {
    if (!row || !row.symbol) {
      toast.error('This trade has no symbol — cannot open chart.');
      return;
    }
    const ts = tradeTimeToUtcSeconds(row.date, row.entry, userTz);
    const params = new URLSearchParams();
    params.set('symbol', String(row.symbol).toUpperCase());
    if (ts != null) params.set('focusTs', String(ts));
    navigate(`/utilities/chart?${params.toString()}`);
  }, [navigate, userTz]);

  const stats = useMemo(() => {
    const s = {
      total: enrichedTrades.length, wins: 0, losses: 0, netPnl: 0,
      grossWin: 0, grossLoss: 0, best: null, worst: null, series: [],
    };
    if (!enrichedTrades.length) return { ...s, winRate: 0, avgWin: 0, avgLoss: 0, profitFactor: null };

    const ordered = [...enrichedTrades].sort((a, b) =>
      `${a.date || ''} ${a.entry || ''}`.localeCompare(`${b.date || ''} ${b.entry || ''}`)
    );
    let run = 0;
    for (const t of ordered) {
      const pnl = Number(t.pnl) || 0;
      run += pnl;
      s.series.push(run);
      s.netPnl += pnl;
      if (pnl > 0) { s.wins++; s.grossWin += pnl; }
      else if (pnl < 0) { s.losses++; s.grossLoss += Math.abs(pnl); }
      if (s.best == null || pnl > s.best) s.best = pnl;
      if (s.worst == null || pnl < s.worst) s.worst = pnl;
    }
    const decided = s.wins + s.losses;
    return {
      ...s,
      winRate: decided > 0 ? (s.wins / decided) * 100 : 0,
      avgWin: s.wins ? s.grossWin / s.wins : 0,
      avgLoss: s.losses ? s.grossLoss / s.losses : 0,
      profitFactor: s.grossLoss > 0 ? s.grossWin / s.grossLoss : s.grossWin > 0 ? Infinity : null,
    };
  }, [enrichedTrades]);

  const filteredTrades = useMemo(
    () =>
      enrichedTrades.filter((t) => {
        const pnl = Number(t.pnl) || 0;
        if (resultFilter === 'wins' && !(pnl > 0)) return false;
        if (resultFilter === 'losses' && !(pnl < 0)) return false;
        if (dirFilter !== 'all' && t.dir !== dirFilter) return false;
        if (strategyFilter === '__untagged__' && t.strategyId) return false;
        if (strategyFilter !== 'all' && strategyFilter !== '__untagged__' && t.strategyId !== strategyFilter) return false;
        if (symbolFilter !== 'all' && t.symbol !== symbolFilter) return false;
        if (scoreFilter === 'unrated' && t.executionScore != null) return false;
        if (scoreFilter !== 'all' && scoreFilter !== 'unrated' && String(t.executionScore) !== scoreFilter) return false;
        if (tagFilter !== 'all') {
          if (tagFilter.startsWith('b:')) {
            const id = tagFilter.slice(2);
            if (!(t.behaviorTags || []).includes(id)) return false;
          } else if (tagFilter.startsWith('c:')) {
            const id = tagFilter.slice(2);
            if (!(t.customTagIds || []).includes(id)) return false;
          }
        }
        if (behaviorFilter !== 'all') {
          const tags = Array.isArray(t.behaviorTags) ? t.behaviorTags : [];
          const hasMistake = tags.some((id) => getBehaviorTagMeta(id)?.tone === 'mistake');
          const hasPositive = tags.some((id) => getBehaviorTagMeta(id)?.tone === 'positive');
          if (behaviorFilter === 'mistakes' && !hasMistake && !(t.executionScore != null && t.executionScore <= 2)) {
            return false;
          }
          if (behaviorFilter === 'clean' && (hasMistake || (!hasPositive && !(t.executionScore != null && t.executionScore >= 4)))) {
            return false;
          }
        }
        return true;
      }),
    [enrichedTrades, resultFilter, dirFilter, behaviorFilter, strategyFilter, symbolFilter, scoreFilter, tagFilter]
  );

  const allVisibleSelected = useMemo(
    () => filteredTrades.length > 0 && filteredTrades.every((t) => selectedIds.has(t.id)),
    [filteredTrades, selectedIds]
  );

  const handleToggleAll = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (filteredTrades.length > 0 && filteredTrades.every((t) => prev.has(t.id))) {
        filteredTrades.forEach((t) => next.delete(t.id));
      } else {
        filteredTrades.forEach((t) => next.add(t.id));
      }
      return next;
    });
  }, [filteredTrades]);

  const handleToggleRow = useCallback((id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const runBulkAction = useCallback(async (patch, okMsg) => {
    const targets = enrichedTrades.filter((t) => selectedIds.has(t.id));
    const tradeIds = targets.map((t) => t.id);
    if (tradeIds.length === 0) return;

    const revert = async () => {
      const ops = [];
      if (patch.strategyId !== undefined) {
        const byPrev = new Map();
        for (const t of targets) {
          const prevVal = t.strategyId ?? null;
          if (prevVal === (patch.strategyId ?? null)) continue;
          if (!byPrev.has(prevVal)) byPrev.set(prevVal, []);
          byPrev.get(prevVal).push(t.id);
        }
        for (const [prevVal, ids] of byPrev.entries()) {
          ops.push(bulkUpdate.mutateAsync({ tradeIds: ids, strategyId: prevVal }));
        }
      }
      if (patch.executionScore !== undefined) {
        const byPrev = new Map();
        for (const t of targets) {
          const prevVal = t.executionScore ?? null;
          if (prevVal === (patch.executionScore ?? null)) continue;
          if (!byPrev.has(prevVal)) byPrev.set(prevVal, []);
          byPrev.get(prevVal).push(t.id);
        }
        for (const [prevVal, ids] of byPrev.entries()) {
          ops.push(bulkUpdate.mutateAsync({ tradeIds: ids, executionScore: prevVal }));
        }
      }
      if (Array.isArray(patch.addBehaviorTags) && patch.addBehaviorTags.length > 0) {
        for (const tagId of patch.addBehaviorTags) {
          const idsToRemove = targets
            .filter((t) => !(t.behaviorTags || []).includes(tagId))
            .map((t) => t.id);
          if (idsToRemove.length > 0) {
            ops.push(bulkUpdate.mutateAsync({ tradeIds: idsToRemove, removeBehaviorTags: [tagId] }));
          }
        }
      }
      if (Array.isArray(patch.addCustomTagIds) && patch.addCustomTagIds.length > 0) {
        for (const tagId of patch.addCustomTagIds) {
          const idsToRemove = targets
            .filter((t) => !(t.customTagIds || []).includes(tagId))
            .map((t) => t.id);
          if (idsToRemove.length > 0) {
            ops.push(bulkUpdate.mutateAsync({ tradeIds: idsToRemove, removeCustomTagIds: [tagId] }));
          }
        }
      }
      if (ops.length > 0) {
        await Promise.all(ops);
      }
    };

    try {
      await bulkUpdate.mutateAsync({ tradeIds, ...patch });
      setSelectedIds(new Set());
      showUndoToast({
        message: okMsg,
        onErrorMessage: 'Could not undo bulk update',
        onUndo: revert,
      });
    } catch (err) {
      toast.error(err?.message || 'Bulk update failed');
    }
  }, [enrichedTrades, selectedIds, bulkUpdate]);

  const handleShareTrade = useCallback((row) => {
    setShareState({ mode: 'trade', singleTrade: row });
  }, []);

  const handleEnrichMfe = useCallback(async () => {
    if (!selectedAccount || isPortfolio || isBacktest) return;
    try {
      const payload = {
        accountId: selectedAccount.id,
        ...(selectedIds.size > 0 ? { tradeIds: [...selectedIds] } : {}),
      };
      const res = await enrichMfeMut.mutateAsync(payload);
      toast.success(
        `MFE/MAE enriched: ${res.updated || 0} updated, ${res.skipped || 0} skipped` +
          (res.noMarketData ? ` (${res.noMarketData} without bar data)` : '')
      );
    } catch (err) {
      toast.error(err?.message || 'Could not enrich MFE/MAE');
    }
  }, [selectedAccount, isPortfolio, isBacktest, selectedIds, enrichMfeMut]);

  const handleGroupAction = useCallback(
    async (action) => {
      const ids = [...selectedIds];
      if (ids.length === 0) return;
      try {
        await groupLegsMut.mutateAsync({ tradeIds: ids, action });
        setSelectedIds(new Set());
        toast.success(
          action === 'group'
            ? `Grouped ${ids.length} trade legs together`
            : `Ungrouped selected trade legs`
        );
      } catch (err) {
        toast.error(err?.message || `Could not ${action} trades`);
      }
    },
    [selectedIds, groupLegsMut]
  );

  const columns = useMemo(
    () =>
      buildColumns(dynamicKeys, currency, isBacktest, {
        isPortfolio,
        groupSummaryMap,
        userTagMap,
        selectedIds,
        allVisibleSelected,
        onToggleAll: handleToggleAll,
        onToggleRow: handleToggleRow,
        onReview: handleReview,
        onShare: isBacktest ? null : handleShareTrade,
        onEdit: handleEdit,
        onDelete: handleDeleteRequest,
        onViewChart: isBacktest ? null : handleViewOnChart,
      }),
    [
      dynamicKeys,
      currency,
      isBacktest,
      isPortfolio,
      groupSummaryMap,
      userTagMap,
      selectedIds,
      allVisibleSelected,
      handleToggleAll,
      handleToggleRow,
      handleReview,
      handleShareTrade,
      handleEdit,
      handleDeleteRequest,
      handleViewOnChart,
    ]
  );

  const loading = accountsLoading || (accountId && tradesLoading);

  const searchableIds = useMemo(
    () => [
      ...(isPortfolio ? ['accountName'] : []),
      'date', 'entry', 'exit', 'dir', 'symbol', 'strategy',
      'executionScore', 'behaviorTags', 'notes',
      'entryPrice', 'exitPrice', 'takeProfit', 'stopLoss',
      ...dynamicKeys.filter((k) => !RESERVED_TRADE_FIELDS.has(k)),
    ],
    [dynamicKeys, isPortfolio]
  );

  useMavePageController('trade_logs', {
    label: isBacktest ? 'Backtest Logs' : 'Trade Logs',
    getState: () => ({
      accountName: selectedAccount?.name || null,
      isBacktest,
      isPortfolio,
      totalTrades: enrichedTrades.length,
      filteredTrades: filteredTrades.length,
      selectedCount: selectedIds.size,
      resultFilter,
      dirFilter,
      behaviorFilter,
      strategyFilter,
      symbolFilter,
      scoreFilter,
      availableSymbols: symbolOptions,
    }),
    actions: {
      set_filters: ({ result, direction, behavior, strategy, symbol, score } = {}) => {
        if (result !== undefined) {
          const r = String(result).toLowerCase();
          if (['all', 'wins', 'losses'].includes(r)) setResultFilter(r);
        }
        if (direction !== undefined) {
          const d = String(direction).toLowerCase();
          setDirFilter(d === 'long' ? 'Long' : d === 'short' ? 'Short' : 'all');
        }
        if (behavior !== undefined) {
          const b = String(behavior).toLowerCase();
          if (['all', 'clean', 'mistakes'].includes(b)) setBehaviorFilter(b);
        }
        if (strategy !== undefined) {
          const q = String(strategy).toLowerCase();
          if (q === 'all' || q === '__untagged__') setStrategyFilter(q);
          else {
            const hit = strategies.find((s) => s.id === strategy || s.name.toLowerCase() === q || s.name.toLowerCase().includes(q));
            if (hit) setStrategyFilter(hit.id);
          }
        }
        if (symbol !== undefined) {
          const s = String(symbol).trim().toUpperCase();
          setSymbolFilter(s === 'ALL' ? 'all' : s);
        }
        if (score !== undefined) {
          setScoreFilter(String(score));
        }
        return { ok: true, summary: 'Updated trade log filters' };
      },
      open_add_trade: () => {
        if (isPortfolio) return { ok: false, error: 'Switch to a specific account to add a trade.' };
        setEditingTrade(null);
        setAddTradeOpen(true);
        return { ok: true, summary: `Opened Add ${isBacktest ? 'Test' : 'Trade'} dialog` };
      },
      open_share: () => {
        if (isBacktest) return { ok: false, error: 'Share reports are only available for Journal accounts.' };
        setShareState({ mode: 'performance' });
        return { ok: true, summary: 'Opened Share Report modal' };
      },
      open_export: () => {
        if (enrichedTrades.length === 0) return { ok: false, error: 'No trades available to export.' };
        setExportOpen(true);
        return { ok: true, summary: 'Opened Export modal' };
      },
      open_upload: () => {
        if (isPortfolio) return { ok: false, error: 'Switch to a specific account to import trades.' };
        setUploadOpen(true);
        return { ok: true, summary: 'Opened Trade Import modal' };
      },
      reset_filters: () => {
        setResultFilter('all');
        setDirFilter('all');
        setBehaviorFilter('all');
        setStrategyFilter('all');
        setTagFilter('all');
        setSymbolFilter('all');
        setScoreFilter('all');
        return { ok: true, summary: 'Cleared all trade log filters' };
      },
    },
  });

  if (loading) return <PageSkeleton />;

  if (!selectedAccount) {
    const typesLabel = allowedTypes.length > 0 ? allowedTypes.join(' or ') : 'matching';
    return (
      <>
        <style>{CSS}</style>
        <div className="jm-root page-fade-in">
          <EmptyState
            icon={FaFolderOpen}
            eyebrow="No accounts"
            size="lg"
            title={noAccountsTitle || `No ${typesLabel} accounts`}
            description={
              noAccountsMessage ||
              `Create a ${typesLabel} account first, then come back here to upload and browse your trades.`
            }
            actions={[{ label: 'Manage accounts', icon: FaFolderOpen, variant: 'primary', to: '/manage/accounts' }]}
          />
        </div>
      </>
    );
  }

  const noun = isBacktest ? 'test' : 'trade';
  const startBal = Number(selectedAccount.balance) || 0;
  const retPct = startBal > 0 ? (stats.netPnl / startBal) * 100 : null;
  const tone = stats.netPnl > 0 ? 'pos' : stats.netPnl < 0 ? 'neg' : 'zero';
  const badge = selectedAccount.type === 'Live' ? 'is-live' : selectedAccount.type === 'Demo' ? 'is-demo' : 'is-backtest';
  const pf = stats.profitFactor == null ? '—' : stats.profitFactor === Infinity ? '∞' : stats.profitFactor.toFixed(2);
  const money = (v) => (v == null ? '—' : formatMoney(v, currency));

  return (
    <>
      <style>{CSS}</style>
      <div className="jm-root page-fade-in">
        {/* Command bar */}
        <div className="jm-bar">
          <div className="jm-acct">
            <div className="jm-acct-icon"><FaFolderOpen size={15} /></div>
            <div className="jm-acct-meta">
              <span className="jm-acct-name" title={selectedAccount.name}>{selectedAccount.name}</span>
              <span className="jm-acct-sub">
                <span className={`jm-badge ${badge}`}>
                  {isPortfolio ? `Portfolio · ${selectedAccount.type}` : (selectedAccount.type || 'Backtest')}
                </span>
                <span>{currency}</span>
                <span>·</span>
                <span>
                  {isPortfolio
                    ? `${selectedAccount.memberCount} accounts · ${formatMoney(startBal, currency)} capital`
                    : `${formatMoney(startBal, currency)} start`}
                </span>
                {!isPortfolio && selectedAccount.brokerLink && (
                  <>
                    <span>·</span>
                    <span style={{ color: selectedAccount.brokerLink.connectionStatus === 'auth_error' ? '#F59E0B' : '#18D49E' }}>
                      {getBrokerProviderMeta(selectedAccount.brokerLink.provider)?.shortName || selectedAccount.brokerLink.provider}{' '}
                      {selectedAccount.brokerLink.connectionStatus === 'auth_error'
                        ? 'Auth Needed'
                        : selectedAccount.brokerLink.syncEnabled
                          ? 'Auto-Sync'
                          : 'Paused'}
                    </span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="jm-actions">
            {!isBacktest && !isPortfolio && !selectedAccount.brokerLink && (
              <button
                type="button"
                className="jm-btn"
                onClick={() => setBrokerConnectOpen(true)}
                title="Connect a broker for automated trade sync"
              >
                <FaPlug size={11} /> <span>Auto-Sync</span>
              </button>
            )}
            {!isBacktest && !isPortfolio && selectedAccount.brokerLink && selectedAccount.brokerLink.provider !== 'webhook_bridge' && (
              <button
                type="button"
                className="jm-btn"
                disabled={syncBrokerLinkMut.isPending}
                onClick={async () => {
                  try {
                    const res = await syncBrokerLinkMut.mutateAsync(selectedAccount.brokerLink.id);
                    toast.success(`Synced: ${res.created || 0} new, ${res.skipped || 0} skipped`);
                  } catch (err) {
                    toast.error(err?.message || 'Sync failed');
                  }
                }}
                title="Fetch latest closed trades from broker"
              >
                <FaSyncAlt size={11} /> <span>{syncBrokerLinkMut.isPending ? 'Syncing…' : 'Sync Now'}</span>
              </button>
            )}
            {!isBacktest && !isPortfolio && selectedAccount.brokerLink && (
              <button
                type="button"
                className="jm-btn"
                onClick={() => setSyncDrawerOpen(true)}
                title="Broker sync history and settings"
              >
                <FaHistory size={11} /> <span>Sync Info</span>
              </button>
            )}
            {!isBacktest && !isPortfolio && (
              <button
                type="button"
                className="jm-btn"
                disabled={enrichMfeMut.isPending || enrichedTrades.length === 0}
                onClick={handleEnrichMfe}
                title="Compute MFE & MAE from historical price bars for trades with entry & exit timestamps"
              >
                <FaBolt size={11} /> <span>{enrichMfeMut.isPending ? 'Enriching…' : 'Enrich MFE/MAE'}</span>
              </button>
            )}
            {!isPortfolio && (
              <>
                <button type="button" className="jm-btn" onClick={() => downloadTradeTemplate({ account: selectedAccount }).catch((e) => toast.error(e?.message || 'Failed to download template'))} title="Download .xlsx template">
                  <FaDownload size={11} /> <span>Template</span>
                </button>
                <button type="button" className="jm-btn" onClick={() => setColumnsOpen(true)} title="Manage custom columns">
                  <FaColumns size={11} /> <span>Columns</span>
                </button>
                <button type="button" className="jm-btn" onClick={() => setUploadOpen(true)} title="Import trades from CSV, TSV, or Excel">
                  <FaFileUpload size={11} /> <span>Import</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="jm-btn"
              disabled={enrichedTrades.length === 0}
              onClick={() => setExportOpen(true)}
              title="Clean export to CSV or Excel"
            >
              <FaFileExport size={11} /> <span>Export</span>
            </button>
            {!isBacktest && (
              <button
                type="button"
                className="jm-btn"
                onClick={() => setShareState({ mode: 'performance' })}
                title="Create or manage public share links"
              >
                <FaShareAlt size={11} /> <span>Share</span>
              </button>
            )}
            {!isPortfolio && (
              <button type="button" className="jm-btn-primary" onClick={() => setAddTradeOpen(true)}>
                <FaPlus size={11} /> Add {isBacktest ? 'Test' : 'Trade'}
              </button>
            )}
          </div>
        </div>

        {!isBacktest && (
          <RiskGuardianStrip
            account={selectedAccount}
            trades={enrichedTrades}
            accounts={accounts}
          />
        )}

        {/* Hero */}
        <section className="jm-hero" aria-label="Performance summary">
          <div className="jm-hero-cell">
            <span className="jm-eyebrow">Net P&amp;L</span>
            <span className={`jm-pnl ${tone}`}>{formatMoney(stats.netPnl, currency)}</span>
            <div className="jm-pnl-sub">
              {retPct != null && stats.total > 0 && (
                <span className={`jm-delta ${retPct >= 0 ? 'pos' : 'neg'}`}>
                  {retPct >= 0 ? '+' : ''}{retPct.toFixed(2)}%
                </span>
              )}
              <span>{stats.total} {noun}{stats.total === 1 ? '' : 's'} logged</span>
            </div>
            <EquitySpark values={stats.series} />
          </div>

          <div className="jm-hero-cell jm-ring-cell">
            <WinRing winRate={stats.winRate} hasData={stats.wins + stats.losses > 0} />
            <div className="jm-wl">
              <span style={{ color: 'var(--win)' }}><i style={{ background: 'var(--win)' }} />{stats.wins} W</span>
              <span style={{ color: 'var(--loss)' }}><i style={{ background: 'var(--loss)' }} />{stats.losses} L</span>
            </div>
          </div>

          <div className="jm-hero-cell stats">
            <div className="jm-stats">
              <Stat label="Profit factor" value={pf} tone={stats.profitFactor != null && stats.profitFactor >= 1 ? 'pos' : stats.profitFactor != null ? 'neg' : ''} />
              <Stat label="Avg win" value={stats.wins ? money(stats.avgWin) : '—'} tone={stats.wins ? 'pos' : ''} />
              <Stat label="Avg loss" value={stats.losses ? money(-stats.avgLoss) : '—'} tone={stats.losses ? 'neg' : ''} />
              <Stat label="Best" value={money(stats.best)} tone={stats.best > 0 ? 'pos' : ''} />
              <Stat label="Worst" value={money(stats.worst)} tone={stats.worst < 0 ? 'neg' : ''} />
              <Stat label="Total" value={stats.total} />
            </div>
          </div>
        </section>

        {/* Table */}
        <section className="jm-card">
          <div className="jm-card-head">
            <div className="jm-card-title">
              <h3>{isBacktest ? 'Test history' : 'Trade history'}</h3>
              <span className="jm-card-count">
                {filteredTrades.length === enrichedTrades.length
                  ? `${enrichedTrades.length} records`
                  : `${filteredTrades.length} of ${enrichedTrades.length}`}
              </span>
            </div>
            <div className="jm-filters">
              <div className="jm-seg" role="group" aria-label="Result filter">
                {[['all', 'All'], ['wins', 'Wins'], ['losses', 'Losses']].map(([k, label]) => (
                  <button key={k} type="button" className={resultFilter === k ? 'on' : ''} aria-pressed={resultFilter === k} onClick={() => setResultFilter(k)}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="jm-seg" role="group" aria-label="Direction filter">
                {[['all', 'Both'], ['Long', 'Long'], ['Short', 'Short']].map(([k, label]) => (
                  <button key={k} type="button" className={dirFilter === k ? 'on' : ''} aria-pressed={dirFilter === k} onClick={() => setDirFilter(k)}>
                    {label}
                  </button>
                ))}
              </div>
              <div className="jm-seg" role="group" aria-label="Behavior filter">
                {[['all', 'All Tags'], ['clean', 'Clean'], ['mistakes', 'Mistakes']].map(([k, label]) => (
                  <button key={k} type="button" className={behaviorFilter === k ? 'on' : ''} aria-pressed={behaviorFilter === k} onClick={() => setBehaviorFilter(k)}>
                    {label}
                  </button>
                ))}
              </div>

              <select
                className="jm-filter-select"
                aria-label="Filter by strategy"
                value={strategyFilter}
                onChange={(e) => setStrategyFilter(e.target.value)}
              >
                <option value="all">Strategy: All</option>
                <option value="__untagged__">Untagged</option>
                {strategies.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>

              <select
                className="jm-filter-select"
                aria-label="Filter by tag"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
              >
                <option value="all">Tag: All</option>
                <optgroup label="Psychology">
                  {TRADE_BEHAVIOR_TAGS.map((tag) => (
                    <option key={tag.id} value={`b:${tag.id}`}>{tag.label}</option>
                  ))}
                </optgroup>
                {userTags.length > 0 && (
                  <optgroup label="Custom Tags">
                    {userTags.map((tag) => (
                      <option key={tag.id} value={`c:${tag.id}`}>{tag.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>

              {symbolOptions.length > 1 && (
                <select
                  className="jm-filter-select"
                  aria-label="Filter by symbol"
                  value={symbolFilter}
                  onChange={(e) => setSymbolFilter(e.target.value)}
                >
                  <option value="all">Symbol: All</option>
                  {symbolOptions.map((sym) => (
                    <option key={sym} value={sym}>{sym}</option>
                  ))}
                </select>
              )}

              <select
                className="jm-filter-select"
                aria-label="Filter by execution score"
                value={scoreFilter}
                onChange={(e) => setScoreFilter(e.target.value)}
              >
                <option value="all">Score: All</option>
                <option value="unrated">Unrated</option>
                {EXECUTION_SCORES.map((sc) => (
                  <option key={sc} value={String(sc)}>{sc}/5</option>
                ))}
              </select>

              {(strategyFilter !== 'all' || tagFilter !== 'all' || symbolFilter !== 'all' || scoreFilter !== 'all') && (
                <button
                  type="button"
                  className="jm-filter-clear"
                  onClick={() => {
                    const prev = { strategyFilter, tagFilter, symbolFilter, scoreFilter };
                    setStrategyFilter('all');
                    setTagFilter('all');
                    setSymbolFilter('all');
                    setScoreFilter('all');
                    showUndoToast({
                      message: 'Table filters cleared',
                      onUndo: () => {
                        setStrategyFilter(prev.strategyFilter);
                        setTagFilter(prev.tagFilter);
                        setSymbolFilter(prev.symbolFilter);
                        setScoreFilter(prev.scoreFilter);
                      },
                    });
                  }}
                >
                  <FaTimes size={10} /> Clear
                </button>
              )}
            </div>
          </div>

          {selectedIds.size > 0 && (
            <div className="jm-bulk-bar" role="region" aria-label="Bulk trade actions">
              <span className="jm-bulk-count">{selectedIds.size} selected</span>

              <div className="jm-bulk-group">
                <select
                  className="jm-filter-select"
                  value={bulkStrategy}
                  onChange={(e) => setBulkStrategy(e.target.value)}
                  aria-label="Bulk strategy"
                >
                  <option value="">Assign strategy…</option>
                  <option value="__clear__">Clear strategy</option>
                  {strategies.filter((s) => s.status !== 'archived').map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="jm-bulk-apply"
                  disabled={!bulkStrategy || bulkUpdate.isPending}
                  onClick={() => {
                    const isClear = bulkStrategy === '__clear__';
                    runBulkAction(
                      { strategyId: isClear ? null : bulkStrategy },
                      isClear ? 'Cleared strategy on selected trades' : 'Assigned strategy to selected trades'
                    );
                    setBulkStrategy('');
                  }}
                >
                  Apply
                </button>
              </div>

              <div className="jm-bulk-group">
                <select
                  className="jm-filter-select"
                  value={bulkTag}
                  onChange={(e) => setBulkTag(e.target.value)}
                  aria-label="Bulk add tag"
                >
                  <option value="">Add tag…</option>
                  <optgroup label="Psychology">
                    {TRADE_BEHAVIOR_TAGS.map((tag) => (
                      <option key={tag.id} value={`b:${tag.id}`}>{tag.label}</option>
                    ))}
                  </optgroup>
                  {userTags.length > 0 && (
                    <optgroup label="Custom Tags">
                      {userTags.map((tag) => (
                        <option key={tag.id} value={`c:${tag.id}`}>{tag.name}</option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  type="button"
                  className="jm-bulk-apply"
                  disabled={!bulkTag || bulkUpdate.isPending}
                  onClick={() => {
                    const patch = bulkTag.startsWith('b:')
                      ? { addBehaviorTags: [bulkTag.slice(2)] }
                      : { addCustomTagIds: [bulkTag.slice(2)] };
                    runBulkAction(patch, 'Added tag to selected trades');
                    setBulkTag('');
                  }}
                >
                  Add
                </button>
              </div>

              <div className="jm-bulk-group">
                <select
                  className="jm-filter-select"
                  value={bulkScore}
                  onChange={(e) => setBulkScore(e.target.value)}
                  aria-label="Bulk execution score"
                >
                  <option value="">Set score…</option>
                  <option value="__clear__">Clear score</option>
                  {EXECUTION_SCORES.map((sc) => (
                    <option key={sc} value={String(sc)}>{sc}/5</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="jm-bulk-apply"
                  disabled={!bulkScore || bulkUpdate.isPending}
                  onClick={() => {
                    const isClear = bulkScore === '__clear__';
                    runBulkAction(
                      { executionScore: isClear ? null : Number(bulkScore) },
                      isClear ? 'Cleared score on selected trades' : `Set score ${bulkScore}/5 on selected trades`
                    );
                    setBulkScore('');
                  }}
                >
                  Set
                </button>
              </div>

              <div style={{ flex: 1 }} />
              {selectedIds.size >= 2 && (
                <button
                  type="button"
                  className="jm-bulk-apply"
                  disabled={groupLegsMut.isPending}
                  onClick={() => handleGroupAction('group')}
                >
                  <FaLink size={10} style={{ marginRight: 5 }} /> Group Legs
                </button>
              )}
              {hasGroupedSelected && (
                <button
                  type="button"
                  className="jm-filter-clear"
                  disabled={groupLegsMut.isPending}
                  onClick={() => handleGroupAction('ungroup')}
                >
                  <FaUnlink size={10} /> Ungroup
                </button>
              )}
              {!isBacktest && (
                <button
                  type="button"
                  className="jm-bulk-apply"
                  onClick={() =>
                    setShareState({
                      mode: selectedTrades.length === 1 ? 'trade' : 'trades',
                      singleTrade: selectedTrades.length === 1 ? selectedTrades[0] : null,
                    })
                  }
                >
                  Share selected
                </button>
              )}
              <button
                type="button"
                className="jm-bulk-apply"
                onClick={() => setExportOpen(true)}
              >
                Export selected
              </button>
              <button
                type="button"
                className="jm-filter-clear"
                onClick={() => setSelectedIds(new Set())}
              >
                Clear selection
              </button>
            </div>
          )}

          <div className="jm-body">
            <DataTable
              data={filteredTrades}
              columns={columns}
              getRowId={(row, idx) => row.id ?? `${row.date}-${row.entry}-${idx}`}
              searchPlaceholder={`Search ${isBacktest ? 'tests' : 'trades'}…`}
              searchableColumnIds={searchableIds}
              initialSort={[{ id: 'date', desc: true }]}
              estimateRowHeight={40}
              maxHeight={dataTableMaxHeight}
              emptyMessage="No records match your filters."
              stickyFirstColumn={false}
              stickyLastColumn={true}
              emptyState={
                <EmptyState
                  icon={FaFileUpload}
                  eyebrow="Empty"
                  title={isPortfolio ? 'No portfolio trades yet' : `No ${isBacktest ? 'tests' : 'trades'} yet`}
                  description={
                    isPortfolio
                      ? 'No trades logged across these accounts yet. Switch to a specific account in the header to add or import trades.'
                      : `Add your first ${noun} manually, or bulk-import a CSV, TSV, or Excel log. You can also define custom columns to capture more context.`
                  }
                  actions={
                    isPortfolio
                      ? []
                      : [
                          { label: `Add ${isBacktest ? 'Test' : 'Trade'}`, icon: FaPlus, variant: 'primary', onClick: () => setAddTradeOpen(true) },
                          { label: 'Import CSV / Excel', icon: FaFileUpload, variant: 'ghost', onClick: () => setUploadOpen(true) },
                        ]
                  }
                />
              }
            />
          </div>
        </section>

        <UploadModal
          isOpen={uploadOpen}
          onClose={() => setUploadOpen(false)}
          account={selectedAccount}
          existingTrades={rawTrades}
          strategies={strategies}
          onSuccess={() => setUploadOpen(false)}
        />

        <ExportModal
          isOpen={exportOpen}
          onClose={() => setExportOpen(false)}
          account={selectedAccount}
          allTrades={enrichedTrades}
          filteredTrades={filteredTrades}
          selectedTrades={selectedTrades}
          dynamicKeys={dynamicKeys}
          userTagMap={userTagMap}
        />

        <AddTradeModal
          isOpen={addTradeOpen}
          onClose={handleAddModalClose}
          account={editingAccount}
          trade={editingTrade}
          currentR={currentR}
        />

        <TradeReviewDrawer
          isOpen={!!reviewingTrade}
          onClose={() => setReviewingTrade(null)}
          trade={reviewingTrade}
          onOpenFullEdit={(t) => handleEdit(t)}
          onShare={
            isBacktest
              ? undefined
              : (t) => {
                  setReviewingTrade(null);
                  setShareState({ mode: 'trade', singleTrade: t });
                }
          }
          user={user}
        />

        <ShareModal
          isOpen={!!shareState}
          onClose={() => setShareState(null)}
          initialMode={shareState?.mode || 'performance'}
          account={selectedAccount}
          accounts={accounts}
          trades={enrichedTrades}
          selectedTrades={selectedTrades}
          singleTrade={shareState?.singleTrade || null}
          user={user}
          userTagMap={userTagMap}
        />

        <ColumnManagerModal
          isOpen={columnsOpen}
          onClose={() => setColumnsOpen(false)}
          account={selectedAccount}
          trades={rawTrades}
        />

        <BrokerConnectModal
          isOpen={brokerConnectOpen}
          onClose={() => setBrokerConnectOpen(false)}
          user={user}
          initialLinkAccountId={selectedAccount?.id || null}
        />

        {syncDrawerOpen && selectedAccount?.brokerLink && (
          <BrokerSyncDrawer
            account={selectedAccount}
            user={user}
            onClose={() => setSyncDrawerOpen(false)}
          />
        )}
      </div>
    </>
  );
}
