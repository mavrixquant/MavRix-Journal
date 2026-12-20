import { useEffect, useMemo, useState } from 'react';
import { FaTimes, FaCheck, FaCopy, FaSyncAlt, FaPlug, FaLock } from 'react-icons/fa';
import { toast } from 'sonner';
import {
  BROKER_PROVIDERS,
  BROKER_LOOKBACK_OPTIONS,
  BROKER_INTERVAL_OPTIONS,
} from '@mavrix/shared';
import Portal from '@/shared/components/Portal';
import { useAccounts } from '@/shared/api/accounts';
import {
  useTestBrokerConnection,
  useCreateBrokerConnection,
  startBrokerOAuth,
  redeemBrokerOAuth,
  getBridgeTemplates,
} from '@/shared/api/brokers';
import {
  useCryptoConnections,
  useCreateCryptoConnection,
  useSyncCryptoConnection,
  useDeleteCryptoConnection,
} from '@/shared/api/proFeatures';
import { API_BASE_URL } from '@/shared/api/client';
import './BrokerModal.css';

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'Europe/London',
  'Asia/Kolkata',
  'Asia/Singapore',
];

function getDefaultTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function hasProAccessFor(user) {
  if (!user) return false;
  return user.plan === 'pro' || user.role === 'admin' || user.role === 'superadmin';
}

