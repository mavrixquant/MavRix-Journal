import { Link } from 'react-router-dom';
import { Wrench, Hammer, EyeOff, ArrowLeft, Clock } from 'lucide-react';

const CSS = `
  .pss-root {
    min-height: calc(100vh - 180px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 40px 16px;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif);
  }
  .pss-card {
    position: relative;
    max-width: 520px;
    width: 100%;
    padding: 50px 38px 42px;
    border-radius: 20px;
    background:
      radial-gradient(380px 200px at 50% 0%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 70%),
      linear-gradient(180deg, rgba(255,255,255,.04), rgba(255,255,255,.01)),
      #101217;
    border: 1px solid rgba(255,255,255,.1);
    box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 36px 80px -48px rgba(0,0,0,.95);
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    overflow: hidden;
  }
  .pss-card::before {
    content: '';
    position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), transparent);
    opacity: .85;
  }
  .pss-card.is-maint::before {
    background: linear-gradient(90deg, transparent, #F45866, transparent);
  }
  .pss-icon {
    width: 66px;
    height: 66px;
    border-radius: 18px;
    background: rgba(255,255,255,.04);
    border: 1px solid rgba(255,255,255,.1);
    color: var(--accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 20px;
  }
  .pss-card.is-maint .pss-icon {
    color: #F45866;
    border-color: rgba(244,88,102,.32);
    background: rgba(244,88,102,.08);
  }
  .pss-card.is-hidden .pss-icon {
    color: #949CAB;
    border-color: rgba(255,255,255,.12);
  }
  .pss-eyebrow {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .16em;
    text-transform: uppercase;
    color: var(--accent);
    margin-bottom: 10px;
  }
  .pss-card.is-maint .pss-eyebrow { color: #F45866; }
  .pss-card.is-hidden .pss-eyebrow { color: #949CAB; }
  .pss-title {
    margin: 0 0 12px;
    font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: calc(22px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: -.02em;
    color: #EEF0F5;
    line-height: 1.2;
  }
  .pss-desc {
    margin: 0;
    font-size: calc(13px * var(--font-scale, 1));
    line-height: 1.65;
    color: rgba(238,240,245,.68);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    max-width: 400px;
  }
  .pss-eta {
    margin-top: 18px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 7px 12px;
    border-radius: 9px;
    background: rgba(255,255,255,.03);
    border: 1px solid rgba(255,255,255,.08);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-variant-numeric: tabular-nums;
    color: #EEF0F5;
  }
  .pss-btn {
    margin-top: 24px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 18px;
    border-radius: 10px;
    background: rgba(255,255,255,.05);
    border: 1px solid rgba(255,255,255,.12);
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 600;
    text-decoration: none;
    transition: background .15s ease, border-color .15s ease;
  }
  .pss-btn:hover {
    background: rgba(255,255,255,.09);
    border-color: rgba(255,255,255,.22);
  }
`;

function formatEtaText(etaIso) {
  if (!etaIso) return null;
  const target = new Date(etaIso);
  if (Number.isNaN(target.getTime())) return null;
  return target.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function PageStatusScreen({
  state = 'maintenance',
  pageLabel = 'This page',
  message = '',
  eta = null,
  backTo = '/journal',
  backLabel = 'Return to Dashboard',
}) {
  const isMaint = state === 'maintenance';
  const isInDev = state === 'in_development';

  const Icon = isMaint ? Wrench : isInDev ? Hammer : EyeOff;
  const toneCls = isMaint ? 'is-maint' : isInDev ? 'is-indev' : 'is-hidden';
  const eyebrow = isMaint
    ? 'Scheduled Maintenance'
    : isInDev
      ? 'In Development'
      : 'Page Unavailable';

  const heading = isMaint
    ? `${pageLabel} is under maintenance`
    : isInDev
      ? `${pageLabel} is in development`
      : `${pageLabel} is currently unavailable`;

  const body =
    (message && String(message).trim()) ||
    (isMaint
      ? `${pageLabel} is temporarily offline while scheduled updates are applied. Check back shortly.`
      : isInDev
        ? `${pageLabel} is currently being built and refined. Access will open once testing completes.`
        : 'You do not currently have access to this page or it has been turned off by an administrator.');

  const formattedEta = formatEtaText(eta);

  return (
    <>
      <style>{CSS}</style>
      <div className="pss-root" role="status" aria-live="polite">
        <div className={`pss-card ${toneCls}`}>
          <div className="pss-icon" aria-hidden>
            <Icon size={28} strokeWidth={1.8} />
          </div>
          <span className="pss-eyebrow">{eyebrow}</span>
          <h2 className="pss-title">{heading}</h2>
          <p className="pss-desc">{body}</p>

          {formattedEta && (
            <div className="pss-eta">
              <Clock size={13} style={{ color: 'var(--accent)' }} />
              <span>Estimated return: {formattedEta}</span>
            </div>
          )}

          <Link to={backTo} className="pss-btn">
            <ArrowLeft size={13} />
            {backLabel}
          </Link>
        </div>
      </div>
    </>
  );
}
