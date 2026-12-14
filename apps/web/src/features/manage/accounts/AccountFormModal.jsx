import { useState, useEffect, useMemo } from 'react';
import { FaTimes, FaCheck, FaShieldAlt } from 'react-icons/fa';
import { DEFAULT_RISK_PROFILE, DRAWDOWN_TYPES, normalizeRiskProfile } from '@mavrix/shared';

import Portal from '@/shared/components/Portal';
import { useAuth } from '@/app/providers/AuthProvider';
import { createAccount, updateAccount } from '@/shared/api/accounts';
import { queryClient } from '@/shared/api/queryClient';
import { getSelectablePropFirms } from '@/shared/data/propFirmsData';

import './AccountFormModal.css';

const CURRENCIES = ['USD', 'EUR', 'INR', 'GBP'];

const TYPE_OPTIONS = [
  { value: 'Live', title: 'Live', desc: 'Real-money account' },
  { value: 'Demo', title: 'Demo', desc: 'Simulated / paper' },
  { value: 'Backtest', title: 'Backtest', desc: 'Historical testing' },
];

const EMPTY_FORM = {
  name: '',
  balance: '',
  currency: 'USD',
  type: 'Backtest',
  riskProfile: { ...DEFAULT_RISK_PROFILE },
};

function mapPropDrawdownType(raw) {
  const s = String(raw || '').toLowerCase();
  if (s.includes('intraday')) return 'intraday_trailing';
  if (s.includes('eod') || s.includes('dynamic') || s.includes('trailing')) return 'eod_trailing';
  return 'static';
}

function parseConsistencyPct(str) {
  const m = String(str || '').match(/(\d+(?:\.\d+)?)\s*%/);
  return m ? Number(m[1]) : '';
}

function toInputVal(v) {
  return v === null || v === undefined ? '' : String(v);
}

