import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useAccounts } from '@/shared/api/accounts';
import {
  useCancelPaperOrder,
  useClosePaperOrder,
  usePaperDesk,
  usePlacePaperOrder,
  useUpdatePaperAccount,
} from '@/shared/api/wave3';
import { SymbolSelect } from '@/shared/symbols';
import VoiceNoteButton from '@/shared/pwa/VoiceNoteButton';

const QUICK_SYMBOLS = ['NQ', 'ES', 'SPY', 'QQQ', 'BTCUSD', 'ETHUSD', 'EURUSD', 'XAUUSD'];

function fmtMoney(n, currency = 'USD', signed = false) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const v = Number(n);
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  const prefix = v < 0 ? '-' : signed && v > 0 ? '+' : '';
  return `${prefix}${sym}${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function PaperDeskPage() {
  usePageHeader({
    title: 'Live Paper Desk',
    subtitle: 'Simulated forward-testing ticket on free feeds with real-time floating drawdown guardrails',
  });

  const { data: accounts = [] } = useAccounts();
  const liveDemoAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'Live' || a.type === 'Demo'),
    [accounts]
  );

  const deskQuery = usePaperDesk();
  const placeOrder = usePlacePaperOrder();
  const closeOrder = useClosePaperOrder();
  const cancelOrder = useCancelPaperOrder();
  const updatePaperAcc = useUpdatePaperAccount();

  const desk = deskQuery.data;
  const paperAccount = desk?.account;
  const linkedRisk = desk?.linkedRisk;

  const [tab, setTab] = useState('open');
  const [showSettings, setShowSettings] = useState(false);

  // Order ticket state
  const [symbol, setSymbol] = useState('NQ');
  const [side, setSide] = useState('long');
  const [orderType, setOrderType] = useState('market');
  const [quantity, setQuantity] = useState('1');
  const [requestedPrice, setRequestedPrice] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [notes, setNotes] = useState('');

  // Partial / full close inline state
  const [closeDrafts, setCloseDrafts] = useState({});
  const [logClosedToJournal, setLogClosedToJournal] = useState(true);

  // Settings form state
  const [startingBalanceInput, setStartingBalanceInput] = useState('');
  const [commissionInput, setCommissionInput] = useState('');
  const [linkedAccountInput, setLinkedAccountInput] = useState('');

  const openSettings = () => {
    setStartingBalanceInput(String(paperAccount?.startingBalance ?? 100000));
    setCommissionInput(String(paperAccount?.commissionPerUnit ?? 0));
    setLinkedAccountInput(paperAccount?.linkedAccountId || '');
    setShowSettings((s) => !s);
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (!paperAccount?.id) return;
    try {
      await updatePaperAcc.mutateAsync({
        id: paperAccount.id,
        startingBalance: Number(startingBalanceInput) || 100000,
        commissionPerUnit: Number(commissionInput) || 0,
        linkedAccountId: linkedAccountInput || null,
      });
      toast.success('Paper desk settings saved');
      setShowSettings(false);
    } catch (err) {
      toast.error(err?.message || 'Could not update paper desk');
    }
  };

  const handleResetDesk = async () => {
    if (!paperAccount?.id) return;
    try {
      await updatePaperAcc.mutateAsync({ id: paperAccount.id, reset: true });
      toast.success('Paper desk balance reset & open paper positions cleared');
    } catch (err) {
      toast.error(err?.message || 'Reset failed');
    }
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    const cleanSym = symbol.trim().toUpperCase();
    if (!cleanSym) {
      toast.error('Select a symbol first');
      return;
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Quantity must be greater than 0');
      return;
    }

    try {
      const res = await placeOrder.mutateAsync({
        paperAccountId: paperAccount?.id,
        symbol: cleanSym,
        side,
        orderType,
        quantity: qty,
        requestedPrice: requestedPrice ? Number(requestedPrice) : null,
        stopLoss: stopLoss ? Number(stopLoss) : null,
        takeProfit: takeProfit ? Number(takeProfit) : null,
        notes: notes.trim(),
      });
      toast.success(
        `${orderType.toUpperCase()} ${side.toUpperCase()} ${qty} ${cleanSym} ${
          res?.order?.status === 'open'
            ? `filled @ ${res.order.entryPrice}`
            : `pending @ ${res.order.requestedPrice}`
        }`
      );
      setRequestedPrice('');
      setStopLoss('');
      setTakeProfit('');
      setNotes('');
    } catch (err) {
      toast.error(err?.message || 'Order rejected');
    }
  };

  const handleCloseOrder = async (order, ratio = 1) => {
    const draft = closeDrafts[order.id] || {};
    const customQty = draft.qty !== undefined && draft.qty !== '' ? Number(draft.qty) : order.quantity * ratio;
    const customPrice = draft.price !== undefined && draft.price !== '' ? Number(draft.price) : null;

    try {
      const res = await closeOrder.mutateAsync({
        orderId: order.id,
        quantity: customQty > 0 && customQty < order.quantity ? customQty : null,
        closePrice: customPrice && customPrice > 0 ? customPrice : null,
        logToJournal: Boolean(logClosedToJournal && paperAccount?.linkedAccountId),
      });
      const pnl = res?.closedSlice?.realizedPnl ?? 0;
      toast.success(
        `Closed ${order.symbol} (${pnl >= 0 ? '+' : ''}${pnl.toFixed(2)})${
          logClosedToJournal && paperAccount?.linkedAccountId ? ' · Synced to Journal' : ''
        }`
      );
    } catch (err) {
      toast.error(err?.message || 'Could not close position');
    }
  };

  const handleCancelOrder = async (orderId) => {
    try {
      await cancelOrder.mutateAsync(orderId);
      toast.success('Pending paper order canceled');
    } catch (err) {
      toast.error(err?.message || 'Could not cancel order');
    }
  };

  const openOrders = desk?.openOrders || [];
  const pendingOrders = desk?.pendingOrders || [];
  const closedOrders = desk?.closedOrders || [];
  const liveMark = desk?.quotes?.[symbol.trim().toUpperCase()]?.price;

  return (
    <div className="space-y-4">
      {/* Top KPI & Desk Controls */}
      <section className="rounded-2xl border border-white/10 bg-[#101217] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Cash Balance</div>
              <div className="font-mono text-lg font-bold text-white">
                {fmtMoney(paperAccount?.balance ?? 100000, paperAccount?.currency)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Floating P&amp;L</div>
              <div
                className={`font-mono text-lg font-bold ${
                  (desk?.totalFloatingPnl || 0) > 0
                    ? 'text-[#18D49E]'
                    : (desk?.totalFloatingPnl || 0) < 0
                      ? 'text-[#F45866]'
                      : 'text-[#C7CEDB]'
                }`}
              >
                {fmtMoney(desk?.totalFloatingPnl ?? 0, paperAccount?.currency, true)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Net Equity</div>
              <div className="font-mono text-lg font-bold text-[#E4B45A]">
                {fmtMoney(desk?.netEquity ?? 100000, paperAccount?.currency)}
              </div>
            </div>
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">Prop Link</div>
              <div className="text-xs font-semibold text-[#C7CEDB]">
                {liveDemoAccounts.find((a) => a.id === paperAccount?.linkedAccountId)?.name || 'Standalone Desk'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => deskQuery.refetch()}
              disabled={deskQuery.isFetching}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-[#C7CEDB] hover:border-white/25 hover:text-white"
            >
              <RefreshCw size={12} className={deskQuery.isFetching ? 'animate-spin' : ''} />
              <span>Refresh Quotes</span>
            </button>
            <button
              type="button"
              onClick={openSettings}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-[#C7CEDB] hover:border-[#E4B45A]/50 hover:text-[#E4B45A]"
            >
              <Settings2 size={12} />
              <span>Desk Settings</span>
            </button>
            <button
              type="button"
              onClick={handleResetDesk}
              disabled={updatePaperAcc.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F45866]/30 bg-[#F45866]/10 px-3 py-1.5 text-xs font-semibold text-[#FB7185] hover:bg-[#F45866]/20"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {showSettings && (
          <form
            onSubmit={handleSaveSettings}
            className="mt-4 grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-4"
          >
            <label className="text-[11px] text-[#9098A9]">
              Starting Capital ($)
              <input
                type="number"
                min="100"
                step="any"
                value={startingBalanceInput}
                onChange={(e) => setStartingBalanceInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-[#9098A9]">
              Commission / Unit ($)
              <input
                type="number"
                min="0"
                step="0.01"
                value={commissionInput}
                onChange={(e) => setCommissionInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-[#9098A9]">
              Link Prop/Journal Account (Kill-Switch)
              <select
                value={linkedAccountInput}
                onChange={(e) => setLinkedAccountInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
              >
                <option value="">-- Standalone (No Link) --</option>
                {liveDemoAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.type})
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                disabled={updatePaperAcc.isPending}
                className="w-full rounded-lg bg-[#E4B45A] px-3 py-2 text-xs font-bold text-[#090B0E] hover:brightness-105"
              >
                Save Desk Config
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Live Prop Floating Kill-Switch HUD */}
      {linkedRisk && (
        <section
          className={`rounded-2xl border p-4 ${
            linkedRisk.status === 'breached'
              ? 'border-[#F45866]/60 bg-[#2E1016]/45'
              : linkedRisk.status === 'caution'
                ? 'border-[#E4B45A]/45 bg-[#1E1910]/45'
                : 'border-[#18D49E]/30 bg-[#0F1B18]/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {linkedRisk.status === 'breached' ? (
                <ShieldAlert size={16} className="text-[#FB7185]" />
              ) : linkedRisk.status === 'caution' ? (
                <AlertTriangle size={16} className="text-[#E4B45A]" />
              ) : (
                <CheckCircle2 size={16} className="text-[#18D49E]" />
              )}
              <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
                Real-Time Floating Kill-Switch: {linkedRisk.status}
              </span>
              <span className="font-mono text-[11px] text-[#9098A9]">
                Combined Closed + Open Paper P&amp;L ({fmtMoney(desk?.totalFloatingPnl ?? 0, 'USD', true)})
              </span>
            </div>
            <Link to="/manage/accounts" className="text-xs font-semibold text-[#E4B45A] hover:underline">
              Configure Prop Limits →
            </Link>
          </div>
          {linkedRisk.enabled ? (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-white/10 bg-black/25 p-2.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Combined Equity</div>
                <div className="font-mono text-sm font-bold text-white">{fmtMoney(linkedRisk.currentEquity)}</div>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/25 p-2.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Drawdown Room</div>
                <div className={`font-mono text-sm font-bold ${(linkedRisk.ddRemaining ?? 1) <= 0 ? 'text-[#FB7185]' : 'text-[#18D49E]'}`}>
                  {linkedRisk.ddRemaining != null ? fmtMoney(linkedRisk.ddRemaining) : 'No Cap'}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/25 p-2.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Daily Loss Room</div>
                <div className={`font-mono text-sm font-bold ${(linkedRisk.dailyRemaining ?? 1) <= 0 ? 'text-[#FB7185]' : 'text-[#18D49E]'}`}>
                  {linkedRisk.dailyRemaining != null ? fmtMoney(linkedRisk.dailyRemaining) : fmtMoney(linkedRisk.todayPnl, 'USD', true)}
                </div>
              </div>
              <div className="rounded-lg border border-white/10 bg-black/25 p-2.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Active Alerts</div>
                <div className="text-xs font-semibold text-[#E4B45A]">
                  {linkedRisk.alerts?.length ? linkedRisk.alerts.map((a) => a.label).join(' · ') : 'Within limits'}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#9098A9]">
              Enable Prop Guardrails on this linked account in Portfolio Accounts to activate automatic breach tracking.
            </p>
          )}
        </section>
      )}

      {/* Main Split: Execution Ticket + Positions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Order Ticket */}
        <form
          onSubmit={handlePlaceOrder}
          className="space-y-3 rounded-2xl border border-white/10 bg-[#101217] p-4 lg:col-span-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white">Sim Execution Ticket</h2>
            {liveMark && (
              <span className="rounded border border-[#18D49E]/30 bg-[#18D49E]/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#18D49E]">
                Mark {liveMark}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_SYMBOLS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSymbol(s)}
                className={`rounded-md border px-2 py-1 font-mono text-[10px] font-bold transition ${
                  symbol.toUpperCase() === s
                    ? 'border-[#E4B45A] bg-[#E4B45A]/15 text-[#E4B45A]'
                    : 'border-white/10 bg-white/[0.03] text-[#9098A9] hover:text-white'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <div>
            <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-[#9098A9]">
              Instrument Symbol
            </label>
            <SymbolSelect value={symbol} onChange={(val) => setSymbol(val || '')} placeholder="Select or type..." />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setSide('long')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                side === 'long'
                  ? 'border-[#18D49E] bg-[#18D49E]/15 text-[#18D49E]'
                  : 'border-white/10 bg-[#0A0C10] text-[#9098A9]'
              }`}
            >
              <TrendingUp size={14} /> Buy / Long
            </button>
            <button
              type="button"
              onClick={() => setSide('short')}
              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold transition ${
                side === 'short'
                  ? 'border-[#F45866] bg-[#F45866]/15 text-[#FB7185]'
                  : 'border-white/10 bg-[#0A0C10] text-[#9098A9]'
              }`}
            >
              <TrendingDown size={14} /> Sell / Short
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#0A0C10] p-1">
            {['market', 'limit', 'stop'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setOrderType(t)}
                className={`rounded-lg py-1.5 text-[11px] font-bold uppercase transition ${
                  orderType === t ? 'bg-[#E4B45A] text-[#090B0E]' : 'text-[#9098A9] hover:text-white'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-[11px] text-[#9098A9]">
              Quantity / Lots
              <input
                type="number"
                step="any"
                min="0.0001"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-[#9098A9]">
              {orderType === 'market' ? 'Fallback Fill Price (opt)' : 'Trigger Price *'}
              <input
                type="number"
                step="any"
                min="0.00001"
                required={orderType !== 'market'}
                placeholder={orderType === 'market' ? 'Auto live quote' : '0.00'}
                value={requestedPrice}
                onChange={(e) => setRequestedPrice(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-[#9098A9]">
              Stop Loss
              <input
                type="number"
                step="any"
                placeholder="Optional"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-[#9098A9]">
              Take Profit
              <input
                type="number"
                step="any"
                placeholder="Optional"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 font-mono text-xs text-white"
              />
            </label>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-[11px] text-[#9098A9]">Execution Notes</span>
              <VoiceNoteButton
                onTranscript={(txt) => setNotes((p) => (p ? `${p} ${txt}` : txt))}
              />
            </div>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Setup thesis, trigger, risk plan..."
              className="w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            disabled={placeOrder.isPending}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E4B45A] py-2.5 text-xs font-bold text-[#090B0E] transition hover:brightness-105 disabled:opacity-50"
          >
            <Activity size={14} />
            <span>{placeOrder.isPending ? 'Submitting...' : `Submit ${orderType.toUpperCase()} ${side.toUpperCase()}`}</span>
          </button>
        </form>

        {/* Right: Positions / Orders / History */}
        <section className="rounded-2xl border border-white/10 bg-[#101217] p-4 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1.5">
              {[
                { id: 'open', label: `Open Positions (${openOrders.length})` },
                { id: 'pending', label: `Pending Orders (${pendingOrders.length})` },
                { id: 'closed', label: `Closed History (${closedOrders.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    tab === t.id
                      ? 'bg-[#E4B45A] text-[#090B0E]'
                      : 'border border-white/10 bg-white/[0.03] text-[#9098A9] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {paperAccount?.linkedAccountId && tab === 'open' && (
              <label className="flex items-center gap-2 text-xs text-[#C7CEDB]">
                <input
                  type="checkbox"
                  checked={logClosedToJournal}
                  onChange={(e) => setLogClosedToJournal(e.target.checked)}
                />
                <span>Sync closed trades to linked Journal</span>
              </label>
            )}
          </div>

          {tab === 'open' && (
            openOrders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9098A9]">
                No open paper positions. Submit a Market, Limit, or Stop order from the ticket to start forward-testing.
              </div>
            ) : (
              <div className="space-y-3">
                {openOrders.map((ord) => {
                  const draft = closeDrafts[ord.id] || {};
                  const fPnl = Number(ord.floatingPnl || 0);
                  return (
                    <div
                      key={ord.id}
                      className="rounded-xl border border-white/10 bg-[#0A0C10] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                              ord.side === 'long'
                                ? 'bg-[#18D49E]/15 text-[#18D49E]'
                                : 'bg-[#F45866]/15 text-[#FB7185]'
                            }`}
                          >
                            {ord.side}
                          </span>
                          <span className="font-mono text-sm font-bold text-white">{ord.symbol}</span>
                          <span className="font-mono text-xs text-[#9098A9]">Qty {ord.quantity}</span>
                          {ord.quoteProvider && (
                            <span className="rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-[#9098A9]">
                              {ord.quoteProvider}
                            </span>
                          )}
                        </div>
                        <div
                          className={`font-mono text-base font-bold ${
                            fPnl > 0 ? 'text-[#18D49E]' : fPnl < 0 ? 'text-[#F45866]' : 'text-[#C7CEDB]'
                          }`}
                        >
                          {fmtMoney(fPnl, paperAccount?.currency, true)}
                        </div>
                      </div>

                      <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px] text-[#9098A9] sm:grid-cols-4">
                        <div>Entry: <span className="text-white">{ord.entryPrice}</span></div>
                        <div>Mark: <span className="text-white">{ord.markPrice ?? ord.entryPrice}</span></div>
                        <div>SL: <span className="text-[#FB7185]">{ord.stopLoss ?? '—'}</span></div>
                        <div>TP: <span className="text-[#18D49E]">{ord.takeProfit ?? '—'}</span></div>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
                        <input
                          type="number"
                          step="any"
                          placeholder={`Close qty (${ord.quantity})`}
                          value={draft.qty ?? ''}
                          onChange={(e) =>
                            setCloseDrafts((prev) => ({
                              ...prev,
                              [ord.id]: { ...prev[ord.id], qty: e.target.value },
                            }))
                          }
                          className="w-32 rounded-lg border border-white/10 bg-[#101217] px-2.5 py-1.5 font-mono text-xs text-white"
                        />
                        <input
                          type="number"
                          step="any"
                          placeholder="Exit price (opt)"
                          value={draft.price ?? ''}
                          onChange={(e) =>
                            setCloseDrafts((prev) => ({
                              ...prev,
                              [ord.id]: { ...prev[ord.id], price: e.target.value },
                            }))
                          }
                          className="w-36 rounded-lg border border-white/10 bg-[#101217] px-2.5 py-1.5 font-mono text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleCloseOrder(ord, 0.5)}
                          disabled={closeOrder.isPending}
                          className="rounded-lg border border-white/15 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-[#C7CEDB] hover:text-white"
                        >
                          Close 50%
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCloseOrder(ord, 1)}
                          disabled={closeOrder.isPending}
                          className="rounded-lg bg-[#E4B45A] px-3 py-1.5 text-xs font-bold text-[#090B0E] hover:brightness-105"
                        >
                          Close Position
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {tab === 'pending' && (
            pendingOrders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9098A9]">
                No pending limit or stop orders.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 font-mono text-[10px] uppercase text-[#9098A9]">
                    <tr>
                      <th className="py-2">Symbol</th>
                      <th className="py-2">Type</th>
                      <th className="py-2">Side</th>
                      <th className="py-2">Qty</th>
                      <th className="py-2">Trigger</th>
                      <th className="py-2">SL / TP</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {pendingOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="py-2.5 font-mono font-bold text-white">{ord.symbol}</td>
                        <td className="py-2.5 uppercase text-[#C7CEDB]">{ord.orderType}</td>
                        <td className={`py-2.5 font-bold uppercase ${ord.side === 'long' ? 'text-[#18D49E]' : 'text-[#FB7185]'}`}>
                          {ord.side}
                        </td>
                        <td className="py-2.5 font-mono text-white">{ord.quantity}</td>
                        <td className="py-2.5 font-mono text-[#E4B45A]">{ord.requestedPrice}</td>
                        <td className="py-2.5 font-mono text-[#9098A9]">
                          {ord.stopLoss ?? '—'} / {ord.takeProfit ?? '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(ord.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#F45866]/35 px-2.5 py-1 text-[11px] font-semibold text-[#FB7185] hover:bg-[#F45866]/15"
                          >
                            <XCircle size={12} /> Cancel
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {tab === 'closed' && (
            closedOrders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-xs text-[#9098A9]">
                No closed paper trades yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 font-mono text-[10px] uppercase text-[#9098A9]">
                    <tr>
                      <th className="py-2">Symbol</th>
                      <th className="py-2">Side</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Qty</th>
                      <th className="py-2">Entry → Exit</th>
                      <th className="py-2 text-right">Realized P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {closedOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="py-2.5 font-mono font-bold text-white">{ord.symbol}</td>
                        <td className={`py-2.5 font-bold uppercase ${ord.side === 'long' ? 'text-[#18D49E]' : 'text-[#FB7185]'}`}>
                          {ord.side}
                        </td>
                        <td className="py-2.5 uppercase text-[#9098A9]">{ord.status}</td>
                        <td className="py-2.5 font-mono text-white">{ord.quantity}</td>
                        <td className="py-2.5 font-mono text-[#C7CEDB]">
                          {ord.entryPrice ?? '—'} → {ord.exitPrice ?? '—'}
                        </td>
                        <td
                          className={`py-2.5 text-right font-mono font-bold ${
                            (ord.realizedPnl || 0) > 0
                              ? 'text-[#18D49E]'
                              : (ord.realizedPnl || 0) < 0
                                ? 'text-[#F45866]'
                                : 'text-[#9098A9]'
                          }`}
                        >
                          {ord.status === 'canceled' ? 'Canceled' : fmtMoney(ord.realizedPnl || 0, paperAccount?.currency, true)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </section>
      </div>
    </div>
  );
}
