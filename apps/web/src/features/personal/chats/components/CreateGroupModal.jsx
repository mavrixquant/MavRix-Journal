
import { useEffect, useState } from 'react';
import { X, Hash, Lock } from 'lucide-react';
import Portal from '@/shared/components/Portal';
import { useAuth } from '@/app/providers/AuthProvider';
import { useCreateGroup } from '@/shared/api/chat';
import {
  GROUP_COLORS,
  GROUP_DEFAULT_COLOR,
  GROUP_NAME_MAX,
  GROUP_DESCRIPTION_MAX,
  GROUP_ICON_EMOJI_MAX,
} from '@mavrix/shared';
import { useFocusTrap } from '../hooks/useFocusTrap';

const CSS = `
  .cgm2-overlay {
    position: fixed; inset: 0; z-index: 2000;
    background: rgba(4,6,9,.72);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    display: flex; align-items: center; justify-content: center;
    padding: 16px;
    animation: cgm2Fade .18s ease;
  }
  .cgm2-modal {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5; --ink-2: #949CAB; --ink-3: #5B6474;
    width: 100%; max-width: 520px; max-height: 88vh; max-height: 88dvh;
    display: flex; flex-direction: column;
    background: linear-gradient(180deg, #151820, #0B0D12);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 40px 100px -30px rgba(0,0,0,.95), 0 0 0 1px var(--accent-soft);
    color: var(--ink-1); overflow: hidden; position: relative;
    animation: cgm2Pop .28s cubic-bezier(0.16, 1, 0.3, 1);
    font-family: var(--font-sans);
  }
  .cgm2-modal::before {
    content: ''; position: absolute;
    left: 0; right: 0; top: 0; height: 2px;
    background: linear-gradient(90deg, transparent, var(--accent), var(--accent-2), var(--accent), transparent);
    background-size: 200% 100%;
    animation: cgm2Grad 4s linear infinite;
    pointer-events: none;
  }
  .cgm2-head {
    padding: 18px 22px 14px;
    border-bottom: 1px solid var(--line-soft);
    display: flex; align-items: center; gap: 10px; flex-shrink: 0;
  }
  .cgm2-title { margin: 0; font-size: calc(15px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.01em; }
  .cgm2-sub {
    margin: 3px 0 0;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); color: var(--ink-3); letter-spacing: .02em;
  }
  .cgm2-close {
    margin-left: auto;
    display: inline-flex; align-items: center; justify-content: center;
    width: 30px; height: 30px; padding: 0;
    border-radius: 8px; border: none; background: transparent;
    color: var(--ink-2); cursor: pointer; transition: all .2s;
  }
  .cgm2-close:hover:not(:disabled) { color: var(--accent); background: color-mix(in srgb, var(--accent) 8%, transparent); }
  .cgm2-close:disabled { opacity: .35; cursor: not-allowed; }

  .cgm2-body {
    flex: 1 1 auto; min-height: 0; overflow-y: auto;
    padding: 20px 22px;
    display: flex; flex-direction: column; gap: 14px;
  }
  .cgm2-body::-webkit-scrollbar { width: 6px; }
  .cgm2-body::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.1); border-radius: 4px;
  }

  .cgm2-field { display: flex; flex-direction: column; gap: 6px; }
  .cgm2-label {
    display: flex; align-items: center; justify-content: space-between;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700; letter-spacing: .14em;
    text-transform: uppercase; color: var(--ink-3);
  }
  .cgm2-label-hint {
    font-weight: 500; letter-spacing: .02em; text-transform: none;
    color: var(--ink-3); opacity: .75;
  }
  .cgm2-input, .cgm2-textarea {
    width: 100%; padding: 10px 12px;
    background: rgba(6,7,9,.68);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px; color: var(--ink-1);
    font-size: calc(13px * var(--font-scale, 1));
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    outline: none; box-sizing: border-box;
    transition: border-color .18s, box-shadow .2s;
  }
  .cgm2-textarea {
    resize: vertical; min-height: 62px;
    font-family: var(--font-sans);
    line-height: 1.55;
  }
  .cgm2-input::placeholder, .cgm2-textarea::placeholder { color: var(--ink-3); }
  .cgm2-input:focus, .cgm2-textarea:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .cgm2-input:disabled, .cgm2-textarea:disabled { opacity: .55; cursor: not-allowed; }

  .cgm2-vis-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .cgm2-vis-tile {
    position: relative; display: flex; align-items: flex-start; gap: 10px;
    padding: 12px 14px; border-radius: 12px;
    border: 1px solid rgba(255,255,255,.08);
    background: rgba(255,255,255,.02);
    cursor: pointer; transition: all .18s; text-align: left;
  }
  .cgm2-vis-tile:hover:not(.is-disabled) {
    border-color: rgba(255,255,255,.16);
    background: rgba(255,255,255,.04);
  }
  .cgm2-vis-tile.is-active {
    border-color: var(--accent-soft2);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .cgm2-vis-tile.is-disabled { opacity: .4; cursor: not-allowed; }
  .cgm2-vis-icon {
    flex-shrink: 0; width: 28px; height: 28px;
    border-radius: 9px;
    display: inline-flex; align-items: center; justify-content: center;
    background: rgba(255,255,255,.04);
    border: 1px solid rgba(255,255,255,.08);
    color: var(--ink-2); margin-top: 1px;
  }
  .cgm2-vis-tile.is-active .cgm2-vis-icon {
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    border-color: var(--accent-soft2); color: var(--accent);
  }
  .cgm2-vis-name { font-size: calc(12.5px * var(--font-scale, 1)); font-weight: 700; color: var(--ink-1); margin-bottom: 2px; }
  .cgm2-vis-desc {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); line-height: 1.55; color: var(--ink-2);
  }
  .cgm2-vis-warn {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); color: var(--ink-3); margin-top: 3px; letter-spacing: .02em;
  }

  .cgm2-colors { display: flex; flex-wrap: wrap; gap: 8px; }
  .cgm2-color {
    width: 30px; height: 30px; padding: 0;
    border-radius: 10px; border: 2px solid transparent;
    cursor: pointer;
    transition: transform .18s, border-color .18s, box-shadow .2s;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.3);
  }
  .cgm2-color:hover:not(:disabled) { transform: scale(1.08); }
  .cgm2-color.is-active {
    border-color: #EEF0F5;
    box-shadow: 0 0 0 3px rgba(255,255,255,.14), 0 0 18px var(--swatch-color, transparent), inset 0 1px 0 rgba(255,255,255,.3);
  }
  .cgm2-color:disabled { opacity: .4; cursor: not-allowed; transform: none; }

  .cgm2-emoji-row { display: flex; gap: 8px; align-items: stretch; }
  .cgm2-emoji-preview {
    flex-shrink: 0; width: 42px; height: 42px;
    border-radius: 10px;
    display: inline-flex; align-items: center; justify-content: center;
    background: rgba(6,7,9,.68);
    border: 1px solid rgba(255,255,255,.1);
    font-size: calc(20px * var(--font-scale, 1)); color: var(--ink-3);
  }

  .cgm2-error {
    padding: 10px 12px; border-radius: 10px;
    background: rgba(244,88,102,.08);
    border: 1px solid rgba(244,88,102,.3);
    color: #F45866;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); line-height: 1.55;
  }

  .cgm2-foot {
    padding: 14px 22px;
    border-top: 1px solid var(--line-soft);
    display: flex; justify-content: flex-end; gap: 10px;
    background: rgba(0,0,0,.18); flex-shrink: 0;
  }
  .cgm2-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 9px 18px; border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03); color: var(--ink-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600; letter-spacing: .02em;
    cursor: pointer; transition: all .2s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .cgm2-btn:hover:not(:disabled) {
    color: var(--ink-1); background: rgba(255,255,255,.06);
    border-color: rgba(255,255,255,.2);
    transform: translateY(-1px);
  }
  .cgm2-btn:disabled { opacity: .45; cursor: not-allowed; transform: none; }
  .cgm2-btn-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; border: none; font-weight: 700;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent), inset 0 1px 0 rgba(255,255,255,.4);
  }
  .cgm2-btn-primary:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 16px 42px -10px color-mix(in srgb, var(--accent) 70%, transparent), inset 0 1px 0 rgba(255,255,255,.5);
  }
  .cgm2-btn-primary:disabled {
    background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 32%, transparent), color-mix(in srgb, var(--accent-2) 28%, transparent));
    color: rgba(6,7,9,.55); box-shadow: none;
  }

  @keyframes cgm2Fade { from { opacity: 0; } to { opacity: 1; } }
  @keyframes cgm2Pop {
    from { opacity: 0; transform: translateY(-10px) scale(.97); }
    to   { opacity: 1; transform: none; }
  }
  @keyframes cgm2Grad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }
  :root[data-density="compact"] .cgm2-head { padding: 13px 16px 10px; gap: 8px; }
  :root[data-density="compact"] .cgm2-body { padding: 14px 16px; gap: 10px; }
  :root[data-density="compact"] .cgm2-input,
  :root[data-density="compact"] .cgm2-textarea { padding: 8px 10px; }
  :root[data-density="compact"] .cgm2-vis-tile { padding: 9px 11px; gap: 8px; }
  :root[data-density="compact"] .cgm2-foot { padding: 10px 16px; gap: 8px; }
  :root[data-density="compact"] .cgm2-btn { padding: 7px 14px; }
  :root[data-motion="reduced"] .cgm2-overlay,
  :root[data-motion="reduced"] .cgm2-modal,
  :root[data-motion="reduced"] .cgm2-modal::before { animation: none !important; }
  :root[data-motion="reduced"] .cgm2-btn,
  :root[data-motion="reduced"] .cgm2-btn-primary,
  :root[data-motion="reduced"] .cgm2-color,
  :root[data-motion="reduced"] .cgm2-vis-tile,
  :root[data-motion="reduced"] .cgm2-close,
  :root[data-motion="reduced"] .cgm2-input,
  :root[data-motion="reduced"] .cgm2-textarea { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .cgm2-overlay,
    :root:not([data-reduce-motion="off"]) .cgm2-modal,
    :root:not([data-reduce-motion="off"]) .cgm2-modal::before { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .cgm2-btn,
    :root:not([data-reduce-motion="off"]) .cgm2-btn-primary,
    :root:not([data-reduce-motion="off"]) .cgm2-color,
    :root:not([data-reduce-motion="off"]) .cgm2-vis-tile,
    :root:not([data-reduce-motion="off"]) .cgm2-close,
    :root:not([data-reduce-motion="off"]) .cgm2-input,
    :root:not([data-reduce-motion="off"]) .cgm2-textarea { transition: none !important; }
  }
`;

