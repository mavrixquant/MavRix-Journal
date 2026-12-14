import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calculator,
  Timer,
  X,
  AlertTriangle,
  CheckCircle2,
  BookmarkPlus,
  Play,
  Pause,
  RotateCcw,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';
import { evaluateLiveAccountRisk } from '@mavrix/shared';

import Portal from '@/shared/components/Portal';
import { useAccounts } from '@/shared/api/accounts';
import { useTrades } from '@/shared/api/trades';
import { pushLevelsToDailyNotebook } from '@/shared/api/proFeatures';
import './TraderQuickToolsModal.css';

const PRESETS = [
  { id: 'NQ', label: 'NQ ($20/pt)', pointVal: 20, tick: 0.25, defEntry: 21000, defStop: 20975, defTarget: 21050, unit: 'contracts' },
  { id: 'MNQ', label: 'MNQ ($2/pt)', pointVal: 2, tick: 0.25, defEntry: 21000, defStop: 20975, defTarget: 21050, unit: 'contracts' },
  { id: 'ES', label: 'ES ($50/pt)', pointVal: 50, tick: 0.25, defEntry: 6000, defStop: 5990, defTarget: 6020, unit: 'contracts' },
  { id: 'MES', label: 'MES ($5/pt)', pointVal: 5, tick: 0.25, defEntry: 6000, defStop: 5990, defTarget: 6020, unit: 'contracts' },
  { id: 'GC', label: 'GC ($100/pt)', pointVal: 100, tick: 0.1, defEntry: 2650, defStop: 2642, defTarget: 2666, unit: 'contracts' },
  { id: 'CL', label: 'CL ($1000/pt)', pointVal: 1000, tick: 0.01, defEntry: 70.0, defStop: 69.5, defTarget: 71.0, unit: 'contracts' },
  { id: 'EURUSD', label: 'EURUSD ($10/pip)', pointVal: 100000, tick: 0.0001, defEntry: 1.085, defStop: 1.082, defTarget: 1.091, unit: 'lots', isFx: true },
];

