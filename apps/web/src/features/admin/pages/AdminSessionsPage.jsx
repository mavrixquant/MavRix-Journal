import { useState } from 'react';
import { Radio, Power, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogAction, AlertDialogCancel,
} from '@/shared/ui/alert-dialog';

import { useAdminSessions, useAdminDisconnectSession } from '../api';
import { useAdminPageHeader } from '../AdminPageHeader';

const CSS = `
  .asp-root { display: flex; flex-direction: column; gap: 18px; }

  .asp-stat {
    display: flex; align-items: center; gap: 16px;
    padding: 20px 24px;
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
  }
  .asp-stat-icon {
    width: 48px; height: 48px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 14px;
    background: color-mix(in srgb, var(--accent) 10%, transparent);
    border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
    color: var(--accent);
    box-shadow: 0 0 24px -8px color-mix(in srgb, var(--accent) 55%, transparent);
    flex-shrink: 0;
  }
  .asp-stat-meta { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .asp-stat-label {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: .14em; text-transform: uppercase;
    color: #5B6474;
  }
  .asp-stat-value {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(26px * var(--font-scale, 1)); font-weight: 700;
    color: #EEF0F5; letter-spacing: -.01em;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }
  .asp-stat-sub {
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10.5px * var(--font-scale, 1)); color: #5B6474;
  }
  .asp-stat-actions {
    margin-left: auto;
    display: inline-flex;
    gap: 8px;
    flex-shrink: 0;
  }

  .asp-card {
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(16,18,23,.86), rgba(11,13,18,.78));
    border: 1px solid rgba(255,255,255,.07);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden;
  }
  .asp-card-head {
    padding: 14px 18px 12px;
    border-bottom: 1px solid rgba(255,255,255,.05);
    display: flex; align-items: center; gap: 10px;
  }
  .asp-card-title {
    font-size: calc(13px * var(--font-scale, 1)); font-weight: 700;
    color: #EEF0F5;
  }
  .asp-card-note {
    margin-left: auto;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(10px * var(--font-scale, 1)); letter-spacing: .06em;
    text-transform: uppercase; color: var(--accent);
    opacity: .85;
  }
  .asp-card-body { padding: 18px; display: flex; flex-direction: column; gap: 14px; }

  .asp-form { display: flex; gap: 10px; flex-wrap: wrap; }
  .asp-input {
    flex: 1; min-width: 220px;
    padding: 9px 12px;
    background: rgba(6,7,9,.65);
    border: 1px solid rgba(255,255,255,.1);
    border-radius: 10px;
    color: #EEF0F5;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(12.5px * var(--font-scale, 1));
    outline: none;
    box-sizing: border-box;
    transition: border-color .18s cubic-bezier(0.16, 1, 0.3, 1), box-shadow .2s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .asp-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 15%, transparent); }

  .asp-btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 9px 16px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,.1);
    background: rgba(255,255,255,.03);
    color: #949CAB;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600;
    cursor: pointer;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
    white-space: nowrap;
  }
  .asp-btn:hover:not(:disabled) {
    color: #EEF0F5;
    border-color: rgba(255,255,255,.22);
    background: rgba(255,255,255,.06);
  }
  .asp-btn:disabled { opacity: .4; cursor: not-allowed; }
  .asp-btn.danger {
    color: #F45866;
    border-color: rgba(244,88,102,.35);
    background: rgba(244,88,102,.05);
  }
  .asp-btn.danger:hover:not(:disabled) {
    background: rgba(244,88,102,.12);
    border-color: rgba(244,88,102,.55);
    color: #FF8A95;
  }

  .asp-hint {
    margin: 0;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: calc(11.5px * var(--font-scale, 1));
    line-height: 1.65;
    color: #949CAB;
  }
  .asp-hint strong { color: #EEF0F5; font-weight: 700; }
  :root[data-density="compact"] .asp-root { gap: 12px; }
  :root[data-density="compact"] .asp-stat { padding: 14px 16px; gap: 12px; }
  :root[data-density="compact"] .asp-card-head { padding: 10px 14px; }
  :root[data-density="compact"] .asp-card-body { padding: 13px 14px; gap: 10px; }
  :root[data-density="compact"] .asp-input { padding: 7px 10px; }
  :root[data-density="compact"] .asp-btn { padding: 7px 12px; }
  :root[data-motion="reduced"] .asp-input,
  :root[data-motion="reduced"] .asp-btn { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .asp-input,
    :root:not([data-reduce-motion="off"]) .asp-btn { transition: none !important; }
  }
`;

export default function AdminSessionsPage() {
  const [userId, setUserId] = useState('');
  const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false);
  const { data, isLoading, refetch, isFetching } = useAdminSessions();
  const disconnect = useAdminDisconnectSession();

  const totalClients = data?.totalClients ?? 0;

  useAdminPageHeader({
    eyebrow: 'Operations',
    title: 'Sessions',
    subtitle: 'Live Server-Sent Events (SSE) streams · refreshed every 15s',
  });

  const openDisconnectDialog = () => {
    if (!userId.trim()) {
      toast.error('Enter a user ID');
      return;
    }
    setDisconnectDialogOpen(true);
  };

  const handleDisconnect = async () => {
    const id = userId.trim();
    setDisconnectDialogOpen(false);
    try {
      const r = await disconnect.mutateAsync(id);
      toast.success(`Closed ${r.closedSockets} stream${r.closedSockets === 1 ? '' : 's'}`);
      setUserId('');
    } catch (err) {
      toast.error(err?.message || 'Disconnect failed');
    }
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="asp-root">
        <div className="asp-stat">
          <div className="asp-stat-icon">
            <Radio size={20} />
          </div>
          <div className="asp-stat-meta">
            <span className="asp-stat-label">Open SSE streams</span>
            <span className="asp-stat-value">
              {isLoading ? '…' : totalClients}
            </span>
            <span className="asp-stat-sub">
              one stream per open browser tab running the main app
            </span>
          </div>
          <div className="asp-stat-actions">
            <button
              type="button"
              className="asp-btn"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCw size={12} className={isFetching ? 'spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        <div className="asp-card">
          <div className="asp-card-head">
            <Power size={14} style={{ color: '#F45866' }} />
            <span className="asp-card-title">Force disconnect a user</span>
          </div>
          <div className="asp-card-body">
            <p className="asp-hint">
              Closes every SSE stream for the given <strong>user ID</strong>.
              This does NOT revoke their tokens — for that, use{' '}
              <strong>Force logout</strong> on the user detail page.
              Sessions page is for kicking a stuck browser.
            </p>
            <div className="asp-form">
              <input
                className="asp-input"
                placeholder="User ID (cuid)…"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                spellCheck={false}
              />
              <button
                type="button"
                className="asp-btn danger"
                onClick={openDisconnectDialog}
                disabled={disconnect.isPending || !userId.trim()}
              >
                <Power size={12} />
                {disconnect.isPending ? 'Disconnecting…' : 'Disconnect streams'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Disconnect confirmation dialog (N8) */}
      <AlertDialog open={disconnectDialogOpen} onOpenChange={setDisconnectDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect all SSE streams for user {userId}?</AlertDialogTitle>
            <AlertDialogDescription>
              This closes every Server-Sent Events stream for this user across all devices. It does not revoke their tokens.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDisconnectDialogOpen(false)}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDisconnect}>Disconnect</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}