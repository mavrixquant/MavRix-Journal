export default function DistributionCharts({ tier, mode, propSpec, ruinThresholdPct }) {
  if (!tier) return null;

  const ddBins = tier.ddHistogram || [];
  const streakBins = tier.streakHistogram || [];
  const maxDdPctOfPaths = Math.max(1, ...ddBins.map((b) => b.pctOfPaths));
  const maxStreakPctOfPaths = Math.max(1, ...streakBins.map((b) => b.pctOfPaths));

  const thresholdPct = mode === 'prop' && propSpec ? propSpec.maxDrawdownPct : ruinThresholdPct;
  const br = tier.breachReasons || { dailyLossPct: 0, maxDrawdownPct: 0, horizonExpiredPct: 0 };

  return (
    <div className="mc-dist-stack">
      {mode === 'prop' && (
        <section className="ax-card mc-card">
          <header className="ax-card-head">
            <div className="mc-card-title-group">
              <span className="ax-card-title">Prop Evaluation Outcome Breakdown</span>
              <span className="mc-card-meta">
                Phase 1 pass rate: <b>{tier.phase1PassPct.toFixed(1)}%</b> · Full pass rate: <b className="pos">{tier.targetPassPct.toFixed(1)}%</b>
              </span>
            </div>
          </header>
          <div className="ax-card-body">
            <div className="mc-outcome-bar" aria-label="Prop evaluation outcome distribution">
              {tier.targetPassPct > 0 && (
                <div
                  className="mc-ob-seg is-pass"
                  style={{ width: `${tier.targetPassPct}%` }}
                  title={`Passed: ${tier.targetPassPct.toFixed(1)}%`}
                />
              )}
              {br.dailyLossPct > 0 && (
                <div
                  className="mc-ob-seg is-daily"
                  style={{ width: `${br.dailyLossPct}%` }}
                  title={`Daily Loss Limit Breach: ${br.dailyLossPct.toFixed(1)}%`}
                />
              )}
              {br.maxDrawdownPct > 0 && (
                <div
                  className="mc-ob-seg is-dd"
                  style={{ width: `${br.maxDrawdownPct}%` }}
                  title={`Max Drawdown Breach: ${br.maxDrawdownPct.toFixed(1)}%`}
                />
              )}
              {br.horizonExpiredPct > 0 && (
                <div
                  className="mc-ob-seg is-time"
                  style={{ width: `${br.horizonExpiredPct}%` }}
                  title={`Horizon Expired Unfinished: ${br.horizonExpiredPct.toFixed(1)}%`}
                />
              )}
            </div>

            <div className="mc-outcome-legend">
              <div className="mc-leg-item">
                <span className="mc-leg-swatch is-pass" />
                <span>Passed Challenge</span>
                <b className="pos">{tier.targetPassPct.toFixed(1)}%</b>
              </div>
              <div className="mc-leg-item">
                <span className="mc-leg-swatch is-daily" />
                <span>Daily Loss Breach</span>
                <b>{br.dailyLossPct.toFixed(1)}%</b>
              </div>
              <div className="mc-leg-item">
                <span className="mc-leg-swatch is-dd" />
                <span>Max / Trailing DD Breach</span>
                <b className="neg">{br.maxDrawdownPct.toFixed(1)}%</b>
              </div>
              <div className="mc-leg-item">
                <span className="mc-leg-swatch is-time" />
                <span>Target Not Reached in {tier.horizonTrades} Trades</span>
                <b>{br.horizonExpiredPct.toFixed(1)}%</b>
              </div>
            </div>
          </div>
        </section>
      )}

      <div className="ax-grid c2">
        <section className="ax-card mc-card">
          <header className="ax-card-head">
            <div className="mc-card-title-group">
              <span className="ax-card-title">Worst Drawdown Distribution</span>
              <span className="mc-card-meta">
                Median <b>{tier.medianMaxDdPct.toFixed(1)}%</b> · P95 tail <b className="neg">{tier.p95MaxDdPct.toFixed(1)}%</b> · Breach line {thresholdPct}%
              </span>
            </div>
          </header>
          <div className="ax-card-body mc-hist-body">
            {ddBins.length === 0 ? (
              <div className="pc-empty"><b>No drawdown data</b></div>
            ) : (
              <div className="mc-hist">
                <div className="mc-hist-bars">
                  {ddBins.map((b) => (
                    <div
                      key={b.label}
                      className="mc-hist-col"
                      title={`${b.label} max drawdown: ${b.pctOfPaths}% of simulations (${b.count} paths)`}
                    >
                      <span className="mc-hist-pct">
                        {b.pctOfPaths >= 1 ? `${Math.round(b.pctOfPaths)}%` : b.count > 0 ? '<1%' : ''}
                      </span>
                      <div className="mc-hist-track">
                        <span
                          className={`mc-hist-fill ${b.exceedsThreshold ? 'is-loss' : 'is-safe'}`}
                          style={{ height: `${Math.max(b.count > 0 ? 4 : 0, (b.pctOfPaths / maxDdPctOfPaths) * 100)}%` }}
                        />
                      </div>
                      <span className="mc-hist-lbl">{b.shortLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="ax-card mc-card">
          <header className="ax-card-head">
            <div className="mc-card-title-group">
              <span className="ax-card-title">Longest Losing Streak Distribution</span>
              <span className="mc-card-meta">
                Median <b>{tier.medianMaxLoseStreak}</b> · P95 worst <b className="neg">{tier.p95MaxLoseStreak} consecutive losses</b>
              </span>
            </div>
          </header>
          <div className="ax-card-body mc-hist-body">
            {streakBins.length === 0 ? (
              <div className="pc-empty"><b>No streak data</b></div>
            ) : (
              <div className="mc-hist">
                <div className="mc-hist-bars">
                  {streakBins.map((b) => (
                    <div
                      key={b.streakLabel}
                      className="mc-hist-col"
                      title={`${b.streakLabel} consecutive losses: ${b.pctOfPaths}% of simulations (${b.count} paths)`}
                    >
                      <span className="mc-hist-pct">
                        {b.pctOfPaths >= 1 ? `${Math.round(b.pctOfPaths)}%` : b.count > 0 ? '<1%' : ''}
                      </span>
                      <div className="mc-hist-track">
                        <span
                          className={`mc-hist-fill ${b.streakNum >= tier.p95MaxLoseStreak ? 'is-loss' : 'is-neutral'}`}
                          style={{ height: `${Math.max(b.count > 0 ? 4 : 0, (b.pctOfPaths / maxStreakPctOfPaths) * 100)}%` }}
                        />
                      </div>
                      <span className="mc-hist-lbl">{b.streakLabel}L</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