export default function BrokerConnectModal({
  isOpen,
  onClose,
  user = null,
  initialLinkAccountId = null,
}) {
  const hasProAccess = hasProAccessFor(user);
  const { data: accounts = [] } = useAccounts();

  const testMut = useTestBrokerConnection();
  const createMut = useCreateBrokerConnection();

  const [modalMode, setModalMode] = useState('broker'); // 'broker' | 'crypto'
  const [cryptoExchange, setCryptoExchange] = useState('bybit');
  const [cryptoLabel, setCryptoLabel] = useState('');
  const [cryptoApiKey, setCryptoApiKey] = useState('');
  const [cryptoApiSecret, setCryptoApiSecret] = useState('');
  const [cryptoPassphrase, setCryptoPassphrase] = useState('');
  const [cryptoAccountId, setCryptoAccountId] = useState('');

  const { data: cryptoData } = useCryptoConnections({ enabled: isOpen && hasProAccess && modalMode === 'crypto' });
  const createCryptoMut = useCreateCryptoConnection();
  const syncCryptoMut = useSyncCryptoConnection();
  const deleteCryptoMut = useDeleteCryptoConnection();

  const [step, setStep] = useState(1);
  const [providerId, setProviderId] = useState('projectx');
  const [displayName, setDisplayName] = useState('');
  const [credentials, setCredentials] = useState({});
  const [discoveredAccounts, setDiscoveredAccounts] = useState([]);
  const [mappings, setMappings] = useState([]);
  const [lookbackDays, setLookbackDays] = useState(30);
  const [timezone, setTimezone] = useState(getDefaultTimezone);
  const [syncIntervalSec, setSyncIntervalSec] = useState(300);
  const [error, setError] = useState('');
  const [connectResult, setConnectResult] = useState(null);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [bridgeTemplates, setBridgeTemplates] = useState([]);
  const [activeBridgeTab, setActiveBridgeTab] = useState('mt5');

  const selectedProvider = useMemo(
    () => BROKER_PROVIDERS.find((p) => p.id === providerId) || BROKER_PROVIDERS[0],
    [providerId]
  );
  const isCommercialStub = selectedProvider?.availability === 'commercial_stub';

  // Unlinked Live/Demo MavRix accounts eligible for linking pre-existing CSV accounts
  const linkableAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => (a.type === 'Live' || a.type === 'Demo') && !a.brokerLink
      ),
    [accounts]
  );

  const tzOptions = useMemo(() => {
    const localTz = getDefaultTimezone();
    return [...new Set([localTz, ...COMMON_TIMEZONES])];
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setProviderId('projectx');
    setDisplayName('');
    setCredentials({ baseUrl: 'https://api.topstepx.com' });
    setDiscoveredAccounts([]);
    setMappings([]);
    setLookbackDays(30);
    setTimezone(getDefaultTimezone());
    setSyncIntervalSec(300);
    setError('');
    setConnectResult(null);
  }, [isOpen]);

  const handleSelectProvider = (nextId) => {
    setProviderId(nextId);
    const meta = BROKER_PROVIDERS.find((p) => p.id === nextId);
    const nextCreds = {};
    if (meta) {
      for (const f of meta.fields) {
        if (f.defaultValue !== undefined) nextCreds[f.key] = f.defaultValue;
      }
      setSyncIntervalSec(meta.defaultIntervalSec ?? 300);
    }
    setCredentials(nextCreds);
    setError('');
  };

  useEffect(() => {
    if (!isOpen || !hasProAccess) return;
    const isBridgeStep = (providerId === 'webhook_bridge' && step === 1) || (step === 3 && connectResult?.webhookSecrets?.length > 0);
    if (!isBridgeStep) return;
    const tok = connectResult?.webhookSecrets?.[0]?.webhookToken || 'YOUR_BRIDGE_BEARER_TOKEN';
    getBridgeTemplates({
      webhookUrl: `${API_BASE_URL}/api/brokers/webhook`,
      token: tok,
    })
      .then((res) => {
        if (Array.isArray(res?.templates)) setBridgeTemplates(res.templates);
      })
      .catch(() => {});
  }, [isOpen, hasProAccess, providerId, step, connectResult]);

  if (!isOpen) return null;

  const busy = testMut.isPending || createMut.isPending || createCryptoMut.isPending || syncCryptoMut.isPending || oauthBusy;

  const cryptoConnections = cryptoData?.connections || [];
  const liveDemoAccounts = accounts.filter((a) => a.type === 'Live' || a.type === 'Demo');

  const handleSaveCrypto = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');
    try {
      await createCryptoMut.mutateAsync({
        exchange: cryptoExchange,
        label: cryptoLabel.trim() || `${cryptoExchange.toUpperCase()} Main`,
        apiKey: cryptoApiKey.trim(),
        apiSecret: cryptoApiSecret.trim(),
        passphrase: cryptoPassphrase.trim(),
        accountId: cryptoAccountId || null,
      });
      toast.success('Crypto exchange API key encrypted & saved');
      setCryptoLabel('');
      setCryptoApiKey('');
      setCryptoApiSecret('');
      setCryptoPassphrase('');
    } catch (err) {
      setError(err?.message || 'Failed to save crypto exchange connection');
    }
  };

  const handleTestAndDiscover = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');

    const payloadCreds = { ...credentials };
    for (const field of selectedProvider.fields) {
      if (field.type === 'number' && payloadCreds[field.key] !== undefined && payloadCreds[field.key] !== '') {
        payloadCreds[field.key] = Number(payloadCreds[field.key]);
      }
    }

    try {
      const res = await testMut.mutateAsync({
        provider: providerId,
        displayName: displayName.trim() || selectedProvider.name,
        credentials: payloadCreds,
      });

      const found = Array.isArray(res.accounts) ? res.accounts : [];
      if (found.length === 0) {
        setError('Connection succeeded, but no trading sub-accounts were returned.');
        return;
      }

      setDiscoveredAccounts(found);
      setMappings(
        found.map((acc, idx) => {
          const shouldPreLink = idx === 0 && initialLinkAccountId && linkableAccounts.some((a) => a.id === initialLinkAccountId);
          return {
            selected: true,
            externalAccountId: acc.externalAccountId,
            externalAccountName: acc.externalAccountName,
            externalAccountType: acc.accountType === 'Demo' ? 'Demo' : 'Live',
            mode: shouldPreLink ? 'link' : 'create',
            existingAccountId: shouldPreLink ? initialLinkAccountId : (linkableAccounts[0]?.id || ''),
            accountName: acc.externalAccountName || `${selectedProvider.shortName} · ${acc.externalAccountId}`,
            balance: acc.balance ?? 0,
            currency: acc.currency || 'USD',
            accountType: acc.accountType === 'Demo' ? 'Demo' : 'Live',
          };
        })
      );
      setStep(2);
    } catch (err) {
      setError(err?.message || 'Unable to verify broker credentials.');
    }
  };

  const updateMapping = (idx, patch) => {
    setMappings((prev) =>
      prev.map((m, i) => (i === idx ? { ...m, ...patch } : m))
    );
  };

  const handleConfirmConnect = async (e) => {
    e.preventDefault();
    if (busy) return;
    setError('');

    const chosen = mappings.filter((m) => m.selected);
    if (chosen.length === 0) {
      setError('Select at least one sub-account to sync.');
      return;
    }

    const preparedMappings = chosen.map((m) => ({
      externalAccountId: m.externalAccountId,
      externalAccountName: m.externalAccountName,
      externalAccountType: m.externalAccountType,
      mode: m.mode,
      existingAccountId: m.mode === 'link' ? m.existingAccountId : null,
      accountName: m.mode === 'create' ? m.accountName.trim() : undefined,
      balance: m.mode === 'create' ? Number(m.balance) || 0 : undefined,
      currency: m.currency,
      accountType: m.accountType,
      timezone,
      syncIntervalSec: selectedProvider.id === 'webhook_bridge' ? 0 : Number(syncIntervalSec),
    }));

    const linkTargets = preparedMappings
      .filter((m) => m.mode === 'link')
      .map((m) => m.existingAccountId);

    if (linkTargets.some((id) => !id)) {
      setError('Pick an existing MavRix account for each row set to Link Existing.');
      return;
    }
    if (new Set(linkTargets).size !== linkTargets.length) {
      setError('Each existing MavRix account can only be mapped to one broker sub-account.');
      return;
    }

    const payloadCreds = { ...credentials };
    for (const field of selectedProvider.fields) {
      if (field.type === 'number' && payloadCreds[field.key] !== undefined && payloadCreds[field.key] !== '') {
        payloadCreds[field.key] = Number(payloadCreds[field.key]);
      }
    }

    try {
      const res = await createMut.mutateAsync({
        provider: providerId,
        displayName: (displayName.trim() || selectedProvider.name).slice(0, 120),
        credentials: payloadCreds,
        lookbackDays: Number(lookbackDays) || 30,
        runInitialSync: selectedProvider.id !== 'webhook_bridge',
        mappings: preparedMappings,
      });
      setConnectResult(res);
      setStep(3);
      toast.success('Broker connected successfully');
    } catch (err) {
      setError(err?.message || 'Failed to save broker connection.');
    }
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error('Copy failed');
    }
  };

  const handleOAuthPopup = async () => {
    if (busy || !selectedProvider?.oauthSupported) return;
    setError('');
    setOauthBusy(true);

    let popup = null;
    try {
      const init = await startBrokerOAuth(providerId);
      if (!init?.configured || !init?.authorizeUrl) {
        setError(init?.reason || 'OAuth client keys are not configured on this server yet — paste your token below.');
        setOauthBusy(false);
        return;
      }

      const w = 540;
      const h = 680;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
      popup = window.open(
        init.authorizeUrl,
        `mavrix_oauth_${providerId}`,
        `width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes`
      );
      if (!popup) {
        setError('Popup was blocked by the browser. Allow popups for this site or paste your access token below.');
        setOauthBusy(false);
        return;
      }

      const apiOrigin = (() => {
        try {
          return new URL(API_BASE_URL).origin;
        } catch {
          return window.location.origin;
        }
      })();

      await new Promise((resolve, reject) => {
        const cleanup = () => {
          window.removeEventListener('message', onMessage);
          clearInterval(pollTimer);
        };
        const onMessage = async (event) => {
          if (event.origin !== apiOrigin && event.origin !== window.location.origin) return;
          const data = event.data;
          if (!data || data.type !== 'mavrix:broker-oauth') return;
          cleanup();
          if (!data.ok || !data.resultKey) {
            reject(new Error(data.error || 'OAuth authorization canceled'));
            return;
          }
          try {
            const creds = await redeemBrokerOAuth(data.resultKey);
            setCredentials((prev) => ({
              ...prev,
              accessToken: creds.accessToken,
              ...(creds.refreshToken ? { refreshToken: creds.refreshToken } : {}),
            }));
            toast.success(`${selectedProvider.shortName} authorized via OAuth`);
            resolve();
          } catch (err) {
            reject(err);
          }
        };

        const pollTimer = setInterval(() => {
          if (popup && popup.closed) {
            cleanup();
            reject(new Error('OAuth popup closed before completing authorization'));
          }
        }, 500);

        window.addEventListener('message', onMessage);
      });
    } catch (err) {
      setError(err?.message || 'Could not complete OAuth sign-in');
    } finally {
      setOauthBusy(false);
      try {
        if (popup && !popup.closed) popup.close();
      } catch {}
    }
  };

  const downloadTemplateFile = (tpl) => {
    const blob = new Blob([tpl.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tpl.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const webhookEndpoint = `${API_BASE_URL}/api/brokers/webhook`;

  return (
    <Portal>
      <div
        className="brk-overlay"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy) onClose();
        }}
      >
        <div
          className="brk-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Connect Broker Auto Sync"
        >
          <div className="brk-head">
            <div>
              <h2 className="brk-title">Connect Broker Auto Sync</h2>
              <p className="brk-sub">
                Sync trades directly into individual accounts without overwriting your notes or tags
              </p>
            </div>
            <button
              type="button"
              className="brk-close"
              onClick={onClose}
              disabled={busy}
              aria-label="Close"
            >
              <FaTimes />
            </button>
          </div>

          {hasProAccess && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-6 py-2.5">
              <div className="brk-seg">
                <button
                  type="button"
                  className={`brk-seg-btn ${modalMode === 'broker' ? 'active' : ''}`}
                  onClick={() => setModalMode('broker')}
                >
                  Futures / FX Brokers &amp; EA Bridge
                </button>
                <button
                  type="button"
                  className={`brk-seg-btn ${modalMode === 'crypto' ? 'active' : ''}`}
                  onClick={() => setModalMode('crypto')}
                >
                  Crypto Exchanges (Bybit · Binance · Kraken · Coinbase)
                </button>
              </div>
            </div>
          )}

          {hasProAccess && modalMode === 'broker' && (
            <div className="brk-stepper" aria-label="Connection setup progress">
              <div className={`brk-step ${step === 1 ? 'is-active' : step > 1 ? 'is-done' : ''}`}>
                <span className="brk-step-num">{step > 1 ? <FaCheck size={10} /> : '1'}</span>
                <span>Authenticate</span>
              </div>
              <span className="brk-step-sep" />
              <div className={`brk-step ${step === 2 ? 'is-active' : step > 2 ? 'is-done' : ''}`}>
                <span className="brk-step-num">{step > 2 ? <FaCheck size={10} /> : '2'}</span>
                <span>Map Sub-Accounts</span>
              </div>
              <span className="brk-step-sep" />
              <div className={`brk-step ${step === 3 ? 'is-active' : ''}`}>
                <span className="brk-step-num">3</span>
                <span>Sync Ready</span>
              </div>
            </div>
          )}

          {!hasProAccess ? (
            <>
              <div className="brk-body" style={{ alignItems: 'center', textAlign: 'center', padding: '36px 24px' }}>
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 14,
                    display: 'grid',
                    placeItems: 'center',
                    background: 'color-mix(in srgb, var(--accent) 12%, transparent)',
                    border: '1px solid var(--accent-soft2)',
                    color: 'var(--accent)',
                  }}
                >
                  <FaLock size={22} />
                </div>
                <div>
                  <h3 className="brk-title" style={{ marginBottom: 8 }}>
                    Direct Broker &amp; Crypto Auto Sync requires Pro
                  </h3>
                  <p className="brk-sub" style={{ maxWidth: 420, margin: '0 auto', lineHeight: 1.6 }}>
                    Automated broker connections, crypto exchange API sync, background fill pairing, and webhook bridges are available on the Pro plan. CSV &amp; HTML imports remain free for all accounts.
                  </p>
                </div>
              </div>
              <div className="brk-foot">
                <div className="brk-foot-actions">
                  <button type="button" className="brk-btn" onClick={onClose}>
                    Close
                  </button>
                </div>
              </div>
            </>
          ) : modalMode === 'crypto' ? (
            <form onSubmit={handleSaveCrypto} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="brk-body">
                {error && <div className="brk-error" role="alert">{error}</div>}
                <div className="brk-grid-2">
                  <div>
                    <label className="brk-section-label" htmlFor="brk-crypto-ex">Exchange (Read-Only API)</label>
                    <select
                      id="brk-crypto-ex"
                      className="brk-input brk-select"
                      value={cryptoExchange}
                      onChange={(e) => setCryptoExchange(e.target.value)}
                    >
                      <option value="bybit">Bybit (V5 Perps / Spot)</option>
                      <option value="binance">Binance (Futures / Spot)</option>
                      <option value="kraken">Kraken (Pro / Spot &amp; Futures)</option>
                      <option value="coinbase">Coinbase Advanced Trade</option>
                    </select>
                  </div>
                  <div>
                    <label className="brk-section-label" htmlFor="brk-crypto-label">Connection Label</label>
                    <input
                      id="brk-crypto-label"
                      type="text"
                      className="brk-input"
                      value={cryptoLabel}
                      onChange={(e) => setCryptoLabel(e.target.value)}
                      placeholder="e.g. Bybit Main Perps"
                      required
                    />
                  </div>
                  <div>
                    <label className="brk-section-label" htmlFor="brk-crypto-key">API Key (Read-Only)</label>
                    <input
                      id="brk-crypto-key"
                      type="text"
                      className="brk-input"
                      value={cryptoApiKey}
                      onChange={(e) => setCryptoApiKey(e.target.value)}
                      placeholder="Paste read-only API key"
                      required
                    />
                  </div>
                  <div>
                    <label className="brk-section-label" htmlFor="brk-crypto-secret">API Secret</label>
                    <input
                      id="brk-crypto-secret"
                      type="password"
                      className="brk-input"
                      value={cryptoApiSecret}
                      onChange={(e) => setCryptoApiSecret(e.target.value)}
                      placeholder="Encrypted with AES-256-GCM"
                      required
                    />
                  </div>
                  <div>
                    <label className="brk-section-label" htmlFor="brk-crypto-pass">Passphrase (Coinbase optional)</label>
                    <input
                      id="brk-crypto-pass"
                      type="password"
                      className="brk-input"
                      value={cryptoPassphrase}
                      onChange={(e) => setCryptoPassphrase(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div>
                    <label className="brk-section-label" htmlFor="brk-crypto-acct">Target MavRix Account</label>
                    <select
                      id="brk-crypto-acct"
                      className="brk-input brk-select"
                      value={cryptoAccountId}
                      onChange={(e) => setCryptoAccountId(e.target.value)}
                    >
                      <option value="">Default / Choose at sync</option>
                      {liveDemoAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.type})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-2">
                  <span className="brk-section-label">Saved Crypto Exchange Connections ({cryptoConnections.length})</span>
                  {cryptoConnections.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-white/10 py-4 text-center text-xs text-[#9098A9]">
                      No crypto exchange API connections saved yet.
                    </div>
                  ) : (
                    <div className="brk-subacct-list">
                      {cryptoConnections.map((c) => (
                        <div key={c.id} className="brk-subacct flex items-center justify-between gap-2">
                          <div>
                            <div className="brk-subacct-name">
                              {c.label} <span className="text-xs font-mono text-[#E4B45A]">({String(c.exchange || '').toUpperCase()})</span>
                            </div>
                            <div className="brk-subacct-meta">
                              {c.lastSyncedAt ? `Last synced: ${new Date(c.lastSyncedAt).toLocaleString()}` : 'Ready to sync'}
                              {c.lastError ? ` · Error: ${c.lastError}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              className="brk-btn"
                              style={{ height: 30, padding: '0 10px' }}
                              disabled={syncCryptoMut.isPending}
                              onClick={async () => {
                                try {
                                  const targetId = c.accountId || cryptoAccountId || liveDemoAccounts[0]?.id;
                                  const res = await syncCryptoMut.mutateAsync({ id: c.id, accountId: targetId });
                                  toast.success(`Synced ${res?.created ?? 0} crypto executions`);
                                } catch (err) {
                                  toast.error(err?.message || 'Crypto sync failed');
                                }
                              }}
                            >
                              <FaSyncAlt size={11} /> Sync
                            </button>
                            <button
                              type="button"
                              className="brk-btn"
                              style={{ height: 30, padding: '0 10px', color: '#F45866' }}
                              disabled={deleteCryptoMut.isPending}
                              onClick={() => deleteCryptoMut.mutate(c.id)}
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="brk-foot">
                <span className="brk-sub" style={{ margin: 0 }}>
                  Read-only permissions only · Never enable withdrawal rights
                </span>
                <div className="brk-foot-actions">
                  <button type="button" className="brk-btn" onClick={onClose} disabled={busy}>
                    Close
                  </button>
                  <button type="submit" className="brk-btn-primary" disabled={busy}>
                    <FaPlug size={11} />
                    {createCryptoMut.isPending ? 'Encrypting…' : 'Save Crypto Exchange'}
                  </button>
                </div>
              </div>
            </form>
          ) : step === 1 ? (
            <form onSubmit={handleTestAndDiscover} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="brk-body">
                {error && <div className="brk-error" role="alert">{error}</div>}

                <div>
                  <span className="brk-section-label">1. Select Broker / Platform</span>
                  <div className="brk-provider-grid">
                    {BROKER_PROVIDERS.map((p) => {
                      const active = p.id === providerId;
                      const isStub = p.availability === 'commercial_stub';
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className={`brk-provider-card ${active ? 'is-selected' : ''} ${isStub ? 'opacity-80' : ''}`}
                          onClick={() => handleSelectProvider(p.id)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="brk-provider-title">{p.name}</div>
                            <span
                              className="rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider"
                              style={{
                                background: isStub ? 'rgba(245,158,11,0.14)' : 'rgba(16,185,129,0.14)',
                                color: isStub ? '#F59E0B' : '#10B981',
                              }}
                            >
                              {isStub ? 'Vendor License' : p.oauthSupported ? 'Free OAuth' : 'Free Sync'}
                            </span>
                          </div>
                          <div className="brk-provider-meta">
                            {p.category} · {p.authMethod === 'webhook' ? 'Push Webhook' : p.oauthSupported ? 'OAuth2 / Token' : isStub ? 'Vendor Slot' : 'Direct API'}
                          </div>
                          <div className="brk-provider-desc">{p.summary}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isCommercialStub ? (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 space-y-3">
                    <div className="text-sm font-semibold text-amber-300">
                      {selectedProvider.name} — Commercial Vendor API Slot
                    </div>
                    <p className="text-xs leading-relaxed text-[#D1D5DB]">
                      {selectedProvider.feeNotice}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="brk-btn-primary"
                        style={{ height: 32, padding: '0 12px' }}
                        onClick={() => handleSelectProvider('webhook_bridge')}
                      >
                        Switch to Free MT4/MT5/NT8 Bridge
                      </button>
                      <button
                        type="button"
                        className="brk-btn"
                        style={{ height: 32, padding: '0 12px' }}
                        onClick={onClose}
                      >
                        Upload PDF / CSV Instead
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="brk-section-label" htmlFor="brk-display-name">
                        Connection Nickname
                      </label>
                      <input
                        id="brk-display-name"
                        type="text"
                        className="brk-input"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={`e.g. Main ${selectedProvider.shortName} Login`}
                        maxLength={120}
                      />
                    </div>

                    {selectedProvider.oauthSupported && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2.5">
                        <div className="text-xs text-[#D1D5DB]">
                          Authorize {selectedProvider.shortName} in a popup window, or paste your API/session token manually below.
                        </div>
                        <button
                          type="button"
                          className="brk-btn-primary"
                          style={{ height: 32, padding: '0 12px' }}
                          disabled={busy}
                          onClick={handleOAuthPopup}
                        >
                          <FaPlug size={11} />
                          {oauthBusy ? 'Waiting for OAuth…' : `Connect ${selectedProvider.shortName} via OAuth`}
                        </button>
                      </div>
                    )}

                    <div className="brk-grid-2">
                      {selectedProvider.fields.map((field) => (
                        <div key={field.key}>
                          <label className="brk-section-label" htmlFor={`brk-f-${field.key}`}>
                            {field.label}
                          </label>
                          {field.type === 'select' ? (
                            <select
                              id={`brk-f-${field.key}`}
                              className="brk-input brk-select"
                              value={credentials[field.key] ?? field.defaultValue ?? ''}
                              onChange={(e) =>
                                setCredentials((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              required={field.required}
                            >
                              {field.options.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              id={`brk-f-${field.key}`}
                              type={field.type === 'password' ? 'password' : field.type === 'number' ? 'number' : 'text'}
                              className="brk-input"
                              value={credentials[field.key] ?? ''}
                              onChange={(e) =>
                                setCredentials((prev) => ({ ...prev, [field.key]: e.target.value }))
                              }
                              placeholder={field.placeholder}
                              required={field.required}
                              min={field.type === 'number' ? '0' : undefined}
                              step={field.type === 'number' ? '0.01' : undefined}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}

                <details className="brk-guide">
                  <summary>How to get {selectedProvider.shortName} credentials</summary>
                  <ol>
                    {selectedProvider.setupSteps.map((s, idx) => (
                      <li key={idx}>{s}</li>
                    ))}
                  </ol>
                </details>
              </div>

              <div className="brk-foot">
                <span className="brk-sub" style={{ margin: 0 }}>
                  Encrypted at rest with AES-256-GCM
                </span>
                <div className="brk-foot-actions">
                  <button type="button" className="brk-btn" onClick={onClose} disabled={busy}>
                    Cancel
                  </button>
                  {!isCommercialStub && (
                    <button type="submit" className="brk-btn-primary" disabled={busy}>
                      <FaPlug size={11} />
                      {testMut.isPending ? 'Verifying…' : 'Test & Continue'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          ) : step === 2 ? (
            <form onSubmit={handleConfirmConnect} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="brk-body">
                {error && <div className="brk-error" role="alert">{error}</div>}

                <div className="brk-grid-2">
                  <div>
                    <label className="brk-section-label" htmlFor="brk-timezone">
                      Trade Timezone
                    </label>
                    <select
                      id="brk-timezone"
                      className="brk-input brk-select"
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                    >
                      {tzOptions.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedProvider.id !== 'webhook_bridge' && (
                    <div>
                      <label className="brk-section-label" htmlFor="brk-interval">
                        Auto-Sync Cadence
                      </label>
                      <select
                        id="brk-interval"
                        className="brk-input brk-select"
                        value={syncIntervalSec}
                        onChange={(e) => setSyncIntervalSec(Number(e.target.value))}
                      >
                        {BROKER_INTERVAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {selectedProvider.id !== 'webhook_bridge' && (
                  <div>
                    <label className="brk-section-label" htmlFor="brk-lookback">
                      Initial History Backfill
                    </label>
                    <select
                      id="brk-lookback"
                      className="brk-input brk-select"
                      value={lookbackDays}
                      onChange={(e) => setLookbackDays(Number(e.target.value))}
                    >
                      {BROKER_LOOKBACK_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.days}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <span className="brk-section-label">
                    Discovered Sub-Accounts ({discoveredAccounts.length})
                  </span>
                  <div className="brk-subacct-list">
                    {mappings.map((m, idx) => (
                      <div
                        key={m.externalAccountId}
                        className={`brk-subacct ${m.selected ? 'is-selected' : ''}`}
                      >
                        <div
                          className="brk-subacct-top"
                          onClick={() => updateMapping(idx, { selected: !m.selected })}
                        >
                          <div className="brk-subacct-left">
                            <input
                              type="checkbox"
                              checked={m.selected}
                              onChange={(e) => updateMapping(idx, { selected: e.target.checked })}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Select ${m.externalAccountName}`}
                            />
                            <div>
                              <div className="brk-subacct-name">{m.externalAccountName}</div>
                              <div className="brk-subacct-meta">
                                ID {m.externalAccountId} · {m.externalAccountType} · {m.currency}
                              </div>
                            </div>
                          </div>

                          {m.selected && (
                            <div
                              className="brk-seg"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className={`brk-seg-btn ${m.mode === 'create' ? 'active' : ''}`}
                                onClick={() => updateMapping(idx, { mode: 'create' })}
                              >
                                New Account
                              </button>
                              <button
                                type="button"
                                className={`brk-seg-btn ${m.mode === 'link' ? 'active' : ''}`}
                                disabled={linkableAccounts.length === 0}
                                title={linkableAccounts.length === 0 ? 'No unlinked accounts available' : 'Link to an existing MavRix account'}
                                onClick={() => updateMapping(idx, { mode: 'link' })}
                              >
                                Link Existing
                              </button>
                            </div>
                          )}
                        </div>

                        {m.selected && m.mode === 'create' && (
                          <div className="brk-grid-2">
                            <div>
                              <label className="brk-section-label">MavRix Account Name</label>
                              <input
                                type="text"
                                className="brk-input"
                                value={m.accountName}
                                onChange={(e) => updateMapping(idx, { accountName: e.target.value })}
                                required
                              />
                            </div>
                            <div className="brk-grid-2">
                              <div>
                                <label className="brk-section-label">Starting Capital</label>
                                <input
                                  type="number"
                                  className="brk-input"
                                  min="0"
                                  step="0.01"
                                  value={m.balance}
                                  onChange={(e) => updateMapping(idx, { balance: e.target.value })}
                                  required
                                />
                              </div>
                              <div>
                                <label className="brk-section-label">Type</label>
                                <select
                                  className="brk-input brk-select"
                                  value={m.accountType}
                                  onChange={(e) => updateMapping(idx, { accountType: e.target.value })}
                                >
                                  <option value="Live">Live</option>
                                  <option value="Demo">Demo</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        )}

                        {m.selected && m.mode === 'link' && (
                          <div>
                            <label className="brk-section-label">Existing Unlinked Account</label>
                            <select
                              className="brk-input brk-select"
                              value={m.existingAccountId || ''}
                              onChange={(e) => updateMapping(idx, { existingAccountId: e.target.value })}
                              required
                            >
                              <option value="">Select account…</option>
                              {linkableAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name} ({acc.type} · {acc.currency})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="brk-foot">
                <button type="button" className="brk-btn" onClick={() => setStep(1)} disabled={busy}>
                  Back
                </button>
                <div className="brk-foot-actions">
                  <button type="button" className="brk-btn" onClick={onClose} disabled={busy}>
                    Cancel
                  </button>
                  <button type="submit" className="brk-btn-primary" disabled={busy}>
                    <FaSyncAlt size={11} />
                    {createMut.isPending ? 'Connecting & Syncing…' : 'Connect & Start Sync'}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <>
              <div className="brk-body">
                <div className="brk-subacct is-selected">
                  <div className="brk-subacct-name">
                    {connectResult?.connection?.displayName || selectedProvider.name} Connected
                  </div>
                  <div className="brk-subacct-meta">
                    {(connectResult?.connection?.accountLinks || []).length} sub-account link(s) active
                  </div>
                </div>

                {Array.isArray(connectResult?.initialRuns) && connectResult.initialRuns.length > 0 && (
                  <div>
                    <span className="brk-section-label">Initial Backfill Summary</span>
                    <table className="brk-runs-table">
                      <thead>
                        <tr>
                          <th>Sub-Account</th>
                          <th>Status</th>
                          <th className="num">Imported</th>
                          <th className="num">Skipped</th>
                          <th className="num">Open Lots</th>
                        </tr>
                      </thead>
                      <tbody>
                        {connectResult.initialRuns.map((run) => {
                          const link = connectResult?.connection?.accountLinks?.find((l) => l.id === run.linkId);
                          return (
                            <tr key={run.linkId}>
                              <td>{link?.account?.name || link?.externalAccountName || run.accountId}</td>
                              <td className={run.ok ? 'brk-status-ok' : 'brk-status-err'}>
                                {run.ok ? 'Completed' : run.error || 'Error'}
                              </td>
                              <td className="num">{run.created ?? 0}</td>
                              <td className="num">{run.skipped ?? 0}</td>
                              <td className="num">{run.unpairedFills ?? 0}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {Array.isArray(connectResult?.webhookSecrets) && connectResult.webhookSecrets.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <span className="brk-section-label">Webhook Endpoint & Secret (Copy Now)</span>
                    <div className="brk-codebox">
                      <span>POST {webhookEndpoint}</span>
                      <button
                        type="button"
                        className="brk-btn"
                        style={{ height: 30, padding: '0 10px' }}
                        onClick={() => copyText(webhookEndpoint, 'Webhook URL')}
                      >
                        <FaCopy size={11} /> Copy URL
                      </button>
                    </div>
                    {connectResult.webhookSecrets.map((sec) => (
                      <div key={sec.accountId} className="brk-codebox">
                        <span>Bearer {sec.webhookToken}</span>
                        <button
                          type="button"
                          className="brk-btn"
                          style={{ height: 30, padding: '0 10px' }}
                          onClick={() => copyText(sec.webhookToken, 'Bearer Secret')}
                        >
                          <FaCopy size={11} /> Copy Secret
                        </button>
                      </div>
                    ))}
                    {bridgeTemplates.length > 0 && (
                      <div>
                        <span className="brk-section-label">Ready-to-Run Terminal Scripts &amp; TradeLocker/DXtrade Webhook Kit</span>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {bridgeTemplates.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              className={`brk-btn ${activeBridgeTab === tpl.id ? 'border-[#E4B45A] text-[#E4B45A]' : ''}`}
                              style={{ height: 28, padding: '0 10px', fontSize: 11 }}
                              onClick={() => setActiveBridgeTab(tpl.id)}
                            >
                              {tpl.id.toUpperCase()}
                            </button>
                          ))}
                        </div>
                        {(() => {
                          const tpl = bridgeTemplates.find((t) => t.id === activeBridgeTab) || bridgeTemplates[0];
                          return (
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9CA3AF]">
                                <span>{tpl.title}</span>
                                <div className="flex gap-1.5">
                                  <button
                                    type="button"
                                    className="brk-btn"
                                    style={{ height: 26, padding: '0 8px', fontSize: 11 }}
                                    onClick={() => copyText(tpl.code, tpl.title)}
                                  >
                                    <FaCopy size={10} /> Copy Code
                                  </button>
                                  <button
                                    type="button"
                                    className="brk-btn-primary"
                                    style={{ height: 26, padding: '0 10px', fontSize: 11 }}
                                    onClick={() => downloadTemplateFile(tpl)}
                                  >
                                    Download {tpl.filename}
                                  </button>
                                </div>
                              </div>
                              <div className="brk-codebox" style={{ maxHeight: 200, overflow: 'auto' }}>
                                <pre style={{ margin: 0, fontSize: 11 }}>{tpl.code}</pre>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="brk-foot">
                <div className="brk-foot-actions">
                  <button type="button" className="brk-btn-primary" onClick={onClose}>
                    Done
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </Portal>
  );
}
