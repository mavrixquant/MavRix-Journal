import { fmtPct } from '@/features/dashboard/components/viz/format';
import { Empty, fmtDuration, fmtPF } from './Card';

function Row({ label, value, tone, hint }) {
  return (
    <div className="ax-kv" title={hint}>
      <span>{label}</span>
      <b className={tone || ''}>{value}</b>
    </div>
  );
}

export function WinnersLosers({ stats, fmt }) {
  const largestWin = stats.wins.length ? Math.max(...stats.wins.map((o) => o.score)) : null;
  const largestLoss = stats.losses.length ? Math.min(...stats.losses.map((o) => o.score)) : null;
  return (
    <div className="ax-split">
      <div className="ax-split-col">
        <h4 className="pos">Winners</h4>
        <Row label="Trades" value={stats.wins.length} />
        <Row label="Gross" value={fmt(stats.winSum)} tone="pos" />
        <Row label="Average" value={fmt(stats.avgWin)} tone="pos" />
        <Row label="Largest" value={largestWin == null ? '-' : fmt(largestWin)} tone="pos" />
        <Row label="Average hold" value={fmtDuration(stats.avgWinDuration)} />
      </div>
      <div className="ax-split-col">
        <h4 className="neg">Losers</h4>
        <Row label="Trades" value={stats.losses.length} />
        <Row label="Gross" value={fmt(stats.lossSum)} tone="neg" />
        <Row label="Average" value={fmt(stats.avgLoss)} tone="neg" />
        <Row label="Largest" value={largestLoss == null ? '-' : fmt(largestLoss)} tone="neg" />
        <Row label="Average hold" value={fmtDuration(stats.avgLossDuration)} />
      </div>
    </div>
  );
}

export function RiskMetrics({ stats }) {
  const f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '-');
  return (
    <div className="ax-kvlist">
      <Row label="Sharpe (per trade)" value={f(stats.sharpe)} hint="Mean result divided by standard deviation of results" />
      <Row label="Sortino (per trade)" value={f(stats.sortino)} hint="Like Sharpe, but only counts downside deviation" />
      <Row label="Calmar" value={f(stats.calmar)} hint="Net result divided by max drawdown" />
      <Row label="Profit factor" value={fmtPF(stats.profitFactor)} />
      <Row label="Kelly fraction" value={fmtPct(stats.kelly * 100, 1)} hint="Theoretical optimal risk fraction. Most traders use a fraction of this." />
      <Row label="Std. deviation" value={f(stats.stdR)} />
    </div>
  );
}

function Sample({ label, s, fmt }) {
  return (
    <div className="ax-sample-box">
      <span className="ax-sample-label">{label}</span>
      {s.n ? (
        <>
          <b>{fmtPct(s.winRate, 0)} win</b>
          <em>{s.n} trades, {fmt(s.expectancy)} each</em>
        </>
      ) : (
        <em>No trades</em>
      )}
    </div>
  );
}

