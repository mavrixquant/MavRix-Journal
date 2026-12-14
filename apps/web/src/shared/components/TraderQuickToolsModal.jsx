import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calculator,
  Wind,
  X,
  AlertTriangle,
  CheckCircle2,
  BookmarkPlus,
  Play,
  Pause,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { evaluateLiveAccountRisk } from '@mavrix/shared';

import { useAccounts } from '@/shared/api/accounts';
import { useTrades } from '@/shared/api/trades';
import { pushLevelsToDailyNotebook } from '@/shared/api/proFeatures';

const PRESETS = [
  { id: 'NQ', label: 'NQ ($20/pt)', pointVal: 20, tick: 0.25 },
  { id: 'MNQ', label: 'MNQ ($2/pt)', pointVal: 2, tick: 0.25 },
  { id: 'ES', label: 'ES ($50/pt)', pointVal: 50, tick: 0.25 },
  { id: 'MES', label: 'MES ($5/pt)', pointVal: 5, tick: 0.25 },
  { id: 'GC', label: 'GC ($100/pt)', pointVal: 100, tick: 0.1 },
  { id: 'EURUSD', label: 'EURUSD ($10/pip)', pointVal: 10, tick: 0.0001 },
];

export default function TraderQuickToolsModal({ mode, accountId, onClose, onSwitchMode }) {
  const { data: accounts = [] } = useAccounts();
  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === accountId) || accounts[0] || null,
    [accounts, accountId]
  );
  const { data: trades = [] } = useTrades(activeAccount?.id, {
    enabled: Boolean(mode && activeAccount?.id && !activeAccount?.isPortfolio),
  });

  const riskEval = useMemo(() => {
    if (!activeAccount || activeAccount.type === 'Backtest' || activeAccount.isPortfolio) return null;
    return evaluateLiveAccountRisk(activeAccount, trades);
  }, [activeAccount, trades]);

  // Quick-Sizer state
  const [symbol, setSymbol] = useState('NQ');
  const [balance, setBalance] = useState(50000);
  const [riskPct, setRiskPct] = useState(0.5);
  const [entryPrice, setEntryPrice] = useState(21000);
  const [stopPrice, setStopPrice] = useState(20975);
  const [loggingNote, setLoggingNote] = useState(false);

  useEffect(() => {
    if (activeAccount?.initialBalance) {
      setBalance(Number(activeAccount.initialBalance) || 50000);
    }
  }, [activeAccount?.id, activeAccount?.initialBalance]);

  const preset = PRESETS.find((p) => p.id === symbol) || PRESETS[0];
  const sizer = useMemo(() => {
    const riskUsd = (Math.max(0, Number(balance) || 0) * Math.max(0, Number(riskPct) || 0)) / 100;
    const stopDist = Math.abs((Number(entryPrice) || 0) - (Number(stopPrice) || 0));
    const unitRisk = stopDist * preset.pointVal;
    const size = unitRisk > 0 ? Math.floor(riskUsd / unitRisk) : 0;
    const actualRisk = size * unitRisk;
    const ddRoom = riskEval?.ddRemaining;
    const exceedsRoom = ddRoom != null && actualRisk > ddRoom * 0.5;
    return { riskUsd, stopDist, unitRisk, size, actualRisk, ddRoom, exceedsRoom };
  }, [balance, riskPct, entryPrice, stopPrice, preset, riskEval]);

  const handleLogToNotebook = async () => {
    if (loggingNote || !sizer.stopDist) return;
    setLoggingNote(true);
    try {
      await pushLevelsToDailyNotebook({
        symbol,
        levels: [
          {
            label: `Quick-Size Entry (${sizer.size} cts)`,
            price: String(entryPrice),
            note: `Stop ${stopPrice} · Risk $${sizer.actualRisk.toFixed(0)}`,
          },
          {
            label: 'Quick-Size Stop',
            price: String(stopPrice),
            note: `${sizer.stopDist.toFixed(2)} pts`,
          },
        ],
      });
      toast.success(`Logged ${symbol} setup (${sizer.size} units) to Today's Notebook`);
    } catch (err) {
      toast.error(err?.message || 'Failed to log to Notebook');
    } finally {
      setLoggingNote(false);
    }
  };

  // Cool-Down & Box-Breathing Timer state
  const [durationSec, setDurationSec] = useState(300);
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return undefined;
    const iv = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setRunning(false);
          toast.success('Cool-down complete. Re-check your checklist before entering.');
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(iv);
  }, [running]);

  if (!mode) return null;

  const breathSec = secondsLeft % 16;
  const breathPhase = breathSec >= 12
    ? 'Inhale (4s)'
    : breathSec >= 8
      ? 'Hold (4s)'
      : breathSec >= 4
        ? 'Exhale (4s)'
        : 'Hold Empty (4s)';

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Trader Quick Tools"
    >
      <div className="w-full max-w-[540px] rounded-[16px] border border-white/[0.1] bg-[#101217] text-[#EEF0F5] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSwitchMode('sizer')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                mode === 'sizer'
                  ? 'bg-[#E4B45A] text-[#07080B]'
                  : 'border border-white/10 text-[#949CAB] hover:text-[#EEF0F5]'
              }`}
            >
              <Calculator size={13} /> Quick-Sizer (Alt+S)
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('cooldown')}
              className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                mode === 'cooldown'
                  ? 'bg-[#4DA6FF] text-[#07080B]'
                  : 'border border-white/10 text-[#949CAB] hover:text-[#EEF0F5]'
              }`}
            >
              <Wind size={13} /> Cool-Down (Alt+T)
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#949CAB] hover:bg-white/10 hover:text-[#EEF0F5]"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        {mode === 'sizer' ? (
          <div className="p-4 space-y-4">
            {riskEval?.enabled && (
              <div
                className={`flex items-center justify-between rounded-[10px] border px-3 py-2 font-mono text-[11.5px] ${
                  sizer.exceedsRoom
                    ? 'border-[#F45866]/50 bg-[#F45866]/10 text-[#F45866]'
                    : 'border-white/[0.07] bg-[#07080B]/70 text-[#949CAB]'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {sizer.exceedsRoom ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} className="text-[#18D49E]" />}
                  {activeAccount?.name} DD Room:
                </span>
                <span className="font-bold text-[#EEF0F5] tabular-nums">
                  {riskEval.ddRemaining != null ? `$${riskEval.ddRemaining.toLocaleString()}` : 'Unlimited'}
                </span>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <label className="block">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB] mb-1">Instrument</span>
                <select
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-2 font-mono text-[12px]"
                >
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB] mb-1">Account ($)</span>
                <input
                  type="number"
                  value={balance}
                  onChange={(e) => setBalance(Number(e.target.value))}
                  className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-2 font-mono text-[12px] tabular-nums"
                />
              </label>
              <label className="block">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB] mb-1">Risk %</span>
                <input
                  type="number"
                  step="0.1"
                  value={riskPct}
                  onChange={(e) => setRiskPct(Number(e.target.value))}
                  className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-2 font-mono text-[12px] tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB] mb-1">Entry Price</span>
                <input
                  type="number"
                  step={preset.tick}
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(Number(e.target.value))}
                  className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-2 font-mono text-[12.5px] tabular-nums"
                />
              </label>
              <label className="block">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB] mb-1">Stop Loss Price</span>
                <input
                  type="number"
                  step={preset.tick}
                  value={stopPrice}
                  onChange={(e) => setStopPrice(Number(e.target.value))}
                  className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-2 font-mono text-[12.5px] tabular-nums"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-[10px] border border-[#E4B45A]/30 bg-[#E4B45A]/[0.07] p-3">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB]">Max Size</span>
                <span className="font-mono text-[22px] font-bold text-[#E4B45A] tabular-nums">{sizer.size}</span>
              </div>
              <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 p-3">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB]">Actual Risk</span>
                <span className="font-mono text-[18px] font-bold text-[#F45866] tabular-nums">
                  ${sizer.actualRisk.toFixed(0)}
                </span>
              </div>
              <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 p-3">
                <span className="block font-mono text-[10px] uppercase text-[#949CAB]">Stop Width</span>
                <span className="font-mono text-[18px] font-bold text-[#EEF0F5] tabular-nums">
                  {sizer.stopDist.toFixed(2)} pts
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <Link
                to="/utilities/calculators/position-size"
                onClick={onClose}
                className="font-mono text-[11px] text-[#949CAB] hover:text-[#EEF0F5]"
              >
                Open Full Calculator Hub →
              </Link>
              <button
                type="button"
                onClick={handleLogToNotebook}
                disabled={loggingNote || !sizer.stopDist}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#18D49E] px-3 py-1.5 font-mono text-[11.5px] font-bold text-[#07080B] disabled:opacity-50"
              >
                <BookmarkPlus size={13} /> {loggingNote ? 'Saving…' : 'Log Setup to Notebook'}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-5 space-y-5 text-center">
            {riskEval?.consecutiveLosses >= 2 && (
              <div className="rounded-[10px] border border-[#F45866]/45 bg-[#F45866]/10 px-3 py-2 text-left font-mono text-[11.5px] text-[#F45866]">
                Tilt Alert: {riskEval.consecutiveLosses} consecutive losses detected on {activeAccount?.name}. Step back and complete a full reset before placing another order.
              </div>
            )}

            <div className="mx-auto flex h-40 w-40 flex-col items-center justify-center rounded-full border-2 border-[#4DA6FF]/45 bg-[#4DA6FF]/[0.06]">
              <span className="font-mono text-[32px] font-bold tracking-tight text-[#EEF0F5] tabular-nums">
                {mins}:{secs}
              </span>
              <span className="mt-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#4DA6FF]">
                {running ? breathPhase : '4-4-4-4 Box Breath'}
              </span>
            </div>

            <div className="flex items-center justify-center gap-2">
              {[180, 300, 900].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setDurationSec(sec);
                    setSecondsLeft(sec);
                  }}
                  className={`rounded-[7px] border px-3 py-1 font-mono text-[11px] font-semibold ${
                    durationSec === sec
                      ? 'border-[#4DA6FF]/50 bg-[#4DA6FF]/15 text-[#4DA6FF]'
                      : 'border-white/10 text-[#949CAB]'
                  }`}
                >
                  {sec / 60} min
                </button>
              ))}
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#4DA6FF] px-4 py-2 font-mono text-[12px] font-bold text-[#07080B]"
              >
                {running ? <Pause size={14} /> : <Play size={14} />}
                {running ? 'Pause' : 'Start Reset Timer'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(durationSec);
                }}
                className="inline-flex items-center gap-1.5 rounded-[9px] border border-white/15 px-3 py-2 font-mono text-[12px] text-[#949CAB] hover:text-[#EEF0F5]"
              >
                <RotateCcw size={13} /> Reset
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
