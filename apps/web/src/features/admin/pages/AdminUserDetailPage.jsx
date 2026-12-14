import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, CheckCircle2, ShieldOff, ShieldCheck,
  Key, LogOut, Ban, Trash2, Save, UserCog,
} from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import {
  useAdminUser,
  useAdminUpdateUser,
  useAdminVerifyEmail,
  useAdminUnverifyEmail,
  useAdminTriggerPasswordReset,
  useAdminBanUser,
  useAdminUnbanUser,
  useAdminForceLogout,
  useAdminDeleteUser,
  useAdminUserPageAccess,
  useAdminUpdateUserPageOverride,
} from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';
import RoleBadge from '../components/RoleBadge';
import ConfirmDangerModal from '../components/ConfirmDangerModal';
import BanUserModal from '../components/BanUserModal';
import { SlidersHorizontal } from 'lucide-react';

const CSS = `
  .aud-root { display: flex; flex-direction: column; gap: 20px; }

  .aud-topbar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .aud-topbar-spacer { flex: 1; min-width: 8px; }
  .aud-banned-badge {
    display: inline-flex;
    align-items: center;
    padding: 3px 10px;
    border-radius: 5px;
    background: rgba(244,88,102,.1);
    border: 1px solid rgba(244,88,102,.35);
    color: #F45866;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .08em;
    text-transform: uppercase;
  }

  .aud-back {
    display: inline-flex; align-items: center; gap: 6px;
    color: #949CAB; text-decoration: none;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600;
    width: fit-content;
    transition: color .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .aud-back:hover { color: var(--accent); }

  .aud-grid {
    display: grid;
    grid-template-columns: 1fr 1.1fr;
    gap: 20px;
  }
  @media (max-width: 1000px) { .aud-grid { grid-template-columns: 1fr; } }

  .aud-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .aud-card-head {
    display: flex; align-items: center; gap: 10px;
    padding: 14px 18px 12px;
    border-bottom: 1px solid rgba(255,255,255,.05);
  }
  .aud-card-title {
    font-size: calc(13px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: -.005em; color: #EEF0F5;
  }
  .aud-card-note {
    margin-left: auto;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); letter-spacing: .06em;
    text-transform: uppercase; color: var(--accent);
    opacity: .85;
  }
  .aud-card-body { padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }

  .aud-field {
    display: flex; flex-direction: column; gap: 5px;
  }
  .aud-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase;
    color: #5B6474;
  }
  .aud-input {
    padding: 9px 12px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 9px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .aud-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }
  .aud-input:disabled { opacity: .5; cursor: not-allowed; }

  .aud-kv {
    display: grid; grid-template-columns: 130px 1fr;
    gap: 8px 14px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1));
    font-variant-numeric: tabular-nums;
  }
  .aud-kv dt { color: #5B6474; }
  .aud-kv dd { color: #EEF0F5; margin: 0; }

  .aud-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 9px 14px;
    border-radius: 9px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
    white-space: nowrap;
  }
  .aud-btn:hover:not(:disabled) {
    color: #EEF0F5;
    border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.06);
    transform: translateY(-1px);
  }
  .aud-btn:disabled { opacity: .4; cursor: not-allowed; }

  .aud-btn.amber {
    color: var(--accent); border-color: color-mix(in srgb, var(--accent) 35%, transparent); background: color-mix(in srgb, var(--accent) 6%, transparent);
  }
  .aud-btn.amber:hover:not(:disabled) { background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .aud-btn.danger {
    color: #F45866; border-color: rgba(244,88,102,.35); background: rgba(244,88,102,.05);
  }
  .aud-btn.danger:hover:not(:disabled) { background: rgba(244,88,102,.12); color: #FF8A95; }
  .aud-btn.win {
    color: #18D49E; border-color: rgba(24,212,158,.3); background: rgba(24,212,158,.05);
  }
  .aud-btn.win:hover:not(:disabled) { background: rgba(24,212,158,.12); }

  .aud-primary {
    padding: 10px 18px; border-radius: 9px; border: none;
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; font-weight: 700; cursor: pointer;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent);
    transition: transform .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .aud-primary:disabled { opacity: .4; cursor: not-allowed; }

  .aud-actions-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 8px;
  }

  .aud-danger-zone {
    border-color: rgba(244,88,102,.28) !important;
  }
  .aud-danger-zone .aud-card-head {
    border-bottom-color: rgba(244,88,102,.15);
  }
  .aud-danger-zone .aud-card-title { color: #F45866; }

  .aud-loading { padding: 60px 20px; text-align: center; color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: calc(12.5px * var(--font-scale, 1)); }
  :root[data-density="compact"] .aud-root { gap: 14px; }
  :root[data-density="compact"] .aud-grid { gap: 14px; }
  :root[data-density="compact"] .aud-card-head { padding: 10px 14px; }
  :root[data-density="compact"] .aud-card-body { padding: 12px 14px; gap: 9px; }
  :root[data-density="compact"] .aud-input { padding: 7px 10px; }
  :root[data-density="compact"] .aud-kv { gap: 6px 10px; }
  :root[data-density="compact"] .aud-btn { padding: 7px 11px; }
  :root[data-density="compact"] .aud-primary { padding: 7px 14px; }
  :root[data-motion="reduced"] .aud-back,
  :root[data-motion="reduced"] .aud-input,
  :root[data-motion="reduced"] .aud-btn,
  :root[data-motion="reduced"] .aud-primary { transition: none !important; transform: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .aud-back,
    :root:not([data-reduce-motion="off"]) .aud-input,
    :root:not([data-reduce-motion="off"]) .aud-btn,
    :root:not([data-reduce-motion="off"]) .aud-primary { transition: none !important; transform: none !important; }
  }
`;

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export default function AdminUserDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: me } = useAuth();

  const { data, isLoading, isError, error } = useAdminUser(id);
  const user = data?.user;

  const headerTitle = user
    ? ([user.firstName, user.lastName].filter(Boolean).join(' ') || user.email)
    : 'User detail';
  const headerSubtitle = user?.email;

  useAdminPageHeader({
    eyebrow: 'User',
    title: headerTitle,
    subtitle: headerSubtitle,
  });

  const [form, setForm] = useState({
    firstName: '', lastName: '', email: '', username: '', role: 'user', plan: 'free',
  });
  useEffect(() => {
    if (user) {
      setForm({
        firstName: user.firstName || '',
        lastName:  user.lastName  || '',
        email:     user.email     || '',
        username:  user.username  || '',
        role:      user.role      || 'user',
        plan:      user.plan      || 'free',
      });
    }
  }, [user]);

  const updateUser       = useAdminUpdateUser();
  const verifyEmail      = useAdminVerifyEmail();
  const unverifyEmail    = useAdminUnverifyEmail();
  const triggerReset     = useAdminTriggerPasswordReset();
  const banUser          = useAdminBanUser();
  const unbanUser        = useAdminUnbanUser();
  const forceLogout      = useAdminForceLogout();
  const deleteUser       = useAdminDeleteUser();
  const pageAccessQuery  = useAdminUserPageAccess(id);
  const updatePageAccess = useAdminUpdateUserPageOverride();

  const [showBanModal, setShowBanModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [pageSearch, setPageSearch] = useState('');

  if (isLoading) return <div className="aud-loading">Loading user…</div>;
  if (isError)   return <div className="aud-loading">Error: {error?.message}</div>;
  if (!user)     return <div className="aud-loading">User not found.</div>;

  const isSelf = me?.id === user.id;
  const isSuper = me?.role === 'superadmin';
  const canChangePlan = isSuper || me?.role === 'admin';
  const roleChanged = form.role !== user.role;
  const planChanged = form.plan !== (user.plan || 'free');
  const otherFieldsChanged =
    form.firstName !== (user.firstName || '') ||
    form.lastName  !== (user.lastName  || '') ||
    form.email     !== (user.email     || '') ||
    form.username  !== (user.username  || '');
  const hasChanges =
    otherFieldsChanged ||
    (isSuper && roleChanged) ||
    (canChangePlan && planChanged);

  const handleSave = async () => {
    try {
      const patch = {};
      if (form.firstName !== (user.firstName || '')) patch.firstName = form.firstName;
      if (form.lastName  !== (user.lastName  || '')) patch.lastName  = form.lastName;
      if (form.email     !== (user.email     || '')) patch.email     = form.email;
      if (form.username  !== (user.username  || '')) patch.username  = form.username;
      if (isSuper && roleChanged)                    patch.role      = form.role;
      if (canChangePlan && planChanged)              patch.plan      = form.plan;

      if (Object.keys(patch).length === 0) { toast.info('No changes.'); return; }
      await updateUser.mutateAsync({ userId: user.id, patch });
      toast.success('User updated.');
    } catch (err) {
      toast.error(err?.message || 'Update failed');
    }
  };

  const wrap = (fn, success) => async () => {
    try { await fn(); toast.success(success); }
    catch (err) { toast.error(err?.message || 'Action failed'); }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="aud-root">

        {/* Topbar — back link + role + banned badge (was in the removed header) */}
        <div className="aud-topbar">
          <Link to="/admin/users" className="aud-back">
            <ArrowLeft size={13} /> Back to users
          </Link>
          <div className="aud-topbar-spacer" />
          <RoleBadge role={user.role} />
          {user.isBanned && (
            <span className="aud-banned-badge">Banned</span>
          )}
        </div>

        <div className="aud-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="aud-card">
              <div className="aud-card-head">
                <UserCog size={14} style={{ color: 'var(--accent)' }} />
                <span className="aud-card-title">Profile</span>
              </div>
              <div className="aud-card-body">
                <div className="aud-field">
                  <label className="aud-label">First name</label>
                  <input
                    className="aud-input"
                    value={form.firstName}
                    onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                  />
                </div>
                <div className="aud-field">
                  <label className="aud-label">Last name</label>
                  <input
                    className="aud-input"
                    value={form.lastName}
                    onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                  />
                </div>
                <div className="aud-field">
                  <label className="aud-label">Username</label>
                  <input
                    className="aud-input"
                    type="text"
                    value={form.username}
                    placeholder="3-30 chars, a-z 0-9 _"
                    onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                  />
                </div>
                <div className="aud-field">
                  <label className="aud-label">Email</label>
                  <input
                    className="aud-input"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </div>
                <div className="aud-field">
                  <label className="aud-label">
                    Role {!isSuper && <span style={{ opacity: .5 }}>(superadmin only)</span>}
                  </label>
                  <select
                    className="aud-input"
                    value={form.role}
                    disabled={!isSuper}
                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                  >
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                    <option value="superadmin">superadmin</option>
                  </select>
                </div>

                <div className="aud-field">
                  <label className="aud-label">
                    Plan {!canChangePlan && <span style={{ opacity: .5 }}>(admin only)</span>}
                  </label>
                  <select
                    className="aud-input"
                    value={form.plan}
                    disabled={!canChangePlan}
                    onChange={(e) => setForm((f) => ({ ...f, plan: e.target.value }))}
                  >
                    <option value="free">Free</option>
                    <option value="pro">Pro</option>
                  </select>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    className="aud-primary"
                    disabled={!hasChanges || updateUser.isPending || isSelf}
                    onClick={handleSave}
                    title={isSelf ? 'You cannot edit your own admin record here' : ''}
                  >
                    <Save size={11} style={{ marginRight: 6 }} />
                    {updateUser.isPending ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </div>
            </div>

            <div className="aud-card">
              <div className="aud-card-head">
                <span className="aud-card-title">Account details</span>
              </div>
              <div className="aud-card-body">
                <dl className="aud-kv">
                  <dt>User ID</dt>       <dd style={{ wordBreak: 'break-all' }}>{user.id}</dd>
                  <dt>Plan</dt>          <dd>{user.plan || 'free'}</dd>
                  <dt>Joined</dt>        <dd>{fmtDate(user.createdAt)}</dd>
                  <dt>Last login</dt>    <dd>{fmtDate(user.lastLoginAt)}</dd>
                  <dt>Accounts</dt>      <dd>{user.accounts?.length ?? 0}</dd>
                  <dt>Trades</dt>        <dd>{user.tradeCount ?? 0}</dd>
                  {user.isBanned && (
                    <>
                      <dt style={{ color: '#F45866' }}>Ban reason</dt>
                      <dd style={{ color: '#F45866' }}>{user.bannedReason || '—'}</dd>
                      <dt style={{ color: '#F45866' }}>Banned at</dt>
                      <dd style={{ color: '#F45866' }}>{fmtDate(user.bannedAt)}</dd>
                    </>
                  )}
                </dl>
              </div>
            </div>

            {user.accounts?.length > 0 && (
              <div className="aud-card">
                <div className="aud-card-head">
                  <span className="aud-card-title">Accounts ({user.accounts.length})</span>
                </div>
                <div className="aud-card-body">
                  {user.accounts.map((a) => (
                    <div key={a.id} style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      padding: '8px 10px', borderRadius: 8,
                      background: 'rgba(255,255,255,.02)',
                      border: '1px solid rgba(255,255,255,.05)',
                    }}>
                      <div>
                        <div style={{ fontSize: 'calc(12.5px * var(--font-scale, 1))', fontWeight: 600, color: '#EEF0F5' }}>{a.name}</div>
                        <div style={{
                          fontFamily: "'JetBrains Mono', monospace", fontSize: 'calc(10px * var(--font-scale, 1))',
                          color: '#5B6474', marginTop: 2,
                        }}>
                          {a.type} · {a.currency} · {a.tradeCount} trades
                        </div>
                      </div>
                      <Link
                        to={`/admin/accounts?q=${encodeURIComponent(a.name)}`}
                        style={{
                          fontFamily: "'JetBrains Mono', monospace",
                          fontSize: 'calc(10.5px * var(--font-scale, 1))', color: 'var(--accent)',
                          textDecoration: 'none', fontWeight: 600,
                        }}
                      >View →</Link>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="aud-card">
              <div className="aud-card-head">
                <span className="aud-card-title">Email &amp; verification</span>
              </div>
              <div className="aud-card-body">
                <div className="aud-actions-grid">
                  {user.emailVerified ? (
                    <button
                      className="aud-btn danger"
                      disabled={unverifyEmail.isPending}
                      onClick={() => wrap(() => unverifyEmail.mutateAsync(user.id), 'Email marked unverified')()}
                    >
                      <ShieldOff size={12} /> Unverify email
                    </button>
                  ) : (
                    <button
                      className="aud-btn win"
                      disabled={verifyEmail.isPending}
                      onClick={() => wrap(() => verifyEmail.mutateAsync(user.id), 'Email verified')()}
                    >
                      <ShieldCheck size={12} /> Verify email
                    </button>
                  )}

                  <button
                    className="aud-btn amber"
                    disabled={triggerReset.isPending}
                    onClick={() => wrap(() => triggerReset.mutateAsync(user.id), 'Password reset email sent')()}
                  >
                    <Key size={12} /> Send password reset
                  </button>
                </div>
              </div>
            </div>

            <div className="aud-card">
              <div className="aud-card-head">
                <span className="aud-card-title">Session</span>
              </div>
              <div className="aud-card-body">
                <div className="aud-actions-grid">
                  <button
                    className="aud-btn"
                    disabled={forceLogout.isPending}
                    onClick={() => wrap(() => forceLogout.mutateAsync(user.id), 'All sessions revoked')()}
                  >
                    <LogOut size={12} /> Force logout
                  </button>
                </div>
              </div>
            </div>

            <div className="aud-card">
              <div className="aud-card-head">
                <span className="aud-card-title">Moderation</span>
              </div>
              <div className="aud-card-body">
                {user.isBanned ? (
                  <div className="aud-actions-grid">
                    <button
                      className="aud-btn win"
                      disabled={unbanUser.isPending}
                      onClick={() => wrap(() => unbanUser.mutateAsync(user.id), 'User unbanned')()}
                    >
                      <CheckCircle2 size={12} /> Unban user
                    </button>
                  </div>
                ) : (
                  <div className="aud-actions-grid">
                    <button
                      className="aud-btn danger"
                      disabled={isSelf}
                      onClick={() => setShowBanModal(true)}
                      title={isSelf ? 'You cannot ban yourself' : ''}
                    >
                      <Ban size={12} /> Ban user
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="aud-card">
              <div className="aud-card-head">
                <SlidersHorizontal size={14} style={{ color: 'var(--accent)' }} />
                <span className="aud-card-title">Page Access Overrides</span>
                {!isSuper && <span className="aud-card-note">superadmin only</span>}
              </div>
              <div className="aud-card-body">
                {pageAccessQuery.isLoading ? (
                  <div style={{ fontSize: 11.5, color: '#949CAB' }}>Loading access rules…</div>
                ) : !pageAccessQuery.data ? (
                  <div style={{ fontSize: 11.5, color: '#949CAB' }}>Unavailable</div>
                ) : (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'rgba(255,255,255,.02)',
                        border: '1px solid rgba(255,255,255,.05)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: '#EEF0F5' }}>
                          Emergency Maintenance Bypass
                        </div>
                        <div style={{ fontSize: 10.5, color: '#949CAB' }}>
                          Allows access when site-wide maintenance is active
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`aud-btn ${pageAccessQuery.data.siteEmergencyAllowed ? 'win' : ''}`}
                        disabled={!isSuper || updatePageAccess.isPending}
                        onClick={() =>
                          wrap(
                            () =>
                              updatePageAccess.mutateAsync({
                                userId: user.id,
                                payload: {
                                  siteEmergencyAllowed: !pageAccessQuery.data.siteEmergencyAllowed,
                                },
                              }),
                            pageAccessQuery.data.siteEmergencyAllowed
                              ? 'Emergency bypass removed'
                              : 'Emergency bypass granted'
                          )()
                        }
                      >
                        {pageAccessQuery.data.siteEmergencyAllowed ? 'Allowed' : 'Default'}
                      </button>
                    </div>

                    <input
                      type="text"
                      className="aud-input"
                      placeholder="Filter pages…"
                      value={pageSearch}
                      onChange={(e) => setPageSearch(e.target.value)}
                    />

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        maxHeight: 280,
                        overflowY: 'auto',
                        paddingRight: 2,
                      }}
                    >
                      {(pageAccessQuery.data.registry || [])
                        .filter((def) => {
                          if (!pageSearch.trim()) return true;
                          const q = pageSearch.trim().toLowerCase();
                          return (
                            def.label.toLowerCase().includes(q) ||
                            def.path.toLowerCase().includes(q)
                          );
                        })
                        .map((def) => {
                          const mode = pageAccessQuery.data.overrides?.[def.key] || 'default';
                          const eff = pageAccessQuery.data.effectivePages?.[def.key];
                          return (
                            <div
                              key={def.key}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '7px 10px',
                                borderRadius: 8,
                                background: 'rgba(255,255,255,.02)',
                                border: '1px solid rgba(255,255,255,.05)',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 12, fontWeight: 600, color: '#EEF0F5' }}>
                                  {def.label}
                                </div>
                                <div
                                  style={{
                                    fontFamily: "'JetBrains Mono', monospace",
                                    fontSize: 10,
                                    color: '#5B6474',
                                  }}
                                >
                                  {def.path} · effective: {eff?.state || 'accessible'}
                                </div>
                              </div>
                              <div style={{ display: 'inline-flex', gap: 4, flexShrink: 0 }}>
                                {['default', 'allow', 'block'].map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    disabled={!isSuper || updatePageAccess.isPending}
                                    onClick={() =>
                                      wrap(
                                        () =>
                                          updatePageAccess.mutateAsync({
                                            userId: user.id,
                                            payload: { pageKey: def.key, mode: opt },
                                          }),
                                        `${def.label} override set to ${opt}`
                                      )()
                                    }
                                    style={{
                                      padding: '4px 8px',
                                      borderRadius: 6,
                                      border: '1px solid rgba(255,255,255,.1)',
                                      background:
                                        mode === opt
                                          ? opt === 'allow'
                                            ? 'rgba(24,212,158,.16)'
                                            : opt === 'block'
                                              ? 'rgba(244,88,102,.16)'
                                              : 'rgba(255,255,255,.08)'
                                          : 'transparent',
                                      color:
                                        mode === opt
                                          ? opt === 'allow'
                                            ? '#18D49E'
                                            : opt === 'block'
                                              ? '#F45866'
                                              : '#EEF0F5'
                                          : '#949CAB',
                                      fontFamily: "'JetBrains Mono', monospace",
                                      fontSize: 10,
                                      fontWeight: 600,
                                      cursor: isSuper ? 'pointer' : 'not-allowed',
                                      textTransform: 'capitalize',
                                    }}
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="aud-card aud-danger-zone">
              <div className="aud-card-head">
                <Trash2 size={14} />
                <span className="aud-card-title">Danger zone</span>
              </div>
              <div className="aud-card-body">
                <p style={{
                  margin: 0,
                  fontFamily: "'JetBrains Mono', monospace",
                  fontSize: 'calc(11.5px * var(--font-scale, 1))', lineHeight: 1.6, color: '#949CAB',
                }}>
                  Permanently delete this user, their accounts, and every trade.
                  This action is irreversible.
                </p>
                <div className="aud-actions-grid">
                  <button
                    className="aud-btn danger"
                    disabled={!isSuper || isSelf}
                    onClick={() => setShowDeleteModal(true)}
                    title={
                      !isSuper ? 'Superadmin only' :
                      isSelf   ? 'You cannot delete yourself' :
                      'Delete user and all data'
                    }
                  >
                    <Trash2 size={12} /> Delete user
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <BanUserModal
        isOpen={showBanModal}
        user={user}
        busy={banUser.isPending}
        onCancel={() => setShowBanModal(false)}
        onConfirm={async (reason) => {
          try {
            await banUser.mutateAsync({ userId: user.id, reason });
            toast.success('User banned');
            setShowBanModal(false);
          } catch (err) {
            toast.error(err?.message || 'Ban failed');
          }
        }}
      />

      <ConfirmDangerModal
        isOpen={showDeleteModal}
        title={`Delete ${user.email}?`}
        description="All accounts, trades, layouts, and audit references will be removed. This cannot be undone."
        confirmPhrase={user.email}
        confirmLabel="Delete user"
        busy={deleteUser.isPending}
        onCancel={() => setShowDeleteModal(false)}
        onConfirm={async () => {
          try {
            await deleteUser.mutateAsync(user.id);
            toast.success('User deleted');
            setShowDeleteModal(false);
            navigate('/admin/users');
          } catch (err) {
            toast.error(err?.message || 'Delete failed');
          }
        }}
      />
    </>
  );
}