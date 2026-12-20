import { useState } from 'react';
import { KeyRound, Plus, Trash2, CheckCircle2, Clock, Power } from 'lucide-react';
import { toast } from 'sonner';
import {
  useAdminPromos,
  useAdminCreatePromo,
  useAdminUpdatePromo,
  useAdminDeletePromo,
  useAdminBillingRequests,
  useAdminApproveBillingRequest,
} from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';

const CSS = `
  .apm-root { display: flex; flex-direction: column; gap: 20px; }
  .apm-grid { display: grid; grid-template-columns: 360px 1fr; gap: 18px; align-items: start; }
  @media (max-width: 980px) { .apm-grid { grid-template-columns: 1fr; } }
  .apm-card {
    border-radius: 14px; background: #101217; border: 1px solid rgba(255,255,255,.08);
    padding: 18px; display: flex; flex-direction: column; gap: 14px;
  }
  .apm-card h3 {
    margin: 0; font-family: var(--font-display, 'Outfit', sans-serif);
    font-size: 16px; font-weight: 700; color: #EEF0F5;
  }
  .apm-field { display: flex; flex-direction: column; gap: 5px; }
  .apm-field span {
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10.5px; font-weight: 700;
    letter-spacing: .08em; text-transform: uppercase; color: #949CAB;
  }
  .apm-input {
    height: 36px; padding: 0 11px; border-radius: 8px;
    border: 1px solid rgba(255,255,255,.12); background: #07080B; color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12.5px; outline: none;
  }
  .apm-input:focus { border-color: var(--accent); }
  .apm-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .apm-btn {
    height: 36px; padding: 0 14px; border-radius: 8px; border: 1px solid rgba(255,255,255,.12);
    background: rgba(255,255,255,.04); color: #EEF0F5; cursor: pointer;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 700;
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  }
  .apm-btn.is-primary { background: var(--accent); color: #07080B; border-color: var(--accent); }
  .apm-btn.is-win { background: rgba(24,212,158,.12); color: #18D49E; border-color: rgba(24,212,158,.35); }
  .apm-btn.is-danger:hover { color: #F45866; border-color: rgba(244,88,102,.4); }
  .apm-table { width: 100%; border-collapse: collapse; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-variant-numeric: tabular-nums; }
  .apm-table th {
    text-align: left; padding: 10px 12px; font-size: 10px; text-transform: uppercase; letter-spacing: .08em;
    color: #949CAB; border-bottom: 1px solid rgba(255,255,255,.08);
  }
  .apm-table td { padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,.05); color: #EEF0F5; vertical-align: middle; }
  .apm-pill {
    display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 5px;
    font-size: 10px; font-weight: 700; text-transform: uppercase; border: 1px solid;
  }
  .apm-pill.ok { color: #18D49E; border-color: rgba(24,212,158,.35); background: rgba(24,212,158,.08); }
  .apm-pill.off { color: #949CAB; border-color: rgba(255,255,255,.15); background: rgba(255,255,255,.04); }
`;

