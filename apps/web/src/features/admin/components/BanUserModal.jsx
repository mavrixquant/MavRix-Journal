import { useState, useEffect } from 'react';
import Portal from '@/shared/components/Portal';

export default function BanUserModal({ isOpen, user, onConfirm, onCancel, busy }) {
  const [reason, setReason] = useState('');

  useEffect(() => { if (isOpen) setReason(''); }, [isOpen, user?.id]);

  if (!isOpen || !user) return null;

  return (
    <Portal>
      <style>{CSS}</style>
      <div
        className="bum-overlay"
        onClick={(e) => { if (e.target === e.currentTarget && !busy) onCancel?.(); }}
      >
        <div className="bum-modal" role="alertdialog" aria-modal="true">
          <div className="bum-body">
            <h3 className="bum-title">Ban this user?</h3>
            <p className="bum-desc">
              <strong>{user.email}</strong> will be signed out immediately and blocked
              from logging in until unbanned.
            </p>

            <label className="bum-label">Reason (optional, shown to them)</label>
            <textarea
              className="bum-textarea"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. violation of terms, abuse, spam…"
              rows={3}
              maxLength={500}
              disabled={busy}
            />
          </div>

          <div className="bum-foot">
            <button type="button" className="bum-btn bum-cancel" onClick={onCancel} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="bum-btn bum-confirm"
              onClick={() => onConfirm(reason)}
              disabled={busy}
            >
              {busy ? 'Banning…' : 'Ban user'}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  );
}

const CSS = `
  .bum-overlay {
    position: fixed; inset: 0;
    background: rgba(6,7,9,.80);
    backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: center;
    z-index: 3000; padding: 16px;
    animation: bumFade .16s ease;
  }
  .bum-modal {
    width: 100%; max-width: 480px;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid rgba(244,88,102,.35);
    border-radius: 16px;
    color: #EEF0F5;
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif);
    overflow: hidden;
    position: relative;
    animation: bumIn .24s cubic-bezier(0.16, 1, 0.3, 1);
    box-shadow: 0 40px 100px -30px rgba(0,0,0,.95), 0 0 0 1px rgba(244,88,102,.12), inset 0 1px 0 rgba(255,255,255,.06);
  }
  .bum-modal::before {
    content: '';
    position: absolute; left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, #F45866, #FF8A95, #F45866, transparent);
    background-size: 200% 100%;
    animation: bumGrad 4s linear infinite;
  }
  .bum-body { padding: 24px 24px 16px; }
  .bum-title {
    margin: 0 0 8px;
    font-size: calc(17px * var(--font-scale, 1)); font-weight: 700;
    color: #EEF0F5;
    letter-spacing: -.01em;
  }
  .bum-desc {
    margin: 0 0 18px;
    font-size: calc(13px * var(--font-scale, 1)); line-height: 1.6;
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .bum-desc strong { color: #FF8A95; font-weight: 700; }
  .bum-label {
    display: block; margin-bottom: 6px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase;
    color: #5B6474;
  }
  .bum-textarea {
    width: 100%; padding: 10px 12px;
    background: rgba(6,7,9,.72);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(13px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    resize: vertical;
    min-height: 70px;
    transition: all .18s;
  }
  .bum-textarea:focus {
    border-color: #F45866;
    box-shadow: 0 0 0 3px rgba(244,88,102,.15);
  }
  .bum-foot {
    display: flex; justify-content: flex-end; gap: 10px;
    padding: 14px 24px;
    border-top: 1px solid rgba(255,255,255,.05);
    background: rgba(0,0,0,.15);
  }
  .bum-btn {
    padding: 9px 18px;
    border-radius: 10px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700;
    cursor: pointer;
    border: 1px solid transparent;
    transition: all .18s;
  }
  .bum-cancel {
    background: rgba(255,255,255,.03);
    border-color: rgba(255,255,255,.1);
    color: #949CAB;
  }
  .bum-cancel:hover:not(:disabled) { color: #EEF0F5; background: rgba(255,255,255,.06); }
  .bum-confirm {
    background: linear-gradient(135deg, #F45866, #FF8A95);
    color: #060709;
    box-shadow: 0 10px 30px -8px rgba(244,88,102,.55);
  }
  .bum-confirm:hover:not(:disabled) { transform: translateY(-1px); }
  .bum-btn:disabled { opacity: .4; cursor: not-allowed; }

  :root[data-density="compact"] .bum-body { padding: 16px 18px 12px; }
  :root[data-density="compact"] .bum-textarea { padding: 7px 10px; border-radius: 8px; }
  :root[data-density="compact"] .bum-foot { padding: 10px 18px; gap: 8px; }
  :root[data-density="compact"] .bum-btn { padding: 7px 14px; border-radius: 8px; }

  @keyframes bumFade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes bumIn {
    from { opacity: 0; transform: translateY(-10px) scale(.97); }
    to   { opacity: 1; transform: none; }
  }
  @keyframes bumGrad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  :root[data-motion="reduced"] .bum-overlay,
  :root[data-motion="reduced"] .bum-modal,
  :root[data-motion="reduced"] .bum-modal::before { animation: none !important; }
  :root[data-motion="reduced"] .bum-btn,
  :root[data-motion="reduced"] .bum-textarea { transition: none !important; }

  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .bum-overlay,
    :root:not([data-reduce-motion="off"]) .bum-modal,
    :root:not([data-reduce-motion="off"]) .bum-modal::before { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .bum-btn,
    :root:not([data-reduce-motion="off"]) .bum-textarea { transition: none !important; }
  }
`;