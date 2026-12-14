import { useEffect, useMemo, useState } from 'react';
import {
  FaTimes,
  FaPlus,
  FaEdit,
  FaTrash,
  FaFileCsv,
  FaFileInvoiceDollar,
  FaCheck,
} from 'react-icons/fa';
import { toast } from 'sonner';
import Portal from '@/shared/components/Portal';
import {
  downloadAccountTaxCsv,
  useAccountCashEvents,
  useCreateCashEvent,
  useDeleteCashEvent,
  useUpdateCashEvent,
} from '@/shared/api/proFeatures';

const TYPE_OPTIONS = [
  { value: 'eval_fee', label: 'Eval Fee', sign: '-' },
  { value: 'reset_fee', label: 'Reset Fee', sign: '-' },
  { value: 'payout', label: 'Payout', sign: '+' },
  { value: 'fee_refund', label: 'Fee Refund', sign: '+' },
  { value: 'deposit', label: 'Deposit', sign: '+' },
  { value: 'withdrawal', label: 'Withdrawal', sign: '-' },
];

const TYPE_META = Object.fromEntries(TYPE_OPTIONS.map((t) => [t.value, t]));

const CSS = `
  .cld-backdrop {
    position: fixed; inset: 0; z-index: 1200;
    background: rgba(5,7,11,.68);
    backdrop-filter: blur(6px);
    display: flex; justify-content: flex-end;
  }
  .cld-panel {
    width: min(560px, 100vw);
    height: 100vh;
    background: linear-gradient(180deg, #13161E, #0B0D12);
    border-left: 1px solid rgba(255,255,255,.1);
    box-shadow: -24px 0 64px rgba(0,0,0,.75);
    display: flex; flex-direction: column;
    color: #EEF0F5;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
    font-variant-numeric: tabular-nums;
  }
  .cld-head {
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 18px 20px; border-bottom: 1px solid rgba(255,255,255,.07);
  }
  .cld-title-wrap { min-width: 0; }
  .cld-eyebrow {
    display: inline-flex; align-items: center; gap: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 10px; font-weight: 700; letter-spacing: .14em; text-transform: uppercase;
    color: var(--accent, #E4B45A);
  }
  .cld-title {
    margin: 4px 0 0; font-size: 17px; font-weight: 700; letter-spacing: -.015em;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .cld-close {
    width: 34px; height: 34px; border-radius: 9px;
    border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.03);
    color: #949CAB; display: grid; place-items: center; cursor: pointer;
  }
  .cld-close:hover { color: #EEF0F5; border-color: rgba(255,255,255,.22); }
  .cld-body { flex: 1; overflow-y: auto; padding: 18px 20px 28px; display: flex; flex-direction: column; gap: 16px; }
  .cld-kpis {
    display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;
  }
  .cld-kpi {
    padding: 11px 13px; border-radius: 11px;
    background: rgba(255,255,255,.025); border: 1px solid rgba(255,255,255,.07);
  }
  .cld-kpi-label {
    display: block; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 10px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: #6E788A;
  }
  .cld-kpi-val {
    display: block; margin-top: 4px; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 17px; font-weight: 700; color: #EEF0F5;
  }
  .cld-kpi-val.pos { color: #18D49E; }
  .cld-kpi-val.neg { color: #F45866; }
  .cld-kpi-sub {
    display: block; margin-top: 2px; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 10.5px; color: #8E97A8;
  }
  .cld-tax-bar {
    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
    padding: 11px 13px; border-radius: 11px;
    background: rgba(255,255,255,.025); border: 1px solid rgba(255,255,255,.08);
  }
  .cld-tax-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .cld-select, .cld-input {
    height: 34px; padding: 0 10px; border-radius: 8px;
    background: rgba(0,0,0,.42); border: 1px solid rgba(255,255,255,.11);
    color: #EEF0F5; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px;
    outline: none;
  }
  .cld-select:focus, .cld-input:focus { border-color: var(--accent, #E4B45A); }
  .cld-btn {
    display: inline-flex; align-items: center; gap: 6px;
    height: 34px; padding: 0 12px; border-radius: 8px;
    border: 1px solid rgba(255,255,255,.12); background: rgba(255,255,255,.04);
    color: #EEF0F5; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11.5px; font-weight: 600;
    cursor: pointer;
  }
  .cld-btn:hover:not(:disabled) { border-color: var(--accent, #E4B45A); color: var(--accent, #E4B45A); }
  .cld-btn:disabled { opacity: .5; cursor: not-allowed; }
  .cld-btn-primary {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    height: 34px; padding: 0 14px; border-radius: 8px; border: none;
    background: linear-gradient(135deg, var(--accent, #E4B45A), var(--accent-2, #F59E0B));
    color: #08090C; font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11.5px; font-weight: 700;
    cursor: pointer;
  }
  .cld-btn-primary:disabled { opacity: .55; cursor: not-allowed; }
  .cld-form {
    padding: 14px; border-radius: 12px;
    background: rgba(255,255,255,.025); border: 1px solid rgba(255,255,255,.08);
    display: flex; flex-direction: column; gap: 10px;
  }
  .cld-form-grid {
    display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px;
  }
  .cld-field { display: flex; flex-direction: column; gap: 4px; }
  .cld-field.full { grid-column: 1 / -1; }
  .cld-field label {
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10.5px; font-weight: 600; color: #8E97A8;
  }
  .cld-list { display: flex; flex-direction: column; gap: 8px; }
  .cld-item {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 11px 13px; border-radius: 10px;
    background: rgba(255,255,255,.02); border: 1px solid rgba(255,255,255,.06);
  }
  .cld-item-main { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .cld-item-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .cld-tag {
    padding: 2px 7px; border-radius: 5px; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 10px; font-weight: 700; text-transform: uppercase;
  }
  .cld-tag.is-in { color: #18D49E; background: rgba(24,212,158,.12); }
  .cld-tag.is-out { color: #FB7185; background: rgba(244,88,102,.12); }
  .cld-item-date { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; color: #8E97A8; }
  .cld-item-notes { font-size: 12px; color: #B4BCCB; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cld-item-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .cld-amt { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13.5px; font-weight: 700; }
  .cld-amt.is-in { color: #18D49E; }
  .cld-amt.is-out { color: #FB7185; }
  .cld-icon {
    width: 28px; height: 28px; border-radius: 7px;
    border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.03);
    color: #949CAB; display: grid; place-items: center; cursor: pointer;
  }
  .cld-icon:hover { color: var(--accent, #E4B45A); border-color: var(--accent, #E4B45A); }
  .cld-icon.is-danger:hover { color: #FB7185; border-color: rgba(244,88,102,.45); }
  .cld-empty {
    padding: 24px; text-align: center; border-radius: 10px;
    border: 1px dashed rgba(255,255,255,.1); color: #6E788A; font-size: 12.5px;
  }
`;