export default function AdminPromosPage() {
  useAdminPageHeader({
    eyebrow: 'Monetization',
    title: 'Promos & Billing',
    subtitle: 'Issue invite/promo codes and approve Pro activation requests',
  });

  const [code, setCode] = useState('');
  const [durationDays, setDurationDays] = useState('30');
  const [maxUses, setMaxUses] = useState('25');
  const [note, setNote] = useState('');

  const promosQ = useAdminPromos();
  const requestsQ = useAdminBillingRequests();
  const createM = useAdminCreatePromo();
  const updateM = useAdminUpdatePromo();
  const deleteM = useAdminDeletePromo();
  const approveM = useAdminApproveBillingRequest();

  const promos = promosQ.data?.promos || [];
  const requests = requestsQ.data?.requests || [];

  const handleCreate = async (e) => {
    e.preventDefault();
    const clean = code.trim().toUpperCase();
    if (!clean) {
      toast.error('Enter a code name');
      return;
    }
    try {
      await createM.mutateAsync({
        code: clean,
        plan: 'pro',
        durationDays: durationDays ? Number(durationDays) : null,
        maxUses: Number(maxUses) || 25,
        note: note.trim(),
      });
      setCode('');
      setNote('');
      toast.success(`Promo code ${clean} created`);
    } catch (ex) {
      toast.error(ex?.message || 'Could not create promo code');
    }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="apm-root">
        <section className="apm-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3>Pending Pro Activation Requests ({requests.length})</h3>
          </div>
          {requests.length === 0 ? (
            <div style={{ color: '#949CAB', fontSize: 13 }}>No pending Pro activation requests.</div>
          ) : (
            <table className="apm-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Cycle</th>
                  <th>Note</th>
                  <th>Requested</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{r.user?.username || r.user?.email}</div>
                      <div style={{ fontSize: 11, color: '#949CAB' }}>{r.user?.email}</div>
                    </td>
                    <td>{r.billingCycle}</td>
                    <td style={{ color: '#949CAB' }}>{r.requestNote || '—'}</td>
                    <td style={{ color: '#949CAB' }}>
                      <Clock size={12} style={{ display: 'inline', marginRight: 5 }} />
                      {r.requestedAt ? new Date(r.requestedAt).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="apm-btn is-win"
                        disabled={approveM.isPending}
                        onClick={async () => {
                          try {
                            await approveM.mutateAsync(r.userId);
                            toast.success(`Granted PRO to ${r.user?.email}`);
                          } catch (ex) {
                            toast.error(ex?.message || 'Failed to approve');
                          }
                        }}
                      >
                        <CheckCircle2 size={14} /> Approve PRO
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <div className="apm-grid">
          <form className="apm-card" onSubmit={handleCreate}>
            <h3>Create Promo / Invite Code</h3>
            <label className="apm-field">
              <span>Code</span>
              <input
                className="apm-input"
                placeholder="MAVRIXPRO30"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
            </label>
            <div className="apm-row">
              <label className="apm-field">
                <span>Duration (days, blank = lifetime)</span>
                <input
                  className="apm-input"
                  type="number"
                  min="1"
                  max="3650"
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                />
              </label>
              <label className="apm-field">
                <span>Max Uses</span>
                <input
                  className="apm-input"
                  type="number"
                  min="1"
                  max="100000"
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                />
              </label>
            </div>
            <label className="apm-field">
              <span>Internal Note</span>
              <input
                className="apm-input"
                placeholder="e.g. Launch cohort #1"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <button type="submit" className="apm-btn is-primary" disabled={createM.isPending}>
              <Plus size={14} /> {createM.isPending ? 'Creating…' : 'Create Code'}
            </button>
          </form>

          <section className="apm-card">
            <h3>Issued Promo Codes ({promos.length})</h3>
            {promos.length === 0 ? (
              <div style={{ color: '#949CAB', fontSize: 13 }}>No promo codes created yet.</div>
            ) : (
              <table className="apm-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Access</th>
                    <th>Uses</th>
                    <th>Status</th>
                    <th>Note</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {promos.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <KeyRound size={12} style={{ display: 'inline', marginRight: 6, color: 'var(--accent)' }} />
                        <b>{p.code}</b>
                      </td>
                      <td>{p.durationDays ? `${p.durationDays}d` : 'Lifetime'}</td>
                      <td>{p.usedCount} / {p.maxUses}</td>
                      <td>
                        <span className={`apm-pill ${p.isActive ? 'ok' : 'off'}`}>
                          {p.isActive ? 'Active' : 'Paused'}
                        </span>
                      </td>
                      <td style={{ color: '#949CAB' }}>{p.note || '—'}</td>
                      <td style={{ textAlign: 'right', display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
                        <button
                          type="button"
                          className="apm-btn"
                          style={{ height: 30, padding: '0 9px' }}
                          title={p.isActive ? 'Pause code' : 'Activate code'}
                          onClick={async () => {
                            try {
                              await updateM.mutateAsync({ id: p.id, patch: { isActive: !p.isActive } });
                              toast.success(`${p.code} ${p.isActive ? 'paused' : 'activated'}`);
                            } catch (ex) {
                              toast.error(ex?.message || 'Failed to update promo code');
                            }
                          }}
                        >
                          <Power size={13} />
                        </button>
                        <button
                          type="button"
                          className="apm-btn is-danger"
                          style={{ height: 30, padding: '0 9px' }}
                          title="Delete code"
                          onClick={async () => {
                            try {
                              await deleteM.mutateAsync(p.id);
                              toast.success(`Deleted ${p.code}`);
                            } catch (ex) {
                              toast.error(ex?.message || 'Failed to delete promo code');
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
