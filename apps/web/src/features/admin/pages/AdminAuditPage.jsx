import { useState, useMemo, Fragment } from 'react';
import { Search, ChevronDown, ChevronRight, ScrollText } from 'lucide-react';

import { useAdminAuditLog } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';
import Pagination from '../components/Pagination';
import EmptyState from '@/shared/components/EmptyState';

const PAGE_SIZE = 50;

const CSS = `
  .aad-root { display: flex; flex-direction: column; gap: 18px; }

  .aad-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .aad-search { position: relative; flex: 1; min-width: 220px; }
  .aad-search input {
    width: 100%; padding: 9px 12px 9px 34px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px; color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1)); outline: none; box-sizing: border-box;
  }
  .aad-search input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }
  .aad-search-icon {
    position: absolute; left: 12px; top: 50%;
    transform: translateY(-50%); color: #5B6474; pointer-events: none;
  }
  .aad-select {
    padding: 9px 12px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1));
    outline: none;
    color-scheme: dark;
    cursor: pointer;
  }
  .aad-select:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }

  .aad-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.08);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .aad-table {
    width: 100%; border-collapse: collapse;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
    font-size: calc(11.5px * var(--font-scale, 1));
  }
  .aad-th {
    padding: 10px 12px; text-align: left;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase;
    color: #949CAB; background: rgba(0,0,0,.22);
    border-bottom: 1px solid rgba(255,255,255,.08);
    white-space: nowrap;
  }
  .aad-tr { cursor: pointer; transition: background-color .12s; }
  .aad-tr:hover { background: rgba(255,255,255,.025); }
  .aad-td {
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255,255,255,.04);
    color: #EEF0F5;
    vertical-align: top;
  }
  .aad-td.muted { color: #949CAB; }
  .aad-td.action { font-weight: 700; color: var(--accent); }
  .aad-td.actor { word-break: break-all; }

  .aad-target {
    display: inline-flex; align-items: center; gap: 6px;
    color: #949CAB;
  }
  .aad-target-type {
    padding: 1px 6px; border-radius: 4px;
    background: rgba(255,255,255,.05);
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase;
    color: #949CAB;
  }
  .aad-target-id {
    color: #5B6474; font-size: calc(10.5px * var(--font-scale, 1));
    max-width: 160px; overflow: hidden;
    text-overflow: ellipsis; white-space: nowrap;
  }

  .aad-expand-icon {
    display: inline-flex;
    color: #5B6474;
    width: 14px;
  }
  .aad-meta {
    padding: 14px 18px !important;
    background: rgba(0,0,0,.28);
    color: #949CAB;
    font-size: calc(11px * var(--font-scale, 1));
    white-space: pre-wrap;
    word-break: break-all;
    max-height: 260px;
    overflow: auto;
  }
  .aad-meta-code {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    color: #EEF0F5;
    line-height: 1.55;
  }

  .aad-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  :root[data-density="compact"] .aad-root { gap: 12px; }
  :root[data-density="compact"] .aad-th { padding: 7px 10px; }
  :root[data-density="compact"] .aad-td { padding: 7px 10px; }
  :root[data-motion="reduced"] .aad-tr { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .aad-tr { transition: none !important; }
  }
`;

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

const ACTION_PREFIXES = [
  { value: '',           label: 'All actions' },
  { value: 'user.',      label: 'user.*' },
  { value: 'account.',   label: 'account.*' },
  { value: 'trade.',     label: 'trade.*' },
  { value: 'settings.',  label: 'settings.*' },
  { value: 'broadcast.', label: 'broadcast.*' },
  { value: 'calendar.',  label: 'calendar.*' },
  { value: 'session.',   label: 'session.*' },
];

export default function AdminAuditPage() {
  const [q, setQ] = useState('');
  const [actionPrefix, setActionPrefix] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState(null);

  const filters = useMemo(
    () => ({ q: q.trim(), actionPrefix, page, limit: PAGE_SIZE }),
    [q, actionPrefix, page]
  );

  const { data, isLoading } = useAdminAuditLog(filters);
  const entries = data?.entries || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  useAdminPageHeader({
    eyebrow: 'System',
    title: 'Audit log',
    subtitle: `${total} recorded admin action${total === 1 ? '' : 's'}`,
  });

  const hasFilter = q.trim().length > 0 || actionPrefix !== '';

  const toggle = (id) => setExpandedId((prev) => (prev === id ? null : id));

  return (
    <>
      <style>{CSS}</style>
      <div className="aad-root">
        <div className="aad-bar">
          <div className="aad-search">
            <Search size={14} className="aad-search-icon" />
            <input
              placeholder="Search by actor email…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>
          <select
            className="aad-select"
            value={actionPrefix}
            onChange={(e) => { setActionPrefix(e.target.value); setPage(1); }}
          >
            {ACTION_PREFIXES.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>

        <div className="aad-card">
          {isLoading ? (
            <div className="aad-loading">Loading audit log…</div>
          ) : entries.length === 0 ? (
            <div style={{ padding: '32px 0' }}>
              <EmptyState
                icon={ScrollText}
                eyebrow={hasFilter ? 'No matches' : 'No entries'}
                title={hasFilter ? 'No audit entries match' : 'No audit entries yet'}
                description={
                  hasFilter
                    ? 'Try adjusting the action filter or clearing your search.'
                    : 'Every admin mutation (ban, delete, settings change, …) is recorded here.'
                }
              />
            </div>
          ) : (
            <table className="aad-table">
              <thead>
                <tr>
                  <th className="aad-th" style={{ width: 20 }}></th>
                  <th className="aad-th">Action</th>
                  <th className="aad-th">Actor</th>
                  <th className="aad-th">Target</th>
                  <th className="aad-th">When</th>
                  <th className="aad-th">IP</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  const isOpen = expandedId === e.id;
                  return (
                    <Fragment key={e.id}>
                      <tr className="aad-tr" onClick={() => toggle(e.id)}>
                        <td className="aad-td">
                          <span className="aad-expand-icon">
                            {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                          </span>
                        </td>
                        <td className="aad-td action">{e.action}</td>
                        <td className="aad-td actor muted">{e.actorEmail || '—'}</td>
                        <td className="aad-td">
                          {e.targetType ? (
                            <span className="aad-target">
                              <span className="aad-target-type">{e.targetType}</span>
                              {e.targetId && (
                                <span className="aad-target-id" title={e.targetId}>
                                  {e.targetId}
                                </span>
                              )}
                            </span>
                          ) : <span className="muted">—</span>}
                        </td>
                        <td className="aad-td muted">{fmtDate(e.createdAt)}</td>
                        <td className="aad-td muted">{e.ipAddress || '—'}</td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td className="aad-td aad-meta" colSpan={6}>
                            <div className="aad-meta-code">
                              {JSON.stringify(e.metadata || {}, null, 2)}
                            </div>
                            {e.userAgent && (
                              <div style={{ marginTop: 10, color: '#5B6474', fontSize: 10.5 }}>
                                UA: {e.userAgent}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <Pagination page={page} pages={pages} total={total} onChange={setPage} />
      </div>
    </>
  );
}