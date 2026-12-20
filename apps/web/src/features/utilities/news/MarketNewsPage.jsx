import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Newspaper,
  RefreshCw,
  RotateCw,
  Search,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useAuth } from '@/app/providers/AuthProvider';
import {
  useAdminNewsStatus,
  useMarketNews,
  useNewsStatus,
  useSyncMarketNews,
} from '@/shared/api/news';
import EmptyState from '@/shared/components/EmptyState';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';

const CATEGORIES = [
  { id: 'all', label: 'All Wire' },
  { id: 'macro', label: 'Macro' },
  { id: 'central_bank', label: 'Central Banks' },
  { id: 'forex', label: 'Forex' },
  { id: 'equities', label: 'Equities' },
  { id: 'crypto', label: 'Crypto' },
];

const IMPACTS = [
  { id: 'all', label: 'All' },
  { id: 'high', label: 'High' },
  { id: 'medium', label: 'Medium' },
  { id: 'low', label: 'Low' },
];

const CATEGORY_LABELS = {
  macro: 'Macro',
  central_bank: 'Central Bank',
  forex: 'Forex',
  equities: 'Equities',
  crypto: 'Crypto',
};

function sanitizeSafeUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function formatRelativeTime(iso) {
  if (!iso) return '—';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatAbsTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

const CSS = `
  .mn-root {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;
    --win: #18D49E;
    --loss: #F45866;
    --amber: #E4B45A;
    width: 100%;
    margin: 0 auto;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 14px;
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif);
    font-variant-numeric: tabular-nums;
  }

  .mn-card {
    border-radius: 16px;
    background: linear-gradient(180deg, rgba(21,24,32,.78), rgba(11,13,18,.72));
    border: 1px solid var(--line);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.05);
    overflow: hidden;
  }

  .mn-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .mn-stat {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 14px 18px;
  }
  .mn-stat + .mn-stat {
    border-left: 1px solid var(--line-soft);
  }
  .mn-stat-val {
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    font-size: calc(21px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: -.02em;
    color: var(--ink-1);
  }
  .mn-stat-val.is-high { color: var(--amber); }
  .mn-stat-lab {
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .mn-cov-ok { color: var(--win); }
  .mn-cov-warn { color: var(--amber); }
  .mn-cov-bad { color: var(--loss); }
  .mn-cov-btn {
    border: 0;
    background: transparent;
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
    text-decoration: underline;
    text-decoration-color: rgba(255,255,255,.18);
    text-underline-offset: 2px;
  }
  .mn-cov-btn:hover { color: var(--ink-1); }

  .mn-health-panel {
    padding: 12px 18px;
    border-top: 1px solid var(--line-soft);
    background: rgba(0,0,0,.18);
  }
  .mn-health-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 8px 18px;
  }
  .mn-health-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 10px;
    font-size: calc(12px * var(--font-scale, 1));
    color: var(--ink-2);
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    padding: 4px 0;
    border-bottom: 1px solid rgba(255,255,255,.04);
  }
  .mn-health-name {
    color: var(--ink-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mn-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 16px;
  }

  .mn-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .mn-tab {
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--ink-2);
    font-size: calc(12.5px * var(--font-scale, 1));
    font-weight: 500;
    cursor: pointer;
    transition: background .15s, color .15s, border-color .15s;
  }
  .mn-tab:hover {
    color: var(--ink-1);
    background: rgba(255,255,255,.04);
  }
  .mn-tab.is-active {
    color: var(--ink-1);
    background: rgba(255,255,255,.07);
    border-color: rgba(255,255,255,.14);
  }

  .mn-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-left: auto;
  }

  .mn-seg {
    display: inline-flex;
    padding: 2px;
    border-radius: 8px;
    background: rgba(255,255,255,.03);
    border: 1px solid var(--line-soft);
  }
  .mn-seg button {
    padding: 5px 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--ink-2);
    font-size: calc(12px * var(--font-scale, 1));
    font-weight: 500;
    cursor: pointer;
    transition: background .14s, color .14s;
  }
  .mn-seg button:hover { color: var(--ink-1); }
  .mn-seg button.is-active {
    background: rgba(255,255,255,.09);
    color: var(--ink-1);
  }

  .mn-search {
    position: relative;
    display: flex;
    align-items: center;
  }
  .mn-search svg.mn-search-ico {
    position: absolute;
    left: 10px;
    color: var(--ink-3);
    pointer-events: none;
  }
  .mn-search input {
    width: 220px;
    height: 32px;
    padding: 0 28px 0 30px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: rgba(255,255,255,.03);
    color: var(--ink-1);
    font-size: calc(12.5px * var(--font-scale, 1));
    outline: none;
    transition: border-color .15s;
  }
  .mn-search input:focus {
    border-color: color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .mn-search input::placeholder { color: var(--ink-3); }
  .mn-search-clear {
    position: absolute;
    right: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    border: 0;
    background: transparent;
    color: var(--ink-3);
    cursor: pointer;
  }
  .mn-search-clear:hover { color: var(--ink-1); }

  .mn-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 12px;
    border-radius: 8px;
    border: 1px solid var(--line);
    background: rgba(255,255,255,.04);
    color: var(--ink-1);
    font-size: calc(12px * var(--font-scale, 1));
    font-weight: 500;
    cursor: pointer;
    transition: background .15s, border-color .15s;
  }
  .mn-btn:hover:not(:disabled) {
    background: rgba(255,255,255,.08);
    border-color: rgba(255,255,255,.18);
  }
  .mn-btn:disabled {
    opacity: .55;
    cursor: default;
  }
  .mn-btn.is-accent {
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    color: var(--accent);
  }
  .mn-spin { animation: mnSpin .9s linear infinite; }
  @keyframes mnSpin { to { transform: rotate(360deg); } }

  .mn-list {
    display: flex;
    flex-direction: column;
  }
  .mn-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 16px 20px;
    transition: background .14s;
  }
  .mn-row + .mn-row {
    border-top: 1px solid var(--line-soft);
  }
  .mn-row:hover {
    background: rgba(255,255,255,.025);
  }

  .mn-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    font-size: calc(11px * var(--font-scale, 1));
    color: var(--ink-3);
  }
  .mn-meta .is-high { color: var(--loss); font-weight: 600; }
  .mn-meta .is-medium { color: var(--amber); font-weight: 600; }
  .mn-meta .is-low { color: var(--ink-2); }
  .mn-meta .is-source { color: var(--ink-2); }
  .mn-meta .is-syms { color: var(--ink-1); }

  .mn-title-link {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    color: var(--ink-1);
    text-decoration: none;
    font-size: calc(15px * var(--font-scale, 1));
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: -.01em;
  }
  .mn-title-link:hover {
    color: var(--accent);
  }
  .mn-title-link svg {
    flex-shrink: 0;
    opacity: .45;
    transform: translateY(1px);
    transition: opacity .15s;
  }
  .mn-title-link:hover svg {
    opacity: 1;
  }

  .mn-summary {
    margin: 0;
    font-size: calc(13px * var(--font-scale, 1));
    line-height: 1.55;
    color: var(--ink-2);
    max-width: 92ch;
  }

  .mn-skel-row {
    padding: 16px 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .mn-skel-row + .mn-skel-row {
    border-top: 1px solid var(--line-soft);
  }
  .mn-skel-line {
    height: 12px;
    border-radius: 6px;
    background: rgba(255,255,255,.06);
  }

  .mn-footer {
    display: flex;
    justify-content: center;
    padding: 14px 16px;
    border-top: 1px solid var(--line-soft);
  }

  .mn-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding: 48px 20px;
    text-align: center;
    color: var(--ink-2);
  }

  @media (max-width: 768px) {
    .mn-stats { grid-template-columns: 1fr; }
    .mn-stat + .mn-stat { border-left: 0; border-top: 1px solid var(--line-soft); }
    .mn-search input { width: 100%; }
    .mn-controls { width: 100%; margin-left: 0; }
  }
`;

export default function MarketNewsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';

  const [category, setCategory] = useState('all');
  const [impact, setImpact] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [showHealth, setShowHealth] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(searchInput.trim()), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  usePageHeader({
    title: 'Market News',
    subtitle: 'Macro, central-bank, FX, equity & crypto headlines',
  });

  const newsQuery = useMarketNews({
    category,
    impact,
    q: debouncedQ,
    limit: 40,
  });

  const statusQuery = useNewsStatus();
  const adminStatusQuery = useAdminNewsStatus({ enabled: isAdmin && showHealth });
  const syncMutation = useSyncMarketNews();

  const items = useMemo(() => {
    const pages = newsQuery.data?.pages || [];
    const seen = new Set();
    const out = [];
    for (const page of pages) {
      for (const row of page?.items || []) {
        if (!row?.id || seen.has(row.id)) continue;
        seen.add(row.id);
        out.push(row);
      }
    }
    return out;
  }, [newsQuery.data]);

  const stats = statusQuery.data?.stats;
  const syncInfo = statusQuery.data?.sync;
  const coverage = syncInfo?.coverage;
  const feedHealth = adminStatusQuery.data?.sync?.feedHealth || [];
  const highImpact24h =
    stats?.highCount24h ??
    newsQuery.data?.pages?.[0]?.meta?.highImpact24h ??
    0;

  const coverageClass = !coverage
    ? ''
    : coverage.activeSources === 0
    ? 'mn-cov-bad'
    : coverage.activeSources < coverage.totalSources
    ? 'mn-cov-warn'
    : 'mn-cov-ok';

  const hasFilters = category !== 'all' || impact !== 'all' || !!debouncedQ;

  const handleResetFilters = () => {
    setCategory('all');
    setImpact('all');
    setSearchInput('');
    setDebouncedQ('');
  };

  const handleSyncNow = async () => {
    try {
      const res = await syncMutation.mutateAsync();
      toast.success(
        `News feeds synced · ${res?.created ?? 0} new headline${res?.created === 1 ? '' : 's'}`
      );
      return res;
    } catch (err) {
      toast.error(err?.message || 'Failed to sync market news');
      throw err;
    }
  };

  useMavePageController('market_news', {
    label: 'Market News',
    getState: () => ({
      category,
      impact,
      searchQuery: searchInput,
      itemsCount: items.length,
      highImpact24h,
      availableCategories: CATEGORIES.map((c) => c.id),
      availableImpacts: IMPACTS.map((i) => i.id),
    }),
    actions: {
      set_category: ({ category: nextCat } = {}) => {
        const clean = String(nextCat || '').trim().toLowerCase();
        const match = CATEGORIES.find((c) => c.id === clean || c.label.toLowerCase() === clean);
        if (!match) {
          return { ok: false, error: `Unknown category "${nextCat}". Valid: ${CATEGORIES.map((c) => c.id).join(', ')}.` };
        }
        setCategory(match.id);
        return { ok: true, summary: `Filtered Market News to ${match.label}` };
      },
      set_impact: ({ impact: nextImp } = {}) => {
        const clean = String(nextImp || '').trim().toLowerCase();
        const match = IMPACTS.find((i) => i.id === clean);
        if (!match) {
          return { ok: false, error: `Unknown impact "${nextImp}". Valid: all, high, medium, low.` };
        }
        setImpact(match.id);
        return { ok: true, summary: `Filtered Market News impact to ${match.label}` };
      },
      set_search: ({ query: q = '' } = {}) => {
        const val = String(q || '');
        setSearchInput(val);
        setDebouncedQ(val.trim());
        return { ok: true, summary: val.trim() ? `Searched Market News for "${val.trim()}"` : 'Cleared Market News search' };
      },
      sync_news: async () => {
        if (!isAdmin) {
          await newsQuery.refetch();
          return { ok: true, summary: 'Refreshed Market News feed' };
        }
        await handleSyncNow();
        return { ok: true, summary: 'Synced Market News wire feeds' };
      },
      reset_filters: () => {
        handleResetFilters();
        return { ok: true, summary: 'Reset Market News filters' };
      },
    },
  });

  return (
    <>
      <style>{CSS}</style>
      <div className="mn-root page-fade-in">
        <div className="mn-card">
          <div className="mn-stats">
            <div className="mn-stat">
              <span className="mn-stat-val">{stats?.totalCount ?? items.length}</span>
              <span className="mn-stat-lab">Indexed Wire Headlines</span>
            </div>
            <div className="mn-stat">
              <span className="mn-stat-val is-high">{highImpact24h}</span>
              <span className="mn-stat-lab">High-Impact Alerts (24h)</span>
            </div>
            <div className="mn-stat">
              <span className="mn-stat-val">
                {formatRelativeTime(syncInfo?.lastSuccessAt || stats?.latestPublishedAt)}
              </span>
              <span className="mn-stat-lab">
                <span>Last Wire Sync</span>
                {coverage && (
                  <>
                    <span>·</span>
                    {isAdmin ? (
                      <button
                        type="button"
                        className={`mn-cov-btn ${coverageClass}`}
                        onClick={() => setShowHealth((v) => !v)}
                        aria-expanded={showHealth}
                      >
                        {coverage.activeSources}/{coverage.totalSources} sources active
                      </button>
                    ) : (
                      <span className={coverageClass}>
                        {coverage.activeSources}/{coverage.totalSources} sources active
                      </span>
                    )}
                  </>
                )}
              </span>
            </div>
          </div>

          {isAdmin && showHealth && (
            <div className="mn-health-panel" role="region" aria-label="Wire source status">
              {adminStatusQuery.isLoading ? (
                <span className="mn-stat-lab">Checking wire sources…</span>
              ) : feedHealth.length === 0 ? (
                <span className="mn-stat-lab">No sync diagnostics recorded yet. Run Sync Wire to probe all sources.</span>
              ) : (
                <div className="mn-health-grid">
                  {feedHealth.map((f) => {
                    const cls = f.ok ? 'mn-cov-ok' : f.skipped ? 'mn-cov-warn' : 'mn-cov-bad';
                    const stateLabel = f.ok
                      ? f.notModified
                        ? '304 cached'
                        : `${f.count} items`
                      : f.skipped
                      ? 'cooldown'
                      : f.error || 'error';
                    return (
                      <div key={f.id} className="mn-health-item">
                        <span className="mn-health-name">{f.source}</span>
                        <span className={cls} title={f.lastOkAt ? `Last OK ${formatAbsTime(f.lastOkAt)}` : undefined}>
                          {stateLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mn-card">
          <div className="mn-toolbar">
            <div className="mn-tabs" role="tablist" aria-label="News categories">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={category === c.id}
                  className={`mn-tab${category === c.id ? ' is-active' : ''}`}
                  onClick={() => setCategory(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>

            <div className="mn-controls">
              <div className="mn-seg" role="group" aria-label="Impact filter">
                {IMPACTS.map((imp) => (
                  <button
                    key={imp.id}
                    type="button"
                    className={impact === imp.id ? 'is-active' : ''}
                    onClick={() => setImpact(imp.id)}
                  >
                    {imp.label}
                  </button>
                ))}
              </div>

              <div className="mn-search">
                <Search size={13} className="mn-search-ico" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Filter headlines, symbols…"
                  aria-label="Filter headlines"
                />
                {searchInput && (
                  <button
                    type="button"
                    className="mn-search-clear"
                    onClick={() => {
                      setSearchInput('');
                      setDebouncedQ('');
                    }}
                    aria-label="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <button
                type="button"
                className="mn-btn"
                onClick={() => newsQuery.refetch()}
                disabled={newsQuery.isFetching}
              >
                <RefreshCw size={13} className={newsQuery.isFetching ? 'mn-spin' : ''} />
                Refresh
              </button>

              {isAdmin && (
                <button
                  type="button"
                  className="mn-btn is-accent"
                  onClick={handleSyncNow}
                  disabled={syncMutation.isPending}
                >
                  <RotateCw size={13} className={syncMutation.isPending ? 'mn-spin' : ''} />
                  {syncMutation.isPending ? 'Syncing…' : 'Sync Wire'}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="mn-card">
          {newsQuery.isLoading ? (
            <div className="mn-list">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="mn-skel-row" aria-hidden>
                  <div className="mn-skel-line" style={{ width: '38%' }} />
                  <div className="mn-skel-line" style={{ width: '82%', height: 15 }} />
                  <div className="mn-skel-line" style={{ width: '64%' }} />
                </div>
              ))}
            </div>
          ) : newsQuery.isError ? (
            <div className="mn-state" role="alert">
              <AlertTriangle size={22} color="#E4B45A" />
              <b>Unable to load market headlines</b>
              <span>{newsQuery.error?.message || 'Check your connection and retry.'}</span>
              <button
                type="button"
                className="mn-btn"
                onClick={() => newsQuery.refetch()}
              >
                <RotateCw size={13} /> Retry
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="mn-state">
              <EmptyState
                size="md"
                icon={Newspaper}
                eyebrow={hasFilters ? 'No Matches' : 'Market Wire'}
                title={hasFilters ? 'No headlines match current filters' : 'No headlines synced yet'}
                description={
                  hasFilters
                    ? 'Try broadening the category, impact tier, or search terms.'
                    : 'Market feeds automatically poll every few minutes from central bank and financial wires.'
                }
              />
              {hasFilters && (
                <button type="button" className="mn-btn" onClick={handleResetFilters}>
                  Reset Filters
                </button>
              )}
              {!hasFilters && isAdmin && (
                <button
                  type="button"
                  className="mn-btn is-accent"
                  onClick={handleSyncNow}
                  disabled={syncMutation.isPending}
                >
                  <RotateCw size={13} className={syncMutation.isPending ? 'mn-spin' : ''} />
                  Sync Wire Now
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="mn-list">
                {items.map((item) => {
                  const safeUrl = sanitizeSafeUrl(item.url);
                  const impactLabel =
                    item.impact === 'high'
                      ? 'High Impact'
                      : item.impact === 'medium'
                      ? 'Medium Impact'
                      : 'Low Impact';
                  const impactClass =
                    item.impact === 'high'
                      ? 'is-high'
                      : item.impact === 'medium'
                      ? 'is-medium'
                      : 'is-low';
                  const catLabel = CATEGORY_LABELS[item.category] || 'Macro';
                  const syms = Array.isArray(item.symbols) ? item.symbols.slice(0, 4) : [];
                  const curs = Array.isArray(item.currencies) ? item.currencies.slice(0, 4) : [];
                  const instruments = [...new Set([...syms, ...curs])].join(', ');

                  return (
                    <article key={item.id} className="mn-row">
                      <div className="mn-meta">
                        <span className={impactClass}>{impactLabel}</span>
                        <span>·</span>
                        <span>{catLabel}</span>
                        {instruments && (
                          <>
                            <span>·</span>
                            <span className="is-syms">{instruments}</span>
                          </>
                        )}
                        <span>·</span>
                        <span className="is-source">{item.source}</span>
                        <span>·</span>
                        <span title={formatAbsTime(item.publishedAt)}>
                          {formatRelativeTime(item.publishedAt)}
                        </span>
                      </div>

                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mn-title-link"
                        >
                          <span>{item.title}</span>
                          <ExternalLink size={13} />
                        </a>
                      ) : (
                        <span className="mn-title-link">{item.title}</span>
                      )}

                      {item.summary && <p className="mn-summary">{item.summary}</p>}
                    </article>
                  );
                })}
              </div>

              {newsQuery.hasNextPage && (
                <div className="mn-footer">
                  <button
                    type="button"
                    className="mn-btn"
                    onClick={() => newsQuery.fetchNextPage()}
                    disabled={newsQuery.isFetchingNextPage}
                  >
                    {newsQuery.isFetchingNextPage ? 'Loading…' : 'Load older headlines'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