export default function CreateGroupModal({ isOpen, onClose, onCreated }) {
  const { user } = useAuth();
  const isSuperadmin = user?.role === 'superadmin';

  const trapRef = useFocusTrap({ active: isOpen, onEscape: onClose });
  const [form, setForm] = useState({
    name: '',
    description: '',
    color: GROUP_DEFAULT_COLOR,
    iconEmoji: '',
    isDefault: false,
  });
  const [error, setError] = useState('');

  const createMutation = useCreateGroup();
  const saving = createMutation.isPending;

  useEffect(() => {
    if (!isOpen) return;
    setForm({
      name: '',
      description: '',
      color: GROUP_DEFAULT_COLOR,
      iconEmoji: '',
      isDefault: false,
    });
    setError('');
  }, [isOpen]);

  if (!isOpen) return null;

  const set = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const trimmedName = form.name.trim();
  const canSubmit = trimmedName.length > 0 && !saving;

  const handleSubmit = async (e) => {
    e?.preventDefault?.();
    if (!canSubmit) return;
    setError('');

    try {
      const payload = {
        name: trimmedName,
        description: form.description.trim(),
        color: form.color,
        isDefault: isSuperadmin ? !!form.isDefault : false,
        iconEmoji: form.iconEmoji.trim() || null,
      };
      const group = await createMutation.mutateAsync(payload);
      onClose();
      if (onCreated) onCreated(group.id);
    } catch (err) {
      setError(err?.message || 'Could not Create channel.');
    }
  };

  return (
    <Portal>
      <style>{CSS}</style>
      <div
        className="cgm2-overlay"
        onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}
      >
        <form className="cgm2-modal" onSubmit={handleSubmit} role="dialog" aria-modal="true" ref={trapRef}>
          <div className="cgm2-head">
            <div style={{ minWidth: 0 }}>
              <h2 className="cgm2-title">New channel</h2>
              <p className="cgm2-sub">Create a channel your team can join</p>
            </div>
            <button
              type="button"
              className="cgm2-close"
              onClick={onClose}
              disabled={saving}
              aria-label="Close"
            >
              <X size={15} />
            </button>
          </div>

          <div className="cgm2-body">
            {error && <div className="cgm2-error">{error}</div>}

            <div className="cgm2-field">
              <label className="cgm2-label" htmlFor="cgm2-name">
                <span>Name</span>
                <span className="cgm2-label-hint">
                  {form.name.length} / {GROUP_NAME_MAX}
                </span>
              </label>
              <input
                id="cgm2-name"
                className="cgm2-input"
                type="text"
                value={form.name}
                maxLength={GROUP_NAME_MAX}
                placeholder="e.g. NQ Desk"
                autoFocus
                disabled={saving}
                onChange={(e) => set('name', e.target.value)}
              />
            </div>

            <div className="cgm2-field">
              <label className="cgm2-label" htmlFor="cgm2-desc">
                <span>Description</span>
                <span className="cgm2-label-hint">optional</span>
              </label>
              <textarea
                id="cgm2-desc"
                className="cgm2-textarea"
                value={form.description}
                maxLength={GROUP_DESCRIPTION_MAX}
                placeholder="What is this group about?"
                disabled={saving}
                onChange={(e) => set('description', e.target.value)}
              />
            </div>

            <div className="cgm2-field">
              <span className="cgm2-label"><span>Accent color</span></span>
              <div className="cgm2-colors">
                {GROUP_COLORS.map((c) => {
                  const active = form.color === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      className={`cgm2-color ${active ? 'is-active' : ''}`}
                      style={{ background: c.hex, '--swatch-color': c.hex }}
                      onClick={() => set('color', c.hex)}
                      disabled={saving}
                      title={c.label}
                      aria-label={c.label}
                      aria-pressed={active}
                    />
                  );
                })}
              </div>
            </div>            {isSuperadmin && (
              <div className="cgm2-field">
                <span className="cgm2-label">
                  <span>Default channel</span>
                  <span className="cgm2-label-hint">every user is auto-joined</span>
                </span>
                <div className="cgm2-vis-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <button
                    type="button"
                    className={`cgm2-vis-tile ${!form.isDefault ? 'is-active' : ''}`}
                    onClick={() => set('isDefault', false)}
                    disabled={saving}
                  >
                    <span className="cgm2-vis-icon"><Hash size={13} /></span>
                    <span>
                      <div className="cgm2-vis-name">Standard</div>
                      <div className="cgm2-vis-desc">Members join manually.</div>
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`cgm2-vis-tile ${form.isDefault ? 'is-active' : ''}`}
                    onClick={() => set('isDefault', true)}
                    disabled={saving}
                  >
                    <span className="cgm2-vis-icon"><Lock size={13} /></span>
                    <span>
                      <div className="cgm2-vis-name">Default</div>
                      <div className="cgm2-vis-desc">Every user is auto-joined.</div>
                    </span>
                  </button>
                </div>
              </div>
            )}

            

            <div className="cgm2-field">
              <label className="cgm2-label" htmlFor="cgm2-emoji">
                <span>Icon emoji</span>
                <span className="cgm2-label-hint">optional · max {GROUP_ICON_EMOJI_MAX}</span>
              </label>
              <div className="cgm2-emoji-row">
                <input
                  id="cgm2-emoji"
                  className="cgm2-input"
                  type="text"
                  value={form.iconEmoji}
                  maxLength={GROUP_ICON_EMOJI_MAX}
                  placeholder="e.g. 📈 or 🎯"
                  disabled={saving}
                  onChange={(e) => set('iconEmoji', e.target.value)}
                />
                <span className="cgm2-emoji-preview">
                  {form.iconEmoji.trim() || '·'}
                </span>
              </div>
            </div>
          </div>

          <div className="cgm2-foot">
            <button
              type="button"
              className="cgm2-btn"
              onClick={onClose}
              disabled={saving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cgm2-btn cgm2-btn-primary"
              disabled={!canSubmit}
            >
              {saving ? 'Creating…' : 'Create channel'}
            </button>
          </div>
        </form>
      </div>
    </Portal>
  );
}