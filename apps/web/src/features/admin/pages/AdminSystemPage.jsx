import { Activity, Database, Cpu, HardDrive, Radio, Clock } from 'lucide-react';

import { useAdminHealth, useAdminStats } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';

const CSS = `
  .asy-root { display: flex; flex-direction: column; gap: 18px; }

  .asy-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    gap: 14px;
  }
  .asy-tile {
    padding: 18px 20px;
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    display: flex; flex-direction: column; gap: 12px;
  }
  .asy-tile-head {
    display: flex; align-items: center; gap: 10px;
  }
  .asy-tile-icon {
    width: 36px; height: 36px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 10px;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
    color: var(--accent);
    flex-shrink: 0;
  }
  .asy-tile-icon.ok  { color: #18D49E; background: rgba(24,212,158,.10); border-color: rgba(24,212,158,.30); }
  .asy-tile-icon.bad { color: #F45866; background: rgba(244,88,102,.10); border-color: rgba(244,88,102,.30); }

  .asy-tile-title {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase;
    color: #5B6474;
  }
  .asy-tile-value {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(22px * var(--font-scale, 1)); font-weight: 700;
    color: #EEF0F5; letter-spacing: -.01em;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
  }
  .asy-tile-value.ok  { color: #18D49E; }
  .asy-tile-value.bad { color: #F45866; }

  .asy-kv {
    display: grid;
    grid-template-columns: 120px 1fr;
    gap: 6px 14px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-variant-numeric: tabular-nums;
  }
  .asy-kv dt { color: #5B6474; }
  .asy-kv dd { color: #EEF0F5; margin: 0; word-break: break-all; }

  .asy-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  .spin { animation: asySpin 1s linear infinite; }
  @keyframes asySpin { to { transform: rotate(360deg); } }
  :root[data-density="compact"] .asy-root { gap: 12px; }
  :root[data-density="compact"] .asy-grid { gap: 10px; }
  :root[data-density="compact"] .asy-tile { padding: 13px 15px; gap: 9px; }
  :root[data-density="compact"] .asy-tile-icon { width: 30px; height: 30px; border-radius: 8px; }
  :root[data-density="compact"] .asy-kv { gap: 4px 10px; }
  :root[data-motion="reduced"] .spin { animation: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .spin { animation: none !important; }
  }
`;

function fmtUptime(seconds) {
  if (!seconds) return '—';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

export default function AdminSystemPage() {
  const { data: health, isLoading } = useAdminHealth();
  const { data: stats } = useAdminStats();

  useAdminPageHeader({
    eyebrow: 'System',
    title: 'System health',
    subtitle: 'Live diagnostics · auto-refreshes every 30s',
  });

  if (isLoading) return <div className="asy-loading">Loading system health…</div>;

  const dbOk = health?.database?.ok;
  const overallOk = health?.status === 'ok';

  return (
    <>
      <style>{CSS}</style>
      <div className="asy-root">
        <div className="asy-grid">
          <div className="asy-tile">
            <div className="asy-tile-head">
              <span className={`asy-tile-icon ${overallOk ? 'ok' : 'bad'}`}>
                <Activity size={16} />
              </span>
              <span className="asy-tile-title">Overall status</span>
            </div>
            <span className={`asy-tile-value ${overallOk ? 'ok' : 'bad'}`}>
              {overallOk ? 'All systems' : 'Degraded'}
            </span>
          </div>

          <div className="asy-tile">
            <div className="asy-tile-head">
              <span className="asy-tile-icon">
                <Clock size={16} />
              </span>
              <span className="asy-tile-title">Process uptime</span>
            </div>
            <span className="asy-tile-value">{fmtUptime(health?.uptimeSeconds)}</span>
          </div>

          <div className="asy-tile">
            <div className="asy-tile-head">
              <span className={`asy-tile-icon ${dbOk ? 'ok' : 'bad'}`}>
                <Database size={16} />
              </span>
              <span className="asy-tile-title">Database</span>
            </div>
            <span className={`asy-tile-value ${dbOk ? 'ok' : 'bad'}`}>
              {dbOk ? 'Connected' : 'Down'}
            </span>
            <span className="asy-tile-title" style={{ letterSpacing: 0, textTransform: 'none' }}>
              Latency: {health?.database?.latencyMs ?? '—'} ms
            </span>
          </div>

          <div className="asy-tile">
            <div className="asy-tile-head">
              <span className="asy-tile-icon">
                <Radio size={16} />
              </span>
              <span className="asy-tile-title">SSE streams</span>
            </div>
            <span className="asy-tile-value">{health?.sse?.totalClients ?? 0}</span>
          </div>
        </div>

        <div className="asy-tile">
          <div className="asy-tile-head">
            <span className="asy-tile-icon">
              <Cpu size={16} />
            </span>
            <span className="asy-tile-title">Memory</span>
          </div>
          <dl className="asy-kv">
            <dt>RSS</dt>         <dd>{health?.memory?.rssMb} MB</dd>
            <dt>Heap used</dt>   <dd>{health?.memory?.heapUsedMb} MB</dd>
            <dt>Heap total</dt>  <dd>{health?.memory?.heapTotalMb} MB</dd>
            <dt>Node</dt>        <dd>{health?.nodeVersion}</dd>
          </dl>
        </div>

        <div className="asy-tile">
          <div className="asy-tile-head">
            <span className="asy-tile-icon">
              <HardDrive size={16} />
            </span>
            <span className="asy-tile-title">Data counts</span>
          </div>
          <dl className="asy-kv">
            <dt>Users</dt>       <dd>{stats?.users?.total ?? '—'}</dd>
            <dt>Verified</dt>    <dd>{stats?.users?.verified ?? '—'}</dd>
            <dt>Banned</dt>      <dd>{stats?.users?.banned ?? '—'}</dd>
            <dt>Accounts</dt>    <dd>{stats?.accounts?.total ?? '—'}</dd>
            <dt>Trades</dt>      <dd>{stats?.trades?.total ?? '—'}</dd>
          </dl>
        </div>
      </div>
    </>
  );
}