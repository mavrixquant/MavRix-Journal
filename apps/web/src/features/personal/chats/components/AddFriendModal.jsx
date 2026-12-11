
import { useEffect, useState } from 'react';
import { X, UserRoundPlus, Mail } from 'lucide-react';
import { toast } from 'sonner';

import Portal from '@/shared/components/Portal';
import { useSendFriendRequest } from '@/shared/api/friends';
import { useFocusTrap } from '../hooks/useFocusTrap';

const CSS = `
  .afm2-overlay {
    position: fixed; inset: 0; z-index: 2000;
    background: rgba(4,6,9,.72);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: center;
    padding: 16px;
    animation: afm2Fade .18s ease;
  }
  .afm2-modal {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5; --ink-2: #949CAB; --ink-3: #5B6474;
    width: 100%; max-width: 480px; max-height: 88vh; max-height: 88dvh;
    display: flex; flex-direction: column;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 40px 100px -30px rgba(0,0,0,.95), 0 0 0 1px var(--accent-soft);
    color: var(--ink-1);
    overflow: hidden; position: relative;
    animation: afm2Pop .28s cubic-bezier(0.16, 1, 0.3, 1);
    font-family: var(--font-sans);
  }
  .afm2-modal::before {
    content: ''; position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent-2), var(--accent), transparent);
    background-size: 200% 100%;
    animation: afm2Grad 4s linear infinite;
    pointer-events: none;
  }
  .afm2-head {
    padding: 18px 22px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 12px;
    flex-shrink: 0;
  }
  .afm2-head-icon {
    width: 40px; height: 40px; border-radius: 12px;
    display: inline-flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    border: 1px solid var(--accent-soft2);
    color: var(--accent); flex-shrink: 0;
  }
  .afm2-head-meta { flex: 1; min-width: 0; }
  .afm2-title { margin: 0; font-size: calc(15px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.01em; }
  .afm2-sub {
    margin: 3px 0 0;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); color: var(--ink-3); letter-spacing: .02em;
  }
  .afm2-close {
    display: inline-flex; align-items: center; justify-content: center;
    width: 30px; height: 30px; padding: 0;
    border-radius: 8px; border: none; background: transparent;
    color: var(--ink-2); cursor: pointer;
    transition: all .2s; flex-shrink: 0;
  }
  .afm2-close:hover:not(:disabled) {
    color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .afm2-close:disabled { opacity: .35; cursor: not-allowed; }

  .afm2-body {
    padding: 20px 22px;
    display: flex; flex-direction: column; gap: 14px;
    overflow-y: auto; flex: 1 1 auto; min-height: 0;
  }
  .afm2-field { display: flex; flex-direction: column; gap: 6px; }
  .afm2-label {
    display: flex; align-items: center; justify-content: space-between;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .14em;
    text-transform: uppercase; color: var(--ink-3);
  }
  .afm2-label-hint {
    font-weight: 500; letter-spacing: .02em; text-transform: none;
    color: var(--ink-3); opacity: .75;
  }
  .afm2-input, .afm2-textarea {
    width: 100%; padding: 10px 12px;
    background: rgba(6,7,9,.68);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: var(--ink-1);
    font-size: calc(13px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    outline: none; box-sizing: border-box;
    transition: border-color .18s, box-shadow .2s;
  }
  .afm2-textarea {
    min-height: 68px; resize: vertical;
    font-family: var(--font-sans);
    line-height: 1.55;
  }
  .afm2-input::placeholder,
  .afm2-textarea::placeholder { color: var(--ink-3); }
  .afm2-input:focus,
  .afm2-textarea:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .afm2-input:disabled,
  .afm2-textarea:disabled { opacity: .55; cursor: not-allowed; }

  .afm2-error {
    padding: 10px 12px; border-radius: 10px;
    background: rgba(244,88,102,.08);
    border: 1px solid rgba(244,88,102,.3);
    color: #F45866;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); line-height: 1.55;
  }
  .afm2-success {
    padding: 10px 12px; border-radius: 10px;
    background: rgba(24,212,158,.08);
    border: 1px solid rgba(24,212,158,.3);
    color: #18D49E;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); line-height: 1.55;
  }

  .afm2-foot {
    padding: 14px 22px;
    border-top: 1px solid var(--line-soft);
    display: flex; justify-content: flex-end; gap: 10px;
    background: rgba(0,0,0,.18); flex-shrink: 0;
  }
  .afm2-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 9px 18px; border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em;
    cursor: pointer; transition: all .2s cubic-bezier(0.16, 1, 0.3, 1); white-space: nowrap;
  }
  .afm2-btn:hover:not(:disabled) {
    color: var(--ink-1);
    background: rgba(255,255,255,.06);
    border-color: rgba(255,255,255,.2);
    transform: translateY(-1px);
  }
  .afm2-btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }
  .afm2-btn-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; border: none; font-weight: 700;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent), inset 0 1px 0 rgba(255,255,255,.4);
  }
  .afm2-btn-primary:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 16px 42px -10px color-mix(in srgb, var(--accent) 70%, transparent), inset 0 1px 0 rgba(255,255,255,.5);
  }
  .afm2-btn-primary:disabled {
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 32%, transparent), color-mix(in srgb, var(--accent-2) 28%, transparent));
    color: rgba(6,7,9,.55); box-shadow: none;
  }

  @keyframes afm2Fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes afm2Pop {
    from { opacity: 0; transform: translateY(-10px) scale(.97); }
    to   { opacity: 1; transform: none; }
  }
  @keyframes afm2Grad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  :root[data-density="compact"] .afm2-head { padding: 13px 16px 10px; gap: 10px; }
  :root[data-density="compact"] .afm2-body { padding: 14px 16px; gap: 10px; }
  :root[data-density="compact"] .afm2-input,
  :root[data-density="compact"] .afm2-textarea { padding: 8px 10px; }
  :root[data-density="compact"] .afm2-foot { padding: 10px 16px; gap: 8px; }
  :root[data-density="compact"] .afm2-btn { padding: 7px 14px; }
  :root[data-motion="reduced"] .afm2-overlay,
  :root[data-motion="reduced"] .afm2-modal,
  :root[data-motion="reduced"] .afm2-modal::before { animation: none !important; }
  :root[data-motion="reduced"] .afm2-btn,
  :root[data-motion="reduced"] .afm2-btn-primary,
  :root[data-motion="reduced"] .afm2-close,
  :root[data-motion="reduced"] .afm2-input,
  :root[data-motion="reduced"] .afm2-textarea { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .afm2-overlay,
    :root:not([data-reduce-motion="off"]) .afm2-modal,
    :root:not([data-reduce-motion="off"]) .afm2-modal::before { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .afm2-btn,
    :root:not([data-reduce-motion="off"]) .afm2-btn-primary,
    :root:not([data-reduce-motion="off"]) .afm2-close,
    :root:not([data-reduce-motion="off"]) .afm2-input,
    :root:not([data-reduce-motion="off"]) .afm2-textarea { transition: none !important; }
  }
`;

