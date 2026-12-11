import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ShieldCheck, Ban, CheckCircle2, Users } from 'lucide-react';

import { useAdminUsers } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';
import RoleBadge from '../components/RoleBadge';
import Pagination from '../components/Pagination';
import EmptyState from '@/shared/components/EmptyState';

const PAGE_SIZE = 25;

const CSS = `
  .aup-root { display: flex; flex-direction: column; gap: 18px; }

  .aup-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .aup-search {
    position: relative;
    flex: 1;
    min-width: 220px;
  }
  .aup-search input {
    width: 100%;
    padding: 9px 12px 9px 34px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    transition: border-color .18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .2s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .aup-search input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .aup-search-icon {
    position: absolute; left: 12px; top: 50%;
    transform: translateY(-50%);
    color: #5B6474; pointer-events: none;
  }

  .aup-seg {
    display: inline-flex; padding: 3px; gap: 2px;
    background: rgba(6,7,9,.5);
    border: 1px solid rgba(255,255,255,.06);
    border-radius: 10px;
  }
  .aup-seg-btn {
    padding: 6px 12px;
    border-radius: 7px;
    border: none;
    background: transparent;
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer; transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .aup-seg-btn:hover { color: #EEF0F5; background: rgba(255,255,255,.04); }
  .aup-seg-btn.is-active {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700;
  }

  .aup-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .aup-table { width: 100%; border-collapse: collapse; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(12px * var(--font-scale, 1)); font-variant-numeric: tabular-nums; }
  .aup-th {
    padding: 11px 14px; text-align: left;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase;
    color: #949CAB; background: #101217;
    border-bottom: 1px solid rgba(255,255,255,.08);
    white-space: nowrap;
  }
  .aup-tr {
    transition: background-color .12s cubic-bezier(0.16, 1, 0.3, 1);
    cursor: pointer;
  }
  .aup-tr:hover { background: rgba(255,255,255,.025); }
  .aup-td {
    padding: 11px 14px;
    border-bottom: 1px solid rgba(255,255,255,.04);
    color: #EEF0F5;
    vertical-align: middle;
  }
  .aup-td.muted { color: #949CAB; }
  .aup-td.right { text-align: right; }
  .aup-name { font-weight: 600; color: #EEF0F5; }
  .aup-email { color: #949CAB; font-size: calc(11.5px * var(--font-scale, 1)); }
  .aup-pill {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 2px 8px; border-radius: 5px;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .06em; text-transform: uppercase;
    border: 1px solid;
  }
  .aup-pill.ok {
    color: #18D49E; background: rgba(24,212,158,.08);
    border-color: rgba(24,212,158,.3);
  }
  .aup-pill.bad {
    color: #F45866; background: rgba(244,88,102,.08);
    border-color: rgba(244,88,102,.3);
  }
  .aup-pill.pro {
    margin-left: 6px;
    color: #B388FF;
    background: rgba(179,136,255,.10);
    border-color: rgba(179,136,255,.32);
  }
  .aup-pill.warn {
    color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent);
    border-color: color-mix(in srgb, var(--accent) 30%, transparent);
  }

  .aup-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  :root[data-density="compact"] .aup-root { gap: 12px; }
  :root[data-density="compact"] .aup-search input { padding: 7px 10px 7px 32px; }
  :root[data-density="compact"] .aup-seg-btn { padding: 5px 9px; }
  :root[data-density="compact"] .aup-th { padding: 8px 10px; }
  :root[data-density="compact"] .aup-td { padding: 8px 10px; }
  :root[data-motion="reduced"] .aup-search input,
  :root[data-motion="reduced"] .aup-seg-btn,
  :root[data-motion="reduced"] .aup-tr { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .aup-search input,
    :root:not([data-reduce-motion="off"]) .aup-seg-btn,
    :root:not([data-reduce-motion="off"]) .aup-tr { transition: none !important; }
  }
`;

function fmtDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
}

function displayName(u) {
  const n = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
  return n || '—';
}

