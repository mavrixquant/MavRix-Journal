import { useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  Wallet,
  TrendingUp,
  AlertTriangle,
  SlidersHorizontal,
} from 'lucide-react';

import {
  useAdminMe,
  useAdminStats,
  useAdminHealth,
  useApiVersion,
  useAdminPageControls,
} from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';
import StatCard from '../components/StatCard';

const CSS = `
  .admin-dash-root { display: flex; flex-direction: column; gap: 22px; }
  .admin-dash-kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 14px;
  }
  .admin-dash-panel {
    position: relative;
    border-radius: 16px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.08);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .admin-dash-panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 18px 11px;
    border-bottom: 1px solid rgba(255,255,255,.05);
  }
  .admin-dash-panel-title { font-size: calc(13px * var(--font-scale, 1)); font-weight: 700; color: #EEF0F5; }
  .admin-dash-panel-note {
    font-family: 'JetBrains Mono', monospace;
    font-size: calc(10px * var(--font-scale, 1)); letter-spacing: .06em;
    text-transform: uppercase; color: var(--accent); opacity: .85;
  }
  .admin-dash-panel-body { padding: 16px 18px; }

  .admin-dash-chart-container {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    height: 220px;
    gap: 4px;
    padding-bottom: 24px;
    border-bottom: 1px solid rgba(255,255,255,.1);
    position: relative;
  }
  .admin-dash-chart-bar-wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    align-items: center;
    height: 100%;
    position: relative;
    min-width: 0;
  }
  .admin-dash-chart-bar {
    width: 100%;
    max-width: 24px;
    background: var(--accent);
    border-radius: 4px 4px 0 0;
    transition: height .3s cubic-bezier(0.16, 1, 0.3, 1);
    position: relative;
  }
  .admin-dash-chart-bar:hover { background: var(--accent-2); }
  .admin-dash-chart-label {
    position: absolute;
    bottom: -24px;
    font-family: 'JetBrains Mono', monospace;
    font-size: calc(9px * var(--font-scale, 1));
    color: #949CAB;
    transform: rotate(-45deg);
    transform-origin: top left;
    white-space: nowrap;
  }
  .admin-dash-chart-tooltip {
    position: absolute;
    top: -30px;
    background: #101217;
    border: 1px solid rgba(255,255,255,.1);
    padding: 4px 8px;
    border-radius: 6px;
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: calc(10px * var(--font-scale, 1));
    color: #EEF0F5;
    opacity: 0;
    pointer-events: none;
    transition: opacity .2s;
    white-space: nowrap;
    z-index: 10;
  }
  .admin-dash-chart-bar-wrap:hover .admin-dash-chart-tooltip { opacity: 1; }

  .admin-dash-health-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
  }
  .admin-dash-health-item {
    display: flex; flex-direction: column; gap: 3px;
    padding: 12px 14px; border-radius: 10px;
    background: rgba(255,255,255,.02);
    border: 1px solid rgba(255,255,255,.05);
  }
  .admin-dash-health-label {
    font-family: 'JetBrains Mono', monospace;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase; color: #5B6474;
  }
  .admin-dash-health-value {
    font-family: 'JetBrains Mono', monospace;
    font-variant-numeric: tabular-nums;
    font-size: calc(15px * var(--font-scale, 1)); font-weight: 700; color: #EEF0F5;
  }
  .admin-dash-health-value.is-ok { color: #18D49E; }
  .admin-dash-health-value.is-bad { color: #F45866; }
  .admin-dash-loading {
    padding: 60px 20px; text-align: center; color: #949CAB;
    font-family: 'JetBrains Mono', monospace; font-size: calc(12.5px * var(--font-scale, 1));
  }
  .admin-dash-error {
    padding: 24px 20px; text-align: center;
    color: #F45866;
    background: rgba(244,88,102,.06);
    border: 1px solid rgba(244,88,102,.28);
    border-radius: 10px;
    font-family: 'JetBrains Mono', monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  :root[data-density="compact"] .admin-dash-root { gap: 15px; }
  :root[data-density="compact"] .admin-dash-kpi-grid { gap: 10px; }
  :root[data-density="compact"] .admin-dash-panel-head { padding: 10px 14px 9px; }
  :root[data-density="compact"] .admin-dash-panel-body { padding: 12px 14px; }
  :root[data-density="compact"] .admin-dash-health-item { padding: 9px 11px; }
  :root[data-motion="reduced"] .admin-dash-chart-bar,
  :root[data-motion="reduced"] .admin-dash-chart-tooltip { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .admin-dash-chart-bar,
    :root:not([data-reduce-motion="off"]) .admin-dash-chart-tooltip { transition: none !important; }
  }
`;

