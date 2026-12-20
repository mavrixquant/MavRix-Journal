import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, Check, KeyRound, Sparkles, Clock, CheckCircle2, ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { PLAN_TIERS, PLAN_FEATURE_MATRIX } from '@mavrix/shared';
import { useAuth } from '@/app/providers/AuthProvider';
import {
  useBillingMe,
  useBillingPlans,
  useCheckoutIntent,
  useRedeemPromo,
} from '@/shared/api/billing';
import { isProUser } from './PlanGate';

const CSS = `
  .pr-root {
    min-height: 100vh;
    background: #07080B;
    color: #EEF0F5;
    padding: 28px clamp(16px, 4vw, 48px) 72px;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
  }
  .pr-wrap { max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 28px; }
  .pr-topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .pr-back {
    display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px;
    border-radius: 9px; border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03); color: #949CAB; text-decoration: none;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 600;
  }
  .pr-back:hover { color: #EEF0F5; border-color: rgba(255,255,255,.22); }
  .pr-mode {
    display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px;
    border-radius: 8px; border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    color: var(--accent); font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; font-weight: 700;
  }
  .pr-hero { text-align: center; max-width: 680px; margin: 4px auto 0; }
  .pr-eyebrow {
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 11px; font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase; color: var(--accent); margin-bottom: 10px;
  }
  .pr-hero h1 {
    margin: 0 0 12px; font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: clamp(2rem, 3.8vw, 2.8rem); font-weight: 800; letter-spacing: -.03em; line-height: 1.08;
  }
  .pr-hero p { margin: 0; color: #949CAB; font-size: 15px; line-height: 1.6; }

  .pr-cycle-row { display: flex; justify-content: center; margin-top: 18px; }
  .pr-seg {
    display: inline-flex; padding: 4px; gap: 4px; border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1); background: #101217;
  }
  .pr-seg button {
    border: 0; background: transparent; color: #949CAB; padding: 7px 16px; border-radius: 7px;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 600; cursor: pointer;
  }
  .pr-seg button.is-on { background: var(--accent); color: #07080B; font-weight: 700; }

  .pr-cards { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
  @media (max-width: 820px) { .pr-cards { grid-template-columns: 1fr; } }

  .pr-card {
    border-radius: 16px; border: 1px solid rgba(255,255,255,.09); background: #101217;
    padding: 28px; display: flex; flex-direction: column; gap: 18px;
  }
  .pr-card.is-pro {
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    background: radial-gradient(360px 180px at 80% 0%, color-mix(in srgb, var(--accent) 11%, transparent), transparent 72%), #101217;
  }
  .pr-card-top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .pr-card-top h2 { margin: 0; font-family: var(--font-display, 'Outfit', system-ui, sans-serif); font-size: 22px; font-weight: 700; }
  .pr-badge {
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 10.5px; font-weight: 700;
    padding: 4px 9px; border-radius: 6px; border: 1px solid rgba(255,255,255,.12); color: #949CAB;
  }
  .pr-card.is-pro .pr-badge { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 35%, transparent); }
  .pr-price {
    display: flex; align-items: baseline; gap: 8px;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-variant-numeric: tabular-nums;
  }
  .pr-price strong { font-size: 36px; font-weight: 800; line-height: 1; }
  .pr-price span { font-size: 12.5px; color: #949CAB; }
  .pr-tagline { margin: 0; color: #949CAB; font-size: 13.5px; line-height: 1.55; }
  .pr-list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 10px; }
  .pr-list li { display: flex; align-items: flex-start; gap: 10px; font-size: 13.5px; color: #DDE2EC; line-height: 1.45; }
  .pr-list li svg { flex-shrink: 0; margin-top: 2px; color: #18D49E; }
  .pr-card.is-pro .pr-list li svg { color: var(--accent); }

  .pr-cta-btn {
    margin-top: auto; height: 44px; border-radius: 10px; border: 1px solid rgba(255,255,255,.14);
    background: rgba(255,255,255,.04); color: #EEF0F5; text-decoration: none;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12.5px; font-weight: 700;
    cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  }
  .pr-cta-btn.is-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2)); color: #07080B; border: 0;
  }
  .pr-cta-btn:disabled { opacity: .6; cursor: not-allowed; }

  .pr-promo-box {
    border-radius: 16px; border: 1px solid rgba(255,255,255,.09); background: #101217;
    padding: 22px 24px; display: grid; grid-template-columns: 1.2fr 1fr; gap: 20px; align-items: center;
  }
  @media (max-width: 820px) { .pr-promo-box { grid-template-columns: 1fr; } }
  .pr-promo-form { display: flex; gap: 10px; }
  @media (max-width: 520px) { .pr-promo-form { flex-direction: column; } }
  .pr-input {
    flex: 1; height: 42px; padding: 0 13px; border-radius: 10px;
    border: 1px solid rgba(255,255,255,.14); background: #07080B; color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 13px; letter-spacing: .06em;
    text-transform: uppercase; outline: none;
  }
  .pr-input:focus { border-color: var(--accent); }

  .pr-table-card {
    border-radius: 16px; border: 1px solid rgba(255,255,255,.09); background: #101217; overflow: hidden;
  }
  .pr-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .pr-table th, .pr-table td {
    padding: 13px 18px; border-bottom: 1px solid rgba(255,255,255,.06); text-align: left;
  }
  .pr-table th {
    background: rgba(255,255,255,.02); font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #949CAB;
  }
  .pr-table td.mono { font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; font-weight: 600; }
  .pr-table tr:last-child td { border-bottom: 0; }
`;

