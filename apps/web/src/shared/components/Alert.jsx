import Portal from './Portal';
import { FaCheckCircle, FaExclamationTriangle, FaQuestionCircle, FaTimes } from 'react-icons/fa';

const ALERT_CSS = `
  .alert-overlay {
    --win: #18D49E;
    --win-2: #6EE7B7;
    --win-soft: rgba(24,212,158,.10);
    --win-soft2: rgba(24,212,158,.28);
    --loss: #F45866;
    --loss-2: #FF8A95;
    --loss-soft: rgba(244,88,102,.10);
    --loss-soft2: rgba(244,88,102,.28);
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;

    position: fixed;
    inset: 0;
    background: rgba(6,7,9,.78);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2000;
    padding: 16px;
    animation: alertFade .18s ease;
    font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif);
  }

  .alert-modal {
    width: 100%;
    max-width: 420px;
    max-height: calc(100vh - 32px); max-height: calc(100dvh - 32px);
    margin: auto;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow:
      inset 0 1px 0 rgba(255,255,255,.06),
      0 40px 100px -30px rgba(0,0,0,.95),
      0 0 0 1px var(--alert-halo, var(--accent-soft));
    color: var(--ink-1);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    position: relative;
    animation: alertModalIn .24s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
  }

  /* Top gradient strip — same language as other modals */
  .alert-modal::before {
    content: '';
    position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--alert-accent, var(--accent)), var(--alert-accent-2, var(--accent-2)), var(--alert-accent, var(--accent)), transparent);
    background-size: 200% 100%;
    animation: alertGrad 4s linear infinite;
    pointer-events: none;
  }

  /* Type variants */
  .alert-modal.is-confirm {
    --alert-accent: var(--accent);
    --alert-accent-2: var(--accent-2);
    --alert-halo: var(--accent-soft);
    --alert-tint: color-mix(in srgb, var(--accent) 10%, transparent);
    --alert-tint-border: color-mix(in srgb, var(--accent) 30%, transparent);
    --alert-tint-text: var(--accent);
  }
  .alert-modal.is-success {
    --alert-accent: var(--win);
    --alert-accent-2: var(--win-2);
    --alert-halo: var(--win-soft);
    --alert-tint: rgba(24,212,158,.10);
    --alert-tint-border: rgba(24,212,158,.30);
    --alert-tint-text: #18D49E;
  }
  .alert-modal.is-error {
    --alert-accent: var(--loss);
    --alert-accent-2: var(--loss-2);
    --alert-halo: var(--loss-soft);
    --alert-tint: rgba(244,88,102,.10);
    --alert-tint-border: rgba(244,88,102,.30);
    --alert-tint-text: #F45866;
  }

  /* ---------- Head ---------- */
  .alert-head {
    padding: 20px 22px 8px;
    display: flex;
    align-items: flex-start;
    gap: 14px;
    flex-shrink: 0;
  }
  .alert-icon {
    flex-shrink: 0;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: calc(16px * var(--font-scale, 1));
    background: var(--alert-tint, color-mix(in srgb, var(--accent) 10%, transparent));
    border: 1px solid var(--alert-tint-border, color-mix(in srgb, var(--accent) 30%, transparent));
    color: var(--alert-tint-text, var(--accent));
    box-shadow: 0 0 24px -10px var(--alert-halo, var(--accent-soft));
  }

  .alert-headtext {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 2px;
  }
  .alert-title {
    margin: 0;
    font-family: var(--font-display, 'Outfit', system-ui, sans-serif);
    font-size: calc(16px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: -.01em;
    color: var(--ink-1);
    line-height: 1.25;
  }
  .alert-eyebrow {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1));
    letter-spacing: .14em;
    text-transform: uppercase;
    font-weight: 700;
    color: var(--alert-tint-text, var(--accent));
    opacity: .85;
  }

  .alert-close {
    flex-shrink: 0;
    background: none;
    border: none;
    color: var(--ink-2);
    font-size: calc(13px * var(--font-scale, 1));
    cursor: pointer;
    padding: 6px;
    border-radius: 8px;
    transition: all .2s;
    margin-top: -2px;
  }
  .alert-close:hover {
    color: var(--alert-tint-text, var(--accent));
    background: var(--alert-tint, color-mix(in srgb, var(--accent) 8%, transparent));
  }

  /* ---------- Body ---------- */
  .alert-body {
    padding: 4px 22px 22px;
    overflow-y: auto;
    flex: 1 1 auto;
    min-height: 0;
  }
  .alert-message {
    margin: 0;
    font-size: calc(13.5px * var(--font-scale, 1));
    line-height: 1.65;
    color: rgba(255,255,255,.72);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    letter-spacing: .005em;
    word-break: break-word;
  }

  /* ---------- Foot ---------- */
  .alert-actions {
    padding: 14px 22px;
    border-top: 1px solid var(--line-soft);
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    background: rgba(0,0,0,.15);
    flex-shrink: 0;
  }

  .alert-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 9px 18px;
    border-radius: 10px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    font-weight: 700;
    letter-spacing: .02em;
    cursor: pointer;
    transition: all .22s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1));
    white-space: nowrap;
    border: 1px solid transparent;
    min-width: 84px;
  }

  .alert-btn-cancel {
    background: rgba(255,255,255,.03);
    border-color: rgba(255,255,255,.1);
    color: var(--ink-2);
  }
  .alert-btn-cancel:hover {
    color: var(--ink-1);
    background: rgba(255,255,255,.06);
    border-color: rgba(255,255,255,.2);
    transform: translateY(-1px);
  }
  .alert-btn-cancel:active { transform: translateY(0) scale(.98); }

  .alert-btn-confirm {
    position: relative;
    overflow: hidden;
    background: linear-gradient(135deg, var(--alert-accent, var(--accent)), var(--alert-accent-2, var(--accent-2)));
    color: #060709;
    border: none;
    box-shadow:
      0 10px 30px -8px var(--alert-halo, color-mix(in srgb, var(--accent) 55%, transparent)),
      inset 0 1px 0 rgba(255,255,255,.4);
    transition: transform .25s var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1)), box-shadow .3s;
  }
  .alert-btn-confirm::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: linear-gradient(105deg, transparent 32%, rgba(255,255,255,.3) 50%, transparent 68%);
    animation: alertShine 4.2s ease-in-out infinite;
  }
  .alert-btn-confirm:hover {
    transform: translateY(-2px);
    box-shadow: 0 16px 42px -10px var(--alert-halo, color-mix(in srgb, var(--accent) 70%, transparent)), inset 0 1px 0 rgba(255,255,255,.5);
  }
  .alert-btn-confirm:active { transform: translateY(0) scale(.98); }

  /* ---------- Animations ---------- */
  @keyframes alertFade {
    from { opacity: 0; }
    to   { opacity: 1; }
  }
  @keyframes alertModalIn {
    from { opacity: 0; transform: translateY(-12px) scale(.97); }
    to   { opacity: 1; transform: none; }
  }
  @keyframes alertGrad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  @keyframes alertShine {
    0%,100% { transform: translateX(-130%) skewX(-18deg); }
    55%     { transform: translateX(230%) skewX(-18deg); }
  }

  :root[data-density="compact"] .alert-head { padding: 14px 16px 6px; gap: 10px; }
  :root[data-density="compact"] .alert-icon { width: 32px; height: 32px; border-radius: 9px; }
  :root[data-density="compact"] .alert-body { padding: 2px 16px 16px; }
  :root[data-density="compact"] .alert-actions { padding: 10px 16px; gap: 8px; }
  :root[data-density="compact"] .alert-btn { padding: 7px 14px; border-radius: 8px; }

  :root[data-motion="reduced"] .alert-overlay,
  :root[data-motion="reduced"] .alert-modal,
  :root[data-motion="reduced"] .alert-modal::before,
  :root[data-motion="reduced"] .alert-btn-confirm::after { animation: none !important; }
  :root[data-motion="reduced"] .alert-btn,
  :root[data-motion="reduced"] .alert-btn-confirm,
  :root[data-motion="reduced"] .alert-close { transition: none !important; }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .alert-overlay,
    :root:not([data-reduce-motion="off"]) .alert-modal,
    :root:not([data-reduce-motion="off"]) .alert-modal::before,
    :root:not([data-reduce-motion="off"]) .alert-btn-confirm::after { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .alert-btn,
    :root:not([data-reduce-motion="off"]) .alert-btn-confirm,
    :root:not([data-reduce-motion="off"]) .alert-close { transition: none !important; }
  }
`;

