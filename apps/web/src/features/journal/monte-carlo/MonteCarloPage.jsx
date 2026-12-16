import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FaDiceD20, FaExternalLinkAlt } from 'react-icons/fa';
import { toast } from 'sonner';

import { useAuth } from '@/app/providers/AuthProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';
import { isProUser } from '@/features/plan/PlanGate';
import { useEnrichedTrades } from '@/features/dashboard/hooks/useEnrichedTrades';
import { useStrategies } from '@/shared/api/strategies';
import { useAccounts } from '@/shared/api/accounts';
import { PageSkeleton } from '@/shared/ui/page-skeleton';
import EmptyState from '@/shared/components/EmptyState';
import {
  DEFAULT_SIM_CONFIG,
  LOW_SAMPLE_THRESHOLD,
  extractPropRulesFromTemplate,
  normalizeSeed,
  normalizeTradePool,
} from '@/shared/trading/monteCarlo';

import '@/features/dashboard/dashboardShell.css';
import '@/features/journal/analyse/analyse.css';
import './monteCarlo.css';

import { showUndoToast } from '@/shared/lib/undo';
import { useMonteCarloSimulation } from './useMonteCarloSimulation';
import {
  deletePresetFromStorage,
  loadSavedPresets,
  restorePresetToStorage,
  savePresetToStorage,
} from './presetsStorage';
import ConfigRail from './components/ConfigRail';
import EquityFanChart from './components/EquityFanChart';
import RiskSweepTable from './components/RiskSweepTable';
import DistributionCharts from './components/DistributionCharts';

import { resolveActiveAccount } from '@/shared/trading/portfolio';

