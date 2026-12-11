import { useState, useMemo } from 'react';
import { Search, Trash2, Plus, Hash, Lock, Users } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import { useAdminGroups, useDeleteGroup } from '@/shared/api/chat';
import { useAdminPageHeader } from '../AdminPageHeader';
import Pagination from '../components/Pagination';
import ConfirmDangerModal from '../components/ConfirmDangerModal';
import AdminGroupModal from '../components/AdminGroupModal';
import EmptyState from '@/shared/components/EmptyState';

const PAGE_SIZE = 25;

const CSS = `
  .agp-default-pill {
    display: inline-flex;
    margin-left: 8px;
    padding: 1px 7px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border: 1px solid var(--accent-soft2);
    color: var(--accent);
    font-family: 'JetBrains Mono', monospace;
    font-size: calc(9px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .1em;
    vertical-align: middle;
  }
  .agp-root { display: flex; flex-direction: column; gap: 18px; }

  .agp-bar {
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .agp-search { position: relative; flex: 1; min-width: 220px; }
  .agp-search input {
    width: 100%; padding: 9px 12px 9px 34px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px; color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1)); outline: none; box-sizing: border-box;
  }
  .agp-search input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }
  .agp-search-icon {
    position: absolute; left: 12px; top: 50%;
    transform: translateY(-50%); color: #5B6474; pointer-events: none;
  }

  .agp-seg {
    display: inline-flex; padding: 3px; gap: 2px;
    background: rgba(0,0,0,.32);
    border: 1px solid rgba(255,255,255,.06);
    border-radius: 10px;
  }
  .agp-seg-btn {
    padding: 6px 12px; border-radius: 7px; border: none;
    background: transparent; color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer; transition: all .18s;
  }
  .agp-seg-btn:hover { color: #EEF0F5; background: rgba(255,255,255,.04); }
  .agp-seg-btn.is-active {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700;
  }

  .agp-new-btn {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 9px 16px;
    border-radius: 10px; border: none;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .02em;
    cursor: pointer;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent), inset 0 1px 0 rgba(255,255,255,.4);
    transition: transform .22s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .3s;
    white-space: nowrap;
  }
  .agp-new-btn:hover {
    transform: translateY(-2px);
    box-shadow: 0 16px 42px -10px color-mix(in srgb, var(--accent) 70%, transparent), inset 0 1px 0 rgba(255,255,255,.5);
  }

  .agp-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.08);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .agp-table {
    width: 100%; border-collapse: collapse;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
    font-size: calc(12px * var(--font-scale, 1));
  }
  .agp-th {
    padding: 11px 14px; text-align: left;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase;
    color: #949CAB; background: rgba(0,0,0,.22);
    border-bottom: 1px solid rgba(255,255,255,.08);
    white-space: nowrap;
  }
  .agp-th.right { text-align: right; }
  .agp-tr { transition: background-color .12s; cursor: pointer; }
  .agp-tr:hover { background: rgba(255,255,255,.025); }
  .agp-td {
    padding: 11px 14px;
    border-bottom: 1px solid rgba(255,255,255,.04);
    color: #EEF0F5; vertical-align: middle;
  }
  .agp-td.muted { color: #949CAB; }
  .agp-td.right { text-align: right; }

  .agp-name-cell { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
  .agp-avatar {
    flex-shrink: 0;
    width: 32px; height: 32px;
    border-radius: 50%;
    display: inline-flex; align-items: center; justify-content: center;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(13px * var(--font-scale, 1)); font-weight: 700;
  }
  .agp-name { font-weight: 600; color: #EEF0F5; }
  .agp-sub  { color: #949CAB; font-size: calc(11px * var(--font-scale, 1)); margin-top: 2px; max-width: 340px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .agp-vis {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 2px 8px; border-radius: 5px;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase;
    border: 1px solid;
  }
  .agp-vis.public { color: #18D49E; background: rgba(24,212,158,.08); border-color: rgba(24,212,158,.32); }
  .agp-vis.private { color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); border-color: color-mix(in srgb, var(--accent) 30%, transparent); }

  .agp-member-count {
    display: inline-flex; align-items: center; gap: 5px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
    font-size: calc(11.5px * var(--font-scale, 1)); color: #949CAB;
  }

  .agp-link {
    color: var(--accent); text-decoration: none;
    font-weight: 600; font-size: calc(11.5px * var(--font-scale, 1));
  }
  .agp-link:hover { color: var(--accent-2); text-decoration: underline; }

  .agp-btn-icon {
    width: 26px; height: 26px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 7px;
    border: 1px solid rgba(255,255,255,.09);
    background: rgba(255,255,255,.025);
    color: #949CAB; cursor: pointer;
    transition: all .18s;
    flex-shrink: 0;
  }
  .agp-btn-icon.danger:hover:not(:disabled) {
    color: #F45866;
    border-color: rgba(244,88,102,.42);
    background: rgba(244,88,102,.08);
  }
  .agp-btn-icon:disabled { opacity: .35; cursor: not-allowed; }
  .agp-actions { display: inline-flex; gap: 6px; justify-content: flex-end; }

  .agp-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  :root[data-density="compact"] .agp-root { gap: 12px; }
  :root[data-density="compact"] .agp-th { padding: 8px 10px; }
  :root[data-density="compact"] .agp-td { padding: 8px 10px; }
  :root[data-density="compact"] .agp-seg-btn { padding: 4px 9px; }
  :root[data-density="compact"] .agp-new-btn { padding: 7px 13px; }
  :root[data-motion="reduced"] .agp-root * { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .agp-root * { transition: none !important; }
  }
`;

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