/** What happens to your next trade after a win, after a loss, and on busy days. */
export function BehaviorPanel({ behavior, stats, fmt }) {
  const { afterWin, afterLoss, dayRows, currentStreak } = behavior;
  const drop = afterWin.n >= 5 && afterLoss.n >= 5 ? afterWin.winRate - afterLoss.winRate : null;
  const maxAbs = Math.max(1e-9, ...dayRows.map((r) => Math.abs(r.expectancy)));

  return (
    <div className="ax-behavior">
      <div className="ax-pair">
        <Sample label="Next trade after a win" s={afterWin} fmt={fmt} />
        <Sample label="Next trade after a loss" s={afterLoss} fmt={fmt} />
      </div>
      {drop != null && Math.abs(drop) >= 8 && (
        <p className={`ax-note ${drop > 0 ? 'neg' : 'pos'}`}>
          {drop > 0
            ? `Win rate drops ${drop.toFixed(0)} points after a loss. This can point to revenge trading or tilt.`
            : `Win rate rises ${Math.abs(drop).toFixed(0)} points after a loss. You reset well.`}
        </p>
      )}

      <h4 className="ax-sub">Result by trades taken in a day</h4>
      {dayRows.length === 0 ? (
        <Empty title="No data" />
      ) : (
        <div className="ax-bars">
          {dayRows.map((r) => (
            <div key={r.key} className="ax-bar-row">
              <span className="ax-bar-name">{r.key}</span>
              <i className="ax-bar-track">
                <b
                  className={r.expectancy >= 0 ? 'pos' : 'neg'}
                  style={{ width: `${Math.max(2, (Math.abs(r.expectancy) / maxAbs) * 100)}%` }}
                />
              </i>
              <span className={`ax-bar-val ${r.expectancy >= 0 ? 'pos' : 'neg'}`}>{fmt(r.expectancy)}</span>
              <span className="ax-bar-n">{r.n}</span>
            </div>
          ))}
          <p className="ax-foot">Average per trade, grouped by how many trades you took that day.</p>
        </div>
      )}

      {currentStreak.type && (
        <Row
          label="Current streak"
          value={`${currentStreak.n} ${currentStreak.type === 'win' ? 'wins' : 'losses'}`}
          tone={currentStreak.type === 'win' ? 'pos' : 'neg'}
        />
      )}
      <Row label="Trading days" value={behavior.tradingDays} />
      <Row label="Trades per day" value={(stats.n / Math.max(1, behavior.tradingDays)).toFixed(1)} />
    </div>
  );
}

export function ExecutionScorePanel({ behavior, fmt }) {
  const { scoreRows = [], avgScore, scoredCount } = behavior;
  if (!scoreRows.length) {
    return (
      <Empty title="No execution scores yet">
        Rate trades 1–5 when logging or editing trades to compare discipline vs performance.
      </Empty>
    );
  }
  const maxAbs = Math.max(1e-9, ...scoreRows.map((r) => Math.abs(r.total)));

  return (
    <div className="ax-behavior">
      <div className="ax-pair" style={{ marginBottom: 14 }}>
        <div className="ax-sample-box">
          <span className="ax-sample-label">Average discipline score</span>
          <b>{avgScore != null ? `${avgScore.toFixed(2)} / 5` : '—'}</b>
          <em>{scoredCount} rated {scoredCount === 1 ? 'trade' : 'trades'}</em>
        </div>
        <div className="ax-sample-box">
          <span className="ax-sample-label">Best score tier</span>
          {(() => {
            const best = [...scoreRows].sort((a, b) => b.total - a.total)[0];
            return best ? (
              <>
                <b>{best.key} · {best.label}</b>
                <em>{fmt(best.total)} net ({fmtPct(best.winRate, 0)} win)</em>
              </>
            ) : (
              <em>—</em>
            );
          })()}
        </div>
      </div>

      <div className="ax-bars">
        {scoreRows.map((r) => (
          <div key={r.key} className="ax-bar-row is-wide">
            <span className="ax-bar-name">{r.key} · {r.label}</span>
            <i className="ax-bar-track">
              <b
                className={r.total >= 0 ? 'pos' : 'neg'}
                style={{ width: `${Math.max(2, (Math.abs(r.total) / maxAbs) * 100)}%` }}
              />
            </i>
            <span className={`ax-bar-val ${r.total >= 0 ? 'pos' : 'neg'}`}>{fmt(r.total)}</span>
            <span className="ax-bar-pct">{fmtPct(r.winRate, 0)}</span>
            <span className="ax-bar-n">{r.n}</span>
          </div>
        ))}
        <p className="ax-foot">Net result, win rate, and trade count per 1–5 execution score.</p>
      </div>
    </div>
  );
}

export function BehaviorTagsPanel({ behavior, fmt }) {
  const { tagRows = [] } = behavior;
  if (!tagRows.length) {
    return (
      <Empty title="No behavior tags yet">
        Tag positive habits or mistakes like FOMO, Early Exit, or Revenge Trade to quantify their cost.
      </Empty>
    );
  }
  const maxAbs = Math.max(1e-9, ...tagRows.map((r) => Math.abs(r.total)));

  return (
    <div className="ax-bars">
      {tagRows.map((r) => (
        <div key={r.id} className="ax-bar-row is-wide">
          <span className={`ax-bar-name is-${r.tone}`}>{r.label}</span>
          <i className="ax-bar-track">
            <b
              className={r.total >= 0 ? 'pos' : 'neg'}
              style={{ width: `${Math.max(2, (Math.abs(r.total) / maxAbs) * 100)}%` }}
            />
          </i>
          <span className={`ax-bar-val ${r.total >= 0 ? 'pos' : 'neg'}`}>{fmt(r.total)}</span>
          <span className="ax-bar-pct">{fmtPct(r.winRate, 0)}</span>
          <span className="ax-bar-n">{r.n}</span>
        </div>
      ))}
      <p className="ax-foot">
        Sorted from largest cost to strongest gain across tagged habits and mistakes.
      </p>
    </div>
  );
}

