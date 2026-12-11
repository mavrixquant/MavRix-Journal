import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Search, Trash2, Brain } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import { useAdminStrategies, useAdminDeleteStrategy } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';
import Pagination from '../components/Pagination';
import ConfirmDangerModal from '../components/ConfirmDangerModal';
import EmptyState from '@/shared/components/EmptyState';

const PAGE_SIZE = 25;

const CSS = `
  .asp-root { display: flex; flex-direction: column; gap: 18px; }

  .asp-bar {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .asp-search { position: relative; flex: 1; min-width: 220px; }
  .asp-search input {
    width: 100%; padding: 9px 12px 9px 34px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px; color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1)); outline: none; box-sizing: border-box;
    transition: border-color .18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .2s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .asp-search input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }
  .asp-search-icon {
    position: absolute; left: 12px; top: 50%;
    transform: translateY(-50%); color: #5B6474; pointer-events: none;
  }

  .asp-seg {
    display: inline-flex; padding: 3px; gap: 2px;
    background: rgba(6,7,9,.5);
    border: 1px solid rgba(255,255,255,.06);
    border-radius: 10px;
  }
  .asp-seg-btn {
    padding: 6px 12px; border-radius: 7px; border: none;
    background: transparent; color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer; transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
    white-space: nowrap;
  }
  .asp-seg-btn:hover { color: #EEF0F5; background: rgba(255,255,255,.04); }
  .asp-seg-btn.is-active {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700;
  }

  .asp-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .asp-table { width: 100%; border-collapse: collapse; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(12px * var(--font-scale, 1)); font-variant-numeric: tabular-nums; }
  .asp-th {
    padding: 11px 14px; text-align: left;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase;
    color: #949CAB; background: #101217;
    border-bottom: 1px solid rgba(255,255,255,.08);
    white-space: nowrap;
  }
  .asp-th.right { text-align: right; }
  .asp-tr { transition: background-color .12s cubic-bezier(0.16, 1, 0.3, 1); }
  .asp-tr:hover { background: rgba(255,255,255,.025); }
  .asp-td {
    padding: 11px 14px;
    border-bottom: 1px solid rgba(255,255,255,.04);
    color: #EEF0F5; vertical-align: middle;
  }
  .asp-td.muted { color: #949CAB; }
  .asp-td.right { text-align: right; }

  .asp-name-cell {
    display: inline-flex; align-items: center; gap: 10px;
    min-width: 0;
  }
  .asp-dot {
    width: 10px; height: 10px; border-radius: 50%;
    flex-shrink: 0;
  }
  .asp-name { font-weight: 600; color: #EEF0F5; }
  .asp-sub  { color: #949CAB; font-size: calc(11px * var(--font-scale, 1)); margin-top: 2px; max-width: 320px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .asp-link {
    color: var(--accent); text-decoration: none;
    font-weight: 600;
    font-size: calc(11.5px * var(--font-scale, 1));
  }
  .asp-link:hover { color: var(--accent-2); text-decoration: underline; }

  .asp-badge {
    display: inline-flex; padding: 2px 8px; border-radius: 5px;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase;
    border: 1px solid;
  }
  .asp-badge.active   { color: #18D49E; background: rgba(24,212,158,.08); border-color: rgba(24,212,158,.32); }
  .asp-badge.paused   { color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); border-color: color-mix(in srgb, var(--accent) 30%, transparent); }
  .asp-badge.archived { color: #949CAB; background: rgba(255,255,255,.03); border-color: rgba(255,255,255,.10); }

  .asp-btn-icon {
    width: 26px; height: 26px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 7px;
    border: 1px solid rgba(255,255,255,.09);
    background: rgba(255,255,255,.025);
    color: #949CAB; cursor: pointer;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
    flex-shrink: 0;
  }
  .asp-btn-icon.danger:hover:not(:disabled) {
    color: #F45866;
    border-color: rgba(244,88,102,.42);
    background: rgba(244,88,102,.08);
  }
  .asp-btn-icon:disabled { opacity: .35; cursor: not-allowed; }
  .asp-actions { display: inline-flex; gap: 6px; justify-content: flex-end; }

  .asp-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  :root[data-density="compact"] .asp-root { gap: 12px; }
  :root[data-density="compact"] .asp-search input { padding: 7px 10px 7px 32px; }
  :root[data-density="compact"] .asp-seg-btn { padding: 5px 9px; }
  :root[data-density="compact"] .asp-th { padding: 8px 10px; }
  :root[data-density="compact"] .asp-td { padding: 8px 10px; }
  :root[data-motion="reduced"] .asp-search input,
  :root[data-motion="reduced"] .asp-seg-btn,
  :root[data-motion="reduced"] .asp-tr,
  :root[data-motion="reduced"] .asp-btn-icon { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .asp-search input,
    :root:not([data-reduce-motion="off"]) .asp-seg-btn,
    :root:not([data-reduce-motion="off"]) .asp-tr,
    :root:not([data-reduce-motion="off"]) .asp-btn-icon { transition: none !important; }
  }
`;

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function AdminStrategiesPage() {
  const { user: me } = useAuth();
  const isSuper = me?.role === 'superadmin';

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const deleteStrategy = useAdminDeleteStrategy();

  const filters = useMemo(
    () => ({ q: q.trim(), status, page, limit: PAGE_SIZE }),
    [q, status, page]
  );

  const { data, isLoading } = useAdminStrategies(filters);
  const strategies = data?.strategies || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  useAdminPageHeader({
    eyebrow: 'Manage',
    title: 'Strategies',
    subtitle: `${total} strateg${total === 1 ? 'y' : 'ies'} across every user`,
  });

  const hasFilter = q.trim().length > 0 || status !== '';

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await deleteStrategy.mutateAsync(deleteTarget.id);
      const detached = res?.detachedTrades ?? deleteTarget.tradeCount ?? 0;
      toast.success(
        detached > 0
          ? `Deleted "${deleteTarget.name}" — ${detached} trade${detached === 1 ? '' : 's'} untagged`
          : `Deleted "${deleteTarget.name}"`
      );
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || 'Delete failed');
    }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="asp-root">
        <div className="asp-bar">
          <div className="asp-search">
            <Search size={14} className="asp-search-icon" />
            <input
              placeholder="Search by strategy name…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>

          <div className="asp-seg">
            <button
              type="button"
              className={`asp-seg-btn ${status === '' ? 'is-active' : ''}`}
              onClick={() => { setStatus(''); setPage(1); }}
            >All</button>
            <button
              type="button"
              className={`asp-seg-btn ${status === 'active' ? 'is-active' : ''}`}
              onClick={() => { setStatus('active'); setPage(1); }}
            >Active</button>
            <button
              type="button"
              className={`asp-seg-btn ${status === 'paused' ? 'is-active' : ''}`}
              onClick={() => { setStatus('paused'); setPage(1); }}
            >Paused</button>
            <button
              type="button"
              className={`asp-seg-btn ${status === 'archived' ? 'is-active' : ''}`}
              onClick={() => { setStatus('archived'); setPage(1); }}
            >Archived</button>
          </div>
        </div>

        <div className="asp-card">
          {isLoading ? (
            <div className="asp-loading">Loading strategies…</div>
          ) : strategies.length === 0 ? (
            <div style={{ padding: '32px 0' }}>
              <EmptyState
                icon={Brain}
                eyebrow={hasFilter ? 'No matches' : 'No strategies'}
                title={hasFilter ? 'No strategies match' : 'No strategies yet'}
                description={
                  hasFilter
                    ? 'Try a different search term or adjust the status filter.'
                    : 'Strategies will appear here once users create playbooks in Manage → Strategies.'
                }
              />
            </div>
          ) : (
            <table className="asp-table">
              <thead>
                <tr>
                  <th className="asp-th">Strategy</th>
                  <th className="asp-th">Status</th>
                  <th className="asp-th">Owner</th>
                  <th className="asp-th">Direction</th>
                  <th className="asp-th right">Trades</th>
                  <th className="asp-th">Updated</th>
                  <th className="asp-th right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {strategies.map((s) => {
                  const statusCls =
                    s.status === 'active' ? 'active'
                    : s.status === 'paused' ? 'paused'
                    : 'archived';
                  return (
                    <tr key={s.id} className="asp-tr">
                      <td className="asp-td">
                        <div className="asp-name-cell">
                          <span
                            className="asp-dot"
                            style={{
                              background: s.color || '#949CAB',
                              boxShadow: `0 0 8px ${s.color || '#949CAB'}aa`,
                            }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div className="asp-name">{s.name}</div>
                            {s.description && (
                              <div className="asp-sub" title={s.description}>
                                {s.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="asp-td">
                        <span className={`asp-badge ${statusCls}`}>{s.status}</span>
                      </td>
                      <td className="asp-td">
                        {s.user ? (
                          <Link to={`/admin/users/${s.user.id}`} className="asp-link">
                            {s.user.email}
                          </Link>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td className="asp-td muted">{s.direction || 'Both'}</td>
                      <td className="asp-td right muted">{s.tradeCount ?? 0}</td>
                      <td className="asp-td muted">{fmtDate(s.updatedAt)}</td>
                      <td className="asp-td right">
                        <div className="asp-actions">
                          <button
                            type="button"
                            className="asp-btn-icon danger"
                            disabled={!isSuper}
                            title={
                              isSuper
                                ? 'Delete strategy (trades are untagged, not deleted)'
                                : 'Superadmin only'
                            }
                            onClick={() => setDeleteTarget(s)}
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

        <Pagination page={page} pages={pages} total={total} onChange={setPage} />
      </div>

      <ConfirmDangerModal
        isOpen={!!deleteTarget}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : ''}
        description={
          deleteTarget
            ? `${deleteTarget.tradeCount ?? 0} tagged trade${deleteTarget.tradeCount === 1 ? '' : 's'} will be UNTAGGED but kept. This cannot be undone.`
            : ''
        }
        confirmPhrase={deleteTarget?.name || 'DELETE'}
        confirmLabel="Delete strategy"
        busy={deleteStrategy.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}