export default function AccountFormModal({ isOpen, account, onClose }) {
  const { user } = useAuth();
  const editingId = account?.id ?? null;

  const [formData, setFormData] = useState(EMPTY_FORM);
  const [presetFirmId, setPresetFirmId] = useState('');
  const [presetPlanId, setPresetPlanId] = useState('');
  const [presetTierIdx, setPresetTierIdx] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const propFirms = useMemo(() => getSelectablePropFirms(), []);
  const selectedFirm = useMemo(
    () => propFirms.find((f) => f.id === presetFirmId) || null,
    [propFirms, presetFirmId]
  );
  const selectedPlan = useMemo(
    () => selectedFirm?.plans.find((p) => p.id === presetPlanId) || null,
    [selectedFirm, presetPlanId]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (account) {
      const rp = normalizeRiskProfile(account.riskProfile);
      setFormData({
        name: account.name ?? '',
        balance: account.balance ?? '',
        currency: account.currency ?? 'USD',
        type: account.type || 'Backtest',
        riskProfile: {
          ...rp,
          maxDrawdownAmount: toInputVal(rp.maxDrawdownAmount),
          dailyLossLimit: toInputVal(rp.dailyLossLimit),
          profitTarget: toInputVal(rp.profitTarget),
          consistencyMaxDayPct: toInputVal(rp.consistencyMaxDayPct),
          maxTradesPerDay: toInputVal(rp.maxTradesPerDay),
          tiltLossStreak: toInputVal(rp.tiltLossStreak),
          warningThresholdPct: toInputVal(rp.warningThresholdPct),
        },
      });
    } else {
      setFormData({
        ...EMPTY_FORM,
        riskProfile: {
          ...DEFAULT_RISK_PROFILE,
          maxDrawdownAmount: '',
          dailyLossLimit: '',
          profitTarget: '',
          consistencyMaxDayPct: '',
          maxTradesPerDay: '',
          tiltLossStreak: '3',
          warningThresholdPct: '75',
        },
      });
    }
    setPresetFirmId('');
    setPresetPlanId('');
    setPresetTierIdx('');
    setError('');
    setSubmitting(false);
  }, [isOpen, account]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const setRisk = (key, val) => {
    setFormData((prev) => ({
      ...prev,
      riskProfile: { ...prev.riskProfile, [key]: val },
    }));
  };

  const applyPresetTier = (firm, plan, tierIdxStr) => {
    setPresetTierIdx(tierIdxStr);
    const tier = plan?.tiers?.[Number(tierIdxStr)];
    if (!firm || !plan || !tier) return;
    const size = Number(tier.size) || 0;
    const toDollar = (val) => {
      if (val == null || Number.isNaN(Number(val))) return '';
      if (tier.mode === 'pct') return String(Math.round((size * Number(val)) / 100));
      return String(val);
    };
    setFormData((prev) => ({
      ...prev,
      balance: prev.balance === '' || Number(prev.balance) === 0 ? String(size) : prev.balance,
      riskProfile: {
        ...prev.riskProfile,
        enabled: true,
        firmLabel: firm.name,
        planName: `${plan.name} ($${(size / 1000).toFixed(0)}K)`,
        drawdownType: mapPropDrawdownType(plan.drawdownType),
        maxDrawdownAmount: toDollar(tier.total),
        dailyLossLimit: toDollar(tier.daily),
        profitTarget: toDollar(tier.target),
        consistencyMaxDayPct: parseConsistencyPct(plan.consistency) || prev.riskProfile.consistencyMaxDayPct,
      },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const { name, balance, currency, type, riskProfile } = formData;
    const trimmed = name.trim();
    const parsedBalance = parseFloat(balance);

    if (!trimmed) {
      setError('Account name is required.');
      return;
    }
    if (!Number.isFinite(parsedBalance) || parsedBalance < 0) {
      setError('Balance must be a non-negative number.');
      return;
    }

    const accountData = {
      name: trimmed,
      balance: parsedBalance,
      currency,
      type,
      riskProfile: type === 'Backtest' ? null : normalizeRiskProfile(riskProfile),
    };

    setSubmitting(true);
    try {
      if (editingId) {
        await updateAccount(editingId, accountData);
      } else {
        await createAccount(user.uid, accountData);
      }
      queryClient.invalidateQueries({ queryKey: ['accounts'] });
      onClose();
    } catch (err) {
      console.error('Error saving account:', err);
      setError(err?.message || 'Failed to save account. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const showRiskSection = formData.type !== 'Backtest';
  const rp = formData.riskProfile || DEFAULT_RISK_PROFILE;

  return (
    <Portal>
      <div
        className="afm-overlay"
        onClick={(e) => { if (e.target === e.currentTarget && !submitting) onClose(); }}
      >
        <div className="afm-modal" role="dialog" aria-modal="true" aria-label={editingId ? 'Edit trading account' : 'Create trading account'}>
          <div className="afm-head">
            <div>
              <h2 className="afm-title">{editingId ? 'Edit Trading Account' : 'Create Trading Account'}</h2>
              <p className="afm-sub">
                {editingId ? 'Update account details & risk guardrails' : 'Set up a capital container for your trades'}
              </p>
            </div>
            <button type="button" className="afm-close" onClick={onClose} disabled={submitting} aria-label="Close">
              <FaTimes />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="afm-form">
            <div className="afm-body">
              {error && <div className="afm-error" role="alert">{error}</div>}

              <div>
                <label className="afm-label" htmlFor="afm-name">Account Name</label>
                <input
                  id="afm-name"
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleChange}
                  required
                  autoFocus
                  className="afm-input"
                  placeholder="e.g., Apex 50K PA #1"
                  disabled={submitting}
                />
              </div>

              <div>
                <span className="afm-label">Type</span>
                <div className="afm-types" role="radiogroup" aria-label="Account type">
                  {TYPE_OPTIONS.map((t) => {
                    const on = formData.type === t.value;
                    return (
                      <button
                        key={t.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={submitting}
                        className={`afm-type is-${t.value.toLowerCase()} ${on ? 'on' : ''}`}
                        onClick={() => setFormData((p) => ({ ...p, type: t.value }))}
                      >
                        <span className="afm-type-check">{on && <FaCheck size={8} />}</span>
                        <span className="afm-type-title">{t.title}</span>
                        <span className="afm-type-desc">{t.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="afm-grid-2">
                <div>
                  <label className="afm-label" htmlFor="afm-balance">Starting Balance</label>
                  <input
                    id="afm-balance"
                    type="number"
                    name="balance"
                    value={formData.balance}
                    onChange={handleChange}
                    required
                    min="0"
                    step="0.01"
                    className="afm-input"
                    placeholder="0.00"
                    disabled={submitting}
                  />
                </div>
                <div>
                  <label className="afm-label" htmlFor="afm-currency">Currency</label>
                  <select
                    id="afm-currency"
                    name="currency"
                    value={formData.currency}
                    onChange={handleChange}
                    className="afm-input afm-select"
                    disabled={submitting}
                  >
                    {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>

              {showRiskSection && (
                <div className="afm-risk-box">
                  <div className="afm-risk-head">
                    <span className="afm-risk-title">
                      <FaShieldAlt size={12} /> Prop-Firm / Risk Guardian
                    </span>
                    <label className="afm-switch">
                      <input
                        type="checkbox"
                        checked={Boolean(rp.enabled)}
                        onChange={(e) => setRisk('enabled', e.target.checked)}
                        disabled={submitting}
                      />
                      <span>{rp.enabled ? 'Active' : 'Disabled'}</span>
                    </label>
                  </div>

                  {rp.enabled && (
                    <div className="afm-risk-fields">
                      <div className="afm-grid-3-sm">
                        <div>
                          <label className="afm-label" htmlFor="afm-firm-preset">Prop Firm Preset</label>
                          <select
                            id="afm-firm-preset"
                            className="afm-input afm-select"
                            value={presetFirmId}
                            disabled={submitting}
                            onChange={(e) => {
                              const nextFirm = propFirms.find((f) => f.id === e.target.value) || null;
                              setPresetFirmId(e.target.value);
                              const firstPlan = nextFirm?.plans?.[0] || null;
                              setPresetPlanId(firstPlan?.id || '');
                              setPresetTierIdx('');
                              if (nextFirm) setRisk('firmLabel', nextFirm.name);
                            }}
                          >
                            <option value="">Custom rules</option>
                            {propFirms.map((f) => (
                              <option key={f.id} value={f.id}>{f.name} ({f.type})</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="afm-label" htmlFor="afm-plan-preset">Program</label>
                          <select
                            id="afm-plan-preset"
                            className="afm-input afm-select"
                            value={presetPlanId}
                            disabled={submitting || !selectedFirm}
                            onChange={(e) => {
                              setPresetPlanId(e.target.value);
                              setPresetTierIdx('');
                            }}
                          >
                            <option value="">-- Select --</option>
                            {(selectedFirm?.plans || []).map((p) => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="afm-label" htmlFor="afm-tier-preset">Size</label>
                          <select
                            id="afm-tier-preset"
                            className="afm-input afm-select"
                            value={presetTierIdx}
                            disabled={submitting || !selectedPlan}
                            onChange={(e) => applyPresetTier(selectedFirm, selectedPlan, e.target.value)}
                          >
                            <option value="">-- Size --</option>
                            {(selectedPlan?.tiers || []).map((t, i) => (
                              <option key={`${t.size}-${i}`} value={String(i)}>
                                ${(Number(t.size) / 1000).toFixed(0)}K
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="afm-grid-2-eq">
                        <div>
                          <label className="afm-label" htmlFor="afm-dd-type">Drawdown Mechanics</label>
                          <select
                            id="afm-dd-type"
                            className="afm-input afm-select"
                            value={rp.drawdownType || 'static'}
                            onChange={(e) => setRisk('drawdownType', e.target.value)}
                            disabled={submitting}
                          >
                            {DRAWDOWN_TYPES.map((dt) => (
                              <option key={dt} value={dt}>
                                {dt === 'static' ? 'Static Drawdown' : dt === 'eod_trailing' ? 'EOD Trailing' : 'Intraday Trailing'}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="afm-label" htmlFor="afm-max-dd">Max Drawdown ($)</label>
                          <input
                            id="afm-max-dd"
                            type="number"
                            min="0"
                            step="1"
                            className="afm-input"
                            placeholder="e.g. 2000"
                            value={rp.maxDrawdownAmount}
                            onChange={(e) => setRisk('maxDrawdownAmount', e.target.value)}
                            disabled={submitting}
                          />
                        </div>
                      </div>

                      <div className="afm-grid-2-eq">
                        <div>
                          <label className="afm-label" htmlFor="afm-dll">Daily Loss Limit ($)</label>
                          <input
                            id="afm-dll"
                            type="number"
                            min="0"
                            step="1"
                            className="afm-input"
                            placeholder="Optional e.g. 1000"
                            value={rp.dailyLossLimit}
                            onChange={(e) => setRisk('dailyLossLimit', e.target.value)}
                            disabled={submitting}
                          />
                        </div>
                        <div>
                          <label className="afm-label" htmlFor="afm-target">Profit Target ($)</label>
                          <input
                            id="afm-target"
                            type="number"
                            min="0"
                            step="1"
                            className="afm-input"
                            placeholder="Optional e.g. 3000"
                            value={rp.profitTarget}
                            onChange={(e) => setRisk('profitTarget', e.target.value)}
                            disabled={submitting}
                          />
                        </div>
                      </div>

                      <div className="afm-grid-3-sm">
                        <div>
                          <label className="afm-label" htmlFor="afm-cons">Consistency Max Day %</label>
                          <input
                            id="afm-cons"
                            type="number"
                            min="1"
                            max="100"
                            step="1"
                            className="afm-input"
                            placeholder="e.g. 40"
                            value={rp.consistencyMaxDayPct}
                            onChange={(e) => setRisk('consistencyMaxDayPct', e.target.value)}
                            disabled={submitting}
                          />
                        </div>
                        <div>
                          <label className="afm-label" htmlFor="afm-max-trades">Max Trades / Day</label>
                          <input
                            id="afm-max-trades"
                            type="number"
                            min="1"
                            step="1"
                            className="afm-input"
                            placeholder="e.g. 4"
                            value={rp.maxTradesPerDay}
                            onChange={(e) => setRisk('maxTradesPerDay', e.target.value)}
                            disabled={submitting}
                          />
                        </div>
                        <div>
                          <label className="afm-label" htmlFor="afm-tilt">Tilt Loss Streak</label>
                          <input
                            id="afm-tilt"
                            type="number"
                            min="1"
                            step="1"
                            className="afm-input"
                            placeholder="3"
                            value={rp.tiltLossStreak}
                            onChange={(e) => setRisk('tiltLossStreak', e.target.value)}
                            disabled={submitting}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="afm-foot">
              <button type="button" className="afm-btn" onClick={onClose} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" className="afm-btn-primary" disabled={submitting}>
                {submitting ? 'Saving…' : editingId ? 'Save Changes' : 'Create Account'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
}