export default function AdminGroupsPage() {
  const { user: me } = useAuth();
  const isSuper = me?.role === 'superadmin';

  const [q, setQ] = useState('');
  const [visibility, setVisibility] = useState('');
  const [page, setPage] = useState(1);

  const [editingId, setEditingId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const deleteGroup = useDeleteGroup();

  const filters = useMemo(
    () => ({ q: q.trim(), visibility, page, limit: PAGE_SIZE }),
    [q, visibility, page]
  );

  const { data, isLoading } = useAdminGroups(filters);
  const groups = data?.groups || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  useAdminPageHeader({
    eyebrow: 'Manage',
    title: 'Channels',
    subtitle: `${total} Channels${total === 1 ? '' : 's'} visible to you`,
  });

  const hasFilter = q.trim().length > 0 || visibility !== '';

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteGroup.mutateAsync(deleteTarget.id);
      toast.success(`Deleted "${deleteTarget.name}"`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || 'Delete failed');
    }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="agp-root">
        <div className="agp-bar">
          <div className="agp-search">
            <Search size={14} className="agp-search-icon" />
            <input
              placeholder="Search by channel name…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>

          <div className="agp-seg">
            <button
              type="button"
              className={`agp-seg-btn ${visibility === '' ? 'is-active' : ''}`}
              onClick={() => { setVisibility(''); setPage(1); }}
            >All</button>
            <button
              type="button"
              className={`agp-seg-btn ${visibility === 'public' ? 'is-active' : ''}`}
              onClick={() => { setVisibility('public'); setPage(1); }}
            >Public</button>
            <button
              type="button"
              className={`agp-seg-btn ${visibility === 'private' ? 'is-active' : ''}`}
              onClick={() => { setVisibility('private'); setPage(1); }}
            >Private</button>
          </div>

          <button
            type="button"
            className="agp-new-btn"
            onClick={() => setCreating(true)}
          >
            <Plus size={12} /> New Channel
          </button>
        </div>

        <div className="agp-card">
          {isLoading ? (
            <div className="agp-loading">Loading channels…</div>
          ) : groups.length === 0 ? (
            <div style={{ padding: '32px 0' }}>
              <EmptyState
                icon={Users}
                eyebrow={hasFilter ? 'No matches' : 'No channels'}
                title={hasFilter ? 'No channels match' : 'No channels yet'}
                description={
                  hasFilter
                    ? 'Try a different search term or adjust the visibility filter.'
                    : 'Channels will appear here once they are created.'
                }
              />
            </div>
          ) : (
            <table className="agp-table">
              <thead>
                <tr>
                  <th className="agp-th">Channel</th>
                  <th className="agp-th">Visibility</th>
                  <th className="agp-th">Members</th>
                  <th className="agp-th">Created by</th>
                  <th className="agp-th">Created</th>
                  <th className="agp-th right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const color = g.color || 'var(--accent)';
                  return (
                    <tr
                      key={g.id}
                      className="agp-tr"
                      onClick={() => setEditingId(g.id)}
                    >
                      <td className="agp-td">
                        <div className="agp-name-cell">
                          <span
                            className="agp-avatar"
                            style={{
                              color,
                              background: `${color}22`,
                              border: `1px solid ${color}55`,
                            }}
                          >
                            {g.iconEmoji || (g.visibility === 'private' ? '🔒' : '#')}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div className="agp-name">{g.name || 'Untitled'}{g.isDefault && (<span className="agp-default-pill">DEFAULT</span>)}</div>
                            {g.description && (
                              <div className="agp-sub" title={g.description}>
                                {g.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="agp-td">
                        <span className={`agp-vis ${g.visibility}`}>
                          {g.visibility === 'private' ? <Lock size={9} /> : <Hash size={9} />}
                          {g.visibility || '—'}
                        </span>
                      </td>
                      <td className="agp-td muted">
                        <span className="agp-member-count">
                          <Users size={11} /> {g.memberCount ?? 0}
                        </span>
                      </td>
                      <td className="agp-td muted">
                        {g.createdBy?.email ? (
                          <a
                            href={`/admin/users/${g.createdBy.id}`}
                            className="agp-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {g.createdBy.email}
                          </a>
                        ) : '—'}
                      </td>
                      <td className="agp-td muted">{fmtDate(g.createdAt)}</td>
                      <td className="agp-td right">
                        <div className="agp-actions">
                          <button
                            type="button"
                            className="agp-btn-icon danger"
                            disabled={!isSuper && g.createdById !== me?.id}
                            title={
                              isSuper ? 'Delete channel'
                              : g.createdById === me?.id ? 'Delete your channel'
                              : 'Superadmin only'
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget(g);
                            }}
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

      <AdminGroupModal
        isOpen={creating}
        onClose={() => setCreating(false)}
      />

      <AdminGroupModal
        isOpen={!!editingId}
        onClose={() => setEditingId(null)}
        groupId={editingId}
      />

      <ConfirmDangerModal
        isOpen={!!deleteTarget}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : ''}
        description={
          deleteTarget
            ? `This will permanently remove the channel and all ${deleteTarget.memberCount ?? 0} members will lose access. Every message in it will be deleted. This cannot be undone.`
            : ''
        }
        confirmPhrase={deleteTarget?.name || 'DELETE'}
        confirmLabel="Delete channel"
        busy={deleteGroup.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}