function fmtMoney(n, currency = 'USD', signed = false) {
  const v = Number(n || 0);
  const abs = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'INR' ? '₹' : '$';
  const sign = v < 0 ? '-' : signed && v > 0 ? '+' : '';
  return `${sign}${sym}${abs}`;
}

export default function CashLedgerDrawer({ account, onClose }) {
  const isOpen = Boolean(account?.id);
  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currentYear = new Date().getFullYear();

  const { data, isLoading } = useAccountCashEvents(account?.id, { enabled: isOpen });
  const createMut = useCreateCashEvent();
  const updateMut = useUpdateCashEvent();
  const deleteMut = useDeleteCashEvent();

  const [taxYear, setTaxYear] = useState(String(currentYear));
  const [exportingCsv, setExportingCsv] = useState(false);

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    type: 'eval_fee',
    amount: '',
    date: today,
    firmName: '',
    splitPct: '',
    notes: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    setEditingId(null);
    setForm({
      type: 'eval_fee',
      amount: '',
      date: today,
      firmName: account?.riskProfile?.firmLabel || '',
      splitPct: '',
      notes: '',
    });
  }, [isOpen, account, today]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !account) return null;

  const events = data?.events || [];
  const stats = data?.stats || {
    evalFees: 0,
    resetFees: 0,
    totalFees: 0,
    totalPayouts: 0,
    netPropCashflow: 0,
    netAllCashflow: 0,
    roiPct: null,
  };
  const currency = account.currency || 'USD';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const amt = Number(form.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error('Enter a positive amount');
      return;
    }
    const payload = {
      type: form.type,
      amount: amt,
      currency,
      date: form.date || today,
      firmName: form.firmName.trim(),
      splitPct: form.type === 'payout' && form.splitPct !== '' ? Number(form.splitPct) : null,
      notes: form.notes.trim(),
    };
    try {
      if (editingId) {
        await updateMut.mutateAsync({ accountId: account.id, eventId: editingId, payload });
        toast.success('Cash entry updated');
      } else {
        await createMut.mutateAsync({ accountId: account.id, payload });
        toast.success('Cash entry logged');
      }
      setEditingId(null);
      setForm({
        type: form.type,
        amount: '',
        date: today,
        firmName: account?.riskProfile?.firmLabel || '',
        splitPct: '',
        notes: '',
      });
    } catch (err) {
      toast.error(err?.message || 'Could not save cash entry');
    }
  };

  const startEdit = (ev) => {
    setEditingId(ev.id);
    setForm({
      type: ev.type,
      amount: String(ev.amount),
      date: ev.date || today,
      firmName: ev.firmName || '',
      splitPct: ev.splitPct != null ? String(ev.splitPct) : '',
      notes: ev.notes || '',
    });
  };

  const handleDelete = async (ev) => {
    try {
      await deleteMut.mutateAsync({ accountId: account.id, eventId: ev.id });
      toast.success('Cash entry removed');
    } catch (err) {
      toast.error(err?.message || 'Could not remove entry');
    }
  };

  const handleDownloadCsv = async () => {
    setExportingCsv(true);
    try {
      await downloadAccountTaxCsv(account.id, taxYear === 'all' ? '' : taxYear);
      toast.success('CPA Tax CSV downloaded');
    } catch (err) {
      toast.error(err?.message || 'Tax CSV export failed');
    } finally {
      setExportingCsv(false);
    }
  };

  const saving = createMut.isPending || updateMut.isPending;

  return (
    <Portal>
      <style>{CSS}</style>
      <div className="cld-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Account Cash Ledger">
        <div className="cld-panel" onClick={(e) => e.stopPropagation()}>
          <div className="cld-head">
            <div className="cld-title-wrap">
              <span className="cld-eyebrow">
                <FaFileInvoiceDollar size={11} /> Prop Ledger &amp; Tax Export
              </span>
              <h2 className="cld-title" title={account.name}>
                {account.name} · {currency}
              </h2>
            </div>
            <button type="button" className="cld-close" onClick={onClose} aria-label="Close drawer">
              <FaTimes size={13} />
            </button>
          </div>

          <div className="cld-body">
            <div className="cld-kpis">
              <div className="cld-kpi">
                <span className="cld-kpi-label">Net Prop Cashflow</span>
                <span className={`cld-kpi-val ${stats.netPropCashflow >= 0 ? 'pos' : 'neg'}`}>
                  {fmtMoney(stats.netPropCashflow, currency, true)}
                </span>
                <span className="cld-kpi-sub">
                  {stats.roiPct != null ? `${stats.roiPct >= 0 ? '+' : ''}${stats.roiPct.toFixed(1)}% ROI on fees` : 'Payouts + Refunds − Fees'}
                </span>
              </div>
              <div className="cld-kpi">
                <span className="cld-kpi-label">Total Payouts</span>
                <span className="cld-kpi-val pos">{fmtMoney(stats.totalPayouts, currency)}</span>
                <span className="cld-kpi-sub">Refunds: {fmtMoney(stats.refunds || 0, currency)}</span>
              </div>
              <div className="cld-kpi">
                <span className="cld-kpi-label">Eval &amp; Reset Fees</span>
                <span className={`cld-kpi-val ${stats.totalFees > 0 ? 'neg' : ''}`}>
                  {stats.totalFees > 0 ? `-${fmtMoney(stats.totalFees, currency)}` : fmtMoney(0, currency)}
                </span>
                <span className="cld-kpi-sub">
                  Eval {fmtMoney(stats.evalFees, currency)} · Reset {fmtMoney(stats.resetFees, currency)}
                </span>
              </div>
              <div className="cld-kpi">
                <span className="cld-kpi-label">All Cashflow</span>
                <span className={`cld-kpi-val ${stats.netAllCashflow >= 0 ? 'pos' : 'neg'}`}>
                  {fmtMoney(stats.netAllCashflow, currency, true)}
                </span>
                <span className="cld-kpi-sub">{events.length} ledger {events.length === 1 ? 'entry' : 'entries'}</span>
              </div>
            </div>

            <div className="cld-tax-bar">
              <div className="cld-tax-left">
                <span className="cld-kpi-label" style={{ margin: 0 }}>CPA Tax Pack</span>
                <select
                  className="cld-select"
                  value={taxYear}
                  onChange={(e) => setTaxYear(e.target.value)}
                  aria-label="Tax year"
                >
                  <option value="all">All Years</option>
                  {[0, 1, 2, 3].map((off) => (
                    <option key={off} value={String(currentYear - off)}>
                      {currentYear - off}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="cld-btn"
                disabled={exportingCsv}
                onClick={handleDownloadCsv}
              >
                <FaFileCsv size={12} />
                {exportingCsv ? 'Exporting…' : 'Download CPA Tax CSV'}
              </button>
            </div>

            <form className="cld-form" onSubmit={handleSubmit}>
              <div className="cld-form-grid">
                <div className="cld-field">
                  <label htmlFor="cld-type">Entry Type</label>
                  <select
                    id="cld-type"
                    className="cld-select"
                    value={form.type}
                    onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                  >
                    {TYPE_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
                <div className="cld-field">
                  <label htmlFor="cld-amount">Amount ({currency})</label>
                  <input
                    id="cld-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    className="cld-input"
                    placeholder="e.g. 149.00"
                    value={form.amount}
                    onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                  />
                </div>
                <div className="cld-field">
                  <label htmlFor="cld-date">Date</label>
                  <input
                    id="cld-date"
                    type="date"
                    required
                    className="cld-input"
                    value={form.date}
                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                  />
                </div>
                <div className="cld-field">
                  <label htmlFor="cld-firm">Prop Firm / Desk</label>
                  <input
                    id="cld-firm"
                    type="text"
                    maxLength={80}
                    className="cld-input"
                    placeholder="Topstep, Apex, FTMO…"
                    value={form.firmName}
                    onChange={(e) => setForm((p) => ({ ...p, firmName: e.target.value }))}
                  />
                </div>
                {form.type === 'payout' && (
                  <div className="cld-field">
                    <label htmlFor="cld-split">Trader Split %</label>
                    <input
                      id="cld-split"
                      type="number"
                      min="1"
                      max="100"
                      step="0.5"
                      className="cld-input"
                      placeholder="e.g. 90"
                      value={form.splitPct}
                      onChange={(e) => setForm((p) => ({ ...p, splitPct: e.target.value }))}
                    />
                  </div>
                )}
                <div className={`cld-field ${form.type === 'payout' ? '' : 'full'}`}>
                  <label htmlFor="cld-notes">Notes</label>
                  <input
                    id="cld-notes"
                    type="text"
                    maxLength={500}
                    className="cld-input"
                    placeholder="Invoice ID, payout cycle, combine number…"
                    value={form.notes}
                    onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                {editingId && (
                  <button
                    type="button"
                    className="cld-btn"
                    onClick={() => {
                      setEditingId(null);
                      setForm({
                        type: 'eval_fee',
                        amount: '',
                        date: today,
                        firmName: account?.riskProfile?.firmLabel || '',
                        splitPct: '',
                        notes: '',
                      });
                    }}
                  >
                    Cancel Edit
                  </button>
                )}
                <button type="submit" className="cld-btn-primary" disabled={saving}>
                  {editingId ? <FaCheck size={10} /> : <FaPlus size={10} />}
                  {saving ? 'Saving…' : editingId ? 'Update Entry' : 'Add Cash Entry'}
                </button>
              </div>
            </form>

            {isLoading ? (
              <div className="cld-empty">Loading cash ledger…</div>
            ) : events.length === 0 ? (
              <div className="cld-empty">
                No cash entries yet. Log evaluation fees, reset costs, payouts, or deposits above to track true Net Prop ROI.
              </div>
            ) : (
              <div className="cld-list">
                {events.map((ev) => {
                  const meta = TYPE_META[ev.type] || { label: ev.type, sign: '-' };
                  const isIn = meta.sign === '+';
                  return (
                    <div key={ev.id} className="cld-item">
                      <div className="cld-item-main">
                        <div className="cld-item-top">
                          <span className={`cld-tag ${isIn ? 'is-in' : 'is-out'}`}>{meta.label}</span>
                          <span className="cld-item-date">{ev.date}</span>
                          {ev.firmName && <span className="cld-item-date">· {ev.firmName}</span>}
                          {ev.splitPct != null && <span className="cld-item-date">· {ev.splitPct}% split</span>}
                        </div>
                        {ev.notes && <span className="cld-item-notes" title={ev.notes}>{ev.notes}</span>}
                      </div>
                      <div className="cld-item-right">
                        <span className={`cld-amt ${isIn ? 'is-in' : 'is-out'}`}>
                          {isIn ? '+' : '-'}{fmtMoney(ev.amount, ev.currency || currency)}
                        </span>
                        <button type="button" className="cld-icon" onClick={() => startEdit(ev)} title="Edit entry" aria-label="Edit entry">
                          <FaEdit size={11} />
                        </button>
                        <button type="button" className="cld-icon is-danger" onClick={() => handleDelete(ev)} title="Delete entry" aria-label="Delete entry">
                          <FaTrash size={11} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