export function PreparationPanel({ behavior, fmt }) {
  const { prepRows = [] } = behavior;
  if (!prepRows.length) {
    return (
      <Empty title="No checklist correlation yet">
        Complete your Daily Notebook pre-market checklist on trading days to see how preparation impacts P&amp;L and win rate.
      </Empty>
    );
  }
  const maxAbs = Math.max(1e-9, ...prepRows.map((r) => Math.abs(r.expectancy)));
  const complete = prepRows.find((r) => r.key === '100% Complete');
  const skipped = prepRows.find((r) => r.key === 'No Checklist');
  const delta = complete && skipped ? complete.winRate - skipped.winRate : null;

  return (
    <div className="ax-behavior">
      {delta != null && Math.abs(delta) >= 5 && (
        <p className={`ax-note ${delta >= 0 ? 'pos' : 'neg'}`} style={{ marginTop: 0, marginBottom: 12 }}>
          {delta >= 0
            ? `Win rate is ${delta.toFixed(0)} points higher on days with a 100% completed pre-market checklist.`
            : `Win rate is ${Math.abs(delta).toFixed(0)} points lower on 100% checklist days in this sample.`}
        </p>
      )}
      <div className="ax-bars">
        {prepRows.map((r) => (
          <div key={r.key} className="ax-bar-row is-wide">
            <span className="ax-bar-name">{r.key}</span>
            <i className="ax-bar-track">
              <b
                className={r.expectancy >= 0 ? 'pos' : 'neg'}
                style={{ width: `${Math.max(2, (Math.abs(r.expectancy) / maxAbs) * 100)}%` }}
              />
            </i>
            <span className={`ax-bar-val ${r.expectancy >= 0 ? 'pos' : 'neg'}`}>{fmt(r.expectancy)}</span>
            <span className="ax-bar-pct">{fmtPct(r.winRate, 0)}</span>
            <span className="ax-bar-n" title={`${r.days} days · ${r.n} trades`}>{r.n}</span>
          </div>
        ))}
        <p className="ax-foot">
          Expectancy per trade, win rate, and trade count grouped by Daily Notebook checklist completion.
        </p>
      </div>
    </div>
  );
}

export function CustomTagsPanel({ behavior, fmt }) {
  const { customTagRows = [] } = behavior;
  if (!customTagRows.length) {
    return (
      <Empty title="No custom tags yet">
        Create custom setup, mistake, or market-condition tags when logging or reviewing trades.
      </Empty>
    );
  }
  const maxAbs = Math.max(1e-9, ...customTagRows.map((r) => Math.abs(r.total)));

  return (
    <div className="ax-bars">
      {customTagRows.map((r) => (
        <div key={r.id} className="ax-bar-row is-wide">
          <span
            className="ax-bar-name"
            style={r.color ? { color: r.color } : undefined}
          >
            {r.label}
          </span>
          <i className="ax-bar-track">
            <b
              className={r.total >= 0 ? 'pos' : 'neg'}
              style={{ width: `${Math.max(2, (Math.abs(r.total) / maxAbs) * 100)}%` }}
            />
          </i>
          <span className={`ax-bar-val ${r.total >= 0 ? 'pos' : 'neg'}`}>{fmt(r.total)}</span>
          <span className="ax-bar-pct">{fmtPct(r.winRate, 0)}</span>
          <span className="ax-bar-n">{r.n}</span>
        </div>
      ))}
      <p className="ax-foot">
        Net result, win rate, and trade count across your personal setup and condition tags.
      </p>
    </div>
  );
}