export default function PricingPage() {
  const { user, refreshUser } = useAuth();
  const [cycle, setCycle] = useState('monthly');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');

  const plansQ = useBillingPlans();
  const meQ = useBillingMe({ enabled: !!user });
  const redeemM = useRedeemPromo();
  const intentM = useCheckoutIntent();

  const catalog = plansQ.data;
  const plans = catalog?.plans || [PLAN_TIERS.free, PLAN_TIERS.pro];
  const matrix = catalog?.featureMatrix || PLAN_FEATURE_MATRIX;
  const proUser = isProUser(user);
  const sub = meQ.data?.subscription;
  const isPending = sub?.status === 'pending_activation';

  const handleRedeem = async (e) => {
    e.preventDefault();
    if (!code.trim()) {
      toast.error('Enter a promo or invite code');
      return;
    }
    try {
      await redeemM.mutateAsync(code.trim().toUpperCase());
      await refreshUser?.();
      setCode('');
      toast.success('Promo code applied! Your account now has PRO access.');
    } catch (ex) {
      toast.error(ex?.message || 'Could not redeem code');
    }
  };

  const handleRequestPro = async () => {
    try {
      await intentM.mutateAsync({ tier: 'pro', billingCycle: cycle, note });
      toast.success('Pro activation request submitted. An admin can approve it directly.');
    } catch (ex) {
      toast.error(ex?.message || 'Could not submit request');
    }
  };

  const freeTier = plans.find((p) => p.id === 'free') || PLAN_TIERS.free;
  const proTier = plans.find((p) => p.id === 'pro') || PLAN_TIERS.pro;
  const proDisplayPrice = cycle === 'annual' ? proTier.annualPriceUsd : proTier.monthlyPriceUsd;

  return (
    <>
      <style>{CSS}</style>
      <div className="pr-root">
        <div className="pr-wrap">
          <div className="pr-topbar">
            <Link to={user ? '/journal' : '/'} className="pr-back">
              <ArrowLeft size={14} />
              <span>{user ? 'Back to Journal' : 'Back to Home'}</span>
            </Link>
            <div className="pr-mode">
              <ShieldCheck size={14} />
              <span>Free Early Access Mode · Promo &amp; Admin Activation Live</span>
            </div>
          </div>

          <header className="pr-hero">
            <div className="pr-eyebrow">Transparent Plans</div>
            <h1>Start free. Upgrade to quant-grade execution when ready.</h1>
            <p>
              Core journaling, broker imports, playbooks, and calculators are free forever. Unlock Multi-Asset Replay, Pro Charting, and GEX analytics with an invite code or early-access Pro activation.
            </p>
            <div className="pr-cycle-row">
              <div className="pr-seg" role="group" aria-label="Billing cycle">
                <button type="button" className={cycle === 'monthly' ? 'is-on' : ''} onClick={() => setCycle('monthly')}>
                  Monthly
                </button>
                <button type="button" className={cycle === 'annual' ? 'is-on' : ''} onClick={() => setCycle('annual')}>
                  Annual (Save 17%)
                </button>
              </div>
            </div>
          </header>

          <section className="pr-cards">
            <article className="pr-card">
              <div className="pr-card-top">
                <h2>{freeTier.name}</h2>
                <span className="pr-badge">{freeTier.badge}</span>
              </div>
              <div className="pr-price">
                <strong>$0</strong>
                <span>/ month · forever</span>
              </div>
              <p className="pr-tagline">{freeTier.tagline}</p>
              <ul className="pr-list">
                {freeTier.highlights.map((h) => (
                  <li key={h}><Check size={16} /><span>{h}</span></li>
                ))}
              </ul>
              {user ? (
                <Link to="/journal" className="pr-cta-btn">
                  {proUser ? 'Included in your Pro plan' : 'Current Active Plan'}
                </Link>
              ) : (
                <Link to="/signup" className="pr-cta-btn">Create Free Account</Link>
              )}
            </article>

            <article className="pr-card is-pro">
              <div className="pr-card-top">
                <h2>{proTier.name}</h2>
                <span className="pr-badge">{proTier.badge}</span>
              </div>
              <div className="pr-price">
                <strong>${proDisplayPrice}</strong>
                <span>/ month {cycle === 'annual' ? '(billed annually · future tier)' : '· $0 in Early Access'}</span>
              </div>
              <p className="pr-tagline">{proTier.tagline}</p>
              <ul className="pr-list">
                {proTier.highlights.map((h) => (
                  <li key={h}><Check size={16} /><span>{h}</span></li>
                ))}
              </ul>

              {!user ? (
                <Link to="/signup" className="pr-cta-btn is-primary">
                  <Sparkles size={15} /> Create Account to Activate Pro
                </Link>
              ) : proUser ? (
                <div className="pr-cta-btn is-primary" style={{ opacity: 0.9, cursor: 'default' }}>
                  <CheckCircle2 size={15} /> PRO Active {sub?.promoCodeUsed ? `(${sub.promoCodeUsed})` : ''}
                </div>
              ) : isPending ? (
                <div className="pr-cta-btn" style={{ borderColor: 'rgba(24,212,158,.35)', color: '#18D49E', cursor: 'default' }}>
                  <Clock size={15} /> Activation Request Pending Admin Review
                </div>
              ) : (
                <button
                  type="button"
                  className="pr-cta-btn is-primary"
                  onClick={handleRequestPro}
                  disabled={intentM.isPending}
                >
                  <Sparkles size={15} />
                  {intentM.isPending ? 'Submitting Request…' : 'Request Early-Access Pro Activation'}
                </button>
              )}
            </article>
          </section>

          {user && !proUser && (
            <section className="pr-promo-box" aria-label="Redeem promo code">
              <div>
                <div className="pr-eyebrow" style={{ marginBottom: 4 }}>Instant Unlock</div>
                <h3 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 700 }}>Have an invite or promo code?</h3>
                <p style={{ margin: 0, color: '#949CAB', fontSize: 13.5 }}>
                  Redeem an admin-issued code to unlock all Pro features immediately, or attach a note when requesting activation.
                </p>
                <input
                  className="pr-input"
                  style={{ marginTop: 10, height: 34, fontSize: 11.5, textTransform: 'none', letterSpacing: 0 }}
                  placeholder="Optional note for admin review (e.g. desk handle or prop firm)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <form className="pr-promo-form" onSubmit={handleRedeem}>
                <input
                  className="pr-input"
                  placeholder="PROMO CODE"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  disabled={redeemM.isPending}
                  aria-label="Promo code"
                />
                <button
                  type="submit"
                  className="pr-cta-btn is-primary"
                  style={{ height: 42, padding: '0 20px', marginTop: 0 }}
                  disabled={redeemM.isPending}
                >
                  <KeyRound size={15} />
                  {redeemM.isPending ? 'Applying…' : 'Redeem'}
                </button>
              </form>
            </section>
          )}

          <section className="pr-table-card" aria-label="Feature comparison">
            <table className="pr-table">
              <thead>
                <tr>
                  <th>Capability</th>
                  <th>Area</th>
                  <th>Free Core</th>
                  <th>Pro Quant</th>
                </tr>
              </thead>
              <tbody>
                {matrix.map((row) => (
                  <tr key={row.feature}>
                    <td style={{ fontWeight: 600 }}>{row.feature}</td>
                    <td className="mono" style={{ color: '#949CAB' }}>{row.category}</td>
                    <td className="mono" style={{ color: row.free === '—' ? '#5B6474' : '#EEF0F5' }}>{row.free}</td>
                    <td className="mono" style={{ color: 'var(--accent)' }}>{row.pro}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      </div>
    </>
  );
}
