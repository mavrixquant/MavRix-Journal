import { useEffect, useState } from 'react';
import { Bell, Radar, Webhook, Zap, Trash2, Plus, Send, Lock, CheckCircle2, X } from 'lucide-react';
import { toast } from 'sonner';
import Portal from '@/shared/components/Portal';
import { isProUser } from '@/features/plan/PlanGate';
import {
  useAlertsAndWebhooks,
  useCreateAlertRule,
  useUpdateAlertRule,
  useDeleteAlertRule,
  useEvaluateAlerts,
  useCreateWebhookEndpoint,
  useTestWebhookEndpoint,
  useDeleteWebhookEndpoint,
} from '@/shared/api/proFeatures';
import './AlertsCenterModal.css';

const CONDITION_OPTIONS = [
  { id: 'price_above', label: 'Price Above (>=)', free: true },
  { id: 'price_below', label: 'Price Below (<=)', free: true },
  { id: 'price_cross_above', label: 'Price Cross Above', free: true },
  { id: 'price_cross_below', label: 'Price Cross Below', free: true },
  { id: 'daily_loss_pct_gte', label: 'Daily Loss % >= Limit', free: true },
  { id: 'rsi_above', label: 'RSI(14) Overbought (>=)', free: false },
  { id: 'rsi_below', label: 'RSI(14) Oversold (<=)', free: false },
  { id: 'vwap_cross_above', label: 'VWAP Cross Above', free: false },
  { id: 'vwap_cross_below', label: 'VWAP Cross Below', free: false },
  { id: 'gex_touch', label: 'GEX Level Touch (Within Tol)', free: false },
  { id: 'news_blackout_mins_lte', label: 'High-Impact News Blackout (<= min)', free: false },
];

const CONDITION_LABELS = Object.fromEntries(CONDITION_OPTIONS.map((c) => [c.id, c.label]));
const QUICK_SYMBOLS = ['NQ', 'MNQ', 'ES', 'GC', 'CL', 'EURUSD'];

const PROVIDERS = [
  { id: 'discord', label: 'Discord Webhook' },
  { id: 'slack', label: 'Slack Incoming Webhook' },
  { id: 'telegram', label: 'Telegram Bridge Webhook' },
  { id: 'custom', label: 'Custom HTTPS JSON' },
];