export default function Alert({
  isOpen,
  title,
  message,
  type = 'confirm',
  confirmText = 'OK',
  cancelText = 'Cancel',
  onConfirm,
  onCancel,
  showCancel = true,
}) {
  if (!isOpen) return null;

  const handleConfirm = () => {
    if (onConfirm) onConfirm();
  };

  const handleCancel = () => {
    if (onCancel) onCancel();
  };

  const TYPE = {
    confirm: { icon: <FaQuestionCircle />, label: 'Confirm', cls: 'is-confirm' },
    success: { icon: <FaCheckCircle />,    label: 'Success', cls: 'is-success' },
    error:   { icon: <FaExclamationTriangle />, label: 'Error', cls: 'is-error' },
  };
  const t = TYPE[type] || TYPE.confirm;

  return (
    <Portal>
      <style>{ALERT_CSS}</style>
      <div
        className="alert-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget && type !== 'confirm') {
            if (onCancel) onCancel();
          }
        }}
      >
        <div className={`alert-modal ${t.cls}`} role="alertdialog" aria-modal="true">
          <div className="alert-head">
            <div className="alert-icon">{t.icon}</div>
            <div className="alert-headtext">
              <span className="alert-eyebrow">{t.label}</span>
              {title && <h3 className="alert-title">{title}</h3>}
            </div>
            {(showCancel || type !== 'confirm') && onCancel && (
              <button
                type="button"
                className="alert-close"
                onClick={handleCancel}
                aria-label="Close"
              >
                <FaTimes />
              </button>
            )}
          </div>

          <div className="alert-body">
            <p className="alert-message">{message}</p>
          </div>

          <div className="alert-actions">
            {showCancel && (
              <button type="button" className="alert-btn alert-btn-cancel" onClick={handleCancel}>
                {cancelText}
              </button>
            )}
            <button type="button" className="alert-btn alert-btn-confirm" onClick={handleConfirm}>
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}