export default function AddFriendModal({ isOpen, onClose }) {
  const [username, setUsername] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const trapRef = useFocusTrap({ active: isOpen, onEscape: onClose });
  const sendMutation = useSendFriendRequest();
  const saving = sendMutation.isPending;

  useEffect(() => {
    if (!isOpen) return;
    setUsername('');
    setMessage('');
    setError('');
    setSent(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const trimmedUsername = username.trim().toLowerCase();
  const canSubmit = trimmedUsername.length > 2 && !saving && !sent;

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!canSubmit) return;
    setError('');

    try {
      await sendMutation.mutateAsync({
        username: trimmedUsername,
        message: message.trim() || undefined,
      });
      setSent(true);
      toast.success(`Friend request sent to @${trimmedUsername}`);
      setTimeout(() => {
        onClose?.();
      }, 1400);
    } catch (err) {
      setError(err?.message || 'Could not send friend request');
    }
  };

  return (
    <Portal>
      <style>{CSS}</style>
      <div
        className="afm2-overlay"
        onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
      >
        <form className="afm2-modal" onSubmit={handleSubmit} role="dialog" aria-modal="true" ref={trapRef}>
          <div className="afm2-head">
            <div className="afm2-head-icon">
              <UserRoundPlus size={18} />
            </div>
            <div className="afm2-head-meta">
              <h2 className="afm2-title">Add a friend</h2>
              <p className="afm2-sub">Send a request by username</p>
            </div>
            <button
              type="button"
              className="afm2-close"
              onClick={onClose}
              disabled={saving}
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>

          <div className="afm2-body">
            {error && <div className="afm2-error">{error}</div>}
            {sent && (
              <div className="afm2-success">
                Request sent. They'll get a notification to accept or decline.
              </div>
            )}

            <div className="afm2-field">
              <label className="afm2-label" htmlFor="afm2-username">
                <span>Username</span>
              </label>
              <input
                id="afm2-username"
                className="afm2-input"
                type="text"
                value={username}
                maxLength={320}
                placeholder="username"
                autoFocus
                autoComplete="off"
                spellCheck={false}
                disabled={saving || sent}
                onChange={(e) => { setUsername(e.target.value); setError(''); }}
              />
            </div>

            <div className="afm2-field">
              <label className="afm2-label" htmlFor="afm2-message">
                <span>Note</span>
                <span className="afm2-label-hint">optional · max 500</span>
              </label>
              <textarea
                id="afm2-message"
                className="afm2-textarea"
                value={message}
                maxLength={500}
                placeholder="Say who you are, or why you're reaching out…"
                disabled={saving || sent}
                onChange={(e) => setMessage(e.target.value)}
              />
            </div>
          </div>

          <div className="afm2-foot">
            <button
              type="button"
              className="afm2-btn"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="afm2-btn afm2-btn-primary"
              disabled={!canSubmit}
            >
              <Mail size={12} />
              {saving ? 'Sending…' : sent ? 'Sent' : 'Send request'}
            </button>
          </div>
        </form>
      </div>
    </Portal>
  );
}