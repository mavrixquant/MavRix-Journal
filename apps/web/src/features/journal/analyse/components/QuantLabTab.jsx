import { useEffect, useMemo, useState } from 'react';
import { Lock, Play, RefreshCw, ShieldAlert, TrendingUp, AlertTriangle, Activity } from 'lucide-react';
import {
  useMarketRegimes,
  useOptimalStopTarget,
  useStrategyDrift,
  useTiltForensics,
  useWhatIfSimulation,
} from '@/shared/api/proFeatures';

const BEHAVIOR_TAG_OPTIONS = ['Revenge', 'FOMO', 'Tilt', 'Overtrading', 'Moved SL', 'Sized Up', 'Impulse'];

function fmtUsd(val) {
  const n = Number(val) || 0;
  const sign = n < 0 ? '-' : n > 0 ? '+' : '';
  return `${sign}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function WhatIfEquitySvg({ curve = [] }) {
  if (!curve.length) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-white/10 bg-[#0B0D12] font-mono text-xs text-slate-500">
        Adjust rules and run the counterfactual simulation to plot baseline vs. disciplined equity.
      </div>
    );
  }

  const width = 760;
  const height = 220;
  const padX = 14;
  const padY = 16;

  const vals = [];
  for (const pt of curve) {
    vals.push(Number(pt.actualEquity) || 0, Number(pt.simulatedEquity) || 0);
  }
  const minY = Math.min(0, ...vals);
  const maxY = Math.max(100, ...vals);
  const spanY = Math.max(1, maxY - minY);

  const toX = (idx) =>
    curve.length === 1
      ? width / 2
      : padX + (idx / (curve.length - 1)) * (width - padX * 2);
  const toY = (v) => padY + (1 - (v - minY) / spanY) * (height - padY * 2);

  const actualPts = curve.map((pt, i) => `${toX(i).toFixed(1)},${toY(pt.actualEquity).toFixed(1)}`).join(' ');
  const simPts = curve.map((pt, i) => `${toX(i).toFixed(1)},${toY(pt.simulatedEquity).toFixed(1)}`).join(' ');
  const zeroY = toY(0);

  return (
    <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 bg-slate-400" />
            Actual Equity
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#18D49E]">
            <span className="inline-block h-0.5 w-4 bg-[#18D49E]" />
            Counterfactual Equity
          </span>
        </div>
        <span>{curve.length} trades evaluated</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full overflow-visible" aria-label="Counterfactual equity curve">
        <line x1={padX} y1={zeroY} x2={width - padX} y2={zeroY} stroke="rgba(255,255,255,0.12)" strokeDasharray="4 4" />
        <polyline fill="none" stroke="rgba(148,163,184,0.75)" strokeWidth="1.8" points={actualPts} />
        <polyline fill="none" stroke="#18D49E" strokeWidth="2.4" points={simPts} />
      </svg>
    </div>
  );
}

export default function QuantLabTab({ accountId, isPro, fmt }) {
  const [stopAfterLosses, setStopAfterLosses] = useState('2');
  const [dailyLossCap, setDailyLossCap] = useState('500');
  const [cutoffTime, setCutoffTime] = useState('15:30');
  const [fixedRisk, setFixedRisk] = useState('');
  const [excludedTags, setExcludedTags] = useState(['Revenge', 'Tilt', 'FOMO']);

  const whatIfMutation = useWhatIfSimulation();
  const optimalQuery = useOptimalStopTarget({ accountId, enabled: isPro });
  const driftQuery = useStrategyDrift({ enabled: isPro });
  const tiltQuery = useTiltForensics({ accountId, enabled: isPro });
  const regimeQuery = useMarketRegimes({ accountId, enabled: isPro });

  const runWhatIf = () => {
    const payload = {
      ...(accountId ? { accountId } : {}),
      stopAfterConsecutiveLosses: stopAfterLosses ? Math.max(1, Math.min(20, Math.round(Number(stopAfterLosses)))) : null,
      dailyLossCapAmount: dailyLossCap && Number(dailyLossCap) > 0 ? Number(dailyLossCap) : null,
      excludeBehaviorTags: excludedTags,
      cutoffAfterTime: /^\d{2}:\d{2}$/.test(cutoffTime) ? cutoffTime : null,
      fixedRiskPerTrade: fixedRisk && Number(fixedRisk) > 0 ? Number(fixedRisk) : null,
    };
    whatIfMutation.mutate(payload);
  };

  useEffect(() => {
    if (!isPro) return;
    runWhatIf();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPro, accountId]);

  const toggleExcludedTag = (tag) => {
    setExcludedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const whatIfData = whatIfMutation.data;
  const optimalData = optimalQuery.data;
  const driftData = driftQuery.data;
  const tiltData = tiltQuery.data;
  const regimeData = regimeQuery.data;

  const optimalCellMap = useMemo(() => {
    const map = new Map();
    for (const c of optimalData?.grid || []) {
      map.set(`${c.stopMultiplier}:${c.targetR}`, c);
    }
    return map;
  }, [optimalData]);

  if (!isPro) {
    return (
      <div className="ax-stack">
        <section className="ax-card">
          <div className="ax-card-body flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E4B45A]/30 bg-[#E4B45A]/10 text-[#E4B45A]">
              <Lock size={24} />
            </div>
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[#E4B45A]">
              PRO QUANT LAB
            </span>
            <h3 className="mt-2 text-xl font-bold text-[#EEF0F5]">
              Counterfactual Edge, Stop/Target Optimizer & Tilt Forensics
            </h3>
            <p className="mt-2 max-w-xl text-sm text-slate-400">
              Simulate what your equity curve would look like with strict daily loss caps, consecutive-loss killswitches,
              MAE/MFE stop optimization grids, live vs. backtest strategy drift audits, and volatility regime attribution.
            </p>
            <div className="mt-6 grid w-full max-w-3xl gap-3 text-left sm:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-4">
                <div className="font-mono text-xs font-semibold text-[#18D49E]">What-If Equity Lab</div>
                <p className="mt-1 text-xs text-slate-400">
                  Measure exact dollars saved by enforcing a daily max-loss cutoff or eliminating revenge trades.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-4">
                <div className="font-mono text-xs font-semibold text-[#E4B45A]">MAE / MFE Grid</div>
                <p className="mt-1 text-xs text-slate-400">
                  Test stop multipliers (0.5×–1.5×) vs. R-targets (1R–5R) across your journaled excursions.
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-4">
                <div className="font-mono text-xs font-semibold text-[#4DA6FF]">Drift & Tilt Forensics</div>
                <p className="mt-1 text-xs text-slate-400">
                  Detect Live-to-Backtest expectancy decay and size-up tilt spirals before they blow an account.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="ax-stack">
      {/* 1. What-If Counterfactual Equity Lab */}
      <section className="ax-card">
        <header className="ax-card-head">
          <div>
            <span className="ax-card-title">What-If Counterfactual Equity Lab</span>
            <span className="ax-card-note ml-3">
              Replay closed trades through automated risk discipline filters
            </span>
          </div>
          <button
            type="button"
            onClick={runWhatIf}
            disabled={whatIfMutation.isPending}
            className="ax-card-right inline-flex items-center gap-2 rounded-lg border border-[#E4B45A]/40 bg-[#E4B45A]/15 px-3 py-1.5 font-mono text-xs font-semibold text-[#E4B45A] transition hover:bg-[#E4B45A]/25 disabled:opacity-50"
          >
            {whatIfMutation.isPending ? <RefreshCw size={13} className="animate-spin" /> : <Play size={13} />}
            <span>Run Counterfactual</span>
          </button>
        </header>

        <div className="ax-card-body space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 font-mono text-[11px] text-slate-400">
              <span>Stop after N consecutive losses/day</span>
              <input
                type="number"
                min="1"
                max="20"
                placeholder="Off"
                value={stopAfterLosses}
                onChange={(e) => setStopAfterLosses(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-xs text-[#EEF0F5] focus:border-[#E4B45A] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[11px] text-slate-400">
              <span>Daily Loss Cap ($)</span>
              <input
                type="number"
                min="0"
                step="50"
                placeholder="Off"
                value={dailyLossCap}
                onChange={(e) => setDailyLossCap(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-xs text-[#EEF0F5] focus:border-[#E4B45A] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[11px] text-slate-400">
              <span>Hard Cutoff Time (HH:MM)</span>
              <input
                type="time"
                value={cutoffTime}
                onChange={(e) => setCutoffTime(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-xs text-[#EEF0F5] focus:border-[#E4B45A] focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 font-mono text-[11px] text-slate-400">
              <span>Normalize Risk / Trade ($ opt.)</span>
              <input
                type="number"
                min="0"
                step="25"
                placeholder="Actual $ size"
                value={fixedRisk}
                onChange={(e) => setFixedRisk(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 text-xs text-[#EEF0F5] focus:border-[#E4B45A] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-slate-400">Exclude behavior tags:</span>
            {BEHAVIOR_TAG_OPTIONS.map((tag) => {
              const active = excludedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleExcludedTag(tag)}
                  className={`rounded-md border px-2.5 py-1 font-mono text-[11px] transition ${
                    active
                      ? 'border-[#F45866]/50 bg-[#F45866]/15 text-[#F45866]'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          {whatIfData && whatIfData.totalTrades != null && (
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-3">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Actual P&amp;L</div>
                <div className={`mt-1 text-lg font-bold ${(whatIfData.actualFinalPnl ?? 0) >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                  {fmt ? fmt(whatIfData.actualFinalPnl ?? 0) : fmtUsd(whatIfData.actualFinalPnl ?? 0)}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-3">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Simulated P&amp;L</div>
                <div className={`mt-1 text-lg font-bold ${(whatIfData.simulatedFinalPnl ?? 0) >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                  {fmt ? fmt(whatIfData.simulatedFinalPnl ?? 0) : fmtUsd(whatIfData.simulatedFinalPnl ?? 0)}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-3">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Net Rule Delta</div>
                <div className={`mt-1 text-lg font-bold ${(whatIfData.netDelta ?? 0) >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                  {fmtUsd(whatIfData.netDelta ?? 0)}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-3">
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">Trades Filtered Out</div>
                <div className="mt-1 text-lg font-bold text-[#E4B45A]">
                  {whatIfData.skippedTrades ?? 0} / {whatIfData.totalTrades ?? 0}
                </div>
              </div>
            </div>
          )}

          <WhatIfEquitySvg curve={whatIfData?.curve || []} />
        </div>
      </section>

      {/* 2. MAE / MFE Optimal Stop & Target Grid + Market Regimes */}
      <div className="ax-grid c2">
        <section className="ax-card">
          <header className="ax-card-head">
            <span className="ax-card-title">Optimal Stop &amp; Target Matrix</span>
            <span className="ax-card-note">
              {optimalData?.sampleSize ? `${optimalData.sampleSize} excursion trades` : 'Based on MAE/MFE R'}
            </span>
          </header>
          <div className="ax-card-body">
            {optimalQuery.isLoading ? (
              <div className="py-10 text-center font-mono text-xs text-slate-500">Computing excursion matrix…</div>
            ) : !optimalData?.grid?.length ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-6 text-center font-mono text-xs text-slate-400">
                Log or enrich MAE / MFE on your closed trades to compute stop-width and target-R expectancy optimization.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 font-mono text-xs">
                  <span className="text-slate-400">
                    Baseline Expectancy:{' '}
                    <b className="text-slate-100">{Number(optimalData.baselineExpectancyR || 0).toFixed(2)}R</b>
                  </span>
                  {optimalData.bestCell && (
                    <span className="text-[#18D49E]">
                      Optimal: <b>{optimalData.bestCell.stopMultiplier}× SL / {optimalData.bestCell.targetR}R</b> ({optimalData.bestCell.expectancyR.toFixed(2)}R)
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse font-mono text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400">
                        <th className="p-2 text-left">Stop \ Target</th>
                        {(optimalData.targetRs || []).map((tr) => (
                          <th key={tr} className="p-2 text-right">
                            {tr}R
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(optimalData.stopMultipliers || []).map((sm) => (
                        <tr key={sm} className="border-b border-white/5">
                          <td className="p-2 font-semibold text-slate-200">{sm}× SL</td>
                          {(optimalData.targetRs || []).map((tr) => {
                            const cell = optimalCellMap.get(`${sm}:${tr}`);
                            if (!cell) return <td key={tr} className="p-2 text-right text-slate-600">—</td>;
                            const isBest =
                              optimalData.bestCell &&
                              optimalData.bestCell.stopMultiplier === sm &&
                              optimalData.bestCell.targetR === tr;
                            const pos = cell.expectancyR > 0;
                            return (
                              <td
                                key={tr}
                                className={`p-2 text-right ${
                                  isBest
                                    ? 'rounded bg-[#E4B45A]/20 font-bold text-[#E4B45A] ring-1 ring-[#E4B45A]/50'
                                    : pos
                                      ? 'bg-[#18D49E]/10 text-[#18D49E]'
                                      : 'bg-[#F45866]/10 text-[#F45866]'
                                }`}
                                title={`Win rate ${cell.winRatePct?.toFixed?.(1) ?? 0}% · Total ${cell.totalR?.toFixed?.(1) ?? 0}R`}
                              >
                                {cell.expectancyR >= 0 ? '+' : ''}
                                {cell.expectancyR.toFixed(2)}R
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="ax-card">
          <header className="ax-card-head">
            <span className="ax-card-title flex items-center gap-2">
              <Activity size={15} className="text-[#4DA6FF]" />
              Volatility &amp; Market Regime Attribution
            </span>
            <span className="ax-card-note">
              {regimeData?.tradeCount ? `${regimeData.tradeCount} trades classified` : 'ATR & trend regimes'}
            </span>
          </header>
          <div className="ax-card-body">
            {regimeQuery.isLoading ? (
              <div className="py-10 text-center font-mono text-xs text-slate-500">Classifying market regimes…</div>
            ) : !(regimeData?.regimes?.length > 0) ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-6 text-center font-mono text-xs text-slate-400">
                No market-regime attribution available yet.
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2">
                {regimeData.regimes.map((r) => (
                  <div key={r.regime} className="rounded-xl border border-white/10 bg-[#0B0D12] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-[#EEF0F5]">{r.label || r.regime}</span>
                      <span className="font-mono text-[11px] text-slate-400">{r.trades} trades</span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <span className={`font-mono text-sm font-bold ${r.pnl >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                        {fmtUsd(r.pnl)}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        WR {(r.winRatePct ?? 0).toFixed(1)}% · {(r.avgR ?? 0).toFixed(2)}R
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* 3. Live vs Backtest Strategy Drift & Automated Tilt Forensics */}
      <div className="ax-grid c2">
        <section className="ax-card">
          <header className="ax-card-head">
            <span className="ax-card-title flex items-center gap-2">
              <TrendingUp size={15} className="text-[#E4B45A]" />
              Live vs. Backtest Strategy Drift
            </span>
            <span className="ax-card-note">Edge decay &amp; execution slippage audit</span>
          </header>
          <div className="ax-card-body">
            {driftQuery.isLoading ? (
              <div className="py-10 text-center font-mono text-xs text-slate-500">Comparing live vs. backtest stats…</div>
            ) : !(driftData?.strategies?.length > 0) ? (
              <div className="rounded-xl border border-white/10 bg-[#0B0D12] p-6 text-center font-mono text-xs text-slate-400">
                Assign strategies across both Live/Demo and Backtest accounts to measure live execution drift.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse font-mono text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-slate-400">
                      <th className="py-2 pr-2 text-left">Strategy</th>
                      <th className="py-2 px-2 text-right">Live WR</th>
                      <th className="py-2 px-2 text-right">BT WR</th>
                      <th className="py-2 px-2 text-right">R Drift</th>
                      <th className="py-2 pl-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {driftData.strategies.map((s) => (
                      <tr key={s.strategyId} className="border-b border-white/5">
                        <td className="py-2 pr-2 font-semibold text-slate-100">{s.strategyName}</td>
                        <td className="py-2 px-2 text-right text-slate-300">
                          {s.live?.winRatePct != null ? `${s.live.winRatePct.toFixed(1)}%` : '—'}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-400">
                          {s.backtest?.winRatePct != null ? `${s.backtest.winRatePct.toFixed(1)}%` : '—'}
                        </td>
                        <td
                          className={`py-2 px-2 text-right ${
                            (s.avgRDrift || 0) >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'
                          }`}
                        >
                          {s.avgRDrift != null ? `${s.avgRDrift >= 0 ? '+' : ''}${s.avgRDrift.toFixed(2)}R` : '—'}
                        </td>
                        <td className="py-2 pl-2 text-right">
                          {s.needsAudit ? (
                            <span className="inline-flex items-center gap-1 rounded bg-[#F45866]/15 px-2 py-0.5 text-[10px] font-semibold text-[#F45866]">
                              <AlertTriangle size={11} /> Drift Alert
                            </span>
                          ) : (
                            <span className="rounded bg-[#18D49E]/15 px-2 py-0.5 text-[10px] font-semibold text-[#18D49E]">
                              Aligned
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="ax-card">
          <header className="ax-card-head">
            <span className="ax-card-title flex items-center gap-2">
              <ShieldAlert size={15} className="text-[#F45866]" />
              Automated Tilt Forensics
            </span>
            <span className="ax-card-note">
              Detects rapid revenge re-entries &amp; size-up loss spirals
            </span>
          </header>
          <div className="ax-card-body space-y-3">
            {tiltQuery.isLoading ? (
              <div className="py-10 text-center font-mono text-xs text-slate-500">Scanning chronological fills for tilt…</div>
            ) : !tiltData || !(tiltData.totalIncidents > 0) || !Array.isArray(tiltData.incidents) || tiltData.incidents.length === 0 ? (
              <div className="rounded-xl border border-[#18D49E]/25 bg-[#18D49E]/5 p-5 font-mono text-xs text-[#18D49E]">
                Zero tilt incidents detected in this scope. Size discipline and post-loss cool-downs are holding.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-white/10 bg-[#0B0D12] p-2.5">
                    <div className="font-mono text-[10px] text-slate-400">Incidents</div>
                    <div className="font-mono text-base font-bold text-[#F45866]">{tiltData.totalIncidents ?? 0}</div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#0B0D12] p-2.5">
                    <div className="font-mono text-[10px] text-slate-400">Tilt Cost</div>
                    <div className="font-mono text-base font-bold text-[#F45866]">
                      {fmtUsd(tiltData.totalTiltCost ?? 0)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#0B0D12] p-2.5">
                    <div className="font-mono text-[10px] text-slate-400">Median Size</div>
                    <div className="font-mono text-base font-bold text-slate-200">{tiltData.medianQuantity ?? '—'}</div>
                  </div>
                </div>
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {(tiltData.incidents || []).slice(0, 15).map((inc) => (
                    <div
                      key={inc.tradeId || `${inc.date}-${inc.entryTime}-${inc.symbol}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2 font-mono text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-200">
                          {inc.symbol} · {inc.date} {inc.entryTime || ''}
                        </div>
                        <div className="truncate text-[11px] text-slate-400">
                          {(inc.reasons || []).join(' · ')}
                        </div>
                      </div>
                      <span className={`shrink-0 font-semibold ${inc.pnl >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                        {fmtUsd(inc.pnl)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
