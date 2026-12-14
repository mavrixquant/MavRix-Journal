import { useEffect, useState } from 'react';
import { Bell, BellRing, Webhook, Zap, Trash2, Plus, Send, Lock, CheckCircle2, X } from 'lucide-react';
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
        className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Alerts & Webhooks Center"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0B0D12] text-[#F2F4F8] shadow-2xl">
          <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
            <div>
              <div className="flex items-center gap-2">
                <BellRing size={17} className="text-[#E4B45A]" />
                <h2 className="text-base font-bold tracking-tight">Price, Indicator &amp; Risk Alerts Center</h2>
              </div>
              <p className="mt-0.5 text-xs text-[#9098A9]">
                {isPro
                  ? 'Pro active: Unlimited alerts, RSI/VWAP/GEX/News triggers, Browser Push & Discord/Slack/Telegram webhooks.'
                  : `Free plan: ${rules.length}/5 price & daily loss alerts. Upgrade to Pro for unlimited alerts & webhooks.`}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close alerts center"
              className="rounded-lg border border-white/10 bg-white/[0.03] p-1.5 text-[#9098A9] hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-black/25 px-5 py-2.5">
            <div className="flex gap-1.5">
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
                    onClick={() => setTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[#E4B45A]/50 bg-[#E4B45A]/15 text-[#E4B45A]'
                        : 'border-white/10 bg-white/[0.02] text-[#9098A9] hover:text-white'
                    }`}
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
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  notifPerm === 'granted'
                    ? 'border-[#18D49E]/40 bg-[#18D49E]/10 text-[#18D49E]'
                    : 'border-white/10 bg-white/[0.03] text-[#C7CEDB] hover:border-[#E4B45A]/40'
                }`}
              >
                <CheckCircle2 size={12} />
                <span>{notifPerm === 'granted' ? 'Browser Push Active' : 'Enable Browser Alerts'}</span>
              </button>
            )}
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-5">
            {tab === 'rules' && (
              <>
                <form onSubmit={handleCreateRule} className="space-y-3 rounded-xl border border-white/[0.08] bg-[#13161E] p-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#9098A9]">Create Alert Rule</div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Rule name (e.g. NQ Gamma Wall Touch)"
                      maxLength={80}
                      className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={symbol}
                        onChange={(e) => setSymbol(e.target.value)}
                        placeholder="Symbol (e.g. NQ)"
                        maxLength={20}
                        className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 font-mono text-xs uppercase text-white outline-none focus:border-[#E4B45A]"
                      />
                      <input
                        type="number"
                        step="any"
                        value={threshold}
                        onChange={(e) => setThreshold(e.target.value)}
                        placeholder="Threshold"
                        className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#E4B45A]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <select
                      value={conditionType}
                      onChange={(e) => setConditionType(e.target.value)}
                      className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
                    >
                      {CONDITION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id} disabled={!opt.free && !isPro}>
                          {opt.label}{!opt.free && !isPro ? ' [PRO]' : ''}
                        </option>
                      ))}
                    </select>

                    {conditionType === 'gex_touch' ? (
                      <input
                        type="number"
                        step="any"
                        value={tolerance}
                        onChange={(e) => setTolerance(e.target.value)}
                        placeholder="GEX tolerance points (e.g. 2.5)"
                        className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#E4B45A]"
                      />
                    ) : (
                      <div className="flex flex-wrap items-center gap-3 px-1 text-xs text-[#C7CEDB]">
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={channelPush}
                            disabled={!isPro}
                            onChange={(e) => setChannelPush(e.target.checked)}
                          />
                          <span>Browser Push {!isPro && '(Pro)'}</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={channelWebhook}
                            disabled={!isPro}
                            onChange={(e) => setChannelWebhook(e.target.checked)}
                          />
                          <span>Webhook {!isPro && '(Pro)'}</span>
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={createRule.isPending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#E4B45A] px-3.5 py-2 text-xs font-bold text-[#07080B] hover:brightness-110 disabled:opacity-50"
                    >
                      <Plus size={14} />
                      <span>{createRule.isPending ? 'Saving...' : 'Add Alert Rule'}</span>
                    </button>
                  </div>
                </form>

                {isLoading ? (
                  <div className="py-6 text-center text-xs text-[#9098A9]">Loading alerts...</div>
                ) : rules.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-[#9098A9]">
                    No alert rules created yet. Add a price, indicator, or daily drawdown rule above.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {rules.map((r) => (
                      <div
                        key={r.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#101217] px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#E4B45A]">{r.symbol || 'ACCT'}</span>
                            <span className="truncate text-xs font-semibold text-white">{r.name}</span>
                            <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-[#9098A9]">
                              {r.conditionType} @ {r.threshold}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[10.5px] text-[#9098A9]">
                            Triggered {r.triggerCount || 0}×
                            {r.channelPush ? ' · Push' : ''}
                            {r.channelWebhook ? ' · Webhook' : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateRule.mutate({ id: r.id, payload: { enabled: !r.enabled } })}
                            className={`rounded-md border px-2 py-1 font-mono text-[10.5px] font-semibold ${
                              r.enabled
                                ? 'border-[#18D49E]/40 bg-[#18D49E]/10 text-[#18D49E]'
                                : 'border-white/10 bg-white/[0.03] text-[#9098A9]'
                            }`}
                          >
                            {r.enabled ? 'Active' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteRule.mutate(r.id)}
                            aria-label="Delete alert rule"
                            className="rounded-md border border-white/10 p-1.5 text-[#9098A9] hover:border-[#F45866]/40 hover:text-[#F45866]"
                          >
                            <Trash2 size={13} />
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
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-[#E4B45A]/30 bg-[#13161E] p-6 text-center">
                    <Lock size={22} className="text-[#E4B45A]" />
                    <div className="text-sm font-bold text-white">Encrypted Webhooks Require MavRix Pro</div>
                    <p className="max-w-md text-xs text-[#9098A9]">
                      Dispatch instant Discord, Slack, Telegram, or custom JSON notifications encrypted at rest with AES-256-GCM.
                    </p>
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleCreateWebhook} className="space-y-3 rounded-xl border border-white/[0.08] bg-[#13161E] p-4">
                      <div className="text-xs font-semibold uppercase tracking-wider text-[#9098A9]">
                        Add Outbound Webhook (AES-256-GCM Encrypted)
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <select
                          value={whProvider}
                          onChange={(e) => setWhProvider(e.target.value)}
                          className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
                        >
                          {PROVIDERS.map((p) => (
                            <option key={p.id} value={p.id}>{p.label}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={whLabel}
                          onChange={(e) => setWhLabel(e.target.value)}
                          placeholder="Label (e.g. Trading Discord)"
                          className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
                        />
                        <input
                          type="url"
                          value={whUrl}
                          onChange={(e) => setWhUrl(e.target.value)}
                          placeholder="https://discord.com/api/webhooks/..."
                          className="rounded-lg border border-white/10 bg-[#07080B] px-3 py-2 font-mono text-xs text-white outline-none focus:border-[#E4B45A]"
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={createWebhook.isPending}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#E4B45A] px-3.5 py-2 text-xs font-bold text-[#07080B]"
                        >
                          <Plus size={14} />
                          <span>{createWebhook.isPending ? 'Encrypting...' : 'Save Webhook'}</span>
                        </button>
                      </div>
                    </form>

                    <div className="space-y-2">
                      {webhooks.map((w) => (
                        <div
                          key={w.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#101217] px-3.5 py-2.5"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-[#4DA6FF]/15 px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#4DA6FF]">
                                {w.provider}
                              </span>
                              <span className="text-xs font-semibold text-white">{w.label}</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10.5px] text-[#9098A9]">{w.urlMask}</div>
                            {w.lastError && <div className="mt-0.5 text-[10.5px] text-[#F45866]">{w.lastError}</div>}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const res = await testWebhook.mutateAsync(w.id);
                                if (res?.ok) toast.success('Test alert delivered');
                                else toast.error(res?.error || 'Webhook test failed');
                              }}
                              disabled={testWebhook.isPending}
                              className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-white hover:border-[#E4B45A]/50"
                            >
                              <Send size={11} /> Test
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteWebhook.mutate(w.id)}
                              aria-label="Delete webhook"
                              className="rounded-md border border-white/10 p-1.5 text-[#9098A9] hover:text-[#F45866]"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                      {webhooks.length === 0 && (
                        <div className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-[#9098A9]">
                          No webhooks configured yet.
                        </div>
                      )}
                    </div>
                  </>
                )}
              </>
            )}

            {tab === 'evaluate' && (
              <form onSubmit={handleEvaluateNow} className="space-y-3 rounded-xl border border-white/[0.08] bg-[#13161E] p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#9098A9]">
                  Evaluate Rules Against Market State
                </div>
                <p className="text-xs text-[#9098A9]">
                  Test your active alert conditions against a live or simulated price, RSI, daily loss %, or news countdown snapshot.
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <label className="text-[11px] text-[#9098A9]">
                    Symbol
                    <input
                      type="text"
                      value={evalSymbol}
                      onChange={(e) => setEvalSymbol(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-xs uppercase text-white"
                    />
                  </label>
                  <label className="text-[11px] text-[#9098A9]">
                    Last Price
                    <input
                      type="number"
                      step="any"
                      value={evalPrice}
                      onChange={(e) => setEvalPrice(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="text-[11px] text-[#9098A9]">
                    Prev Price (for cross)
                    <input
                      type="number"
                      step="any"
                      value={evalPrevPrice}
                      onChange={(e) => setEvalPrevPrice(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="text-[11px] text-[#9098A9]">
                    RSI(14)
                    <input
                      type="number"
                      step="any"
                      value={evalRsi}
                      onChange={(e) => setEvalRsi(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="text-[11px] text-[#9098A9]">
                    Daily Loss %
                    <input
                      type="number"
                      step="any"
                      value={evalDailyLossPct}
                      onChange={(e) => setEvalDailyLossPct(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </label>
                  <label className="text-[11px] text-[#9098A9]">
                    News Countdown (min)
                    <input
                      type="number"
                      step="any"
                      value={evalNewsMins}
                      onChange={(e) => setEvalNewsMins(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-white/10 bg-[#07080B] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={evaluateAlerts.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#E4B45A] px-3.5 py-2 text-xs font-bold text-[#07080B]"
                  >
                    <Zap size={14} />
                    <span>{evaluateAlerts.isPending ? 'Evaluating...' : 'Evaluate Rules Now'}</span>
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
