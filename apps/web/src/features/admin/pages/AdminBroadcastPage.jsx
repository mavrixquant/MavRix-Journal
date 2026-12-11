import { useState } from 'react';
import { Send, Radio, Mail, AlertTriangle, Info, Siren, Bell, Clock } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogAction, AlertDialogCancel,
} from '@/shared/ui/alert-dialog';

import { useAdminBroadcast } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';

const CSS = `
  .abp-root { display: flex; flex-direction: column; gap: 18px; }

  .abp-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.08);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .abp-card-head {
    padding: 14px 18px 12px;
    border-bottom: 1px solid rgba(255,255,255,.05);
    display: flex; align-items: center; gap: 10px;
  }
  .abp-card-title {
    font-size: calc(13px * var(--font-scale, 1)); font-weight: 700; color: #EEF0F5;
  }
  .abp-card-body { padding: 18px; display: flex; flex-direction: column; gap: 16px; }

  .abp-levels {
    display: flex; gap: 8px; flex-wrap: wrap;
  }
  .abp-level {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 9px 14px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.025);
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer;
    transition: all .18s;
  }
  .abp-level:hover:not(:disabled) {
    color: #EEF0F5;
    border-color: rgba(255,255,255,.22);
  }
  .abp-level:disabled { opacity: .5; cursor: not-allowed; }
  .abp-level.is-active { font-weight: 700; }
  .abp-level.is-active[data-level="info"] {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 40%, transparent);
    background: color-mix(in srgb, var(--accent) 8%, transparent);
  }
  .abp-level.is-active[data-level="warning"] {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 55%, transparent);
    background: color-mix(in srgb, var(--accent) 12%, transparent);
    box-shadow: 0 0 24px -8px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .abp-level.is-active[data-level="critical"] {
    color: #F45866;
    border-color: rgba(244,88,102,.55);
    background: rgba(244,88,102,.10);
    box-shadow: 0 0 24px -8px rgba(244,88,102,.55);
  }

  .abp-textarea {
    width: 100%;
    min-height: 130px;
    padding: 12px 14px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: #EEF0F5;
    font-family: var(--font-sans, 'Plus Jakarta Sans', sans-serif);
    font-size: calc(13.5px * var(--font-scale, 1));
    line-height: 1.6;
    outline: none;
    box-sizing: border-box;
    resize: vertical;
    transition: all .18s;
  }
  .abp-textarea:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent);
  }
  .abp-textarea:disabled { opacity: .55; cursor: not-allowed; }
  .abp-charcount {
    display: flex; justify-content: flex-end;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-variant-numeric: tabular-nums;
    font-size: calc(10.5px * var(--font-scale, 1));
    color: #5B6474;
  }

  .abp-email-toggle {
    display: flex; align-items: center; gap: 12px;
    padding: 14px 16px;
    border-radius: 10px;
    background: rgba(255,255,255,.02);
    border: 1px solid rgba(255,255,255,.06);
  }
  .abp-email-toggle input[type="checkbox"] {
    width: 16px; height: 16px;
    accent-color: var(--accent);
    cursor: pointer;
    flex-shrink: 0;
  }
  .abp-email-text {
    display: flex; flex-direction: column; gap: 2px;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
  }
  .abp-email-label {
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700; color: #EEF0F5;
  }
  .abp-email-desc {
    font-size: calc(10.5px * var(--font-scale, 1)); color: #949CAB; line-height: 1.55;
  }

  .abp-warn {
    display: flex; gap: 10px;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(244,88,102,.06);
    border: 1px solid rgba(244,88,102,.28);
    color: #FF8A95;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); line-height: 1.6;
  }
  .abp-warn-icon {
    flex-shrink: 0;
    margin-top: 1px;
    color: #F45866;
  }

  .abp-foot {
    display: flex; justify-content: flex-end; gap: 10px;
  }
  .abp-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 10px 18px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer;
    transition: all .18s;
  }
  .abp-btn:hover:not(:disabled) {
    color: #EEF0F5;
    border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.06);
  }
  .abp-btn:disabled { opacity: .4; cursor: not-allowed; }
  .abp-btn-primary {
    background: linear-gradient(135deg, var(--accent), var(--accent-2));
    color: #060709; border: none; font-weight: 700;
    box-shadow: 0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent);
  }
  .abp-btn-primary:hover:not(:disabled) { transform: translateY(-1px); }

  .abp-preview {
    padding: 14px 16px;
    border-radius: 10px;
    border: 1px solid;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12px * var(--font-scale, 1));
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .abp-preview.info {
    background: color-mix(in srgb, var(--accent) 6%, transparent);
    border-color: color-mix(in srgb, var(--accent) 30%, transparent);
    color: var(--accent);
  }
  .abp-preview.warning {
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
    color: var(--accent-2);
  }
  .abp-preview.critical {
    background: rgba(244,88,102,.08);
    border-color: rgba(244,88,102,.42);
    color: #FF8A95;
  }
  .abp-preview-label {
    font-size: calc(9.5px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase;
    color: #5B6474;
    margin-bottom: 8px;
  }
  :root[data-density="compact"] .abp-root { gap: 12px; }
  :root[data-density="compact"] .abp-card-head { padding: 10px 14px 9px; }
  :root[data-density="compact"] .abp-card-body { padding: 13px 14px; gap: 11px; }
  :root[data-density="compact"] .abp-level { padding: 7px 11px; }
  :root[data-density="compact"] .abp-email-toggle { padding: 10px 12px; }
  :root[data-density="compact"] .abp-btn { padding: 7px 14px; }
  :root[data-motion="reduced"] .abp-root * { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .abp-root * { transition: none !important; }
  }
`;