const RISK_PCT_PRESETS = [0.25, 0.5, 1, 2];
const COOLDOWN_DURATIONS = [60, 180, 300, 600, 900];
const BREATH_PHASES = [
  { key: 'inhale', label: 'Inhale', sec: '4s', scale: 1.12 },
  { key: 'hold1', label: 'Hold', sec: '4s', scale: 1.12 },
  { key: 'exhale', label: 'Exhale', sec: '4s', scale: 0.86 },
  { key: 'hold2', label: 'Rest', sec: '4s', scale: 0.86 },
];
const RESET_CHECKS = [
  'Stepped away from active charts & DOM',
  'Verified daily loss & max drawdown room',
  'Next trade requires full A+ playbook checklist',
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
  const [side, setSide] = useState('long');
  const [balance, setBalance] = useState(50000);
  const [riskPct, setRiskPct] = useState(0.5);
  const [entryPrice, setEntryPrice] = useState(21000);
  const [stopPrice, setStopPrice] = useState(20975);
  const [targetPrice, setTargetPrice] = useState(21050);
  const [loggingNote, setLoggingNote] = useState(false);

  useEffect(() => {
    if (activeAccount?.initialBalance) {
      setBalance(Number(activeAccount.initialBalance) || 50000);
    }
  }, [activeAccount?.id, activeAccount?.initialBalance]);

  useEffect(() => {
    if (!mode) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, onClose]);

  const preset = PRESETS.find((p) => p.id === symbol) || PRESETS[0];

  const handleSelectInstrument = (next) => {
    setSymbol(next.id);
    const stopDelta = Math.abs(next.defEntry - next.defStop);
    const targetDelta = Math.abs(next.defTarget - next.defEntry);
    setEntryPrice(next.defEntry);
    setStopPrice(
      side === 'long'
        ? Number((next.defEntry - stopDelta).toFixed(4))
        : Number((next.defEntry + stopDelta).toFixed(4))
    );
    setTargetPrice(
      side === 'long'
        ? Number((next.defEntry + targetDelta).toFixed(4))
        : Number((next.defEntry - targetDelta).toFixed(4))
    );
  };

  const handleSideChange = (nextSide) => {
    if (nextSide === side) return;
    setSide(nextSide);
    const stopDelta = Math.abs((Number(entryPrice) || 0) - (Number(stopPrice) || 0)) || Math.abs(preset.defEntry - preset.defStop);
    const targetDelta = Math.abs((Number(targetPrice) || 0) - (Number(entryPrice) || 0)) || stopDelta * 2;
    const e = Number(entryPrice) || preset.defEntry;
    setStopPrice(Number((nextSide === 'long' ? e - stopDelta : e + stopDelta).toFixed(4)));
    setTargetPrice(Number((nextSide === 'long' ? e + targetDelta : e - targetDelta).toFixed(4)));
  };

  const sizer = useMemo(() => {
    const bal = Math.max(0, Number(balance) || 0);
    const rPct = Math.max(0, Number(riskPct) || 0);
    const riskUsd = (bal * rPct) / 100;
    const e = Number(entryPrice) || 0;
    const s = Number(stopPrice) || 0;
    const t = Number(targetPrice) || 0;
    const stopDist = Math.abs(e - s);
    const targetDist = Math.abs(t - e);
    const ticks = preset.tick > 0 ? Math.round(stopDist / preset.tick) : 0;

    let size;
    let actualRisk;
    let projectedReward;
    if (preset.isFx) {
      const pips = stopDist * 10000;
      const riskPerLot = pips * 10; // $10 per pip per standard lot
      const rawLots = riskPerLot > 0 ? riskUsd / riskPerLot : 0;
      size = Math.floor(rawLots * 100) / 100; // round down to 0.01 micro lots
      actualRisk = size * riskPerLot;
      projectedReward = size * (targetDist * 10000 * 10);
    } else {
      const unitRisk = stopDist * preset.pointVal;
      size = unitRisk > 0 ? Math.floor(riskUsd / unitRisk) : 0;
      actualRisk = size * unitRisk;
      projectedReward = size * targetDist * preset.pointVal;
    }

    const rr = stopDist > 0 ? targetDist / stopDist : 0;
    const actualRiskPct = bal > 0 ? (actualRisk / bal) * 100 : 0;
    const ddRoom = riskEval?.ddRemaining;
    const exceedsRoom = ddRoom != null && actualRisk > ddRoom * 0.5;
    return {
      riskUsd,
      stopDist,
      targetDist,
      ticks,
      size,
      actualRisk,
      actualRiskPct,
      projectedReward,
      rr,
      ddRoom,
      exceedsRoom,
    };
  }, [balance, riskPct, entryPrice, stopPrice, targetPrice, preset, riskEval]);

  const handleLogToNotebook = async () => {
    if (loggingNote || !sizer.stopDist) return;
    setLoggingNote(true);
    try {
      await pushLevelsToDailyNotebook({
        symbol,
        levels: [
          {
            label: `${side.toUpperCase()} Entry (${sizer.size} ${preset.unit})`,
            price: String(entryPrice),
            note: `Stop ${stopPrice} · Target ${targetPrice} · Risk $${sizer.actualRisk.toFixed(0)} (${sizer.rr.toFixed(1)}R)`,
          },
          {
            label: 'Invalidation Stop',
            price: String(stopPrice),
            note: `${sizer.stopDist.toFixed(preset.isFx ? 4 : 2)} dist`,
          },
        ],
      });
      toast.success(`Logged ${symbol} setup (${sizer.size} ${preset.unit}) to Today's Notebook`);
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
  const [checkedSteps, setCheckedSteps] = useState(() => new Set());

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

  const elapsed = Math.max(0, durationSec - secondsLeft);
  const phaseIndex = running ? Math.floor((elapsed % 16) / 4) : 0;
  const activePhase = BREATH_PHASES[phaseIndex] || BREATH_PHASES[0];
  const progress = durationSec > 0 ? secondsLeft / durationSec : 0;
  const radius = 88;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progress);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const toggleCheck = (idx) => {
    setCheckedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <Portal>
      <div
        className="tqt-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label="Trader Quick Tools"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div className="tqt-modal" onClick={(e) => e.stopPropagation()}>
          <div className="tqt-header">
            <div className="tqt-tabs" role="tablist" aria-label="Quick tool mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'sizer'}
                onClick={() => onSwitchMode('sizer')}
                className={`tqt-tab ${mode === 'sizer' ? 'is-sizer' : ''}`}
              >
                <Calculator size={14} />
                <span>Position Sizer</span>
                <span className="tqt-kbd">Alt+S</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'cooldown'}
                onClick={() => onSwitchMode('cooldown')}
                className={`tqt-tab ${mode === 'cooldown' ? 'is-cooldown' : ''}`}
              >
                <Timer size={14} />
                <span>Cool-Down Timer</span>
                <span className="tqt-kbd">Alt+T</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="tqt-close"
              aria-label="Close modal"
            >
              <X size={16} />
            </button>
          </div>

          {mode === 'sizer' ? (
            <div className="tqt-body">
              {riskEval?.enabled && (
                <div className={`tqt-banner ${sizer.exceedsRoom ? 'is-warn' : 'is-ok'}`}>
                  <span className="tqt-banner-left">
                    {sizer.exceedsRoom ? (
                      <AlertTriangle size={15} />
                    ) : (
                      <CheckCircle2 size={15} color="#18D49E" />
                    )}
                    <span>
                      <strong>{activeAccount?.name}</strong>
                      {' · '}
                      {sizer.exceedsRoom ? 'Exceeds 50% DD Room' : 'Within Drawdown Room'}
                    </span>
                  </span>
                  <span className="tqt-banner-val">
                    {riskEval.ddRemaining != null
                      ? `$${riskEval.ddRemaining.toLocaleString()} left`
                      : 'Unlimited'}
                  </span>
                </div>
              )}

              <div>
                <div className="tqt-section-head">
                  <span className="tqt-label" style={{ marginBottom: 0 }}>Instrument</span>
                  <div className="tqt-dir-toggle" role="group" aria-label="Trade direction">
                    <button
                      type="button"
                      className={`tqt-dir-btn ${side === 'long' ? 'is-long' : ''}`}
                      onClick={() => handleSideChange('long')}
                    >
                      Long
                    </button>
                    <button
                      type="button"
                      className={`tqt-dir-btn ${side === 'short' ? 'is-short' : ''}`}
                      onClick={() => handleSideChange('short')}
                    >
                      Short
                    </button>
                  </div>
                </div>
                <div className="tqt-chips">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`tqt-chip ${symbol === p.id ? 'on' : ''}`}
                      onClick={() => handleSelectInstrument(p)}
                    >
                      {p.id}
                    </button>
                  ))}
                </div>
              </div>

              <div className="tqt-grid-2">
                <label>
                  <span className="tqt-label">Account Balance ($)</span>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={balance}
                    onChange={(e) => setBalance(Math.max(0, Number(e.target.value)))}
                    className="tqt-input"
                  />
                </label>

                <div>
                  <div className="tqt-section-head" style={{ marginBottom: 6 }}>
                    <span className="tqt-label" style={{ marginBottom: 0 }}>Risk % (${sizer.riskUsd.toFixed(0)})</span>
                    <div className="tqt-chips" style={{ gap: 4 }}>
                      {RISK_PCT_PRESETS.map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          className={`tqt-chip ${Number(riskPct) === pct ? 'on' : ''}`}
                          style={{ padding: '2px 7px', fontSize: 10.5 }}
                          onClick={() => setRiskPct(pct)}
                        >
                          {pct}%
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={riskPct}
                    onChange={(e) => setRiskPct(Math.max(0, Number(e.target.value)))}
                    className="tqt-input"
                  />
                </div>
              </div>

              <div className="tqt-grid-3">
                <label>
                  <span className="tqt-label">Entry Price</span>
                  <input
                    type="number"
                    step={preset.tick}
                    value={entryPrice}
                    onChange={(e) => setEntryPrice(Number(e.target.value))}
                    className="tqt-input"
                  />
                </label>
                <label>
                  <span className="tqt-label">Stop Loss</span>
                  <input
                    type="number"
                    step={preset.tick}
                    value={stopPrice}
                    onChange={(e) => setStopPrice(Number(e.target.value))}
                    className="tqt-input"
                  />
                </label>
                <label>
                  <span className="tqt-label">Take Profit</span>
                  <input
                    type="number"
                    step={preset.tick}
                    value={targetPrice}
                    onChange={(e) => setTargetPrice(Number(e.target.value))}
                    className="tqt-input"
                  />
                </label>
              </div>

              <div className="tqt-results">
                <div className="tqt-stat is-primary">
                  <span className="tqt-label" style={{ marginBottom: 0 }}>Position Size</span>
                  <div className="tqt-stat-val" style={{ color: 'var(--accent, #E4B45A)' }}>
                    {preset.isFx ? sizer.size.toFixed(2) : sizer.size}
                  </div>
                  <div className="tqt-stat-sub">
                    {preset.unit} · {preset.label.split(' ')[1]}
                  </div>
                </div>

                <div className="tqt-stat">
                  <span className="tqt-label" style={{ marginBottom: 0 }}>Actual Risk</span>
                  <div className="tqt-stat-val" style={{ color: '#F45866' }}>
                    ${sizer.actualRisk.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </div>
                  <div className="tqt-stat-sub">
                    {sizer.actualRiskPct.toFixed(2)}% of balance
                  </div>
                </div>

                <div className="tqt-stat">
                  <span className="tqt-label" style={{ marginBottom: 0 }}>
                    Stop &amp; Target
                  </span>
                  <div className="tqt-stat-val" style={{ color: '#18D49E' }}>
                    {sizer.rr > 0 ? `1 : ${sizer.rr.toFixed(2)}R` : '—'}
                  </div>
                  <div className="tqt-stat-sub">
                    {sizer.stopDist.toFixed(preset.isFx ? 4 : 2)} ({sizer.ticks} ticks)
                    {sizer.projectedReward > 0
                      ? ` · +$${sizer.projectedReward.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
                      : ''}
                  </div>
                </div>
              </div>

              <div className="tqt-footer">
                <Link
                  to="/utilities/calculators/position-size"
                  onClick={onClose}
                  className="tqt-link"
                >
                  Open Full Calculator Hub →
                </Link>
                <button
                  type="button"
                  onClick={handleLogToNotebook}
                  disabled={loggingNote || !sizer.stopDist}
                  className="tqt-btn-primary"
                >
                  <BookmarkPlus size={14} />
                  <span>{loggingNote ? 'Saving…' : 'Log Setup to Notebook'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="tqt-body">
              {riskEval?.consecutiveLosses >= 2 && (
                <div className="tqt-banner is-warn">
                  <span className="tqt-banner-left">
                    <AlertTriangle size={15} />
                    <span>
                      <strong>Tilt Alert:</strong> {riskEval.consecutiveLosses} consecutive losses on {activeAccount?.name}. Complete a reset before placing another order.
                    </span>
                  </span>
                </div>
              )}

              <div className="tqt-cooldown-wrap">
                <div className="tqt-dial">
                  <svg className="tqt-dial-svg" viewBox="0 0 204 204" width="204" height="204" aria-hidden="true">
                    <circle
                      cx="102"
                      cy="102"
                      r={radius}
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="6"
                    />
                    <circle
                      cx="102"
                      cy="102"
                      r={radius}
                      fill="none"
                      stroke="#4DA6FF"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={strokeDashoffset}
                      style={{ transition: 'stroke-dashoffset 0.85s linear' }}
                    />
                  </svg>
                  <div
                    className="tqt-dial-halo"
                    style={{
                      transform: `scale(${running ? activePhase.scale : 0.94})`,
                      opacity: running ? 1 : 0.45,
                    }}
                  />
                  <div className="tqt-dial-center">
                    <span className="tqt-dial-time">
                      {mins}:{secs}
                    </span>
                    <span className="tqt-dial-phase">
                      {running ? `${activePhase.label} · ${activePhase.sec}` : '4-4-4-4 Box Breathing'}
                    </span>
                  </div>
                </div>

                <div className="tqt-breath-steps" aria-label="Breathing cycle">
                  {BREATH_PHASES.map((phase, idx) => (
                    <div
                      key={phase.key}
                      className={`tqt-breath-step ${running && phaseIndex === idx ? 'is-active' : ''}`}
                    >
                      {phase.label} {phase.sec}
                    </div>
                  ))}
                </div>

                <div className="tqt-chips" role="group" aria-label="Cooldown duration">
                  {COOLDOWN_DURATIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setRunning(false);
                        setDurationSec(sec);
                        setSecondsLeft(sec);
                      }}
                      className={`tqt-chip is-blue ${durationSec === sec ? 'on' : ''}`}
                    >
                      {sec / 60} min
                    </button>
                  ))}
                </div>

                <div className="tqt-actions-row">
                  <button
                    type="button"
                    onClick={() => {
                      if (secondsLeft === 0) setSecondsLeft(durationSec);
                      setRunning((r) => !r);
                    }}
                    className="tqt-btn-blue"
                  >
                    {running ? <Pause size={15} /> : <Play size={15} />}
                    <span>{running ? 'Pause Timer' : secondsLeft === 0 ? 'Restart Timer' : 'Start Reset Timer'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRunning(false);
                      setSecondsLeft(durationSec);
                    }}
                    className="tqt-btn-ghost"
                  >
                    <RotateCcw size={14} />
                    <span>Reset</span>
                  </button>
                </div>

                <div className="tqt-checklist">
                  <span className="tqt-label" style={{ marginBottom: 2 }}>Post-Trade Mindset Reset Checklist</span>
                  {RESET_CHECKS.map((item, idx) => {
                    const done = checkedSteps.has(idx);
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => toggleCheck(idx)}
                        className={`tqt-check-item ${done ? 'is-done' : ''}`}
                      >
                        <span className="tqt-check-box" aria-hidden="true">
                          {done && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span>{item}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </Portal>
  );
}
