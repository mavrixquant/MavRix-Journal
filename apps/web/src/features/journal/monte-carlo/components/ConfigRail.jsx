import { useMemo, useState } from 'react';
import { Dices, Lock, Play, RefreshCw, Save, Trash2, Unlock } from 'lucide-react';
import { getSelectablePropFirms } from '@/shared/data/propFirmsData';

const RISK_QUICK_PICKS = [0.25, 0.5, 1.0, 1.5, 2.0];
const SIM_COUNTS = [1000, 2500, 5000];
const SESSIONS = ['Asia', 'London', 'New York', 'After Hours'];

export default function ConfigRail({
  config,
  onPatchConfig,
  onPatchPropRules,
  onSelectPropTemplate,
  strategies,
  symbols,
  poolStats,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
  onRun,
  onRerollSeed,
  running,
  isCustomProp,
  isPro = false,
}) {
  const [presetName, setPresetName] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);

  const firms = useMemo(() => getSelectablePropFirms(), []);

  const selectedFirm = useMemo(
    () => firms.find((f) => f.id === config.firmId) || firms[0],
    [firms, config.firmId]
  );
  const selectedPlan = useMemo(
    () => selectedFirm?.plans.find((p) => p.id === config.planId) || selectedFirm?.plans[0],
    [selectedFirm, config.planId]
  );
  const availableTiers = useMemo(() => selectedPlan?.tiers || [], [selectedPlan]);

  const handleSaveSubmit = (e) => {
    e.preventDefault();
    if (!presetName.trim()) return;
    onSavePreset(presetName.trim());
    setPresetName('');
    setShowSaveForm(false);
  };

  return (
    <aside className="mc-rail" aria-label="Simulation configuration">
      {/* Primary Run + Preset Controls */}
      <div className="mc-rail-block">
        <div className="mc-rail-top-actions">
          <button
            type="button"
            className="mc-run-btn"
            onClick={onRun}
            disabled={running || poolStats.eligibleCount === 0}
          >
            {running ? <RefreshCw size={14} className="mc-spin" /> : <Play size={14} />}
            <span>{running ? 'Running Paths…' : 'Run Simulation'}</span>
          </button>

          <button
            type="button"
            className="mc-icon-btn"
            onClick={() => setShowSaveForm((v) => !v)}
            title="Save current configuration as preset"
            aria-label="Save preset"
          >
            <Save size={14} />
          </button>
        </div>

        {showSaveForm && (
          <form className="mc-save-form" onSubmit={handleSaveSubmit}>
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name (e.g. NY Open · FTMO 100k)"
              className="mc-input"
              maxLength={48}
              autoFocus
            />
            <button type="submit" className="mc-btn-sm is-accent" disabled={!presetName.trim()}>
              Save
            </button>
          </form>
        )}

        {presets.length > 0 && (
          <div className="mc-preset-row">
            <select
              className="mc-select"
              aria-label="Saved presets"
              value={selectedPresetId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedPresetId(id);
                if (id) onLoadPreset(id);
              }}
            >
              <option value="">Load saved preset ({presets.length})</option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {selectedPresetId && (
              <button
                type="button"
                className="mc-icon-btn is-danger"
                onClick={() => {
                  onDeletePreset(selectedPresetId);
                  setSelectedPresetId('');
                }}
                title="Delete selected preset"
                aria-label="Delete selected preset"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mode Switch */}
      <div className="mc-rail-block">
        <div className="mc-block-head">Objective Mode</div>
        <div className="sg mc-sg-full" role="group" aria-label="Simulation mode">
          <button
            type="button"
            className={config.mode === 'prop' ? 'on' : ''}
            onClick={() => onPatchConfig({ mode: 'prop' })}
          >
            Prop Challenge
          </button>
          <button
            type="button"
            className={config.mode === 'personal' ? 'on' : ''}
            onClick={() => onPatchConfig({ mode: 'personal' })}
          >
            Personal Capital
          </button>
        </div>
      </div>

      {/* Trade Pool Filtering */}
      <div className="mc-rail-block">
        <div className="mc-block-head">
          <span>Trade History Pool</span>
          <span className="mc-head-num">{poolStats.eligibleCount} trades</span>
        </div>

        {!config.multiStrategyEnabled && (
          <label className="mc-field">
            <span>Strategy Scope</span>
            <select
              className="mc-select"
              value={config.strategyId}
              onChange={(e) => onPatchConfig({ strategyId: e.target.value })}
            >
              <option value="all">All account trades</option>
              {strategies.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
              <option value="unassigned">Unassigned trades</option>
            </select>
          </label>
        )}

        {strategies.length > 0 && (
          <div className="rounded-lg border border-white/10 bg-[#0B0D12] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] font-semibold text-slate-300">
                Multi-Strategy Portfolio {!isPro && <span className="text-[#E4B45A]">(PRO)</span>}
              </span>
              <input
                type="checkbox"
                checked={Boolean(config.multiStrategyEnabled)}
                disabled={!isPro}
                onChange={(e) => {
                  const checked = e.target.checked;
                  const defaultWeights =
                    config.strategyWeights?.length > 0
                      ? config.strategyWeights
                      : strategies.slice(0, 4).map((s) => ({
                          strategyId: String(s.id),
                          weightPct: Math.round(100 / Math.min(4, strategies.length)),
                        }));
                  onPatchConfig({
                    multiStrategyEnabled: checked,
                    strategyWeights: defaultWeights,
                  });
                }}
                title={isPro ? 'Blend multiple strategies with correlation dampening' : 'Upgrade to PRO for multi-strategy correlation modeling'}
              />
            </div>

            {config.multiStrategyEnabled && isPro && (
              <div className="mt-2 space-y-2 border-t border-white/10 pt-2">
                {strategies.map((s) => {
                  const entry = (config.strategyWeights || []).find(
                    (w) => String(w.strategyId) === String(s.id)
                  );
                  const weight = entry?.weightPct ?? 0;
                  return (
                    <div key={s.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate font-mono text-slate-300">{s.name}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="5"
                          value={weight}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                            const next = [...(config.strategyWeights || []).filter((w) => String(w.strategyId) !== String(s.id))];
                            if (val > 0) next.push({ strategyId: String(s.id), weightPct: val });
                            onPatchConfig({ strategyWeights: next });
                          }}
                          className="mc-input w-14 py-0.5 text-right text-[11px]"
                        />
                        <span className="font-mono text-[10px] text-slate-500">%</span>
                      </div>
                    </div>
                  );
                })}
                <label className="mc-field pt-1">
                  <span>Cross-Strategy Correlation ({Number(config.crossCorrelation ?? 0.25).toFixed(2)})</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={config.crossCorrelation ?? 0.25}
                    onChange={(e) => onPatchConfig({ crossCorrelation: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}
          </div>
        )}

        <div className="mc-grid-2">
          <label className="mc-field">
            <span>Symbol</span>
            <select
              className="mc-select"
              value={config.symbol}
              onChange={(e) => onPatchConfig({ symbol: e.target.value })}
            >
              <option value="all">All</option>
              {symbols.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>
          </label>

          <label className="mc-field">
            <span>Session</span>
            <select
              className="mc-select"
              value={config.session}
              onChange={(e) => onPatchConfig({ session: e.target.value })}
            >
              <option value="all">All</option>
              {SESSIONS.map((sess) => (
                <option key={sess} value={sess}>
                  {sess}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mc-grid-2">
          <label className="mc-field">
            <span>Direction</span>
            <select
              className="mc-select"
              value={config.direction}
              onChange={(e) => onPatchConfig({ direction: e.target.value })}
            >
              <option value="all">All</option>
              <option value="long">Long only</option>
              <option value="short">Short only</option>
            </select>
          </label>

          <label className="mc-field">
            <span>Bootstrap Method</span>
            <select
              className="mc-select"
              value={config.samplingMode}
              onChange={(e) => onPatchConfig({ samplingMode: e.target.value })}
            >
              <option value="bootstrap">Trade Resample</option>
              <option value="daily-block">Daily-Block</option>
            </select>
          </label>
        </div>

        <div className="mc-grid-2">
          <label className="mc-field">
            <span>From Date</span>
            <input
              type="date"
              className="mc-input"
              value={config.dateFrom}
              onChange={(e) => onPatchConfig({ dateFrom: e.target.value })}
            />
          </label>
          <label className="mc-field">
            <span>To Date</span>
            <input
              type="date"
              className="mc-input"
              value={config.dateTo}
              onChange={(e) => onPatchConfig({ dateTo: e.target.value })}
            />
          </label>
        </div>

        <label className="mc-field">
          <span>Return Scaling Basis</span>
          <select
            className="mc-select"
            value={config.normalization}
            onChange={(e) => onPatchConfig({ normalization: e.target.value })}
          >
            <option value="r-prefer">R-Multiple (fallback to $ risk)</option>
            <option value="r-only">Strict Explicit R Only</option>
            <option value="pct-equity">Actual Account % Return</option>
          </select>
        </label>
      </div>

      {/* Sizing & Horizon */}
      <div className="mc-rail-block">
        <div className="mc-block-head">
          <span>Position Sizing & Horizon</span>
          <span className="mc-head-num">{Number(config.riskPerTradePct).toFixed(2)}%</span>
        </div>

        <div className="mc-quick-row">
          {RISK_QUICK_PICKS.map((r) => (
            <button
              key={r}
              type="button"
              className={`mc-qbtn ${Number(config.riskPerTradePct) === r ? 'on' : ''}`}
              onClick={() => onPatchConfig({ riskPerTradePct: r })}
            >
              {r}%
            </button>
          ))}
        </div>

        <div className="mc-grid-2">
          <label className="mc-field">
            <span>Custom Risk %</span>
            <input
              type="number"
              min="0.05"
              max="25"
              step="0.05"
              className="mc-input"
              value={config.riskPerTradePct}
              onChange={(e) =>
                onPatchConfig({ riskPerTradePct: Math.max(0.05, Math.min(25, Number(e.target.value) || 0.25)) })
              }
            />
          </label>

          <label className="mc-field">
            <span>Starting Capital $</span>
            <input
              type="number"
              min="100"
              step="1000"
              className="mc-input"
              value={config.initialBalance}
              onChange={(e) =>
                onPatchConfig({ initialBalance: Math.max(100, Number(e.target.value) || 1000) })
              }
            />
          </label>
        </div>

        <div className="mc-grid-2">
          <label className="mc-field">
            <span>Compounding</span>
            <select
              className="mc-select"
              value={config.compounding}
              onChange={(e) => onPatchConfig({ compounding: e.target.value })}
            >
              <option value="fractional">% Current Equity</option>
              <option value="fixed-initial">% Initial Balance</option>
            </select>
          </label>

          <label className="mc-field">
            <span>Horizon (Trades)</span>
            <input
              type="number"
              min="10"
              max="500"
              step="5"
              className="mc-input"
              value={config.horizonTrades}
              onChange={(e) =>
                onPatchConfig({ horizonTrades: Math.max(10, Math.min(500, Math.round(Number(e.target.value) || 100))) })
              }
            />
          </label>
        </div>

        <div className="mc-grid-2">
          <label className="mc-field">
            <span>Ruin Threshold %</span>
            <input
              type="number"
              min="1"
              max="95"
              step="1"
              className="mc-input"
              value={config.ruinThresholdPct}
              onChange={(e) =>
                onPatchConfig({ ruinThresholdPct: Math.max(1, Math.min(95, Number(e.target.value) || 20)) })
              }
            />
          </label>

          {config.mode === 'personal' ? (
            <label className="mc-field">
              <span>Goal Target %</span>
              <input
                type="number"
                min="1"
                max="500"
                step="1"
                className="mc-input"
                value={config.personalTargetPct}
                onChange={(e) =>
                  onPatchConfig({ personalTargetPct: Math.max(1, Math.min(500, Number(e.target.value) || 20)) })
                }
              />
            </label>
          ) : (
            <label className="mc-field">
              <span>Trades / Day</span>
              <select
                className="mc-select"
                value={config.tradesPerDayMode === 'custom' ? String(config.customTradesPerDay) : 'empirical'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'empirical') {
                    onPatchConfig({ tradesPerDayMode: 'empirical' });
                  } else {
                    onPatchConfig({ tradesPerDayMode: 'custom', customTradesPerDay: Number(val) });
                  }
                }}
              >
                <option value="empirical">Journal Avg ({poolStats.avgTradesPerDay}/day)</option>
                {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                  <option key={n} value={String(n)}>
                    Fixed {n}/day
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="mc-field">
          <span>Simulated Paths per Risk Tier</span>
          <div className="sg mc-sg-full" role="group" aria-label="Simulation count">
            {SIM_COUNTS.map((c) => (
              <button
                key={c}
                type="button"
                className={Number(config.simulations) === c ? 'on' : ''}
                onClick={() => onPatchConfig({ simulations: c })}
              >
                {c.toLocaleString()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Prop Firm Challenge Evaluator Rules */}
      {config.mode === 'prop' && (
        <div className="mc-rail-block">
          <div className="mc-block-head">
            <span>Prop Challenge Rules</span>
            <span className="mc-head-num">{isCustomProp ? 'Custom' : selectedFirm?.name}</span>
          </div>

          <label className="mc-field">
            <span>Firm Template</span>
            <select
              className="mc-select"
              value={config.firmId}
              onChange={(e) => {
                const nextFirm = firms.find((f) => f.id === e.target.value);
                const nextPlan = nextFirm?.plans[0];
                const nextTier = nextPlan?.tiers[Math.min((nextPlan.tiers?.length || 1) - 1, 2)] || nextPlan?.tiers[0];
                if (nextFirm && nextPlan && nextTier) {
                  onSelectPropTemplate(nextFirm.id, nextPlan.id, nextTier.size);
                }
              }}
            >
              {firms.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.type})
                </option>
              ))}
            </select>
          </label>

          <div className="mc-grid-2">
            <label className="mc-field">
              <span>Program</span>
              <select
                className="mc-select"
                value={selectedPlan?.id || ''}
                onChange={(e) => {
                  const nextPlan = selectedFirm?.plans.find((p) => p.id === e.target.value);
                  const nextTier = nextPlan?.tiers.find((t) => t.size === config.tierSize) || nextPlan?.tiers[0];
                  if (selectedFirm && nextPlan && nextTier) {
                    onSelectPropTemplate(selectedFirm.id, nextPlan.id, nextTier.size);
                  }
                }}
              >
                {(selectedFirm?.plans || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="mc-field">
              <span>Account Tier</span>
              <select
                className="mc-select"
                value={config.tierSize}
                onChange={(e) =>
                  onSelectPropTemplate(selectedFirm.id, selectedPlan.id, Number(e.target.value))
                }
              >
                {availableTiers.map((t) => (
                  <option key={t.size} value={t.size}>
                    ${Number(t.size).toLocaleString()}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mc-grid-2">
            <label className="mc-field">
              <span>Phase 1 Target %</span>
              <input
                type="number"
                min="0.5"
                max="50"
                step="0.5"
                className="mc-input"
                value={config.propRules.phase1TargetPct}
                onChange={(e) =>
                  onPatchPropRules({ phase1TargetPct: Math.max(0.5, Number(e.target.value) || 8) })
                }
              />
            </label>

            <label className="mc-field">
              <span>
                Phase 2
                <input
                  type="checkbox"
                  checked={!!config.propRules.hasPhase2}
                  onChange={(e) => onPatchPropRules({ hasPhase2: e.target.checked })}
                  className="mc-inline-check"
                  title="Enable 2-step evaluation"
                />
              </span>
              <input
                type="number"
                min="0.5"
                max="50"
                step="0.5"
                className="mc-input"
                disabled={!config.propRules.hasPhase2}
                value={config.propRules.phase2TargetPct}
                onChange={(e) =>
                  onPatchPropRules({ phase2TargetPct: Math.max(0.5, Number(e.target.value) || 5) })
                }
              />
            </label>
          </div>

          <div className="mc-grid-2">
            <label className="mc-field">
              <span>
                Daily Limit %
                <input
                  type="checkbox"
                  checked={!!config.propRules.hasDailyLimit}
                  onChange={(e) => onPatchPropRules({ hasDailyLimit: e.target.checked })}
                  className="mc-inline-check"
                  title="Enforce Daily Loss Limit"
                />
              </span>
              <input
                type="number"
                min="0.25"
                max="30"
                step="0.25"
                className="mc-input"
                disabled={!config.propRules.hasDailyLimit}
                value={config.propRules.dailyLossLimitPct}
                onChange={(e) =>
                  onPatchPropRules({ dailyLossLimitPct: Math.max(0.25, Number(e.target.value) || 5) })
                }
              />
            </label>

            <label className="mc-field">
              <span>Max Drawdown %</span>
              <input
                type="number"
                min="1"
                max="50"
                step="0.5"
                className="mc-input"
                value={config.propRules.maxDrawdownPct}
                onChange={(e) =>
                  onPatchPropRules({ maxDrawdownPct: Math.max(1, Number(e.target.value) || 10) })
                }
              />
            </label>
          </div>

          <div className="mc-grid-2">
            <label className="mc-field">
              <span>Drawdown Type</span>
              <select
                className="mc-select"
                value={config.propRules.drawdownType}
                onChange={(e) => onPatchPropRules({ drawdownType: e.target.value })}
              >
                <option value="static">Static</option>
                <option value="eod-trailing">EOD Trailing</option>
                <option value="intraday-trailing">Intraday Trailing</option>
              </select>
            </label>

            <label className="mc-field">
              <span>Min Days / Phase</span>
              <input
                type="number"
                min="0"
                max="30"
                step="1"
                className="mc-input"
                value={config.propRules.minDaysPerPhase}
                onChange={(e) =>
                  onPatchPropRules({ minDaysPerPhase: Math.max(0, Math.round(Number(e.target.value) || 0)) })
                }
              />
            </label>
          </div>

          <div className="mc-grid-2">
            <label className="mc-field">
              <span>Consistency Cap %</span>
              <input
                type="number"
                min="10"
                max="100"
                step="5"
                className="mc-input"
                value={config.propRules.consistencyLimitPct ?? 30}
                onChange={(e) =>
                  onPatchPropRules({ consistencyLimitPct: Math.max(10, Math.min(100, Number(e.target.value) || 30)) })
                }
              />
            </label>

            <label className="mc-field">
              <span>Payout Cycle (Days)</span>
              <input
                type="number"
                min="5"
                max="60"
                step="1"
                className="mc-input"
                value={config.propRules.payoutFrequencyDays ?? 14}
                onChange={(e) =>
                  onPatchPropRules({ payoutFrequencyDays: Math.max(5, Math.min(60, Math.round(Number(e.target.value) || 14))) })
                }
              />
            </label>
          </div>
        </div>
      )}

      {/* Reproducibility Seed */}
      <div className="mc-rail-block">
        <div className="mc-block-head">
          <span>PRNG Seed</span>
          <button
            type="button"
            className="mc-link-btn"
            onClick={() => onPatchConfig({ lockSeed: !config.lockSeed })}
          >
            {config.lockSeed ? <Lock size={11} /> : <Unlock size={11} />}
            <span>{config.lockSeed ? 'Locked' : 'Random'}</span>
          </button>
        </div>

        <div className="mc-seed-row">
          <input
            type="number"
            className="mc-input"
            value={config.seed ?? ''}
            disabled={!config.lockSeed}
            onChange={(e) => onPatchConfig({ seed: Number(e.target.value) || 1 })}
            aria-label="Simulation seed"
          />
          <button
            type="button"
            className="mc-icon-btn"
            onClick={onRerollSeed}
            title="Generate new random seed and rerun"
            aria-label="Re-roll seed"
          >
            <Dices size={14} />
          </button>
        </div>
      </div>
    </aside>
  );
}