export default function AdminUsersPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [bannedFilter, setBannedFilter] = useState('');
  const [page, setPage] = useState(1);

  const filters = useMemo(
    () => ({
      q: q.trim(),
      role: roleFilter,
      banned: bannedFilter,
      page,
      limit: PAGE_SIZE,
    }),
    [q, roleFilter, bannedFilter, page]
  );

  const { data, isLoading } = useAdminUsers(filters);

  const users = data?.users || [];
  const total = data?.total || 0;
  const pages = data?.pages || 1;

  useAdminPageHeader({
    eyebrow: 'Manage',
    title: 'Users',
    subtitle: `${total} user${total === 1 ? '' : 's'} · search, filter, inspect`,
  });

  const hasFilter =
    q.trim().length > 0 ||
    roleFilter !== '' ||
    bannedFilter !== '';

  return (
    <>
      <style>{CSS}</style>
      <div className="aup-root">
        <div className="aup-bar">
          <div className="aup-search">
            <Search size={14} className="aup-search-icon" />
            <input
              placeholder="Search by email or name…"
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>

          <div className="aup-seg">
            <button
              type="button"
              className={`aup-seg-btn ${roleFilter === '' ? 'is-active' : ''}`}
              onClick={() => { setRoleFilter(''); setPage(1); }}
            >All roles</button>
            <button
              type="button"
              className={`aup-seg-btn ${roleFilter === 'user' ? 'is-active' : ''}`}
              onClick={() => { setRoleFilter('user'); setPage(1); }}
            >Users</button>
            <button
              type="button"
              className={`aup-seg-btn ${roleFilter === 'admin' ? 'is-active' : ''}`}
              onClick={() => { setRoleFilter('admin'); setPage(1); }}
            >Admins</button>
            <button
              type="button"
              className={`aup-seg-btn ${roleFilter === 'superadmin' ? 'is-active' : ''}`}
              onClick={() => { setRoleFilter('superadmin'); setPage(1); }}
            >Supers</button>
          </div>

          <div className="aup-seg">
            <button
              type="button"
              className={`aup-seg-btn ${bannedFilter === '' ? 'is-active' : ''}`}
              onClick={() => { setBannedFilter(''); setPage(1); }}
            >All</button>
            <button
              type="button"
              className={`aup-seg-btn ${bannedFilter === 'false' ? 'is-active' : ''}`}
              onClick={() => { setBannedFilter('false'); setPage(1); }}
            >Active</button>
            <button
              type="button"
              className={`aup-seg-btn ${bannedFilter === 'true' ? 'is-active' : ''}`}
              onClick={() => { setBannedFilter('true'); setPage(1); }}
            >Banned</button>
          </div>
        </div>

        <div className="aup-card">
          {isLoading ? (
            <div className="aup-loading">Loading users…</div>
          ) : users.length === 0 ? (
            <div style={{ padding: '32px 0' }}>
              <EmptyState
                icon={Users}
                eyebrow={hasFilter ? 'No matches' : 'No users'}
                title={hasFilter ? 'No users match' : 'No users yet'}
                description={
                  hasFilter
                    ? 'Try a different search term or adjust the role / status filters.'
                    : 'Registered users will appear here once someone signs up.'
                }
              />
            </div>
          ) : (
            <table className="aup-table">
              <thead>
                <tr>
                  <th className="aup-th">User</th>
                  <th className="aup-th">Role</th>
                  <th className="aup-th">Status</th>
                  <th className="aup-th">Accounts</th>
                  <th className="aup-th">Joined</th>
                  <th className="aup-th">Last login</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr
                    key={u.id}
                    className="aup-tr"
                    onClick={() => navigate(`/admin/users/${u.id}`)}
                  >
                    <td className="aup-td">
                      <div className="aup-name">{displayName(u)}</div>
                      <div className="aup-email">{u.email}</div>
                    </td>
                    <td className="aup-td">
                      <RoleBadge role={u.role} />
                      {(u.plan === 'pro') && (
                        <span className="aup-pill pro">PRO</span>
                      )}
                    </td>
                    <td className="aup-td">
                      {u.isBanned ? (
                        <span className="aup-pill bad">
                          <Ban size={10} /> Banned
                        </span>
                      ) : u.emailVerified ? (
                        <span className="aup-pill ok">
                          <CheckCircle2 size={10} /> Verified
                        </span>
                      ) : (
                        <span className="aup-pill warn">
                          <ShieldCheck size={10} /> Unverified
                        </span>
                      )}
                    </td>
                    <td className="aup-td muted">
                      {u._count?.accounts ?? 0}
                    </td>
                    <td className="aup-td muted">{fmtDate(u.createdAt)}</td>
                    <td className="aup-td muted">{fmtDate(u.lastLoginAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <Pagination page={page} pages={pages} total={total} onChange={setPage} />
      </div>
    </>
  );
}