function fmtMoney(val) {
  return (Number(val) || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

export default function MonteCarloPage() {
  const { user } = useAuth();
  const { accountId } = useDashboardAccount();
  const [searchParams] = useSearchParams();

  const { data: accounts = [] } = useAccounts();
  const account = useMemo(
    () => resolveActiveAccount(accounts, accountId),
    [accounts, accountId]
  );

  const enriched = useEnrichedTrades(accountId);
  const { data: strategies = [] } = useStrategies();

  const initialStrategyParam = searchParams.get('strategy') || 'all';
  const initialModeParam = searchParams.get('mode');

  const [config, setConfig] = useState(() => {
    const base = {
      ...DEFAULT_SIM_CONFIG,
      strategyId: initialStrategyParam,
      mode: initialModeParam === 'personal' ? 'personal' : 'prop',
    };
    return base;
  });

  const [isCustomProp, setIsCustomProp] = useState(false);
  const [presets, setPresets] = useState(() => loadSavedPresets());
  const [inspectedRiskPct, setInspectedRiskPct] = useState(DEFAULT_SIM_CONFIG.riskPerTradePct);

  const { result, running, progress, error, runSimulation } = useMonteCarloSimulation();

  // Sync account starting balance cleanly when account switches in Personal mode
  const lastAccountIdRef = useRef(null);
  useEffect(() => {
    if (!account || account.id === lastAccountIdRef.current) return;
    lastAccountIdRef.current = account.id;
    const bal = parseFloat(account.balance);
    if (Number.isFinite(bal) && bal > 0) {
      setConfig((prev) =>
        prev.mode === 'personal' ? { ...prev, initialBalance: bal } : prev
      );
    }
  }, [account]);

  const symbols = useMemo(() => {
    const s = new Set();
    for (const t of enriched.enrichedTrades) {
      if (t.symbol && t.symbol !== '—') s.add(t.symbol);
    }
    return [...s].sort();
  }, [enriched.enrichedTrades]);

  const livePool = useMemo(
    () => normalizeTradePool(enriched.enrichedTrades, config),
    [enriched.enrichedTrades, config]
  );

  const poolStats = livePool.stats;

  // Auto-run simulation smoothly whenever trades load or simulation configuration changes
  const debounceTimerRef = useRef(null);
  useEffect(() => {
    if (enriched.isLoading) return;
    if (enriched.enrichedTrades.length === 0) return;

    clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      runSimulation(enriched.enrichedTrades, config);
    }, 110);

    return () => clearTimeout(debounceTimerRef.current);
  }, [enriched.enrichedTrades, enriched.isLoading, config, runSimulation]);

  // Keep inspected risk synced cleanly to primary risk whenever primary risk changes
  useEffect(() => {
    setInspectedRiskPct(Number(config.riskPerTradePct));
  }, [config.riskPerTradePct]);

  const activeTier = useMemo(() => {
    if (!result?.tiers?.length) return null;
    return (
      result.tiers.find((t) => Number(t.riskPct) === Number(inspectedRiskPct)) ||
      result.tiers.find((t) => Number(t.riskPct) === Number(result.primaryRiskPct)) ||
      result.tiers[0]
    );
  }, [result, inspectedRiskPct]);

  const patchConfig = useCallback((patch) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const patchPropRules = useCallback((rulePatch) => {
    setIsCustomProp(true);
    setConfig((prev) => ({
      ...prev,
      propRules: { ...prev.propRules, ...rulePatch },
    }));
  }, []);

  const handleSelectPropTemplate = useCallback((firmId, planId, tierSize) => {
    const extracted = extractPropRulesFromTemplate(firmId, planId, tierSize);
    if (!extracted) return;
    setIsCustomProp(false);
    setConfig((prev) => ({
      ...prev,
      firmId,
      planId,
      tierSize,
      initialBalance: extracted.initialBalance,
      propRules: extracted.propRules,
    }));
  }, []);

  const handleSavePreset = useCallback(
    (name) => {
      try {
        const { presets: updated } = savePresetToStorage({ name, config });
        setPresets(updated);
        toast.success(`Saved preset "${name}"`);
      } catch (err) {
        toast.error(err?.message || 'Could not save preset');
      }
    },
    [config]
  );

  const handleLoadPreset = useCallback(
    (id) => {
      const found = presets.find((p) => p.id === id);
      if (!found) return;
      setConfig({
        ...DEFAULT_SIM_CONFIG,
        ...found.config,
        propRules: {
          ...DEFAULT_SIM_CONFIG.propRules,
          ...(found.config.propRules || {}),
        },
      });
      toast.success(`Loaded "${found.name}"`);
    },
    [presets]
  );

  const handleDeletePreset = useCallback((id) => {
    const deleted = presets.find((p) => p.id === id);
    const updated = deletePresetFromStorage(id);
    setPresets(updated);
    if (deleted) {
      showUndoToast({
        message: `Removed preset "${deleted.name}"`,
        onUndo: () => {
          const restored = restorePresetToStorage(deleted);
          setPresets(restored);
        },
      });
    } else {
      toast.success('Preset removed');
    }
  }, [presets]);

  const handleRerollSeed = useCallback(() => {
    const nextSeed = normalizeSeed(null);
    setConfig((prev) => ({ ...prev, seed: nextSeed, lockSeed: true }));
  }, []);

  const badgeVariant =
    account?.type === 'Demo' ? 'is-demo' : account?.type === 'Backtest' ? 'is-backtest' : 'is-live';

  const subtitleText = enriched.enrichedTrades.length
    ? `${poolStats.eligibleCount} simulated pool trades · ${Number(config.simulations).toLocaleString()} stochastic paths`
    : 'Bootstrap simulations & prop challenge survival odds from your journal';

  usePageHeader({
    title: 'Monte Carlo',
    badge: account?.type,
    badgeVariant,
    subtitle: subtitleText,
  });

  useMavePageController('monte-carlo', {
    label: 'Monte Carlo',
    getState: () => ({
      config,
      inspectedRiskPct,
      running,
      progress,
      hasResult: Boolean(result),
      activeTierSummary: activeTier
        ? {
            riskPct: activeTier.riskPct,
            targetPassPct: activeTier.targetPassPct,
            riskOfRuinPct: activeTier.riskOfRuinPct,
            medianFinalBalance: activeTier.medianFinalBalance,
          }
        : null,
    }),
    actions: {
      patch_config: (patch = {}) => {
        patchConfig(patch);
        return { ok: true, summary: 'Updated Monte Carlo simulation configuration' };
      },
      patch_prop_rules: (rules = {}) => {
        patchPropRules(rules);
        return { ok: true, summary: 'Updated Monte Carlo prop challenge rules' };
      },
      select_prop_template: ({ firmId, planId, tierSize } = {}) => {
        if (!firmId || !planId || !tierSize) {
          return { ok: false, error: 'firmId, planId, and tierSize are required.' };
        }
        handleSelectPropTemplate(firmId, planId, tierSize);
        return { ok: true, summary: `Selected prop template ${firmId} ${planId} ${tierSize}` };
      },
      set_inspected_risk: ({ riskPct } = {}) => {
        const val = Number(riskPct);
        if (!Number.isFinite(val) || val <= 0) return { ok: false, error: 'Valid positive riskPct required.' };
        setInspectedRiskPct(val);
        return { ok: true, summary: `Inspecting ${val}% risk tier` };
      },
      reroll_seed: () => {
        handleRerollSeed();
        return { ok: true, summary: 'Rerolled Monte Carlo random seed' };
      },
    },
  });

  if (!user || enriched.isLoading) {
    return <PageSkeleton />;
  }

  const totalAccountTrades = enriched.enrichedTrades.length;
  const ruinTone =
    !activeTier
      ? ''
      : activeTier.riskOfRuinPct >= 15
        ? 'neg'
        : activeTier.riskOfRuinPct <= 2
          ? 'pos'
          : 'warn';

  const passTone =
    !activeTier
      ? ''
      : activeTier.targetPassPct >= 50
        ? 'pos'
        : activeTier.targetPassPct < 15
          ? 'neg'
          : '';

  const analyseLink =
    config.strategyId && config.strategyId !== 'all' && config.strategyId !== 'unassigned'
      ? `/journal/analyse?strat=${encodeURIComponent(config.strategyId)}`
      : '/journal/analyse';

  return (
    <div className="dash-root mc-root page-fade-in">
      {totalAccountTrades === 0 ? (
        <EmptyState
          size="lg"
          icon={FaDiceD20}
          eyebrow="No journal trades"
          title="Import or log trades to run simulations"
          description="Monte Carlo resamples your real trade distribution to quantify Risk of Ruin, drawdown streaks, and Prop Challenge odds. Add closed trades to this account to begin."
          actions={[{ label: 'Open trade logs', variant: 'primary', to: '/journal/logs' }]}
        />
      ) : (
        <>
          {/* Compact Typographic Pool Diagnostics Bar (zero static pills) */}
          <div className="mc-pool-bar">
            <div className="mc-pool-meta">
              <span>
                Pool: <b>{poolStats.eligibleCount}</b> trades
              </span>
              <span className="mc-pool-sep">·</span>
              <span>
                Win Rate: <b>{poolStats.winRatePct.toFixed(1)}%</b>
              </span>
              <span className="mc-pool-sep">·</span>
              <span>
                Expectancy:{' '}
                <b className={poolStats.expectancy >= 0 ? 'pos' : 'neg'}>
                  {poolStats.expectancy >= 0 ? '+' : ''}
                  {poolStats.unitType === 'pct'
                    ? `${(poolStats.expectancy * 100).toFixed(2)}%`
                    : `${poolStats.expectancy.toFixed(2)}R`}
                </b>
              </span>
              <span className="mc-pool-sep">·</span>
              <span>
                R Coverage: <b>{poolStats.rCoveragePct}%</b> ({poolStats.rExplicitCount}/{poolStats.eligibleCount})
              </span>
              <span className="mc-pool-sep">·</span>
              <span>
                Pace: <b>{poolStats.avgTradesPerDay}</b> trades/day
              </span>
            </div>

            <div className="mc-pool-actions">
              <Link to={analyseLink} className="mc-deep-link">
                <span>Inspect in Analyse</span>
                <FaExternalLinkAlt size={10} />
              </Link>
            </div>
          </div>

          {poolStats.eligibleCount > 0 && poolStats.eligibleCount < LOW_SAMPLE_THRESHOLD && (
            <div className="mc-warn-banner" role="note">
              <span>
                Sample pool has only <b>{poolStats.eligibleCount}</b> trades (recommended minimum: {LOW_SAMPLE_THRESHOLD}). Wide bootstrap confidence intervals reflect small-sample variance.
              </span>
              {config.strategyId !== 'all' && (
                <button
                  type="button"
                  className="mc-warn-action"
                  onClick={() => patchConfig({ strategyId: 'all' })}
                >
                  Use All Account Trades
                </button>
              )}
            </div>
          )}

          {poolStats.eligibleCount > 0 &&
            poolStats.rCoveragePct < 100 &&
            config.normalization === 'r-prefer' && (
              <div className="mc-warn-banner" role="note">
                <span>
                  {poolStats.fallbackCount} of {poolStats.eligibleCount} trades lack explicit Stop Loss / R data and were scaled relative to {config.fallbackRiskPct}% baseline risk.
                </span>
                {poolStats.rExplicitCount >= 5 && (
                  <button
                    type="button"
                    className="mc-warn-action"
                    onClick={() => patchConfig({ normalization: 'r-only' })}
                  >
                    Filter to Explicit R Only ({poolStats.rExplicitCount})
                  </button>
                )}
              </div>
            )}

          {error && (
            <div className="mc-warn-banner" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div className="mc-layout">
            <ConfigRail
              config={config}
              onPatchConfig={patchConfig}
              onPatchPropRules={patchPropRules}
              onSelectPropTemplate={handleSelectPropTemplate}
              strategies={strategies}
              symbols={symbols}
              poolStats={poolStats}
              presets={presets}
              onSavePreset={handleSavePreset}
              onLoadPreset={handleLoadPreset}
              onDeletePreset={handleDeletePreset}
              onRun={() => runSimulation(enriched.enrichedTrades, config)}
              onRerollSeed={handleRerollSeed}
              running={running}
              isCustomProp={isCustomProp}
              isPro={isProUser(user)}
            />

            <main className="mc-main">
              {running && (
                <div className="mc-progress-track" aria-label="Simulation progress">
                  <div
                    className="mc-progress-fill"
                    style={{ width: `${Math.max(8, progress.pct || 15)}%` }}
                  />
                </div>
              )}

              {poolStats.eligibleCount === 0 ? (
                <EmptyState
                  size="md"
                  icon={FaDiceD20}
                  eyebrow="Empty pool"
                  title="No trades match the selected filters"
                  description="Relax your strategy, symbol, session, or strict R-only filter on the left to populate simulation paths."
                  actions={[
                    {
                      label: 'Reset pool filters',
                      variant: 'primary',
                      onClick: () =>
                        patchConfig({
                          strategyId: 'all',
                          symbol: 'all',
                          session: 'all',
                          direction: 'all',
                          dateFrom: '',
                          dateTo: '',
                          normalization: 'r-prefer',
                        }),
                    },
                  ]}
                />
              ) : activeTier ? (
                <>
                  {/* 4-Card KPI Strip */}
                  <section className="mc-kpis" aria-label="Monte Carlo key risk metrics">
                    <div className="mc-kpi" data-tone={ruinTone}>
                      <span className="mc-kpi-label">Risk of Ruin</span>
                      <span className="mc-kpi-value">{activeTier.riskOfRuinPct.toFixed(1)}%</span>
                      <span className="mc-kpi-sub">
                        Threshold -{config.ruinThresholdPct}% · At {activeTier.riskPct.toFixed(2)}% risk
                      </span>
                    </div>

                    <div className="mc-kpi" data-tone={passTone}>
                      <span className="mc-kpi-label">
                        {config.mode === 'prop' ? 'Prop Pass Odds' : 'Goal Hit Odds'}
                      </span>
                      <span className="mc-kpi-value">{activeTier.targetPassPct.toFixed(1)}%</span>
                      <span className="mc-kpi-sub">
                        {config.mode === 'prop'
                          ? config.propRules.hasPhase2
                            ? `Phase 1: ${activeTier.phase1PassPct.toFixed(1)}% · ${config.propRules.drawdownType}`
                            : `1-Step · ${config.propRules.drawdownType}`
                          : `Reaching +${config.personalTargetPct}% target`}
                      </span>
                    </div>

                    <div className="mc-kpi">
                      <span className="mc-kpi-label">Expected Max Drawdown</span>
                      <span className="mc-kpi-value">{activeTier.p95MaxDdPct.toFixed(1)}%</span>
                      <span className="mc-kpi-sub">
                        P95 tail · Median {activeTier.medianMaxDdPct.toFixed(1)}%
                      </span>
                    </div>

                    <div className="mc-kpi">
                      <span className="mc-kpi-label">Worst Losing Streak</span>
                      <span className="mc-kpi-value">{activeTier.p95MaxLoseStreak} losses</span>
                      <span className="mc-kpi-sub">
                        P95 streak · Median {activeTier.medianMaxLoseStreak} consecutive
                      </span>
                    </div>
                  </section>

                  {config.mode === 'prop' && activeTier.propPayoutStats && (
                    <section className="ax-card mc-card" aria-label="Prop payout cycle and consistency">
                      <div className="ax-card-body grid gap-3 py-3 sm:grid-cols-3">
                        <div className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                            Consistency Rule Pass ({activeTier.propPayoutStats.consistencyLimitPct}% cap)
                          </div>
                          <div className="mt-0.5 font-mono text-base font-bold text-[#18D49E]">
                            {activeTier.propPayoutStats.consistencyPassPct.toFixed(1)}% of passing paths
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                            Payout Cycle Readiness ({activeTier.propPayoutStats.payoutFreqDays}d)
                          </div>
                          <div className="mt-0.5 font-mono text-base font-bold text-[#E4B45A]">
                            {activeTier.propPayoutStats.payoutReadyPct.toFixed(1)}% all-in odds
                          </div>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-[#0B0D12] px-3 py-2">
                          <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                            Avg Trading Days to Pass
                          </div>
                          <div className="mt-0.5 font-mono text-base font-bold text-[#EEF0F5]">
                            {activeTier.propPayoutStats.avgDaysToPass || '—'} days
                          </div>
                        </div>
                      </div>
                    </section>
                  )}

                  {/* Equity Fan Chart */}
                  <section className="ax-card mc-card">
                    <header className="ax-card-head">
                      <div className="mc-card-title-group">
                        <span className="ax-card-title">
                          Equity Trajectory Cone ({activeTier.riskPct.toFixed(2)}% Risk / Trade)
                        </span>
                        <span className="mc-card-meta">
                          Median end equity <b>{fmtMoney(activeTier.medianFinalEquity)}</b> · P5–P95 range{' '}
                          <b>{fmtMoney(activeTier.p5FinalEquity)}</b> to <b>{fmtMoney(activeTier.p95FinalEquity)}</b>
                        </span>
                      </div>

                      <div className="mc-fan-legend">
                        <span className="mc-fan-leg-item">
                          <span className="mc-fan-leg-line" style={{ background: 'var(--d-win)' }} />
                          P95
                        </span>
                        <span className="mc-fan-leg-item">
                          <span className="mc-fan-leg-line" style={{ background: 'var(--accent)', height: 3 }} />
                          P50 Median
                        </span>
                        <span className="mc-fan-leg-item">
                          <span className="mc-fan-leg-line" style={{ background: 'var(--d-loss)' }} />
                          P5 Tail
                        </span>
                      </div>
                    </header>
                    <div className="ax-card-body is-flush">
                      <EquityFanChart
                        tier={activeTier}
                        mode={config.mode}
                        propSpec={result?.propSpec}
                        ruinThresholdPct={config.ruinThresholdPct}
                      />
                    </div>
                  </section>

                  {/* Multi-Risk Sensitivity Matrix */}
                  <RiskSweepTable
                    tiers={result?.tiers}
                    inspectedRiskPct={activeTier.riskPct}
                    recommendedRiskPct={result?.recommendedRiskPct}
                    primaryRiskPct={result?.primaryRiskPct}
                    halfKellyPct={poolStats.halfKellyPct}
                    mode={config.mode}
                    onSelectRisk={(r) => setInspectedRiskPct(r)}
                  />

                  {/* Histograms & Prop Failure Attribution */}
                  <DistributionCharts
                    tier={activeTier}
                    mode={config.mode}
                    propSpec={result?.propSpec}
                    ruinThresholdPct={config.ruinThresholdPct}
                  />
                </>
              ) : null}
            </main>
          </div>
        </>
      )}
    </div>
  );
}
