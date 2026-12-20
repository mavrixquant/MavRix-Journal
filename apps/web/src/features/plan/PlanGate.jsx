import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, KeyRound, Sparkles, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import { useBillingMe, useCheckoutIntent, useRedeemPromo } from '@/shared/api/billing';
import { BootLoader } from '@/shared/ui/boot-loader';

const CSS = `
  .plan-lock-root {
    min-height: calc(100vh - 180px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 36px 16px;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
  }
  .plan-lock-card {
    position: relative;
    max-width: 560px;
    width: 100%;
    padding: 44px 36px 38px;
    border-radius: 20px;
    background:
      radial-gradient(420px 220px at 50% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 70%),
      linear-gradient(180deg, rgba(255,255,255,.045), rgba(255,255,255,.012)),
      #101217;
    border: 1px solid rgba(255,255,255,.1);
    box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 40px 90px -50px color-mix(in srgb, var(--accent) 50%, transparent);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    overflow: hidden;
  }
  .plan-lock-card::before {
    content: '';
    position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent-2), var(--accent), transparent);
    background-size: 200% 100%;
    animation: planLockGrad 4s linear infinite;
  }
  .plan-lock-icon {
    width: 64px;
    height: 64px;
    border-radius: 18px;
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 18%, transparent), color-mix(in srgb, var(--accent) 5%, transparent));
    border: 1px solid var(--accent-soft2);
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 18px;
    box-shadow: 0 0 40px -8px color-mix(in srgb, var(--accent) 50%, transparent);
  }
  .plan-lock-eyebrow {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .18em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 8px;
  }
  .plan-lock-title {
    margin: 0 0 8px;
    font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: calc(22px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: -.02em;
    color: #EEF0F5;
    line-height: 1.2;
  }
  .plan-lock-desc {
    margin: 0 0 20px;
    font-size: calc(13px * var(--font-scale, 1));
    line-height: 1.6;
    color: rgba(255,255,255,.68);
    max-width: 420px;
  }
  .plan-lock-promo {
    width: 100%;
    display: flex;
    gap: 8px;
    margin-bottom: 12px;
  }
  .plan-lock-input {
    flex: 1;
    min-width: 0;
    height: 40px;
    padding: 0 12px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.14);
    background: rgba(6,7,9,.75);
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 12.5px;
    letter-spacing: .06em;
    text-transform: uppercase;
    outline: none;
  }
  .plan-lock-input:focus {
    border-color: var(--accent);
  }
  .plan-lock-btn {
    height: 40px;
    padding: 0 16px;
    border-radius: 10px;
    border: 1px solid var(--accent-soft2);
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    white-space: nowrap;
  }
  .plan-lock-btn:disabled { opacity: .55; cursor: not-allowed; }
  .plan-lock-actions {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 6px;
  }
  .plan-lock-secondary {
    height: 40px;
    padding: 0 14px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.14);
    background: rgba(255,255,255,.04);
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 12px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }
  .plan-lock-secondary:hover { background: rgba(255,255,255,.08); }
  .plan-lock-secondary:disabled { opacity: .55; cursor: not-allowed; }
  .plan-lock-status {
    margin-top: 12px;
    width: 100%;
    padding: 9px 12px;
    border-radius: 10px;
    background: rgba(24,212,158,.08);
    border: 1px solid rgba(24,212,158,.28);
    color: #18D49E;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 11.5px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  .plan-lock-err {
    margin-top: 8px;
    width: 100%;
    padding: 8px 12px;
    border-radius: 9px;
    background: rgba(244,88,102,.1);
    border: 1px solid rgba(244,88,102,.32);
    color: #FF8E98;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 11.5px;
  }
  @media (max-width: 540px) {
    .plan-lock-card { padding: 32px 20px; }
    .plan-lock-promo { flex-direction: column; }
    .plan-lock-actions { grid-template-columns: 1fr; }
  }
  @keyframes planLockGrad {
    0% { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
`;

export function isProUser(user) {
  if (!user) return false;
  return (
    user.plan === 'pro' ||
    user.role === 'admin' ||
    user.role === 'superadmin'
  );
}

export default function PlanGate({ children, feature = 'This feature' }) {
  const { user, loading, refreshUser } = useAuth();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const billingQ = useBillingMe({ enabled: !!user && !isProUser(user) });
  const redeemM = useRedeemPromo();
  const intentM = useCheckoutIntent();

  if (loading) return <BootLoader label="Checking access" />;

  if (isProUser(user)) return children;

  const isPendingRequest = billingQ.data?.subscription?.status === 'pending_activation';

  const handleRedeem = async (e) => {
    e.preventDefault();
    setErr('');
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setErr('Enter an invite or promo code.');
      return;
    }
    try {
      await redeemM.mutateAsync(clean);
      await refreshUser?.();
      toast.success('PRO access unlocked! Enjoy the full quant suite.');
    } catch (ex) {
      setErr(ex?.message || 'Could not redeem code.');
    }
  };

  const handleRequestAccess = async () => {
    setErr('');
    try {
      await intentM.mutateAsync({
        tier: 'pro',
        billingCycle: 'monthly',
        note: `Requested from ${feature}`,
      });
      toast.success('Pro activation request submitted to admin.');
    } catch (ex) {
      setErr(ex?.message || 'Could not submit activation request.');
    }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="plan-lock-root">
        <div className="plan-lock-card">
          <div className="plan-lock-icon">
            <Lock size={28} />
          </div>
          <span className="plan-lock-eyebrow">PRO Feature · Early Access</span>
          <h2 className="plan-lock-title">{feature} requires PRO</h2>
          <p className="plan-lock-desc">
            Unlock Multi-Asset Replay, Pro Charting, GEX Levels, and 100k-run Monte Carlo using an invite code or by requesting Early-Access activation.
          </p>

          <form className="plan-lock-promo" onSubmit={handleRedeem}>
            <input
              className="plan-lock-input"
              placeholder="ENTER PROMO OR INVITE CODE"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              disabled={redeemM.isPending}
              aria-label="Promo code"
            />
            <button type="submit" className="plan-lock-btn" disabled={redeemM.isPending}>
              <KeyRound size={14} />
              {redeemM.isPending ? 'Unlocking…' : 'Unlock'}
            </button>
          </form>

          {err && <div className="plan-lock-err" role="alert">{err}</div>}

          {isPendingRequest ? (
            <div className="plan-lock-status">
              <Clock size={14} />
              <span>Pro activation request pending admin approval</span>
            </div>
          ) : (
            <div className="plan-lock-actions">
              <button
                type="button"
                className="plan-lock-secondary"
                onClick={handleRequestAccess}
                disabled={intentM.isPending}
              >
                <Sparkles size={14} />
                {intentM.isPending ? 'Submitting…' : 'Request Pro Access'}
              </button>
              <Link to="/pricing" className="plan-lock-secondary">
                <CheckCircle2 size={14} />
                <span>Compare Plans</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          )}
        </div>
      </div>
    </>
  );
}