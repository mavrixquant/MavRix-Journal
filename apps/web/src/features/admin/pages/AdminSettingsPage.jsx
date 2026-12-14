import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Save, Lock, Settings2, SlidersHorizontal, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import { useAdminSettings, useAdminUpdateSettings } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';

const CSS = `
  .asg-root { display: flex; flex-direction: column; gap: 18px; }

  .asg-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .asg-card-head {
    padding: 14px 18px 12px;
    border-bottom: 1px solid rgba(255,255,255,.05);
    display: flex; align-items: center; gap: 10px;
  }
  .asg-card-title {
    font-size: calc(13px * var(--font-scale, 1)); font-weight: 700;
    color: #EEF0F5;
  }
  .asg-card-note {
    margin-left: auto;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); letter-spacing: .06em;
    text-transform: uppercase; color: var(--accent);
    opacity: .85;
    display: inline-flex; align-items: center; gap: 5px;
  }

  .asg-card-body {
    padding: 18px;
    display: flex; flex-direction: column; gap: 16px;
  }

  .asg-row {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 16px;
    padding: 14px 16px;
    border-radius: 10px;
    background: rgba(255,255,255,.02);
    border: 1px solid rgba(255,255,255,.05);
  }
  .asg-row-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .asg-row-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700;
    color: #EEF0F5;
    letter-spacing: .01em;
  }
  .asg-row-desc {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); line-height: 1.55;
    color: #949CAB;
  }

  .asg-switch {
    position: relative;
    width: 42px; height: 24px;
    border-radius: 99px;
    background: rgba(255,255,255,.08);
    border: 1px solid rgba(255,255,255,.1);
    cursor: pointer;
    transition: background .18s cubic-bezier(0.16, 1, 0.3, 1), border-color .18s cubic-bezier(0.16, 1, 0.3, 1);
    flex-shrink: 0;
  }
  .asg-switch.on {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    border-color: color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .asg-switch:disabled { opacity: .4; cursor: not-allowed; }
  .asg-switch-dot {
    position: absolute;
    top: 2px; left: 2px;
    width: 18px; height: 18px;
    border-radius: 50%;
    background: #EEF0F5;
    box-shadow: 0 2px 6px rgba(0,0,0,.4);
    transition: transform .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .asg-switch.on .asg-switch-dot {
    background: #060709;
    transform: translateX(18px);
  }

  .asg-input, .asg-textarea {
    padding: 9px 12px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 9px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
    min-width: 100px;
  }
  .asg-input.num { width: 130px; text-align: right; font-variant-numeric: tabular-nums; }
  .asg-textarea {
    min-height: 70px;
    resize: vertical;
    width: 100%;
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif);
    font-size: calc(13px * var(--font-scale, 1));
  }
  .asg-input:focus, .asg-textarea:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .asg-input:disabled, .asg-textarea:disabled {
    opacity: .55;
    cursor: not-allowed;
  }

  .asg-foot {
    display: flex; justify-content: flex-end; gap: 10px;
    padding: 18px 0 0;
  }
  .asg-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 10px 18px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .asg-btn:hover:not(:disabled) {
    color: #EEF0F5;
    border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.06);
  }
  .asg-btn:disabled { opacity: .4; cursor: not-allowed; }
  .asg-btn-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709;
    border: none;
    font-weight: 700;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .asg-btn-primary:hover:not(:disabled) { transform: translateY(-1px); }
  .asg-btn-primary:disabled {
    background: color-mix(in srgb, var(--accent) 35%, transparent);
    color: rgba(6,7,9,.5);
    box-shadow: none;
    transform: none;
  }

  .asg-loading {
    padding: 60px 24px; text-align: center;
    color: #949CAB; font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
  }
  :root[data-density="compact"] .asg-root { gap: 12px; }
  :root[data-density="compact"] .asg-card-head { padding: 10px 14px; }
  :root[data-density="compact"] .asg-card-body { padding: 13px 14px; gap: 10px; }
  :root[data-density="compact"] .asg-row { padding: 10px 12px; gap: 12px; }
  :root[data-density="compact"] .asg-input,
  :root[data-density="compact"] .asg-textarea { padding: 7px 10px; }
  :root[data-density="compact"] .asg-foot { padding: 12px 0 0; }
  :root[data-density="compact"] .asg-btn { padding: 7px 14px; }
  :root[data-motion="reduced"] .asg-switch,
  :root[data-motion="reduced"] .asg-switch-dot,
  :root[data-motion="reduced"] .asg-input,
  :root[data-motion="reduced"] .asg-textarea,
  :root[data-motion="reduced"] .asg-btn { transition: none !important; }
  :root[data-motion="reduced"] .asg-btn-primary:hover:not(:disabled) { transform: none; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .asg-switch,
    :root:not([data-reduce-motion="off"]) .asg-switch-dot,
    :root:not([data-reduce-motion="off"]) .asg-input,
    :root:not([data-reduce-motion="off"]) .asg-textarea,
    :root:not([data-reduce-motion="off"]) .asg-btn { transition: none !important; }
    :root:not([data-reduce-motion="off"]) .asg-btn-primary:hover:not(:disabled) { transform: none; }
  }
`;

function Toggle({ value, onChange, disabled }) {
  return (
    <button
      type="button"
      className={`asg-switch${value ? ' on' : ''}`}
      onClick={() => onChange(!value)}
      disabled={disabled}
      aria-pressed={value}
    >
      <span className="asg-switch-dot" />
    </button>
  );
}

function NumberField({ value, onChange, disabled, min = 0, max = 1_000_000 }) {
  return (
    <input
      type="number"
      className="asg-input num"
      value={value}
      min={min}
      max={max}
      onChange={(e) => {
        const n = Number(e.target.value);
        onChange(Number.isFinite(n) ? n : 0);
      }}
      disabled={disabled}
    />
  );
}