export default function AlertsCenterModal({
  isOpen,
  onClose,
  initialSymbol = '',
  initialThreshold = null,
  user = null,
}) {
  const isPro = isProUser(user);
  const { data, isLoading } = useAlertsAndWebhooks({ enabled: isOpen });
  const createRule = useCreateAlertRule();
  const updateRule = useUpdateAlertRule();
  const deleteRule = useDeleteAlertRule();
  const evaluateAlerts = useEvaluateAlerts();
  const createWebhook = useCreateWebhookEndpoint();
  const testWebhook = useTestWebhookEndpoint();
  const deleteWebhook = useDeleteWebhookEndpoint();

  const [tab, setTab] = useState('rules');
  const [notifPerm, setNotifPerm] = useState(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  // Rule form
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('NQ');
  const [conditionType, setConditionType] = useState('price_above');
  const [threshold, setThreshold] = useState('');
  const [tolerance, setTolerance] = useState('2.5');
  const [channelPush, setChannelPush] = useState(false);
  const [channelWebhook, setChannelWebhook] = useState(false);

  // Webhook form
  const [whProvider, setWhProvider] = useState('discord');
  const [whLabel, setWhLabel] = useState('');
  const [whUrl, setWhUrl] = useState('');

  // Evaluate form
  const [evalSymbol, setEvalSymbol] = useState('NQ');
  const [evalPrice, setEvalPrice] = useState('');
  const [evalPrevPrice, setEvalPrevPrice] = useState('');
  const [evalRsi, setEvalRsi] = useState('50');
  const [evalDailyLossPct, setEvalDailyLossPct] = useState('0');
  const [evalNewsMins, setEvalNewsMins] = useState('60');

  useEffect(() => {
    if (!isOpen) return;
    setNotifPerm(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
    if (initialSymbol) {
      setSymbol(initialSymbol.toUpperCase());
      setEvalSymbol(initialSymbol.toUpperCase());
    }
    if (initialThreshold != null && Number.isFinite(Number(initialThreshold))) {
      const val = String(Number(initialThreshold).toFixed(2));
      setThreshold(val);
      setEvalPrice(val);
      setName(`${(initialSymbol || 'NQ').toUpperCase()} Level @ ${val}`);
    }
  }, [isOpen, initialSymbol, initialThreshold]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const rules = data?.rules || [];
  const webhooks = data?.webhooks || [];

  const handleRequestBrowserPush = async () => {
    if (typeof Notification === 'undefined') {
      toast.error('Browser notifications are not supported in this browser.');
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
      if (res === 'granted') toast.success('Browser alert notifications enabled');
      else toast.info(`Permission status: ${res}`);
    } catch {
      toast.error('Could not request notification permission');
    }
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    const numThreshold = Number(threshold);
    if (!name.trim()) {
      toast.error('Enter an alert name');
      return;
    }
    if (!Number.isFinite(numThreshold)) {
      toast.error('Enter a valid numeric threshold');
      return;
    }
    const numTol = conditionType === 'gex_touch' ? Number(tolerance) : null;
    try {
      await createRule.mutateAsync({
        name: name.trim(),
        symbol: symbol.trim().toUpperCase(),
        conditionType,
        threshold: numThreshold,
        tolerance: numTol && numTol > 0 ? numTol : null,
        channelInApp: true,
        channelPush: isPro ? channelPush : false,
        channelWebhook: isPro ? channelWebhook : false,
        enabled: true,
      });
      toast.success('Alert rule saved');
      setName('');
    } catch (err) {
      toast.error(err?.message || 'Could not create alert rule');
    }
  };

  const handleCreateWebhook = async (e) => {
    e.preventDefault();
    if (!isPro) {
      toast.error('Encrypted webhooks require MavRix Pro');
      return;
    }
    if (!whLabel.trim() || !whUrl.trim()) {
      toast.error('Enter a webhook label and HTTPS URL');
      return;
    }
    try {
      await createWebhook.mutateAsync({
        provider: whProvider,
        label: whLabel.trim(),
        url: whUrl.trim(),
        enabled: true,
      });
      toast.success('Webhook saved with AES-256-GCM encryption');
      setWhLabel('');
      setWhUrl('');
    } catch (err) {
      toast.error(err?.message || 'Failed to save webhook');
    }
  };

  const handleEvaluateNow = async (e) => {
    e.preventDefault();
    try {
      const state = {
        symbol: evalSymbol.trim().toUpperCase(),
        ...(evalPrice !== '' ? { price: Number(evalPrice) } : {}),
        ...(evalPrevPrice !== '' ? { prevPrice: Number(evalPrevPrice) } : {}),
        ...(evalRsi !== '' ? { rsi: Number(evalRsi) } : {}),
        ...(evalDailyLossPct !== '' ? { dailyLossPct: Number(evalDailyLossPct) } : {}),
        ...(evalNewsMins !== '' ? { minutesToHighImpactNews: Number(evalNewsMins) } : {}),
      };
      const res = await evaluateAlerts.mutateAsync([state]);
      const count = res?.triggered?.length || 0;
      if (count > 0) {
        toast.success(`${count} alert rule${count === 1 ? '' : 's'} triggered`);
      } else {
        toast.info('No active alert rules matched this market snapshot (or in 5m cooldown)');
      }
    } catch (err) {
      toast.error(err?.message || 'Evaluation failed');
    }
  };

  return (
    <Portal>
      <div
        className="acm-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Price, Indicator & Risk Alerts Center"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div className="acm-modal" onClick={(e) => e.stopPropagation()}>
          <div className="acm-header">
            <div>
              <div className="acm-title-row">
                <Radar size={18} color="#E4B45A" />
                <h2 className="acm-title">Price, Indicator &amp; Risk Alerts</h2>
              </div>
              <p className="acm-sub">
                {isPro
                  ? 'Pro active: Unlimited price, RSI, VWAP, GEX & news blackout alerts with Browser Push & Webhooks.'
                  : `Free plan: ${rules.length}/5 price & daily loss alerts. Upgrade to Pro for indicator triggers & webhooks.`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alerts center"
              className="acm-close"
            >
              <X size={16} />
            </button>
          </div>

          <div className="acm-toolbar">
            <div className="acm-tabs" role="tablist" aria-label="Alerts tabs">
              {[
                { id: 'rules', label: `Alert Rules (${rules.length})`, icon: Bell },
                { id: 'webhooks', label: `Webhooks (${webhooks.length})`, icon: Webhook },
                { id: 'evaluate', label: 'Evaluate Snapshot', icon: Zap },
              ].map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.id)}
                    className={`acm-tab ${active ? 'on' : ''}`}
                  >
                    <Icon size={13} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>

            {notifPerm !== 'unsupported' && (
              <button
                type="button"
                onClick={handleRequestBrowserPush}
                className={`acm-push-btn ${notifPerm === 'granted' ? 'is-granted' : ''}`}
              >
                <CheckCircle2 size={13} />
                <span>{notifPerm === 'granted' ? 'Browser Push Active' : 'Enable Browser Push'}</span>
              </button>
            )}
          </div>

          <div className="acm-body">
            {tab === 'rules' && (
              <>
                <form onSubmit={handleCreateRule} className="acm-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <span className="acm-card-title">Create Alert Rule</span>
                    <div className="acm-sym-chips">
                      {QUICK_SYMBOLS.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSymbol(s)}
                          className={`acm-chip ${symbol.toUpperCase() === s ? 'on' : ''}`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="acm-grid-2">
                    <label className="acm-field">
                      <span className="acm-field-label">Alert Name</span>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. NQ Gamma Wall Touch"
                        maxLength={80}
                        className="acm-input"
                      />
                    </label>

                    <div className="acm-grid-2">
                      <label className="acm-field">
                        <span className="acm-field-label">Symbol</span>
                        <input
                          type="text"
                          value={symbol}
                          onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                          placeholder="NQ"
                          maxLength={20}
                          className="acm-input is-mono"
                        />
                      </label>
                      <label className="acm-field">
                        <span className="acm-field-label">Threshold</span>
                        <input
                          type="number"
                          step="any"
                          value={threshold}
                          onChange={(e) => setThreshold(e.target.value)}
                          placeholder="21500"
                          className="acm-input is-mono"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="acm-grid-2">
                    <label className="acm-field">
                      <span className="acm-field-label">Trigger Condition</span>
                      <select
                        value={conditionType}
                        onChange={(e) => setConditionType(e.target.value)}
                        className="acm-select"
                      >
                        {CONDITION_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id} disabled={!opt.free && !isPro}>
                            {opt.label}{!opt.free && !isPro ? ' [PRO]' : ''}
                          </option>
                        ))}
                      </select>
                    </label>

                    {conditionType === 'gex_touch' ? (
                      <label className="acm-field">
                        <span className="acm-field-label">GEX Tolerance (points)</span>
                        <input
                          type="number"
                          step="any"
                          value={tolerance}
                          onChange={(e) => setTolerance(e.target.value)}
                          placeholder="2.5"
                          className="acm-input is-mono"
                        />
                      </label>
                    ) : (
                      <div className="acm-field">
                        <span className="acm-field-label">Delivery Channels (In-App always active)</span>
                        <div className="acm-toggles">
                          <button
                            type="button"
                            disabled={!isPro}
                            onClick={() => setChannelPush((v) => !v)}
                            className={`acm-switch-btn ${channelPush ? 'is-on' : ''}`}
                          >
                            <span className="acm-switch-dot" aria-hidden="true" />
                            <span>Browser Push{!isPro ? ' (Pro)' : ''}</span>
                          </button>
                          <button
                            type="button"
                            disabled={!isPro}
                            onClick={() => setChannelWebhook((v) => !v)}
                            className={`acm-switch-btn ${channelWebhook ? 'is-on' : ''}`}
                          >
                            <span className="acm-switch-dot" aria-hidden="true" />
                            <span>Webhook{!isPro ? ' (Pro)' : ''}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="acm-actions-end">
                    <button
                      type="submit"
                      disabled={createRule.isPending}
                      className="acm-btn-primary"
                    >
                      <Plus size={14} />
                      <span>{createRule.isPending ? 'Saving…' : 'Add Alert Rule'}</span>
                    </button>
                  </div>
                </form>

                {isLoading ? (
                  <div className="acm-empty">Loading alert rules…</div>
                ) : rules.length === 0 ? (
                  <div className="acm-empty">
                    No alert rules created yet. Add a price, indicator, or daily drawdown rule above.
                  </div>
                ) : (
                  <div className="acm-list">
                    {rules.map((r) => (
                      <div key={r.id} className="acm-row">
                        <div className="acm-row-main">
                          <div className="acm-row-top">
                            <span className="acm-row-sym">{r.symbol || 'ACCT'}</span>
                            <span className="acm-row-name">{r.name}</span>
                            <span className="acm-row-cond">
                              · {CONDITION_LABELS[r.conditionType] || r.conditionType} @ {r.threshold}
                            </span>
                          </div>
                          <div className="acm-row-meta">
                            Triggered {r.triggerCount || 0}× · In-App
                            {r.channelPush ? ' · Browser Push' : ''}
                            {r.channelWebhook ? ' · Webhook' : ''}
                          </div>
                        </div>

                        <div className="acm-row-actions">
                          <button
                            type="button"
                            onClick={() => updateRule.mutate({ id: r.id, payload: { enabled: !r.enabled } })}
                            className={`acm-status-btn ${r.enabled ? 'is-active' : ''}`}
                          >
                            {r.enabled ? 'Active' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRule.mutate(r.id)}
                            aria-label="Delete alert rule"
                            className="acm-del-btn"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === 'webhooks' && (
              <>
                {!isPro ? (
                  <div className="acm-pro-gate">
                    <Lock size={22} color="#E4B45A" />
                    <div style={{ fontSize: 14.5, fontWeight: 700 }}>Encrypted Webhooks Require MavRix Pro</div>
                    <p style={{ maxWidth: 440, fontSize: 12.5, lineHeight: 1.55, color: '#9098A9' }}>
                      Dispatch instant Discord, Slack, Telegram, or custom JSON alert notifications encrypted at rest with AES-256-GCM.
                    </p>
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleCreateWebhook} className="acm-card">
                      <div className="acm-card-title">Add Outbound Webhook (AES-256-GCM Encrypted)</div>
                      <div className="acm-grid-3">
                        <label className="acm-field">
                          <span className="acm-field-label">Provider</span>
                          <select
                            value={whProvider}
                            onChange={(e) => setWhProvider(e.target.value)}
                            className="acm-select"
                          >
                            {PROVIDERS.map((p) => (
                              <option key={p.id} value={p.id}>{p.label}</option>
                            ))}
                          </select>
                        </label>
                        <label className="acm-field">
                          <span className="acm-field-label">Label</span>
                          <input
                            type="text"
                            value={whLabel}
                            onChange={(e) => setWhLabel(e.target.value)}
                            placeholder="Trading Discord"
                            className="acm-input"
                          />
                        </label>
                        <label className="acm-field">
                          <span className="acm-field-label">Webhook HTTPS URL</span>
                          <input
                            type="url"
                            value={whUrl}
                            onChange={(e) => setWhUrl(e.target.value)}
                            placeholder="https://discord.com/api/webhooks/..."
                            className="acm-input is-mono"
                          />
                        </label>
                      </div>
                      <div className="acm-actions-end">
                        <button
                          type="submit"
                          disabled={createWebhook.isPending}
                          className="acm-btn-primary"
                        >
                          <Plus size={14} />
                          <span>{createWebhook.isPending ? 'Encrypting…' : 'Save Webhook'}</span>
                        </button>
                      </div>
                    </form>

                    {webhooks.length === 0 ? (
                      <div className="acm-empty">No webhooks configured yet.</div>
                    ) : (
                      <div className="acm-list">
                        {webhooks.map((w) => (
                          <div key={w.id} className="acm-row">
                            <div className="acm-row-main">
                              <div className="acm-row-top">
                                <span className="acm-row-sym" style={{ color: '#4DA6FF', textTransform: 'uppercase' }}>
                                  {w.provider}
                                </span>
                                <span className="acm-row-name">{w.label}</span>
                              </div>
                              <div className="acm-row-meta">{w.urlMask}</div>
                              {w.lastError && (
                                <div className="acm-row-meta" style={{ color: '#F45866' }}>
                                  {w.lastError}
                                </div>
                              )}
                            </div>

                            <div className="acm-row-actions">
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await testWebhook.mutateAsync(w.id);
                                  if (res?.ok) toast.success('Test alert delivered');
                                  else toast.error(res?.error || 'Webhook test failed');
                                }}
                                disabled={testWebhook.isPending}
                                className="acm-status-btn"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#F2F4F8' }}
                              >
                                <Send size={11} />
                                <span>Test</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteWebhook.mutate(w.id)}
                                aria-label="Delete webhook"
                                className="acm-del-btn"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            {tab === 'evaluate' && (
              <form onSubmit={handleEvaluateNow} className="acm-card">
                <div>
                  <div className="acm-card-title">Evaluate Rules Against Market Snapshot</div>
                  <p className="acm-sub" style={{ marginTop: 4 }}>
                    Test your active alert conditions against a live or simulated price, RSI, daily loss %, or news countdown snapshot.
                  </p>
                </div>

                <div className="acm-grid-3">
                  <label className="acm-field">
                    <span className="acm-field-label">Symbol</span>
                    <input
                      type="text"
                      value={evalSymbol}
                      onChange={(e) => setEvalSymbol(e.target.value.toUpperCase())}
                      className="acm-input is-mono"
                    />
                  </label>
                  <label className="acm-field">
                    <span className="acm-field-label">Last Price</span>
                    <input
                      type="number"
                      step="any"
                      value={evalPrice}
                      onChange={(e) => setEvalPrice(e.target.value)}
                      placeholder="21500"
                      className="acm-input is-mono"
                    />
                  </label>
                  <label className="acm-field">
                    <span className="acm-field-label">Prev Price (Cross)</span>
                    <input
                      type="number"
                      step="any"
                      value={evalPrevPrice}
                      onChange={(e) => setEvalPrevPrice(e.target.value)}
                      placeholder="21480"
                      className="acm-input is-mono"
                    />
                  </label>
                  <label className="acm-field">
                    <span className="acm-field-label">RSI(14)</span>
                    <input
                      type="number"
                      step="any"
                      value={evalRsi}
                      onChange={(e) => setEvalRsi(e.target.value)}
                      className="acm-input is-mono"
                    />
                  </label>
                  <label className="acm-field">
                    <span className="acm-field-label">Daily Loss %</span>
                    <input
                      type="number"
                      step="any"
                      value={evalDailyLossPct}
                      onChange={(e) => setEvalDailyLossPct(e.target.value)}
                      className="acm-input is-mono"
                    />
                  </label>
                  <label className="acm-field">
                    <span className="acm-field-label">News Countdown (min)</span>
                    <input
                      type="number"
                      step="any"
                      value={evalNewsMins}
                      onChange={(e) => setEvalNewsMins(e.target.value)}
                      className="acm-input is-mono"
                    />
                  </label>
                </div>

                <div className="acm-actions-end">
                  <button
                    type="submit"
                    disabled={evaluateAlerts.isPending}
                    className="acm-btn-primary"
                  >
                    <Zap size={14} />
                    <span>{evaluateAlerts.isPending ? 'Evaluating…' : 'Evaluate Rules Now'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
