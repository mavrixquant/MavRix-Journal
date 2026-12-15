import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import {
  useAdminGexArchive,
  useAdminGexConfig,
  useAdminGexStatus,
  useAdminUpdateGexConfig,
  useAdminSyncGexNow,
  useAdminRunGexDiagnostics,
  useAdminToggleGexLock,
  useAdminDeleteGex,
  useAdminPurgeGex,
  downloadAdminGex,
} from '@/shared/api/gex';
import Portal from '@/shared/components/Portal';
import Alert from '@/shared/components/Alert';
import EditGexModal from '../components/EditGexModal';
import { useAdminPageHeader } from '../AdminPageHeader';
import {
  DEFAULT_GEX_CONFIG,
  GEX_SYMBOLS,
  GEX_SYMBOL_META,
} from '@mavrix/shared';

function formatDate(isoDate) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function relativeTime(iso, nowMs) {
  if (!iso) return '—';
  const sec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.floor(hr / 24)}d ago`;
}

function countdownStr(iso, nowMs) {
  if (!iso) return '—';
  const sec = Math.max(0, Math.floor((new Date(iso).getTime() - nowMs) / 1000));
  if (sec <= 0) return 'due now';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

const fmt = (n) =>
  Number.isFinite(n)
    ? Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })
    : '—';

const CADENCE_OPTIONS = [
  { value: 5, label: 'Every 5 min', hint: 'Fast' },
  { value: 15, label: 'Every 15 min', hint: 'Recommended' },
  { value: 30, label: 'Every 30 min', hint: 'Balanced' },
  { value: 60, label: 'Every 60 min', hint: 'Light' },
];

const DTE_OPTIONS = [
  { value: 14, label: '14 DTE', hint: 'Short-term' },
  { value: 30, label: '30 DTE', hint: 'Monthly' },
  { value: 45, label: '45 DTE', hint: 'Standard' },
  { value: 60, label: '60 DTE', hint: 'Extended' },
  { value: 90, label: '90 DTE', hint: 'Quarter' },
];

const BAND_OPTIONS = [
  { value: 10, label: '±10% around Spot', hint: 'Tight' },
  { value: 15, label: '±15% around Spot', hint: 'Standard' },
  { value: 20, label: '±20% around Spot', hint: 'Wide' },
  { value: 25, label: '±25% around Spot', hint: 'Full tail' },
];

const RETENTION_OPTIONS = [
  { value: 90, label: '90 Days', hint: '1 Quarter' },
  { value: 180, label: '180 Days', hint: '6 Months' },
  { value: 365, label: '365 Days', hint: '1 Year' },
  { value: 0, label: 'Keep Forever', hint: 'No Auto-Purge' },
];

const LOCK_FILTER_OPTIONS = [
  { value: 'all', label: 'All Lock States' },
  { value: 'unlocked', label: 'Unlocked (Auto-Managed)' },
  { value: 'locked', label: 'Locked (Protected)' },
];

const CSS = `
  .agx-root {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #6B7486;
    --panel: #101217;
    --mono: 'JetBrains Mono', ui-monospace, monospace;

    display: flex;
    flex-direction: column;
    gap: 16px;
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
  }
  .agx-root *, .agx-root *::before, .agx-root *::after { box-sizing: border-box; }
  .agx-mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }

  .agx-card {
    border-radius: 13px;
    background: linear-gradient(180deg, rgba(16,18,23,.92), rgba(11,13,18,.88));
    border: 1px solid var(--line);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.85), inset 0 1px 0 rgba(255,255,255,.05);
  }
  .agx-card-head {
    padding: 14px 18px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .agx-card-title { font-size: 13.5px; font-weight: 700; color: var(--ink-1); }
  .agx-card-sub {
    font-family: var(--mono); font-size: 11px; color: var(--ink-2);
  }
  .agx-spacer { flex: 1; }
  .agx-card-body { padding: 18px; display: flex; flex-direction: column; gap: 16px; }

  /* Top KPI Bar */
  .agx-kpis {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
  .agx-kpi {
    padding: 14px 16px;
    border-radius: 12px;
    background: linear-gradient(180deg, rgba(16,18,23,.92), rgba(11,13,18,.86));
    border: 1px solid var(--line);
    display: flex; flex-direction: column; gap: 5px;
  }
  .agx-kpi-k {
    display: flex; align-items: center; justify-content: space-between;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3);
  }
  .agx-kpi-v {
    font-family: var(--mono); font-size: 19px; font-weight: 700;
    color: var(--ink-1); font-variant-numeric: tabular-nums;
  }
  .agx-kpi-s {
    font-family: var(--mono); font-size: 10.5px; color: var(--ink-2);
  }

  /* Buttons */
  .agx-btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 7px;
    height: 36px; padding: 0 14px; border-radius: 9px;
    border: 1px solid var(--line); background: rgba(255,255,255,.03);
    color: var(--ink-1); cursor: pointer;
    font-family: var(--mono); font-size: 11px; font-weight: 600;
    white-space: nowrap; flex-shrink: 0;
    transition: border-color .15s, background .15s, color .15s, filter .15s;
  }
  .agx-btn:hover:not(:disabled) {
    border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.06);
  }
  .agx-btn:focus-visible {
    outline: 2px solid var(--accent); outline-offset: 2px;
  }
  .agx-btn:disabled { opacity: .45; cursor: not-allowed; }
  .agx-btn-sm {
    height: 30px; padding: 0 10px; font-size: 10.5px; border-radius: 7px;
  }
  .agx-btn-primary {
    border: 0;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700;
    box-shadow: 0 8px 24px -10px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .agx-btn-primary:hover:not(:disabled) { filter: brightness(1.07); }
  .agx-btn-danger {
    color: #FF8A95; border-color: rgba(244,88,102,.32); background: rgba(244,88,102,.08);
  }
  .agx-btn-danger:hover:not(:disabled) {
    border-color: #F45866; background: rgba(244,88,102,.15);
  }

  /* Configuration Form Grid */
  .agx-config-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
  }
  .agx-field { display: flex; flex-direction: column; gap: 7px; min-width: 0; }
  .agx-label {
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3);
  }

  /* Portal Dropdown Trigger & Menu */
  .agx-dd-trigger {
    width: 100%; min-width: 0; height: 38px; padding: 0 11px;
    border-radius: 9px; border: 1px solid rgba(255,255,255,.11);
    background: #080A0F; color: var(--ink-1);
    font-family: var(--mono); font-size: 11.5px;
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    cursor: pointer; text-align: left;
    transition: border-color .15s, box-shadow .15s, background .15s;
  }
  .agx-dd-trigger:hover:not(:disabled) {
    border-color: rgba(255,255,255,.22); background: #0C0F16;
  }
  .agx-dd-trigger.is-open,
  .agx-dd-trigger:focus-visible {
    outline: none;
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
  }
  .agx-dd-trigger-text {
    display: flex; align-items: center; gap: 7px; min-width: 0; flex: 1;
  }
  .agx-dd-trigger-label {
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    color: var(--ink-1); font-weight: 600;
  }
  .agx-dd-trigger-hint {
    color: var(--ink-3); font-size: 10.5px; white-space: nowrap; flex-shrink: 0;
  }
  .agx-dd-chevron {
    color: var(--ink-3); flex-shrink: 0; transition: transform .16s ease, color .16s ease;
  }
  .agx-dd-trigger.is-open .agx-dd-chevron {
    transform: rotate(180deg); color: var(--accent);
  }

  .agx-dd-menu {
    position: fixed;
    z-index: 3600;
    background: #13161F;
    border: 1px solid rgba(255,255,255,.14);
    border-radius: 10px;
    padding: 5px;
    box-shadow: 0 22px 54px -12px rgba(0,0,0,.92), inset 0 1px 0 rgba(255,255,255,.06);
    max-height: 290px;
    overflow-y: auto;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .agx-dd-menu::-webkit-scrollbar { width: 6px; }
  .agx-dd-menu::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.12); border-radius: 99px;
  }
  .agx-dd-opt {
    width: 100%; padding: 8px 10px; border: 0; border-radius: 7px;
    background: transparent; color: #D4DAE5;
    font-family: inherit; font-size: 11.5px;
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    cursor: pointer; text-align: left;
    transition: background .12s, color .12s;
  }
  .agx-dd-opt:hover {
    background: rgba(255,255,255,.06); color: #EEF0F5;
  }
  .agx-dd-opt.is-selected {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: #EEF0F5;
    font-weight: 700;
  }
  .agx-dd-opt-left {
    display: flex; align-items: center; gap: 8px; min-width: 0;
  }
  .agx-dd-opt-hint {
    font-size: 10px; color: #7C8598; white-space: nowrap;
  }

  /* Config Footer Bar */
  .agx-config-footer {
    display: flex; align-items: center; justify-content: space-between;
    gap: 14px; flex-wrap: wrap;
    padding-top: 14px;
    border-top: 1px solid var(--line-soft);
  }
  .agx-toggle-row {
    display: flex; align-items: center; gap: 14px;
    padding: 10px 14px; border-radius: 10px;
    background: rgba(255,255,255,.025); border: 1px solid var(--line-soft);
  }
  .agx-toggle-text b { display: block; font-size: 12.5px; color: var(--ink-1); font-weight: 600; }
  .agx-toggle-text span { display: block; font-size: 11px; color: var(--ink-2); margin-top: 2px; }
  .agx-config-actions {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  }

  /* Precision Switch Component */
  .agx-switch-wrap {
    display: inline-flex; align-items: center; gap: 9px;
  }
  .agx-switch {
    position: relative;
    display: inline-flex; align-items: center;
    padding: 0; margin: 0; flex-shrink: 0;
    width: 44px; height: 24px; border-radius: 999px;
    border: 1px solid rgba(255,255,255,.14);
    background: #1B202C;
    cursor: pointer;
    transition: background .16s ease, border-color .16s ease, box-shadow .16s ease;
  }
  .agx-switch.is-sm {
    width: 38px; height: 22px;
  }
  .agx-switch:hover:not(:disabled) {
    border-color: rgba(255,255,255,.28);
  }
  .agx-switch:focus-visible {
    outline: none;
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 28%, transparent);
  }
  .agx-switch.is-on {
    background: linear-gradient(135deg, #18D49E, #12B888);
    border-color: rgba(24,212,158,.75);
  }
  .agx-switch:disabled { opacity: .45; cursor: not-allowed; }
  .agx-switch-thumb {
    position: absolute;
    top: 2px; left: 2px;
    width: 18px; height: 18px;
    border-radius: 999px;
    background: #D6DCE6;
    box-shadow: 0 1px 4px rgba(0,0,0,.45);
    transition: transform .16s cubic-bezier(0.16, 1, 0.3, 1), background .16s ease;
    pointer-events: none;
  }
  .agx-switch.is-sm .agx-switch-thumb {
    width: 16px; height: 16px;
  }
  .agx-switch.is-on .agx-switch-thumb {
    background: #06140F;
    transform: translateX(20px);
  }
  .agx-switch.is-sm.is-on .agx-switch-thumb {
    transform: translateX(16px);
  }
  .agx-switch-state {
    font-family: var(--mono); font-size: 10.5px; font-weight: 700;
    letter-spacing: .04em; min-width: 24px;
  }
  .agx-switch-state.is-on { color: #18D49E; }
  .agx-switch-state.is-off { color: var(--ink-3); }

  /* Tables */
  .agx-table-wrap {
    width: 100%;
    overflow-x: auto;
    border-bottom-left-radius: 13px;
    border-bottom-right-radius: 13px;
  }
  .agx-table {
    width: 100%; border-collapse: collapse;
    font-family: var(--mono); font-size: 11.5px; font-variant-numeric: tabular-nums;
  }
  .agx-table th {
    padding: 11px 14px; text-align: left;
    font-size: 10px; font-weight: 700; letter-spacing: .07em;
    text-transform: uppercase; color: var(--ink-3);
    background: rgba(0,0,0,.26); border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  .agx-table th.right, .agx-table td.right { text-align: right; }
  .agx-table td {
    padding: 10px 14px; border-bottom: 1px solid var(--line-soft);
    color: var(--ink-1); vertical-align: middle; white-space: nowrap;
  }
  .agx-table tbody tr:last-child td { border-bottom: 0; }
  .agx-table tr:hover td { background: rgba(255,255,255,.025); }
  .agx-table tr.is-dim td.agx-dim-cell { opacity: .52; }

  .agx-pill {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 3px 8px; border-radius: 5px; border: 1px solid;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    white-space: nowrap;
  }
  .agx-icon-btn {
    width: 30px; height: 30px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 8px; border: 1px solid var(--line);
    background: rgba(255,255,255,.025); color: var(--ink-2);
    cursor: pointer; transition: border-color .14s, color .14s, background .14s;
  }
  .agx-icon-btn:hover:not(:disabled) {
    color: var(--accent); border-color: var(--accent); background: rgba(255,255,255,.05);
  }
  .agx-icon-btn.is-danger:hover:not(:disabled) {
    color: #F45866; border-color: rgba(244,88,102,.5); background: rgba(244,88,102,.1);
  }
  .agx-icon-btn:disabled { opacity: .35; cursor: not-allowed; }

  /* Diagnostics Grid */
  .agx-diag-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 10px;
  }
  .agx-diag-item {
    padding: 11px 13px; border-radius: 9px;
    background: #0B0D12; border: 1px solid var(--line-soft);
    display: flex; flex-direction: column; gap: 4px;
  }
  .agx-diag-top {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    font-size: 11.5px; font-weight: 700;
  }
  .agx-diag-detail {
    font-family: var(--mono); font-size: 10.5px; color: var(--ink-2);
  }

  /* Filter Toolbar */
  .agx-toolbar {
    padding: 12px 18px; border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    background: rgba(0,0,0,.18);
  }
  .agx-search {
    display: flex; align-items: center; gap: 8px;
    height: 38px; padding: 0 11px; border-radius: 9px;
    border: 1px solid rgba(255,255,255,.11); background: #080A0F; color: var(--ink-3);
    min-width: 210px; flex: 0 1 240px;
  }
  .agx-search:focus-within {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
  }
  .agx-search input {
    background: transparent; border: 0; outline: 0; color: var(--ink-1);
    font-family: var(--mono); font-size: 11.5px; width: 100%;
  }
  .agx-toolbar-select {
    min-width: 195px;
    flex: 0 1 220px;
  }
  .agx-toolbar-select-wide {
    min-width: 235px;
    flex: 0 1 260px;
  }

  /* Unsaved Changes Banner */
  .agx-dirty-bar {
    display: flex; align-items: center; justify-content: space-between;
    gap: 12px; flex-wrap: wrap;
    padding: 10px 14px; border-radius: 10px;
    background: rgba(228,180,90,.09);
    border: 1px solid rgba(228,180,90,.35);
    color: #F4CF7B;
    font-family: var(--mono); font-size: 11px;
  }

  /* Download Modal */
  .agx-dl-overlay {
    position: fixed; inset: 0; background: rgba(6,7,9,.80);
    backdrop-filter: blur(8px); display: flex; align-items: center;
    justify-content: center; z-index: 3000; padding: 16px;
  }
  .agx-dl-modal {
    width: 100%; max-width: 450px; background: #12151C;
    border: 1px solid var(--line); border-radius: 14px; overflow: hidden;
    color: var(--ink-1);
  }
  .agx-dl-head {
    padding: 16px 18px; border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; justify-content: space-between;
  }
  .agx-dl-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; }
  .agx-dl-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .agx-dl-opt {
    display: flex; align-items: center; gap: 9px; padding: 10px;
    border-radius: 9px; border: 1px solid var(--line); background: #0B0D12;
    color: var(--ink-2); cursor: pointer; text-align: left; font-size: 11.5px;
  }
  .agx-dl-opt.is-active {
    color: var(--ink-1); border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .agx-dl-foot {
    padding: 12px 18px; border-top: 1px solid var(--line-soft);
    display: flex; justify-content: flex-end; gap: 8px;
  }

  .agx-spin { animation: agxSpin 1s linear infinite; }
  @keyframes agxSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

  @media (max-width: 1160px) {
    .agx-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .agx-config-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @media (max-width: 620px) {
    .agx-kpis { grid-template-columns: 1fr; }
    .agx-config-grid { grid-template-columns: 1fr; }
    .agx-search, .agx-toolbar-select, .agx-toolbar-select-wide {
      width: 100%; max-width: 100%; flex: 1 1 100%;
    }
  }
`;

function PipelineSwitch({ checked, onChange, disabled, ariaLabel, size = 'md', showState = false }) {
  return (
    <span className="agx-switch-wrap">
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(checked)}
        aria-label={ariaLabel}
        disabled={disabled}
        className={`agx-switch${size === 'sm' ? ' is-sm' : ''}${checked ? ' is-on' : ''}`}
        onClick={onChange}
      >
        <span className="agx-switch-thumb" />
      </button>
      {showState && (
        <span className={`agx-switch-state ${checked ? 'is-on' : 'is-off'}`}>
          {checked ? 'ON' : 'OFF'}
        </span>
      )}
    </span>
  );
}

function AdminDropdown({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 220, placeAbove: false });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const selected = useMemo(
    () => options.find((o) => String(o.value) === String(value)) || options[0],
    [options, value]
  );

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estMenuHeight = Math.min(290, options.length * 36 + 14);
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeAbove = spaceBelow < estMenuHeight + 16 && rect.top > estMenuHeight + 16;
    const minMenuWidth = Math.max(rect.width, 220);
    const maxAllowedLeft = Math.max(12, window.innerWidth - minMenuWidth - 12);
    const left = Math.min(Math.max(12, rect.left), maxAllowedLeft);
    const top = placeAbove
      ? Math.max(12, rect.top - estMenuHeight - 6)
      : Math.min(window.innerHeight - 60, rect.bottom + 6);

    setCoords({
      top,
      left,
      width: minMenuWidth,
      placeAbove,
    });
  }, [options.length]);

  useEffect(() => {
    if (!open) return undefined;
    updatePosition();

    const handleDocClick = (e) => {
      if (
        triggerRef.current?.contains(e.target) ||
        menuRef.current?.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handleDocClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleDocClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePosition]);

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        disabled={disabled}
        className={`agx-dd-trigger${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="agx-dd-trigger-text">
          <span className="agx-dd-trigger-label">{selected?.label ?? 'Select…'}</span>
          {selected?.hint && (
            <span className="agx-dd-trigger-hint">· {selected.hint}</span>
          )}
        </span>
        <ChevronDown size={14} className="agx-dd-chevron" />
      </button>

      {open && (
        <Portal>
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            className="agx-dd-menu"
            style={{
              top: coords.top,
              left: coords.left,
              minWidth: coords.width,
              maxWidth: 'calc(100vw - 24px)',
            }}
          >
            {options.map((opt) => {
              const isSelected = String(opt.value) === String(value);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`agx-dd-opt${isSelected ? ' is-selected' : ''}`}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <span className="agx-dd-opt-left">
                    <span>{opt.label}</span>
                    {opt.hint && <span className="agx-dd-opt-hint">{opt.hint}</span>}
                  </span>
                  {isSelected && <Check size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
                </button>
              );
            })}
          </div>
        </Portal>
      )}
    </>
  );
}

export default function AdminGexPage() {
  const { user: me } = useAuth();
  const isSuper = me?.role === 'superadmin';

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [filterSymbol, setFilterSymbol] = useState('ALL');
  const [filterSearch, setFilterSearch] = useState('');
  const [filterLocked, setFilterLocked] = useState('all');

  const [editTarget, setEditTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [purgeConfirmOpen, setPurgeConfirmOpen] = useState(false);

  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadScope, setDownloadScope] = useState('all');
  const [downloadFormat, setDownloadFormat] = useState('json');
  const [downloading, setDownloading] = useState(false);

  const [diagReport, setDiagReport] = useState(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const { data: statusData } = useAdminGexStatus();
  const { data: configData } = useAdminGexConfig();
  const { data: archiveData, isLoading: archiveLoading } = useAdminGexArchive({
    symbol: filterSymbol,
    search: filterSearch,
    locked: filterLocked,
    limit: 250,
  });

  const updateConfig = useAdminUpdateGexConfig();
  const syncNow = useAdminSyncGexNow();
  const runDiag = useAdminRunGexDiagnostics();
  const toggleLock = useAdminToggleGexLock();
  const removeDay = useAdminDeleteGex();
  const purgeDays = useAdminPurgeGex();

  const [draftConfig, setDraftConfig] = useState(DEFAULT_GEX_CONFIG);
  useEffect(() => {
    if (configData) setDraftConfig(configData);
  }, [configData]);

  const configDirty = useMemo(() => {
    if (!configData) return false;
    return JSON.stringify(draftConfig) !== JSON.stringify(configData);
  }, [draftConfig, configData]);

  const archiveDays = archiveData?.days || [];
  const symbolStats = useMemo(
    () => archiveData?.symbolStats || {},
    [archiveData?.symbolStats]
  );

  const totalStoredDays = useMemo(
    () =>
      Object.values(symbolStats).reduce((acc, s) => acc + (Number(s?.count) || 0), 0),
    [symbolStats]
  );

  const symbolFilterOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Symbols', hint: `${totalStoredDays}d` },
      ...GEX_SYMBOLS.map((sym) => ({
        value: sym,
        label: sym,
        hint: `${symbolStats[sym]?.count || 0}d`,
      })),
    ],
    [symbolStats, totalStoredDays]
  );

  useAdminPageHeader({
    eyebrow: 'Operations',
    title: 'GEX Pipeline Console',
    subtitle:
      'Full management of automated CBOE/Yahoo delayed options feeds, cadence, instrument coverage, live diagnostics, and stored history archive.',
  });

  const handleTogglePause = useCallback(async () => {
    const nextEnabled = !(configData?.syncEnabled ?? true);
    try {
      await updateConfig.mutateAsync({ syncEnabled: nextEnabled });
      toast.success(
        nextEnabled ? 'Automated GEX scheduler resumed' : 'Automated GEX scheduler paused'
      );
    } catch (err) {
      toast.error(err?.message || 'Failed to toggle scheduler');
    }
  }, [configData?.syncEnabled, updateConfig]);

  const handleSaveConfig = useCallback(async () => {
    try {
      await updateConfig.mutateAsync(draftConfig);
      toast.success('Pipeline configuration saved & scheduler updated');
    } catch (err) {
      toast.error(err?.message || 'Failed to save pipeline configuration');
    }
  }, [draftConfig, updateConfig]);

  const handleResetDraft = useCallback(() => {
    if (configData) {
      setDraftConfig(configData);
      toast.info('Reverted unsaved pipeline changes');
    }
  }, [configData]);

  const handleToggleSymbol = useCallback((sym) => {
    setDraftConfig((prev) => {
      const exists = prev.enabledSymbols.includes(sym);
      if (exists && prev.enabledSymbols.length <= 1) {
        toast.info('At least one instrument must remain enabled');
        return prev;
      }
      const next = exists
        ? prev.enabledSymbols.filter((s) => s !== sym)
        : [...prev.enabledSymbols, sym];
      return { ...prev, enabledSymbols: next };
    });
  }, []);

  const handleEnableAllSymbols = useCallback(() => {
    setDraftConfig((prev) => ({
      ...prev,
      enabledSymbols: [...GEX_SYMBOLS],
    }));
  }, []);

  const handleSync = useCallback(
    async (targetSym = null) => {
      try {
        const res = await syncNow.mutateAsync(targetSym);
        const results = res?.results || [];
        const changed = results.filter(
          (r) => r.action === 'created' || r.action === 'updated'
        ).length;
        const skipped = results.filter((r) => r.action === 'skipped_manual').length;
        const errors = results.filter((r) => r.action === 'error');
        if (errors.length > 0 && changed === 0 && skipped === 0) {
          toast.error(errors[0]?.error || 'Sync failed');
        } else if (errors.length > 0) {
          toast.warning(`Synced ${changed} symbol(s), ${errors.length} failed`);
        } else {
          toast.success(
            `${targetSym || 'All enabled symbols'} synced (${changed} updated${skipped ? `, ${skipped} locked preserved` : ''})`
          );
        }
      } catch (err) {
        toast.error(err?.message || 'Sync request failed');
      }
    },
    [syncNow]
  );

  const handleRunDiagnostics = useCallback(async () => {
    try {
      const report = await runDiag.mutateAsync();
      setDiagReport(report);
      toast[report?.ok ? 'success' : 'error'](
        report?.ok ? 'Upstream options feed diagnostics passed' : 'All upstream feed checks failed'
      );
    } catch (err) {
      toast.error(err?.message || 'Diagnostics run failed');
    }
  }, [runDiag]);

  const handleToggleLock = useCallback(
    async (row) => {
      try {
        const nextLock = !row.isLocked;
        await toggleLock.mutateAsync({
          date: row.date,
          symbol: row.symbol,
          isLocked: nextLock,
        });
        toast.success(
          `${row.symbol} · ${row.date} ${nextLock ? 'locked against auto-overwrite' : 'unlocked for auto-sync'}`
        );
      } catch (err) {
        toast.error(err?.message || 'Lock toggle failed');
      }
    },
    [toggleLock]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    try {
      await removeDay.mutateAsync({
        date: deleteTarget.date,
        symbol: deleteTarget.symbol,
      });
      toast.success(`Deleted ${deleteTarget.symbol} · ${deleteTarget.date}`);
    } catch (err) {
      toast.error(err?.message || 'Delete failed');
    } finally {
      setDeleteTarget(null);
    }
  }, [deleteTarget, removeDay]);

  const handleConfirmPurge = useCallback(async () => {
    try {
      const daysRet = draftConfig.retentionDays > 0 ? draftConfig.retentionDays : 365;
      const res = await purgeDays.mutateAsync(daysRet);
      toast.success(`Purged ${res?.deleted || 0} unlocked auto-synced rows older than ${daysRet}d`);
    } catch (err) {
      toast.error(err?.message || 'Purge failed');
    } finally {
      setPurgeConfirmOpen(false);
    }
  }, [draftConfig.retentionDays, purgeDays]);

  const handleDownload = useCallback(async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const activeExportSym = filterSymbol === 'ALL' ? 'NQ' : filterSymbol;
      const { blob, filename } = await downloadAdminGex(activeExportSym, {
        scope: downloadScope,
        format: downloadFormat,
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${filename}`);
    } catch (err) {
      toast.error(err?.message || 'Export failed');
    } finally {
      setDownloading(false);
      setDownloadOpen(false);
    }
  }, [downloading, filterSymbol, downloadScope, downloadFormat]);

  const engineActive = statusData?.enabled ?? true;
  const engineRunning = Boolean(statusData?.running || syncNow.isPending);
  const allSymbolsEnabled = draftConfig.enabledSymbols.length === GEX_SYMBOLS.length;

  return (
    <>
      <style>{CSS}</style>
      <div className="agx-root">
        {/* ============ GLOBAL ENGINE KPI & COMMAND STRIP ============ */}
        <div className="agx-kpis">
          <div className="agx-kpi">
            <div className="agx-kpi-k">
              <span>Pipeline Status</span>
              <Activity size={13} style={{ color: engineActive ? '#18D49E' : '#E4B45A' }} />
            </div>
            <div
              className="agx-kpi-v"
              style={{ color: engineRunning ? '#4DA6FF' : engineActive ? '#18D49E' : '#E4B45A' }}
            >
              {engineRunning ? 'Syncing Now' : engineActive ? 'Active' : 'Paused'}
            </div>
            <div className="agx-kpi-s">
              {statusData?.marketHoursOnly
                ? statusData?.isUsMarketHoursNow
                  ? 'US Market Hours (Live Window)'
                  : 'Outside US Market Hours'
                : '24/7 Continuous Cadence'}
            </div>
          </div>

          <div className="agx-kpi">
            <div className="agx-kpi-k">
              <span>Last &amp; Next Sync</span>
              <Clock size={13} style={{ color: '#4DA6FF' }} />
            </div>
            <div className="agx-kpi-v">
              {relativeTime(statusData?.lastSuccessAt, nowMs)}
            </div>
            <div className="agx-kpi-s">
              Next auto: {engineActive ? countdownStr(statusData?.nextSyncAt, nowMs) : 'Paused'}
            </div>
          </div>

          <div className="agx-kpi">
            <div className="agx-kpi-k">
              <span>Active Instruments</span>
              <Layers size={13} style={{ color: 'var(--accent)' }} />
            </div>
            <div className="agx-kpi-v">
              {(configData?.enabledSymbols || DEFAULT_GEX_CONFIG.enabledSymbols).length} / {GEX_SYMBOLS.length}
            </div>
            <div className="agx-kpi-s">
              Cadence {configData?.intervalMinutes ?? 15}m · DTE ≤ {configData?.maxDteDays ?? 45}d
            </div>
          </div>

          <div className="agx-kpi">
            <div className="agx-kpi-k">
              <span>Stored Archive</span>
              <Database size={13} style={{ color: '#A78BFA' }} />
            </div>
            <div className="agx-kpi-v">{totalStoredDays.toLocaleString('en-US')}</div>
            <div className="agx-kpi-s">
              Retention:{' '}
              {configData?.retentionDays === 0
                ? 'Keep Forever'
                : `${configData?.retentionDays ?? 365} days`}
            </div>
          </div>
        </div>

        {/* Global Action Bar */}
        <section className="agx-card">
          <div className="agx-card-head">
            <Server size={14} style={{ color: 'var(--accent)' }} />
            <span className="agx-card-title">Automated CBOE / Yahoo Delayed Options Engine</span>
            {statusData?.lastError && (
              <span
                className="agx-pill"
                style={{
                  color: '#FF8A95',
                  borderColor: 'rgba(244,88,102,.35)',
                  background: 'rgba(244,88,102,.08)',
                }}
              >
                Warning: {statusData.lastError}
              </span>
            )}
            <span className="agx-spacer" />
            <button
              type="button"
              className="agx-btn"
              onClick={handleTogglePause}
              disabled={updateConfig.isPending}
            >
              {engineActive ? <Pause size={12} /> : <Play size={12} />}
              {engineActive ? 'Pause Scheduler' : 'Resume Scheduler'}
            </button>

            <button
              type="button"
              className="agx-btn"
              onClick={handleRunDiagnostics}
              disabled={runDiag.isPending}
            >
              <Activity size={12} className={runDiag.isPending ? 'agx-spin' : ''} />
              {runDiag.isPending ? 'Testing Feeds…' : 'Run Feed Diagnostics'}
            </button>

            <button
              type="button"
              className="agx-btn agx-btn-primary"
              onClick={() => handleSync(null)}
              disabled={engineRunning}
            >
              <RefreshCw size={12} className={engineRunning ? 'agx-spin' : ''} />
              {engineRunning ? 'Syncing…' : 'Sync All Enabled Now'}
            </button>
          </div>

          {diagReport && (
            <div className="agx-card-body" style={{ borderTop: '1px solid var(--line-soft)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="agx-label">
                  Live Upstream Diagnostics ({relativeTime(diagReport.checkedAt, nowMs)})
                </span>
                <button
                  type="button"
                  className="agx-btn agx-btn-sm"
                  onClick={() => setDiagReport(null)}
                >
                  Dismiss
                </button>
              </div>
              <div className="agx-diag-grid">
                {diagReport.checks.map((c) => (
                  <div key={c.id} className="agx-diag-item">
                    <div className="agx-diag-top">
                      <span>{c.label}</span>
                      <span
                        className="agx-pill"
                        style={{
                          color: c.ok ? '#18D49E' : '#F45866',
                          borderColor: c.ok ? 'rgba(24,212,158,.35)' : 'rgba(244,88,102,.35)',
                          background: c.ok ? 'rgba(24,212,158,.08)' : 'rgba(244,88,102,.08)',
                        }}
                      >
                        {c.ok ? `OK · ${c.latencyMs}ms` : 'FAIL'}
                      </span>
                    </div>
                    <div className="agx-diag-detail">{c.detail}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ============ PIPELINE SETTINGS & RETENTION (FULL WIDTH) ============ */}
        <section className="agx-card">
          <div className="agx-card-head">
            <span className="agx-card-title">Pipeline Settings &amp; Retention</span>
            <span className="agx-card-sub">
              Configure automated sync cadence, DTE horizon, strike band, and archive lifecycle
            </span>
            <span className="agx-spacer" />
            {configDirty && (
              <span
                className="agx-pill"
                style={{
                  color: '#E4B45A',
                  borderColor: 'rgba(228,180,90,.4)',
                  background: 'rgba(228,180,90,.09)',
                }}
              >
                Unsaved Changes
              </span>
            )}
          </div>

          <div className="agx-card-body">
            <div className="agx-config-grid">
              <div className="agx-field">
                <label className="agx-label" htmlFor="agx-cadence">Sync Cadence</label>
                <AdminDropdown
                  id="agx-cadence"
                  ariaLabel="Sync Cadence"
                  value={draftConfig.intervalMinutes}
                  options={CADENCE_OPTIONS}
                  onChange={(val) =>
                    setDraftConfig((p) => ({ ...p, intervalMinutes: Number(val) }))
                  }
                />
              </div>

              <div className="agx-field">
                <label className="agx-label" htmlFor="agx-dte">Max DTE Window</label>
                <AdminDropdown
                  id="agx-dte"
                  ariaLabel="Max DTE Window"
                  value={draftConfig.maxDteDays}
                  options={DTE_OPTIONS}
                  onChange={(val) =>
                    setDraftConfig((p) => ({ ...p, maxDteDays: Number(val) }))
                  }
                />
              </div>

              <div className="agx-field">
                <label className="agx-label" htmlFor="agx-band">Strike Band (±Spot)</label>
                <AdminDropdown
                  id="agx-band"
                  ariaLabel="Strike Band"
                  value={draftConfig.strikeBandPct}
                  options={BAND_OPTIONS}
                  onChange={(val) =>
                    setDraftConfig((p) => ({ ...p, strikeBandPct: Number(val) }))
                  }
                />
              </div>

              <div className="agx-field">
                <label className="agx-label" htmlFor="agx-ret">Archive Retention</label>
                <AdminDropdown
                  id="agx-ret"
                  ariaLabel="Archive Retention"
                  value={draftConfig.retentionDays}
                  options={RETENTION_OPTIONS}
                  onChange={(val) =>
                    setDraftConfig((p) => ({ ...p, retentionDays: Number(val) }))
                  }
                />
              </div>
            </div>

            <div className="agx-config-footer">
              <div className="agx-toggle-row">
                <div className="agx-toggle-text">
                  <b>US Market Hours Gate</b>
                  <span>Only auto-sync Mon–Fri 08:00–17:30 ET</span>
                </div>
                <PipelineSwitch
                  checked={draftConfig.marketHoursOnly}
                  ariaLabel="Toggle US Market Hours Gate"
                  showState
                  onChange={() =>
                    setDraftConfig((p) => ({ ...p, marketHoursOnly: !p.marketHoursOnly }))
                  }
                />
              </div>

              <div className="agx-config-actions">
                {configDirty && (
                  <button
                    type="button"
                    className="agx-btn"
                    onClick={handleResetDraft}
                    disabled={updateConfig.isPending}
                  >
                    <RotateCcw size={12} />
                    Revert
                  </button>
                )}

                <button
                  type="button"
                  className="agx-btn agx-btn-danger"
                  onClick={() => setPurgeConfirmOpen(true)}
                  disabled={purgeDays.isPending}
                  title="Purge old unlocked auto-synced rows older than retention policy"
                >
                  <Trash2 size={12} />
                  Purge Old
                </button>

                <button
                  type="button"
                  className="agx-btn agx-btn-primary"
                  onClick={handleSaveConfig}
                  disabled={!configDirty || updateConfig.isPending}
                >
                  <Save size={12} />
                  {updateConfig.isPending ? 'Saving…' : 'Save Settings'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ============ INSTRUMENT COVERAGE MATRIX (FULL WIDTH) ============ */}
        <section className="agx-card">
          <div className="agx-card-head">
            <Layers size={14} style={{ color: 'var(--accent)' }} />
            <span className="agx-card-title">Instrument Coverage Matrix</span>
            <span className="agx-card-sub">
              {draftConfig.enabledSymbols.length} of {GEX_SYMBOLS.length} tickers selected for automated sync
            </span>
            <span className="agx-spacer" />
            {!allSymbolsEnabled && (
              <button
                type="button"
                className="agx-btn agx-btn-sm"
                onClick={handleEnableAllSymbols}
              >
                Enable All {GEX_SYMBOLS.length}
              </button>
            )}
            {configDirty && (
              <button
                type="button"
                className="agx-btn agx-btn-sm agx-btn-primary"
                onClick={handleSaveConfig}
                disabled={updateConfig.isPending}
              >
                <Save size={11} />
                {updateConfig.isPending ? 'Saving…' : 'Save Coverage Changes'}
              </button>
            )}
          </div>

          {configDirty && (
            <div style={{ padding: '12px 18px 0' }}>
              <div className="agx-dirty-bar">
                <span>
                  Instrument toggles or pipeline settings have unsaved edits. Save changes to update the live scheduler.
                </span>
                <div style={{ display: 'inline-flex', gap: 8 }}>
                  <button
                    type="button"
                    className="agx-btn agx-btn-sm"
                    onClick={handleResetDraft}
                    disabled={updateConfig.isPending}
                  >
                    Revert
                  </button>
                  <button
                    type="button"
                    className="agx-btn agx-btn-sm agx-btn-primary"
                    onClick={handleSaveConfig}
                    disabled={updateConfig.isPending}
                  >
                    <Save size={11} />
                    Save &amp; Apply
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="agx-table-wrap">
            <table className="agx-table">
              <thead>
                <tr>
                  <th style={{ width: 120 }}>Status</th>
                  <th>Symbol</th>
                  <th>Feed Source</th>
                  <th>Stored</th>
                  <th>Latest Date</th>
                  <th className="right">Spot (Put Wall / Call Wall)</th>
                  <th className="right">Sync Now</th>
                </tr>
              </thead>
              <tbody>
                {GEX_SYMBOLS.map((sym) => {
                  const m = GEX_SYMBOL_META[sym];
                  const enabled = draftConfig.enabledSymbols.includes(sym);
                  const st = symbolStats[sym] || {};
                  return (
                    <tr key={sym} className={enabled ? '' : 'is-dim'}>
                      <td>
                        <PipelineSwitch
                          size="sm"
                          checked={enabled}
                          showState
                          ariaLabel={`Toggle ${sym} automated sync`}
                          onChange={() => handleToggleSymbol(sym)}
                        />
                      </td>
                      <td className="agx-dim-cell">
                        <span
                          className="agx-pill"
                          style={{
                            color: m.color,
                            borderColor: `${m.color}55`,
                            background: `${m.color}15`,
                          }}
                        >
                          {sym}
                        </span>
                      </td>
                      <td className="agx-dim-cell" style={{ color: '#949CAB', fontSize: 11 }}>
                        {m.cboeTicker}
                        {m.futuresYahoo ? ` → ${m.futuresYahoo}` : ''}
                      </td>
                      <td className="agx-dim-cell">{st.count || 0}d</td>
                      <td className="agx-dim-cell" style={{ color: '#949CAB' }}>
                        {st.latestDate ? formatDate(st.latestDate) : '—'}
                      </td>
                      <td className="right agx-dim-cell" style={{ fontSize: 11 }}>
                        {st.summary?.scaledSpot
                          ? `${fmt(st.summary.scaledSpot)} (${fmt(st.summary.putWall)} / ${fmt(st.summary.callWall)})`
                          : '—'}
                      </td>
                      <td className="right">
                        <button
                          type="button"
                          className="agx-icon-btn"
                          title={`Sync ${sym} immediately`}
                          disabled={syncNow.isPending}
                          onClick={() => handleSync(sym)}
                        >
                          <RefreshCw size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* ============ STORED HISTORY ARCHIVE & GOVERNANCE TABLE ============ */}
        <section className="agx-card">
          <div className="agx-card-head">
            <Database size={14} style={{ color: 'var(--accent)' }} />
            <span className="agx-card-title">Stored Days Archive &amp; Governance</span>
            <span className="agx-card-sub">
              {archiveDays.length} {archiveDays.length === 1 ? 'record' : 'records'} shown
            </span>
            <span className="agx-spacer" />
            <button
              type="button"
              className="agx-btn"
              onClick={() => setDownloadOpen(true)}
            >
              <Download size={12} />
              Export Archive
            </button>
          </div>

          <div className="agx-toolbar">
            <label className="agx-search">
              <Search size={13} />
              <input
                type="text"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Search YYYY-MM-DD…"
              />
            </label>

            <div className="agx-toolbar-select">
              <AdminDropdown
                ariaLabel="Filter archive symbol"
                value={filterSymbol}
                options={symbolFilterOptions}
                onChange={(val) => setFilterSymbol(String(val))}
              />
            </div>

            <div className="agx-toolbar-select-wide">
              <AdminDropdown
                ariaLabel="Filter lock status"
                value={filterLocked}
                options={LOCK_FILTER_OPTIONS}
                onChange={(val) => setFilterLocked(String(val))}
              />
            </div>
          </div>

          <div className="agx-table-wrap">
            {archiveLoading ? (
              <div style={{ padding: 48, textAlign: 'center', color: 'var(--ink-2)' }} className="agx-mono">
                Loading stored GEX archive…
              </div>
            ) : archiveDays.length === 0 ? (
              <div style={{ padding: 48, textAlign: 'center', color: 'var(--ink-3)' }} className="agx-mono">
                No archived GEX snapshots match your filter. Click <b>Sync All Enabled Now</b> above to populate today&apos;s chain.
              </div>
            ) : (
              <table className="agx-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Symbol</th>
                    <th>Feed Provider</th>
                    <th className="right">Spot</th>
                    <th className="right">Zero Flip</th>
                    <th className="right">Walls (Put / Call)</th>
                    <th className="right">Flow</th>
                    <th>Protection</th>
                    <th>Updated</th>
                    <th className="right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {archiveDays.map((row) => {
                    const m = GEX_SYMBOL_META[row.symbol] || { color: '#4DA6FF' };
                    const sum = row.summary || {};
                    const isYahoo = row.sourceProvider === 'yahoo_options';
                    return (
                      <tr key={`${row.symbol}:${row.date}`}>
                        <td style={{ fontWeight: 700 }}>{formatDate(row.date)}</td>
                        <td>
                          <span
                            className="agx-pill"
                            style={{
                              color: m.color,
                              borderColor: `${m.color}55`,
                              background: `${m.color}15`,
                            }}
                          >
                            {row.symbol}
                          </span>
                        </td>
                        <td>
                          <span style={{ color: isYahoo ? '#E4B45A' : '#18D49E' }}>
                            {row.sourceType === 'manual'
                              ? 'Admin Edited'
                              : isYahoo
                                ? 'Yahoo Fallback'
                                : 'CBOE 15m'}
                          </span>
                        </td>
                        <td className="right">{fmt(sum.scaledSpot ?? row.spotPrice)}</td>
                        <td className="right" style={{ color: '#E4B45A' }}>
                          {fmt(sum.zeroGamma)}
                        </td>
                        <td className="right">
                          {sum.putWall || sum.callWall
                            ? `${fmt(sum.putWall)} / ${fmt(sum.callWall)}`
                            : `${row.levelCount} lvls`}
                        </td>
                        <td className="right" style={{ color: '#4DA6FF' }}>
                          {row.flowCount || 0}
                        </td>
                        <td>
                          <span
                            className="agx-pill"
                            style={{
                              color: row.isLocked ? '#E4B45A' : '#949CAB',
                              borderColor: row.isLocked ? 'rgba(228,180,90,.4)' : 'rgba(255,255,255,.12)',
                              background: row.isLocked ? 'rgba(228,180,90,.1)' : 'transparent',
                            }}
                          >
                            {row.isLocked ? <Lock size={10} /> : <Unlock size={10} />}
                            {row.isLocked ? 'Locked' : 'Auto'}
                          </span>
                        </td>
                        <td style={{ color: '#949CAB' }}>
                          {relativeTime(row.uploadedAt, nowMs)}
                        </td>
                        <td className="right">
                          <div style={{ display: 'inline-flex', gap: 5 }}>
                            <button
                              type="button"
                              className="agx-icon-btn"
                              title="Inspect & fine-tune levels"
                              onClick={() => setEditTarget(row)}
                            >
                              <Pencil size={12} />
                            </button>
                            <button
                              type="button"
                              className="agx-icon-btn"
                              title={row.isLocked ? 'Unlock day so auto-sync can update' : 'Lock day against auto-overwrite'}
                              disabled={toggleLock.isPending}
                              onClick={() => handleToggleLock(row)}
                            >
                              {row.isLocked ? <Unlock size={12} /> : <Lock size={12} />}
                            </button>
                            <button
                              type="button"
                              className="agx-icon-btn is-danger"
                              disabled={!isSuper || removeDay.isPending}
                              title={isSuper ? 'Delete archived day' : 'Superadmin only'}
                              onClick={() => setDeleteTarget(row)}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* Inspect & Fine-Tune Modal */}
      <EditGexModal
        isOpen={!!editTarget}
        gexDay={editTarget}
        onClose={() => setEditTarget(null)}
      />

      {/* Delete Day Confirmation */}
      <Alert
        isOpen={!!deleteTarget}
        type="confirm"
        title={`Delete ${deleteTarget?.symbol} snapshot?`}
        message={
          deleteTarget
            ? `Permanently delete ${deleteTarget.symbol} GEX levels & options analytics for ${formatDate(deleteTarget.date)}?`
            : ''
        }
        confirmText="Delete Snapshot"
        cancelText="Cancel"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Purge Confirmation */}
      <Alert
        isOpen={purgeConfirmOpen}
        type="confirm"
        title="Purge old unlocked GEX rows?"
        message={`Delete all unlocked auto-synced rows older than ${draftConfig.retentionDays > 0 ? draftConfig.retentionDays : 365} days? Locked or admin-edited snapshots are always preserved.`}
        confirmText="Run Purge"
        cancelText="Cancel"
        onConfirm={handleConfirmPurge}
        onCancel={() => setPurgeConfirmOpen(false)}
      />

      {/* Export Modal */}
      {downloadOpen && (
        <Portal>
          <div
            className="agx-dl-overlay"
            onClick={(e) => {
              if (e.target === e.currentTarget && !downloading) setDownloadOpen(false);
            }}
          >
            <div className="agx-dl-modal" role="dialog" aria-modal="true">
              <div className="agx-dl-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <Download size={15} style={{ color: 'var(--accent)' }} />
                  Export GEX Archive
                </span>
                <button
                  type="button"
                  className="agx-icon-btn"
                  onClick={() => setDownloadOpen(false)}
                  disabled={downloading}
                >
                  <X size={13} />
                </button>
              </div>
              <div className="agx-dl-body">
                <div>
                  <span className="agx-label">Scope</span>
                  <div className="agx-dl-grid" style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className={`agx-dl-opt${downloadScope === 'all' ? ' is-active' : ''}`}
                      onClick={() => setDownloadScope('all')}
                    >
                      <Layers size={14} />
                      <span>All Symbols</span>
                    </button>
                    <button
                      type="button"
                      className={`agx-dl-opt${downloadScope === 'symbol' ? ' is-active' : ''}`}
                      onClick={() => setDownloadScope('symbol')}
                    >
                      <ShieldAlert size={14} />
                      <span>{filterSymbol === 'ALL' ? 'NQ Only' : `${filterSymbol} Only`}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <span className="agx-label">Format</span>
                  <div className="agx-dl-grid" style={{ marginTop: 6, gridTemplateColumns: '1fr' }}>
                    <button
                      type="button"
                      className={`agx-dl-opt${downloadFormat === 'json' ? ' is-active' : ''}`}
                      onClick={() => setDownloadFormat('json')}
                    >
                      <FileJson size={14} />
                      <span>JSON (Full levels &amp; metadata)</span>
                    </button>
                    <button
                      type="button"
                      className={`agx-dl-opt${downloadFormat === 'csv' ? ' is-active' : ''}`}
                      onClick={() => setDownloadFormat('csv')}
                    >
                      <FileSpreadsheet size={14} />
                      <span>CSV (Spreadsheet level rows)</span>
                    </button>
                    <button
                      type="button"
                      className={`agx-dl-opt${downloadFormat === 'text' ? ' is-active' : ''}`}
                      onClick={() => setDownloadFormat('text')}
                    >
                      <FileText size={14} />
                      <span>TradingView Pipe-String (.txt)</span>
                    </button>
                  </div>
                </div>
              </div>
              <div className="agx-dl-foot">
                <button
                  type="button"
                  className="agx-btn"
                  onClick={() => setDownloadOpen(false)}
                  disabled={downloading}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="agx-btn agx-btn-primary"
                  onClick={handleDownload}
                  disabled={downloading}
                >
                  <CheckCircle2 size={12} />
                  {downloading ? 'Preparing…' : 'Download'}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </>
  );
}