export default function AdminSettingsPage() {
  const { user: me } = useAuth();
  const isSuper = me?.role === 'superadmin';

  const { data: server, isLoading } = useAdminSettings();
  const [form, setForm] = useState(null);
  useEffect(() => {
    if (server) {
      setForm({ ...server });
    }
  }, [server]);

  useAdminPageHeader({
    eyebrow: 'System',
    title: 'Site settings',
    subtitle: isSuper
      ? 'Runtime configuration · edits take effect immediately'
      : 'Runtime configuration · read-only — superadmin required to save',
  });

  const updateMutation = useAdminUpdateSettings();

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
  };

  const patch = useMemo(() => {
    if (!form || !server) return {};
    const diff = {};
    for (const k of Object.keys(form)) {
      if (JSON.stringify(form[k]) !== JSON.stringify(server[k])) {
        diff[k] = form[k];
      }
    }
    return diff;
  }, [form, server]);

  const hasChanges = Object.keys(patch).length > 0;

  const handleSave = async () => {
    if (!hasChanges) { toast.info('No changes.'); return; }
    try {
      await updateMutation.mutateAsync(patch);
      toast.success(`Saved ${Object.keys(patch).length} setting${Object.keys(patch).length === 1 ? '' : 's'}`);
    } catch (err) {
      toast.error(err?.message || 'Save failed');
    }
  };

  const handleReset = () => {
    if (server) { setForm({ ...server }); }
  };

  if (isLoading || !form) {
    return <div className="asg-loading">Loading settings…</div>;
  }

  const disabled = !isSuper || updateMutation.isPending;

  return (
    <>
      <style>{CSS}</style>
      <div className="asg-root">
        <div className="asg-card">
          <div className="asg-card-head">
            <Settings2 size={14} style={{ color: 'var(--accent)' }} />
            <span className="asg-card-title">Access control</span>
            {!isSuper && (
              <span className="asg-card-note">
                <Lock size={10} /> superadmin only
              </span>
            )}
          </div>
          <div className="asg-card-body">
            <div className="asg-row">
              <div className="asg-row-text">
                <span className="asg-row-label">signupsEnabled</span>
                <span className="asg-row-desc">
                  Allow new user registration. When off, POST /api/auth/signup
                  returns 403 and the signup page shows a maintenance notice.
                </span>
              </div>
              <Toggle
                value={!!form.signupsEnabled}
                onChange={(v) => setField('signupsEnabled', v)}
                disabled={disabled}
              />
            </div>

            <div className="asg-row">
              <div className="asg-row-text">
                <span className="asg-row-label">requireEmailVerification</span>
                <span className="asg-row-desc">
                  Block app access until email is verified. When off, users can
                  jump straight to /journal after signup.
                </span>
              </div>
              <Toggle
                value={!!form.requireEmailVerification}
                onChange={(v) => setField('requireEmailVerification', v)}
                disabled={disabled}
              />
            </div>

            <div className="asg-row">
              <div className="asg-row-text">
                <span className="asg-row-label">Maintenance &amp; page visibility</span>
                <span className="asg-row-desc">
                  Site-wide emergency maintenance and per-page visibility controls
                  now live in Page Controls.
                </span>
              </div>
              <Link
                to="/admin/page-controls"
                className="asg-btn"
                style={{ textDecoration: 'none', color: 'var(--accent)' }}
              >
                <SlidersHorizontal size={12} />
                Open Page Controls
                <ArrowUpRight size={12} />
              </Link>
            </div>
          </div>
        </div>

        <div className="asg-card">
          <div className="asg-card-head">
            <span className="asg-card-title">Limits</span>
          </div>
          <div className="asg-card-body">
            <div className="asg-row">
              <div className="asg-row-text">
                <span className="asg-row-label">maxAccountsPerUser</span>
                <span className="asg-row-desc">
                  Ceiling on trading accounts a single user can create.
                  Default: 10.
                </span>
              </div>
              <NumberField
                value={form.maxAccountsPerUser}
                onChange={(v) => setField('maxAccountsPerUser', v)}
                disabled={disabled}
                min={1}
                max={1000}
              />
            </div>

            <div className="asg-row">
              <div className="asg-row-text">
                <span className="asg-row-label">maxSyncedAccountsPro</span>
                <span className="asg-row-desc">
                  Maximum broker &amp; exchange auto-sync connections for PRO users.
                  Default: 25.
                </span>
              </div>
              <NumberField
                value={form.maxSyncedAccountsPro ?? 25}
                onChange={(v) => setField('maxSyncedAccountsPro', v)}
                disabled={disabled}
                min={1}
                max={200}
              />
            </div>

            <div className="asg-row">
              <div className="asg-row-text">
                <span className="asg-row-label">maxTradesPerAccount</span>
                <span className="asg-row-desc">
                  Ceiling on rows per account (used to reject bulk uploads
                  that would blow past this). Default: 10000.
                </span>
              </div>
              <NumberField
                value={form.maxTradesPerAccount}
                onChange={(v) => setField('maxTradesPerAccount', v)}
                disabled={disabled}
                min={10}
                max={1_000_000}
              />
            </div>
          </div>
        </div>

        <div className="asg-foot">
          <button
            type="button"
            className="asg-btn"
            onClick={handleReset}
            disabled={!hasChanges || updateMutation.isPending}
          >
            Reset
          </button>
          <button
            type="button"
            className="asg-btn asg-btn-primary"
            onClick={handleSave}
            disabled={!hasChanges || disabled}
          >
            <Save size={12} />
            {updateMutation.isPending ? 'Saving…' : 'Save settings'}
          </button>
        </div>
      </div>
    </>
  );
}