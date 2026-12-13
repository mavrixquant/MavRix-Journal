import { useState } from 'react';
import { FaTimes, FaSyncAlt, FaPause, FaPlay, FaTrash, FaKey, FaCopy } from 'react-icons/fa';
import { toast } from 'sonner';
import { BROKER_INTERVAL_OPTIONS, getBrokerProviderMeta } from '@mavrix/shared';
import Portal from '@/shared/components/Portal';
import {
  useBrokerSyncRuns,
  useSyncBrokerLink,
  useUpdateBrokerLink,
  useUnlinkBrokerAccount,
  useRotateBrokerWebhook,
  useReconnectBrokerConnection,
} from '@/shared/api/brokers';
import { API_BASE_URL } from '@/shared/api/client';
import './BrokerModal.css';

function formatTimeAgo(iso) {
  if (!iso) return 'Never';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function hasProAccessFor(user) {
  if (!user) return false;
  return user.plan === 'pro' || user.role === 'admin' || user.role === 'superadmin';
}

export default function BrokerSyncDrawer({ account, user = null, onClose }) {
  const hasProAccess = hasProAccessFor(user);
  const brokerLink = account?.brokerLink;

  const { data: runs = [], isLoading: runsLoading } = useBrokerSyncRuns(
    brokerLink?.id,
    !!brokerLink?.id
  );

  const syncMut = useSyncBrokerLink();
  const updateMut = useUpdateBrokerLink();
  const unlinkMut = useUnlinkBrokerAccount();
  const rotateMut = useRotateBrokerWebhook();
  const reconnectMut = useReconnectBrokerConnection();

  const [rotatedSecret, setRotatedSecret] = useState('');
  const [showReconnect, setShowReconnect] = useState(false);
  const [reconnectCreds, setReconnectCreds] = useState({});

  if (!account || !brokerLink) return null;

  const providerMeta = getBrokerProviderMeta(brokerLink.provider);
  const isWebhook = brokerLink.provider === 'webhook_bridge';

  const handleSyncNow = async () => {
    try {
      const res = await syncMut.mutateAsync(brokerLink.id);
      toast.success(
        `Synced: ${res.created || 0} new trade(s), ${res.skipped || 0} already in journal`
      );
    } catch (err) {
      toast.error(err?.message || 'Sync failed');
    }
  };

  const handleTogglePause = async () => {
    try {
      await updateMut.mutateAsync({
        linkId: brokerLink.id,
        patch: { syncEnabled: !brokerLink.syncEnabled },
      });
      toast.success(brokerLink.syncEnabled ? 'Auto-sync paused' : 'Auto-sync resumed');
    } catch (err) {
      toast.error(err?.message || 'Failed to update sync setting');
    }
  };

  const handleIntervalChange = async (e) => {
    const val = Number(e.target.value);
    try {
      await updateMut.mutateAsync({
        linkId: brokerLink.id,
        patch: { syncIntervalSec: val },
      });
      toast.success('Sync cadence updated');
    } catch (err) {
      toast.error(err?.message || 'Failed to update sync cadence');
    }
  };

  const handleRotateWebhook = async () => {
    try {
      const res = await rotateMut.mutateAsync(brokerLink.id);
      setRotatedSecret(res.webhookToken || '');
      toast.success('New webhook secret generated');
    } catch (err) {
      toast.error(err?.message || 'Failed to rotate secret');
    }
  };

  const handleReconnect = async (e) => {
    e.preventDefault();
    try {
      await reconnectMut.mutateAsync({
        connectionId: brokerLink.connectionId,
        payload: { credentials: reconnectCreds },
      });
      setShowReconnect(false);
      setReconnectCreds({});
      toast.success('Credentials verified and reconnected');
    } catch (err) {
      toast.error(err?.message || 'Reconnection failed');
    }
  };

  const handleDisconnect = async () => {
    try {
      await unlinkMut.mutateAsync(brokerLink.id);
      toast.success('Broker sync disconnected. Existing journal trades were kept.');
      onClose();
    } catch (err) {
      toast.error(err?.message || 'Failed to disconnect broker');
    }
  };

  const copyText = async (txt, label) => {
    try {
      await navigator.clipboard.writeText(txt);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Copy failed');
    }
  };

  return (
    <Portal>
      <div
        className="brk-drawer-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <aside className="brk-drawer" role="dialog" aria-modal="true" aria-label="Broker sync activity">
          <div className="brk-head">
            <div>
              <h2 className="brk-title">{account.name}</h2>
              <p className="brk-sub">
                {providerMeta?.shortName || brokerLink.provider} · {brokerLink.externalAccountName || brokerLink.externalAccountId} · Synced {formatTimeAgo(brokerLink.lastSyncedAt)}
              </p>
            </div>
            <button type="button" className="brk-close" onClick={onClose} aria-label="Close">
              <FaTimes />
            </button>
          </div>

          <div className="brk-body">
            {brokerLink.connectionStatus === 'auth_error' && (
              <div className="brk-error" role="alert">
                Broker credentials expired or rejected. Update credentials to resume syncing.
              </div>
            )}

            {brokerLink.lastSyncError && brokerLink.lastSyncStatus === 'failed' && (
              <div className="brk-error" role="alert">
                Last sync issue: {brokerLink.lastSyncError}
              </div>
            )}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {!isWebhook && hasProAccess && (
                <button
                  type="button"
                  className="brk-btn-primary"
                  disabled={syncMut.isPending}
                  onClick={handleSyncNow}
                >
                  <FaSyncAlt size={11} />
                  {syncMut.isPending ? 'Syncing…' : 'Sync Now'}
                </button>
              )}

              <button
                type="button"
                className="brk-btn"
                disabled={updateMut.isPending}
                onClick={handleTogglePause}
              >
                {brokerLink.syncEnabled ? <FaPause size={10} /> : <FaPlay size={10} />}
                {brokerLink.syncEnabled ? 'Pause Sync' : 'Resume Sync'}
              </button>

              {!isWebhook && hasProAccess && (
                <button
                  type="button"
                  className="brk-btn"
                  onClick={() => setShowReconnect((v) => !v)}
                >
                  <FaKey size={10} /> Update Credentials
                </button>
              )}

              <button
                type="button"
                className="brk-btn-danger"
                disabled={unlinkMut.isPending}
                onClick={handleDisconnect}
              >
                <FaTrash size={10} /> Disconnect
              </button>

              {brokerLink.dismissedCount > 0 && hasProAccess && (
                <button
                  type="button"
                  className="brk-btn"
                  disabled={updateMut.isPending}
                  onClick={async () => {
                    try {
                      await updateMut.mutateAsync({
                        linkId: brokerLink.id,
                        patch: { clearDismissed: true },
                      });
                      toast.success('Deleted trade tombstones cleared. Click Sync Now to re-import them.');
                    } catch (err) {
                      toast.error(err?.message || 'Failed to restore deleted trades');
                    }
                  }}
                >
                  Restore {brokerLink.dismissedCount} Deleted
                </button>
              )}
            </div>

            {!isWebhook && (
              <div>
                <label className="brk-section-label" htmlFor="brk-drawer-cadence">
                  Background Sync Cadence
                </label>
                <select
                  id="brk-drawer-cadence"
                  className="brk-input brk-select"
                  value={brokerLink.syncIntervalSec ?? 300}
                  onChange={handleIntervalChange}
                  disabled={updateMut.isPending || !hasProAccess}
                >
                  {BROKER_INTERVAL_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isWebhook && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span className="brk-section-label">Webhook Endpoint</span>
                <div className="brk-codebox">
                  <span>POST {API_BASE_URL}/api/brokers/webhook</span>
                  <button
                    type="button"
                    className="brk-btn"
                    style={{ height: 28, padding: '0 10px' }}
                    onClick={() => copyText(`${API_BASE_URL}/api/brokers/webhook`, 'Webhook URL')}
                  >
                    <FaCopy size={10} /> Copy
                  </button>
                </div>

                {rotatedSecret ? (
                  <div className="brk-codebox">
                    <span>Bearer {rotatedSecret}</span>
                    <button
                      type="button"
                      className="brk-btn"
                      style={{ height: 28, padding: '0 10px' }}
                      onClick={() => copyText(rotatedSecret, 'Webhook Secret')}
                    >
                      <FaCopy size={10} /> Copy
                    </button>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <span className="brk-subacct-meta">
                      Active secret prefix: {brokerLink.webhookTokenPrefix || 'mvx_brk_'}••••••••
                    </span>
                    {hasProAccess && (
                      <button
                        type="button"
                        className="brk-btn"
                        disabled={rotateMut.isPending}
                        onClick={handleRotateWebhook}
                      >
                        Rotate Secret
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {showReconnect && providerMeta && (
              <form onSubmit={handleReconnect} className="brk-subacct" style={{ gap: 10 }}>
                <span className="brk-section-label">Reconnect {providerMeta.shortName}</span>
                {providerMeta.fields.map((field) => (
                  <div key={field.key}>
                    <label className="brk-section-label">{field.label}</label>
                    {field.type === 'select' ? (
                      <select
                        className="brk-input brk-select"
                        value={reconnectCreds[field.key] ?? field.defaultValue ?? ''}
                        onChange={(e) =>
                          setReconnectCreds((p) => ({ ...p, [field.key]: e.target.value }))
                        }
                        required={field.required}
                      >
                        {field.options.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type === 'password' ? 'password' : 'text'}
                        className="brk-input"
                        placeholder={field.placeholder}
                        value={reconnectCreds[field.key] ?? ''}
                        onChange={(e) =>
                          setReconnectCreds((p) => ({ ...p, [field.key]: e.target.value }))
                        }
                        required={field.required}
                      />
                    )}
                  </div>
                ))}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button type="button" className="brk-btn" onClick={() => setShowReconnect(false)}>
                    Cancel
                  </button>
                  <button type="submit" className="brk-btn-primary" disabled={reconnectMut.isPending}>
                    {reconnectMut.isPending ? 'Verifying…' : 'Save & Reconnect'}
                  </button>
                </div>
              </form>
            )}

            <div>
              <span className="brk-section-label">Recent Sync Activity</span>
              {runsLoading ? (
                <p className="brk-sub">Loading activity…</p>
              ) : runs.length === 0 ? (
                <p className="brk-sub">No sync runs recorded yet.</p>
              ) : (
                <table className="brk-runs-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Trigger</th>
                      <th>Status</th>
                      <th className="num">Added</th>
                      <th className="num">Skipped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr key={r.id} title={r.errorMessage || ''}>
                        <td>{formatTimeAgo(r.startedAt)}</td>
                        <td>{r.trigger.replace('_', ' ')}</td>
                        <td
                          className={
                            r.status === 'completed'
                              ? 'brk-status-ok'
                              : r.status === 'failed'
                                ? 'brk-status-err'
                                : 'brk-status-warn'
                          }
                        >
                          {r.status}
                        </td>
                        <td className="num">{r.tradesCreated}</td>
                        <td className="num">{r.tradesSkipped}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </aside>
      </div>
    </Portal>
  );
}