function safeNum(v, fallback = '—') {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function CustomBarChart({ data }) {
  const maxCount = Math.max(...data.map((d) => d.count), 1);

  return (
    <div className="admin-dash-chart-container">
      {data.map((d, i) => {
        const heightPct = Math.max((d.count / maxCount) * 100, 1);
        const dateLabel = d.date ? d.date.slice(5) : '';
        return (
          <div key={i} className="admin-dash-chart-bar-wrap">
            <div className="admin-dash-chart-tooltip">
              {d.date}: {d.count} signups
            </div>
            <div className="admin-dash-chart-bar" style={{ height: `${heightPct}%` }} />
            <span className="admin-dash-chart-label">{dateLabel}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminDashboardPage() {
  const meQuery     = useAdminMe();
  const statsQuery  = useAdminStats();
  const healthQuery = useAdminHealth();
  const apiVersionQuery = useApiVersion();
  const pageControlsQuery = useAdminPageControls();

  const me     = meQuery.data;
  const stats  = statsQuery.data;
  const health = healthQuery.data;
  const apiVersion = apiVersionQuery.data;
  const pageGovernance = pageControlsQuery.data;
  const statsLoading = statsQuery.isLoading;

  useAdminPageHeader({
    eyebrow: 'Control Panel',
    title: me?.firstName ? `Welcome back, ${me.firstName}` : 'Welcome back',
    subtitle: 'Global overview across all users, accounts, and trades',
  });

  useEffect(() => {
    console.info('[AdminDashboardPage] mounted. Stats loading:', statsQuery.isLoading);
  }, [statsQuery.isLoading]);

  const uptimeText = useMemo(() => {
    const s = health?.uptimeSeconds;
    if (!s || typeof s !== 'number') return '—';
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
  }, [health]);

  const signupData = Array.isArray(stats?.signups) ? stats.signups : null;

  return (
    <>
      <style>{CSS}</style>
      <div className="admin-dash-root">
        {(() => {
          const siteOn = !!pageGovernance?.siteMaintenance?.enabled;
          const lockedPages = Object.entries(pageGovernance?.pageControls || {}).filter(
            ([, rule]) => rule?.status && rule.status !== 'live'
          );
          const restrictedVisibility = Object.entries(pageGovernance?.pageControls || {}).filter(
            ([, rule]) => rule?.visibility === 'admin' || rule?.visibility === 'allowlist'
          );
          if (!siteOn && lockedPages.length === 0 && restrictedVisibility.length === 0) {
            return null;
          }
          return (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                padding: '12px 16px',
                borderRadius: 12,
                background: siteOn
                  ? 'rgba(244,88,102,.08)'
                  : 'color-mix(in srgb, var(--accent) 8%, rgba(16,18,23,.9))',
                border: siteOn
                  ? '1px solid rgba(244,88,102,.32)'
                  : '1px solid color-mix(in srgb, var(--accent) 30%, transparent)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <SlidersHorizontal
                  size={16}
                  style={{ color: siteOn ? '#F45866' : 'var(--accent)', flexShrink: 0 }}
                />
                <div
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: 11.5,
                    color: '#EEF0F5',
                  }}
                >
                  {siteOn ? (
                    <span>
                      <strong>Emergency Site Maintenance is ACTIVE</strong>
                      {lockedPages.length > 0
                        ? ` · ${lockedPages.length} page rule(s) non-live`
                        : ''}
                    </span>
                  ) : (
                    <span>
                      <strong>{lockedPages.length}</strong> locked / in-dev page(s)
                      {restrictedVisibility.length > 0
                        ? ` · ${restrictedVisibility.length} audience-restricted`
                        : ''}
                    </span>
                  )}
                </div>
              </div>
              <Link
                to="/admin/page-controls"
                style={{
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 11,
                  fontWeight: 700,
                  color: siteOn ? '#FF8A95' : 'var(--accent)',
                  textDecoration: 'none',
                }}
              >
                Manage Page Controls →
              </Link>
            </div>
          );
        })()}

        {statsQuery.isError && (
          <div className="admin-dash-error">
            <AlertTriangle size={18} />
            <span>Failed to load stats: {statsQuery.error?.message || 'Unknown error'}</span>
            <button
              type="button"
              onClick={() => statsQuery.refetch()}
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                border: '1px solid rgba(244,88,102,.35)',
                background: 'rgba(244,88,102,.08)',
                color: '#FF8A95',
                fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11,
                cursor: 'pointer',
              }}
            >
              Retry
            </button>
          </div>
        )}

        <div className="admin-dash-kpi-grid">
          <StatCard
            label="Total Users"
            value={safeNum(stats?.users?.total)}
            sub={`${safeNum(stats?.users?.verified, 0)} verified`}
            accent="amber"
            icon={Users}
          />
          <StatCard
            label="Verified"
            value={safeNum(stats?.users?.verified)}
            sub="email confirmed"
            accent="win"
            icon={UserCheck}
          />
          <StatCard
            label="Banned"
            value={safeNum(stats?.users?.banned)}
            sub="suspended accounts"
            accent={stats?.users?.banned > 0 ? 'loss' : 'plain'}
            icon={UserX}
          />
          <StatCard
            label="Accounts"
            value={safeNum(stats?.accounts?.total)}
            sub="trading accounts"
            icon={Wallet}
          />
          <StatCard
            label="Trades"
            value={safeNum(stats?.trades?.total)}
            sub="across all accounts"
            icon={TrendingUp}
          />
        </div>

        <div className="admin-dash-panel">
          <div className="admin-dash-panel-head">
            <span className="admin-dash-panel-title">Signups · Last 30 days</span>
            <span className="admin-dash-panel-note">daily</span>
          </div>
          <div className="admin-dash-panel-body">
            {statsLoading ? (
              <div className="admin-dash-loading">Loading chart…</div>
            ) : !signupData || signupData.length === 0 ? (
              <div className="admin-dash-loading">
                {statsQuery.isError ? 'Stats failed to load' : 'No signup data yet'}
              </div>
            ) : (
              <CustomBarChart data={signupData} />
            )}
          </div>
        </div>

        <div className="admin-dash-panel">
          <div className="admin-dash-panel-head">
            <span className="admin-dash-panel-title">Version</span>
            <span className="admin-dash-panel-note">release</span>
          </div>
          <div className="admin-dash-panel-body">
            <div className="admin-dash-health-grid">
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">Current release</span>
                <span className="admin-dash-health-value">{apiVersion?.version || '—'}</span>
                <span className="admin-dash-health-label">server</span>
              </div>
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">Latest release</span>
                <span className="admin-dash-health-value">
                  {apiVersion?.latestRelease?.version || '—'}
                </span>
                <span className="admin-dash-health-label">
                  {apiVersion?.latestRelease?.date || ''}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="admin-dash-panel">
          <div className="admin-dash-panel-head">
            <span className="admin-dash-panel-title">System Health</span>
            <span className="admin-dash-panel-note">live · 30s</span>
          </div>
          <div className="admin-dash-panel-body">
            <div className="admin-dash-health-grid">
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">Database</span>
                <span className={`admin-dash-health-value ${health?.database?.ok ? 'is-ok' : 'is-bad'}`}>
                  {health?.database?.ok ? 'Connected' : (health ? 'Down' : '—')}
                </span>
                <span className="admin-dash-health-label">
                  {typeof health?.database?.latencyMs === 'number'
                    ? `${health.database.latencyMs} ms`
                    : '—'}
                </span>
              </div>
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">Uptime</span>
                <span className="admin-dash-health-value">{uptimeText}</span>
                <span className="admin-dash-health-label">process</span>
              </div>
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">SSE Clients</span>
                <span className="admin-dash-health-value">
                  {safeNum(health?.sse?.totalClients)}
                </span>
                <span className="admin-dash-health-label">live streams</span>
              </div>
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">Memory (RSS)</span>
                <span className="admin-dash-health-value">
                  {typeof health?.memory?.rssMb === 'number'
                    ? `${health.memory.rssMb} MB`
                    : '—'}
                </span>
                <span className="admin-dash-health-label">heap used</span>
              </div>
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">Node</span>
                <span className="admin-dash-health-value">{health?.nodeVersion || '—'}</span>
                <span className="admin-dash-health-label">runtime</span>
              </div>
              <div className="admin-dash-health-item">
                <span className="admin-dash-health-label">Status</span>
                <span className={`admin-dash-health-value ${health?.status === 'ok' ? 'is-ok' : 'is-bad'}`}>
                  {health?.status === 'ok' ? 'All good' : health ? 'Degraded' : '—'}
                </span>
                <span className="admin-dash-health-label">overall</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}