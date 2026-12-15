import { useState, useCallback, useMemo, useEffect } from 'react';
import {
  Activity,
  CheckCircle2,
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

const CSS = `
  .agx-root {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;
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
    border-radius: 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    overflow: hidden;
  }
  .agx-card-head {
    padding: 13px 16px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .agx-card-title { font-size: 13.5px; font-weight: 700; color: var(--ink-1); }
  .agx-card-sub {
    font-family: var(--mono); font-size: 11px; color: var(--ink-2);
  }
  .agx-spacer { flex: 1; }
  .agx-card-body { padding: 16px; display: flex; flex-direction: column; gap: 14px; }

  /* Top KPI Bar */
  .agx-kpis {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
  }
  .agx-kpi {
    padding: 13px 15px;
    border-radius: 12px;
    background: var(--panel);
    border: 1px solid var(--line);
    display: flex; flex-direction: column; gap: 5px;
  }
  .agx-kpi-k {
    display: flex; align-items: center; justify-content: space-between;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3);
  }
  .agx-kpi-v {
    font-family: var(--mono); font-size: 18px; font-weight: 700;
    color: var(--ink-1); font-variant-numeric: tabular-nums;
  }
  .agx-kpi-s {
    font-family: var(--mono); font-size: 10.5px; color: var(--ink-2);
  }

  /* Buttons */
  .agx-btn {
    display: inline-flex; align-items: center; gap: 7px;
    height: 36px; padding: 0 13px; border-radius: 9px;
    border: 1px solid var(--line); background: rgba(255,255,255,.03);
    color: var(--ink-1); cursor: pointer;
    font-family: var(--mono); font-size: 11px; font-weight: 600;
    white-space: nowrap;
    transition: border-color .15s, background .15s, color .15s;
  }
  .agx-btn:hover:not(:disabled) {
    border-color: rgba(255,255,255,.22); background: rgba(255,255,255,.06);
  }
  .agx-btn:disabled { opacity: .45; cursor: not-allowed; }
  .agx-btn-primary {
    border: 0;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700;
  }
  .agx-btn-primary:hover:not(:disabled) { filter: brightness(1.07); }
  .agx-btn-danger {
    color: #FF8A95; border-color: rgba(244,88,102,.32); background: rgba(244,88,102,.08);
  }
  .agx-btn-danger:hover:not(:disabled) {
    border-color: #F45866; background: rgba(244,88,102,.15);
  }

  /* Controls & Form */
  .agx-split {
    display: grid;
    grid-template-columns: 380px minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
  .agx-form-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .agx-field { display: flex; flex-direction: column; gap: 6px; }
  .agx-field.is-full { grid-column: 1 / -1; }
  .agx-label {
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: var(--ink-3);
  }
  .agx-select, .agx-input {
    height: 36px; padding: 0 11px;
    border-radius: 8px; border: 1px solid var(--line);
    background: #08090D; color: var(--ink-1);
    font-family: var(--mono); font-size: 11.5px; outline: none;
  }
  .agx-select:focus, .agx-input:focus { border-color: var(--accent); }

  .agx-toggle-row {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 10px 12px; border-radius: 9px;
    background: #0B0D12; border: 1px solid var(--line-soft);
  }
  .agx-toggle-text b { display: block; font-size: 12px; color: var(--ink-1); }
  .agx-toggle-text span { display: block; font-size: 11px; color: var(--ink-2); margin-top: 2px; }

  .agx-switch {
    position: relative; width: 42px; height: 22px; border-radius: 999px;
    border: 1px solid var(--line); background: #1B202C;
    cursor: pointer; flex-shrink: 0; transition: background .15s;
  }
  .agx-switch.is-on { background: #18D49E; border-color: #18D49E; }
  .agx-switch::after {
    content: ''; position: absolute; top: 2px; left: 2px;
    width: 16px; height: 16px; border-radius: 50%; background: #fff;
    transition: transform .15s;
  }
  .agx-switch.is-on::after { transform: translateX(20px); }

  /* Tables */
  .agx-table {
    width: 100%; border-collapse: collapse;
    font-family: var(--mono); font-size: 11.5px; font-variant-numeric: tabular-nums;
  }
  .agx-table th {
    padding: 10px 12px; text-align: left;
    font-size: 10px; font-weight: 700; letter-spacing: .07em;
    text-transform: uppercase; color: var(--ink-3);
    background: rgba(0,0,0,.22); border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  .agx-table th.right, .agx-table td.right { text-align: right; }
  .agx-table td {
    padding: 10px 12px; border-bottom: 1px solid var(--line-soft);
    color: var(--ink-1); vertical-align: middle; white-space: nowrap;
  }
  .agx-table tr:hover td { background: rgba(255,255,255,.02); }

  .agx-pill {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 2px 8px; border-radius: 5px; border: 1px solid;
    font-family: var(--mono); font-size: 10px; font-weight: 700;
    white-space: nowrap;
  }
  .agx-icon-btn {
    width: 28px; height: 28px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 7px; border: 1px solid var(--line);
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
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 10px;
  }
  .agx-diag-item {
    padding: 11px 12px; border-radius: 9px;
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
    padding: 11px 16px; border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
    background: rgba(0,0,0,.18);
  }
  .agx-search {
    display: flex; align-items: center; gap: 7px;
    height: 34px; padding: 0 10px; border-radius: 8px;
    border: 1px solid var(--line); background: #08090D; color: var(--ink-3);
    min-width: 190px;
  }
  .agx-search input {
    background: transparent; border: 0; outline: 0; color: var(--ink-1);
    font-family: var(--mono); font-size: 11.5px; width: 100%;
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

  @media (max-width: 1180px) {
    .agx-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .agx-split { grid-template-columns: 1fr; }
  }
  @media (max-width: 560px) {
    .agx-kpis { grid-template-columns: 1fr; }
    .agx-form-grid { grid-template-columns: 1fr; }
  }
`;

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
                  className="agx-btn"
                  style={{ height: 26, padding: '0 8px', fontSize: 10 }}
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

        {/* ============ PIPELINE CONFIG + INSTRUMENT COVERAGE MATRIX ============ */}
        <div className="agx-split">
          <section className="agx-card">
            <div className="agx-card-head">
              <span className="agx-card-title">Pipeline Settings &amp; Retention</span>
              <span className="agx-spacer" />
              {configDirty && (
                <span className="agx-pill" style={{ color: '#E4B45A', borderColor: 'rgba(228,180,90,.4)' }}>
                  Unsaved
                </span>
              )}
            </div>
            <div className="agx-card-body">
              <div className="agx-form-grid">
                <div className="agx-field">
                  <label className="agx-label" htmlFor="agx-cadence">Sync Cadence</label>
                  <select
                    id="agx-cadence"
                    className="agx-select"
                    value={draftConfig.intervalMinutes}
                    onChange={(e) =>
                      setDraftConfig((p) => ({ ...p, intervalMinutes: Number(e.target.value) }))
                    }
                  >
                    <option value={5}>Every 5 min</option>
                    <option value={15}>Every 15 min (Recommended)</option>
                    <option value={30}>Every 30 min</option>
                    <option value={60}>Every 60 min</option>
                  </select>
                </div>

                <div className="agx-field">
                  <label className="agx-label" htmlFor="agx-dte">Max DTE Window</label>
                  <select
                    id="agx-dte"
                    className="agx-select"
                    value={draftConfig.maxDteDays}
                    onChange={(e) =>
                      setDraftConfig((p) => ({ ...p, maxDteDays: Number(e.target.value) }))
                    }
                  >
                    <option value={14}>14 DTE</option>
                    <option value={30}>30 DTE</option>
                    <option value={45}>45 DTE (Standard)</option>
                    <option value={60}>60 DTE</option>
                    <option value={90}>90 DTE</option>
                  </select>
                </div>

                <div className="agx-field">
                  <label className="agx-label" htmlFor="agx-band">Strike Band (±Spot)</label>
                  <select
                    id="agx-band"
                    className="agx-select"
                    value={draftConfig.strikeBandPct}
                    onChange={(e) =>
                      setDraftConfig((p) => ({ ...p, strikeBandPct: Number(e.target.value) }))
                    }
                  >
                    <option value={10}>±10%</option>
                    <option value={15}>±15% (Standard)</option>
                    <option value={20}>±20%</option>
                    <option value={25}>±25%</option>
                  </select>
                </div>

                <div className="agx-field">
                  <label className="agx-label" htmlFor="agx-ret">Archive Retention</label>
                  <select
                    id="agx-ret"
                    className="agx-select"
                    value={draftConfig.retentionDays}
                    onChange={(e) =>
                      setDraftConfig((p) => ({ ...p, retentionDays: Number(e.target.value) }))
                    }
                  >
                    <option value={90}>90 Days</option>
                    <option value={180}>180 Days</option>
                    <option value={365}>365 Days (1 Year)</option>
                    <option value={0}>Keep Forever</option>
                  </select>
                </div>
              </div>

              <div className="agx-toggle-row">
                <div className="agx-toggle-text">
                  <b>US Market Hours Gate</b>
                  <span>Only auto-sync Mon–Fri 08:00–17:30 ET</span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draftConfig.marketHoursOnly}
                  className={`agx-switch${draftConfig.marketHoursOnly ? ' is-on' : ''}`}
                  onClick={() =>
                    setDraftConfig((p) => ({ ...p, marketHoursOnly: !p.marketHoursOnly }))
                  }
                />
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="agx-btn agx-btn-primary"
                  style={{ flex: 1, justifyContent: 'center' }}
                  onClick={handleSaveConfig}
                  disabled={!configDirty || updateConfig.isPending}
                >
                  <Save size={12} />
                  {updateConfig.isPending ? 'Saving…' : 'Save Settings'}
                </button>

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
              </div>
            </div>
          </section>

          {/* Instrument Coverage Matrix */}
          <section className="agx-card">
            <div className="agx-card-head">
              <Layers size={14} style={{ color: 'var(--accent)' }} />
              <span className="agx-card-title">Instrument Coverage Matrix</span>
              <span className="agx-card-sub">
                Toggle free CBOE delayed tickers &amp; save settings to apply
              </span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="agx-table">
                <thead>
                  <tr>
                    <th>Active</th>
                    <th>Symbol</th>
                    <th>Feed Source</th>
                    <th>Stored</th>
                    <th>Latest Date</th>
                    <th className="right">Spot / Walls</th>
                    <th className="right">Sync</th>
                  </tr>
                </thead>
                <tbody>
                  {GEX_SYMBOLS.map((sym) => {
                    const m = GEX_SYMBOL_META[sym];
                    const enabled = draftConfig.enabledSymbols.includes(sym);
                    const st = symbolStats[sym] || {};
                    return (
                      <tr key={sym}>
                        <td>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            aria-label={`Toggle ${sym}`}
                            className={`agx-switch${enabled ? ' is-on' : ''}`}
                            style={{ width: 36, height: 20 }}
                            onClick={() => handleToggleSymbol(sym)}
                          />
                        </td>
                        <td>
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
                        <td style={{ color: '#949CAB', fontSize: 10.5 }}>
                          {m.cboeTicker}
                          {m.futuresYahoo ? ` → ${m.futuresYahoo}` : ''}
                        </td>
                        <td>{st.count || 0}d</td>
                        <td style={{ color: '#949CAB' }}>
                          {st.latestDate ? formatDate(st.latestDate) : '—'}
                        </td>
                        <td className="right" style={{ fontSize: 10.5 }}>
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
        </div>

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

            <select
              className="agx-select"
              value={filterSymbol}
              onChange={(e) => setFilterSymbol(e.target.value)}
              aria-label="Filter archive symbol"
            >
              <option value="ALL">All Symbols</option>
              {GEX_SYMBOLS.map((sym) => (
                <option key={sym} value={sym}>
                  {sym} ({symbolStats[sym]?.count || 0}d)
                </option>
              ))}
            </select>

            <select
              className="agx-select"
              value={filterLocked}
              onChange={(e) => setFilterLocked(e.target.value)}
              aria-label="Filter lock status"
            >
              <option value="all">All Lock States</option>
              <option value="unlocked">Unlocked (Auto-Managed)</option>
              <option value="locked">Locked (Protected)</option>
            </select>
          </div>

          <div style={{ overflowX: 'auto' }}>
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