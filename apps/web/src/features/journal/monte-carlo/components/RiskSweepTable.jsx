function fmtMoney(val) {
  return (Number(val) || 0).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

export default function RiskSweepTable({
  tiers,
  inspectedRiskPct,
  recommendedRiskPct,
  primaryRiskPct,
  halfKellyPct,
  mode,
  onSelectRisk,
}) {
  if (!tiers || tiers.length === 0) return null;

  return (
    <section className="ax-card mc-card">
      <header className="ax-card-head">
        <div className="mc-card-title-group">
          <span className="ax-card-title">Risk-Per-Trade Sensitivity Matrix</span>
          <span className="mc-card-meta">
            Half-Kelly reference: <b>{halfKellyPct > 0 ? `${halfKellyPct.toFixed(2)}%` : '0.00% (No edge)'}</b> · Optimal tested: <b>{recommendedRiskPct}%</b>
          </span>
        </div>
        <span className="mc-card-hint">Click any row to inspect trajectories</span>
      </header>

      <div className="ax-card-body is-flush mc-table-scroll">
        <table className="mc-table">
          <thead>
            <tr>
              <th>Risk / Trade</th>
              <th className="r">Median Equity</th>
              <th className="r">Median Return</th>
              <th className="r">Risk of Ruin</th>
              <th className="r">P95 Max DD</th>
              <th className="r">P95 Streak</th>
              <th className="r">{mode === 'prop' ? 'Prop Pass %' : 'Target Hit %'}</th>
              {mode === 'prop' && <th className="r">Daily / DD Breach</th>}
            </tr>
          </thead>
          <tbody>
            {tiers.map((row) => {
              const isSelected = Number(row.riskPct) === Number(inspectedRiskPct);
              const isOptimal = Number(row.riskPct) === Number(recommendedRiskPct);
              const isPrimary = Number(row.riskPct) === Number(primaryRiskPct);

              const ruinTone =
                row.riskOfRuinPct >= 15
                  ? 'neg'
                  : row.riskOfRuinPct <= 2
                    ? 'pos'
                    : 'warn';

              const passTone =
                row.targetPassPct >= 50
                  ? 'pos'
                  : row.targetPassPct < 15
                    ? 'neg'
                    : '';

              return (
                <tr
                  key={row.riskPct}
                  onClick={() => onSelectRisk(row.riskPct)}
                  className={`mc-row ${isSelected ? 'is-selected' : ''}`}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectRisk(row.riskPct);
                    }
                  }}
                >
                  <td>
                    <div className="mc-risk-cell">
                      <span className="mc-risk-val">{Number(row.riskPct).toFixed(2)}%</span>
                      {isOptimal && <span className="mc-tag-inline is-opt">Best</span>}
                      {isPrimary && !isOptimal && <span className="mc-tag-inline">Active</span>}
                    </div>
                  </td>
                  <td className="r">{fmtMoney(row.medianFinalEquity)}</td>
                  <td className={`r ${row.medianReturnPct >= 0 ? 'pos' : 'neg'}`}>
                    {row.medianReturnPct >= 0 ? '+' : ''}
                    {row.medianReturnPct.toFixed(1)}%
                  </td>
                  <td className={`r ${ruinTone}`}>{row.riskOfRuinPct.toFixed(1)}%</td>
                  <td className="r">{row.p95MaxDdPct.toFixed(1)}%</td>
                  <td className="r">{row.p95MaxLoseStreak} losses</td>
                  <td className={`r ${passTone}`}>{row.targetPassPct.toFixed(1)}%</td>
                  {mode === 'prop' && (
                    <td className="r mc-muted">
                      {row.breachReasons.dailyLossPct.toFixed(0)}% / {row.breachReasons.maxDrawdownPct.toFixed(0)}%
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