const LEVELS = [
  { id: 'info',     label: 'Info',     icon: Info },
  { id: 'warning',  label: 'Warning',  icon: AlertTriangle },
  { id: 'critical', label: 'Critical', icon: Siren },
];

const MAX_CHARS = 2000;

export default function AdminBroadcastPage() {
  const [message, setMessage] = useState('');
  const [level, setLevel] = useState('info');
  const [sendEmail, setSendEmail] = useState(false);
  const [showBanner, setShowBanner] = useState(true);
  const [bannerExpiresIn, setBannerExpiresIn] = useState('86400000'); // 24 hours default

  const broadcast = useAdminBroadcast();

  useAdminPageHeader({
    eyebrow: 'Operations',
    title: 'Broadcast',
    subtitle: 'Push a message to every connected client · optional email blast',
  });

  const trimmed = message.trim();
  const canSend = trimmed.length > 0 && !broadcast.isPending;

  // Delete confirmation dialog state (N8 - async modal pattern)
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [confirmMsg, setConfirmMsg] = useState('');

  const handleSend = async () => {
    if (!canSend) return;
    const msg = sendEmail
      ? `Send "${level}" broadcast via SSE, email, and announcement banner?`
      : `Send "${level}" broadcast to all connected clients?`;
    setConfirmMsg(msg);
    setConfirmDialogOpen(true);
  };

  const handleConfirmSend = async () => {
    setConfirmDialogOpen(false);
    try {
      const r = await broadcast.mutateAsync({
        message: trimmed,
        level,
        sendEmail,
        showBanner,
        bannerExpiresIn,
      });
      const parts = [`SSE: ${r.sseSent}`];
      if (showBanner) parts.push('Banner: Active');
      if (sendEmail) parts.push(`Emails: ${r.emailsSent} sent, ${r.emailsFailed} failed`);
      toast.success(parts.join(' · '));
      setMessage('');
    } catch (err) {
      toast.error(err?.message || 'Broadcast failed');
    }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="abp-root">
        <div className="abp-card">
          <div className="abp-card-head">
            <Radio size={14} style={{ color: 'var(--accent)' }} />
            <span className="abp-card-title">Compose</span>
          </div>
          <div className="abp-card-body">
            <div>
              <div className="abp-preview-label">Severity</div>
              <div className="abp-levels">
                {LEVELS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    data-level={id}
                    className={`abp-level${level === id ? ' is-active' : ''}`}
                    onClick={() => setLevel(id)}
                    disabled={broadcast.isPending}
                  >
                    <Icon size={12} />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="abp-preview-label" style={{ marginBottom: 8 }}>Message</div>
              <textarea
                className="abp-textarea"
                placeholder="e.g. Scheduled maintenance in 15 minutes. Expect brief downtime."
                value={message}
                onChange={(e) => setMessage(e.target.value.slice(0, MAX_CHARS))}
                disabled={broadcast.isPending}
                maxLength={MAX_CHARS}
              />
              <div className="abp-charcount">
                {message.length} / {MAX_CHARS}
              </div>
            </div>

            <div className="abp-email-toggle">
              <input
                type="checkbox"
                id="abp-banner"
                checked={showBanner}
                onChange={(e) => setShowBanner(e.target.checked)}
                disabled={broadcast.isPending}
              />
              <div className="abp-email-text" style={{ flex: 1 }}>
                <label htmlFor="abp-banner" className="abp-email-label" style={{ cursor: 'pointer' }}>
                  <Bell size={11} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--accent)' }} />
                  Pin as Announcement Banner across app
                </label>
                <span className="abp-email-desc">
                  Displays this message at the top of every page for all active users until expired or dismissed.
                </span>
                {showBanner && (
                  <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Clock size={12} style={{ color: '#949CAB' }} />
                    <span style={{ fontSize: 11, color: '#949CAB' }}>Expires in:</span>
                    <select
                      value={bannerExpiresIn}
                      onChange={(e) => setBannerExpiresIn(e.target.value)}
                      disabled={broadcast.isPending}
                      style={{
                        padding: '4px 8px',
                        borderRadius: 6,
                        border: '1px solid rgba(255,255,255,0.12)',
                        background: '#0B0D12',
                        color: '#EEF0F5',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: 11,
                        outline: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      <option value="3600000">1 hour</option>
                      <option value="14400000">4 hours</option>
                      <option value="43200000">12 hours</option>
                      <option value="86400000">24 hours (1 day)</option>
                      <option value="259200000">3 days</option>
                      <option value="604800000">7 days</option>
                      <option value="never">Never (until manually cleared)</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="abp-email-toggle">
              <input
                type="checkbox"
                id="abp-email"
                checked={sendEmail}
                onChange={(e) => setSendEmail(e.target.checked)}
                disabled={broadcast.isPending}
              />
              <label htmlFor="abp-email" className="abp-email-text" style={{ cursor: 'pointer' }}>
                <span className="abp-email-label">
                  <Mail size={11} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  Also send as email
                </span>
                <span className="abp-email-desc">
                  Sends the message to every verified, non-banned user via
                  Brevo. Slower — this can take a few seconds per user.
                </span>
              </label>
            </div>

            {trimmed && (
              <div>
                <div className="abp-preview-label">User preview</div>
                <div className={`abp-preview ${level}`}>
                  {trimmed}
                </div>
              </div>
            )}

            {sendEmail && trimmed && (
              <div className="abp-warn">
                <AlertTriangle size={14} className="abp-warn-icon" />
                <span>
                  Email will be sent to <strong>every verified user</strong>.
                  This cannot be undone. Double-check the message before sending.
                </span>
              </div>
            )}

            <div className="abp-foot">
              <button
                type="button"
                className="abp-btn"
                onClick={() => { setMessage(''); setSendEmail(false); setLevel('info'); }}
                disabled={broadcast.isPending || (!trimmed && !sendEmail)}
              >
                Clear
              </button>
              <button
                type="button"
                className="abp-btn abp-btn-primary"
                onClick={handleSend}
                disabled={!canSend}
              >
                <Send size={12} />
                {broadcast.isPending ? 'Sending…' : 'Send broadcast'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Broadcast confirmation dialog (N8) */}
      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send broadcast?</AlertDialogTitle>
            <AlertDialogDescription>{confirmMsg}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirmDialogOpen(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmSend}>Send</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
