import { useMemo, useState } from 'react';

import BarsChart from '@/features/dashboard/components/viz/BarsChart';
import EquityDrawdownChart from '@/features/dashboard/components/viz/EquityDrawdownChart';
import { longDate, shortDate } from '@/features/dashboard/components/viz/format';

import {
  DOW_ORDER,
  SESSION_ORDER,
  buildDaily,
  buildExecutionDiagnostics,
  buildHeatmap,
  buildHistogram,
  groupRows,
  hourLabel,
} from '../lib/analysis';
import { Card, Empty, Seg } from './Card';
import { EdgeExplorer, Histogram, HourHeatmap } from './Explore';
import {
  BehaviorPanel,
  BehaviorTagsPanel,
  CustomTagsPanel,
  ExecutionScorePanel,
  PreparationPanel,
  RiskMetrics,
  WinnersLosers,
} from './Risk';
import TradesTable from './TradesTable';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (key) => {
  const [y, m] = key.split('-');
  return `${MONTHS[Number(m) - 1] || m} ${String(y).slice(2)}`;
};

const toItems = (rows) =>
  rows.map((r) => ({
    label: r.key,
    value: r.total,
    sub: `${r.n} ${r.n === 1 ? 'trade' : 'trades'}, ${Math.round(r.winRate)}% win`,
  }));

const RANGES = [
  { value: 'all', label: 'All' },
  { value: 100, label: '100' },
  { value: 50, label: '50' },
  { value: 20, label: '20' },
];

export function OverviewTab({ stats, outcomes, isMoney }) {
  const [range, setRange] = useState('all');

  const monthly = useMemo(() => {
    const map = new Map();
    outcomes.forEach((o) => {
      const k = o.date?.slice(0, 7);
      if (!k) return;
      if (!map.has(k)) map.set(k, { total: 0, n: 0, wins: 0 });
      const e = map.get(k);
      e.total += Number(o.score) || 0;
      e.n += 1;
      if (o.result === 'win') e.wins += 1;
    });
    return [...map.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, e]) => ({
        label: monthLabel(k),
        value: e.total,
        sub: `${e.n} trades, ${Math.round((e.wins / e.n) * 100)}% win`,
      }));
  }, [outcomes]);

  const daily = useMemo(
    () =>
      buildDaily(outcomes)
        .slice(-60)
        .map((d) => ({
          label: shortDate(d.date),
          title: longDate(d.date),
          value: d.total,
          sub: `${d.n} ${d.n === 1 ? 'trade' : 'trades'}`,
        })),
    [outcomes]
  );

  const bins = useMemo(() => buildHistogram(outcomes.map((o) => o.score)), [outcomes]);

  return (
    <div className="ax-stack">
      <Card
        title="Equity and drawdown"
        note={isMoney ? 'Cumulative net' : 'Cumulative R'}
        height={380}
        right={<Seg value={range} options={RANGES} onChange={setRange} label="Trades shown" />}
      >
        <EquityDrawdownChart equity={stats.equity} isMoney={isMoney} range={range} />
      </Card>

      <div className="ax-grid c2">
        <Card title="Monthly result" height={290}>
          <BarsChart items={monthly} isMoney={isMoney} />
        </Card>
        <Card
          title="Distribution of results"
          note="How trades are spread"
          height={290}
        >
          <Histogram bins={bins} isMoney={isMoney} />
        </Card>
      </div>

      <Card title="Daily result" note="Last 60 trading days" height={260}>
        <BarsChart items={daily} isMoney={isMoney} />
      </Card>
    </div>
  );
}

export function TimeTab({ outcomes, isMoney, fmt }) {
  const heatmap = useMemo(() => buildHeatmap(outcomes), [outcomes]);
  const session = useMemo(
    () => toItems(groupRows(outcomes, (o) => o.session, { order: SESSION_ORDER })),
    [outcomes]
  );
  const dow = useMemo(
    () => toItems(groupRows(outcomes, (o) => o.dowName, { order: DOW_ORDER })),
    [outcomes]
  );
  const hour = useMemo(
    () => toItems(groupRows(outcomes, (o) => hourLabel(o.entryMinutes), { natural: true })),
    [outcomes]
  );

  return (
    <div className="ax-stack">
      <Card title="When you make and lose money" note="Day of week by entry hour">
        <HourHeatmap heatmap={heatmap} isMoney={isMoney} fmt={fmt} />
      </Card>
      <div className="ax-grid c2">
        <Card title="By session" height={280}>
          <BarsChart items={session} isMoney={isMoney} />
        </Card>
        <Card title="By day of week" height={280}>
          <BarsChart items={dow} isMoney={isMoney} />
        </Card>
      </div>
      <Card title="By entry hour" height={280}>
        <BarsChart items={hour} isMoney={isMoney} />
      </Card>
    </div>
  );
}

export function ExplorerTab({ outcomes, dims, fmt }) {
  return (
    <Card title="Edge explorer" note="Pick what to slice by, then how to rank it">
      <EdgeExplorer outcomes={outcomes} dims={dims} fmt={fmt} />
    </Card>
  );
}

export function RiskTab({ stats, behavior, fmt }) {
  return (
    <div className="ax-stack">
      <div className="ax-grid c2">
        <Card title="Winners vs losers">
          <WinnersLosers stats={stats} fmt={fmt} />
        </Card>
        <Card title="Risk-adjusted metrics">
          <RiskMetrics stats={stats} />
        </Card>
      </div>
      <Card title="Behavior" note="How one trade affects the next">
        <BehaviorPanel behavior={behavior} stats={stats} fmt={fmt} />
      </Card>
      <div className="ax-grid c2">
        <Card title="Execution discipline" note="1–5 score breakdown">
          <ExecutionScorePanel behavior={behavior} fmt={fmt} />
        </Card>
        <Card title="Mistakes & habits" note="Impact by behavioral tag">
          <BehaviorTagsPanel behavior={behavior} fmt={fmt} />
        </Card>
      </div>
      <div className="ax-grid c2">
        <Card title="Preparation vs. performance" note="Pre-market checklist completion">
          <PreparationPanel behavior={behavior} fmt={fmt} />
        </Card>
        <Card title="Custom tags" note="Setup, mistake & condition tags">
          <CustomTagsPanel behavior={behavior} fmt={fmt} />
        </Card>
      </div>
    </div>
  );
}

export function TradesTab({ outcomes, fmt, strategyName, strategyById, customTagById }) {
  return (
    <Card title="Filtered trades" flush>
      <TradesTable
        outcomes={outcomes}
        fmt={fmt}
        strategyName={strategyName}
        strategyById={strategyById}
        customTagById={customTagById}
      />
    </Card>
  );
}

const fmtUsd = (v) => {
  const n = Number(v || 0);
  const abs = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? '-' : n > 0 ? '+' : ''}$${abs}`;
};

export function ExecutionTab({ outcomes, fmt }) {
  const diag = useMemo(() => buildExecutionDiagnostics(outcomes), [outcomes]);
  const { capture, stopTightness, stopDrift, commissions } = diag;

  const captureMax = Math.max(1e-9, ...capture.buckets.map((r) => Math.abs(r.total)));
  const maeMax = Math.max(1e-9, ...stopTightness.buckets.map((r) => Math.abs(r.total)));
  const driftRows = [stopDrift.unchanged, stopDrift.tightened, stopDrift.widened].filter((r) => r.n > 0);
  const driftMax = Math.max(1e-9, ...driftRows.map((r) => Math.abs(r.total)));

  return (
    <div className="ax-stack">
      <div className="ax-grid c2">
        <Card
          title="Profit capture efficiency"
          note="Realized price move ÷ MFE"
        >
          {capture.count === 0 ? (
            <Empty title="No MFE capture data yet">
              Run &quot;Enrich MFE/MAE&quot; in Trade Logs or log entry/exit prices with MFE to measure how much peak move you keep.
            </Empty>
          ) : (
            <div className="ax-behavior">
              <div className="ax-pair" style={{ marginBottom: 14 }}>
                <div className="ax-sample-box">
                  <span className="ax-sample-label">Avg MFE capture</span>
                  <b>{capture.avgCapturePct != null ? `${capture.avgCapturePct.toFixed(1)}%` : '—'}</b>
                  <em>Across {capture.count} trades with MFE</em>
                </div>
                <div className="ax-sample-box">
                  <span className="ax-sample-label">Winners MFE capture</span>
                  <b>{capture.winnersCapturePct != null ? `${capture.winnersCapturePct.toFixed(1)}%` : '—'}</b>
                  <em>Higher = leaving less profit on the table</em>
                </div>
              </div>
              <div className="ax-bars">
                {capture.buckets.map((r) => (
                  <div key={r.key} className="ax-bar-row is-wide">
                    <span className="ax-bar-name">{r.key}</span>
                    <i className="ax-bar-track">
                      <b
                        className={r.total >= 0 ? 'pos' : 'neg'}
                        style={{ width: `${Math.max(2, (Math.abs(r.total) / captureMax) * 100)}%` }}
                      />
                    </i>
                    <span className={`ax-bar-val ${r.total >= 0 ? 'pos' : 'neg'}`}>{fmt(r.total)}</span>
                    <span className="ax-bar-pct">{Math.round(r.winRate)}%</span>
                    <span className="ax-bar-n">{r.n}</span>
                  </div>
                ))}
                <p className="ax-foot">Net result, win rate, and count grouped by % of maximum favorable excursion captured.</p>
              </div>
            </div>
          )}
        </Card>

        <Card
          title="Stop tightness & drawdown heat"
          note="MAE ÷ Initial Risk"
        >
          {stopTightness.count === 0 ? (
            <Empty title="No MAE/Risk tightness data yet">
              Log Stop Loss (or SL points) alongside MAE—or run &quot;Enrich MFE/MAE&quot;—to diagnose stopped-out trades vs entry heat.
            </Empty>
          ) : (
            <div className="ax-behavior">
              <div className="ax-pair" style={{ marginBottom: 14 }}>
                <div className="ax-sample-box">
                  <span className="ax-sample-label">Avg MAE / Risk</span>
                  <b>{stopTightness.avgMaeToRiskPct != null ? `${stopTightness.avgMaeToRiskPct.toFixed(1)}%` : '—'}</b>
                  <em>Across {stopTightness.count} risk-tracked trades</em>
                </div>
                <div className="ax-sample-box">
                  <span className="ax-sample-label">Slippage sample</span>
                  <b>
                    {commissions.avgSlippagePoints != null
                      ? `${commissions.avgSlippagePoints.toFixed(2)} pts`
                      : 'Not logged'}
                  </b>
                  <em>{commissions.slippageCount} trades with slippage points</em>
                </div>
              </div>
              <div className="ax-bars">
                {stopTightness.buckets.map((r) => (
                  <div key={r.key} className="ax-bar-row is-wide">
                    <span className="ax-bar-name">{r.key}</span>
                    <i className="ax-bar-track">
                      <b
                        className={r.total >= 0 ? 'pos' : 'neg'}
                        style={{ width: `${Math.max(2, (Math.abs(r.total) / maeMax) * 100)}%` }}
                      />
                    </i>
                    <span className={`ax-bar-val ${r.total >= 0 ? 'pos' : 'neg'}`}>{fmt(r.total)}</span>
                    <span className="ax-bar-pct">{Math.round(r.winRate)}%</span>
                    <span className="ax-bar-n">{r.n}</span>
                  </div>
                ))}
                <p className="ax-foot">High &quot;Tight / Heat (&gt;75%)&quot; win rates show entries pulling near your stop before running.</p>
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="ax-grid c2">
        <Card
          title="Stop drift audit"
          note="Initial Stop Loss vs Final Stop Loss"
        >
          {stopDrift.trackedCount === 0 ? (
            <Empty title="No stop drift data yet">
              Record both &quot;Initial Stop Loss&quot; and final &quot;Stop Loss&quot; in Trade Logs to measure the cost of widening or tightening stops mid-trade.
            </Empty>
          ) : (
            <div className="ax-behavior">
              <div className="ax-pair" style={{ marginBottom: 14 }}>
                <div className="ax-sample-box">
                  <span className="ax-sample-label">Tracked trades</span>
                  <b>{stopDrift.trackedCount}</b>
                  <em>{stopDrift.movedCount} had stop moved after entry</em>
                </div>
                <div className="ax-sample-box">
                  <span className="ax-sample-label">Widened stops</span>
                  <b className={stopDrift.widened.n > 0 ? 'neg' : ''}>{stopDrift.widened.n}</b>
                  <em>
                    {stopDrift.widened.n > 0
                      ? `${fmt(stopDrift.widened.total)} net impact`
                      : 'Zero widened stops'}
                  </em>
                </div>
              </div>
              <div className="ax-bars">
                {driftRows.map((r) => (
                  <div key={r.key} className="ax-bar-row is-wide">
                    <span className="ax-bar-name">{r.key}</span>
                    <i className="ax-bar-track">
                      <b
                        className={r.total >= 0 ? 'pos' : 'neg'}
                        style={{ width: `${Math.max(2, (Math.abs(r.total) / driftMax) * 100)}%` }}
                      />
                    </i>
                    <span className={`ax-bar-val ${r.total >= 0 ? 'pos' : 'neg'}`}>{fmt(r.total)}</span>
                    <span className="ax-bar-pct">{Math.round(r.winRate)}%</span>
                    <span className="ax-bar-n">{r.n}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card
          title="Gross P&L vs commission drag"
          note="Fee impact across all filtered trades"
        >
          <div className="ax-kvlist">
            <div className="ax-kv">
              <span>Gross P&amp;L</span>
              <b className={commissions.totalGross >= 0 ? 'pos' : 'neg'}>{fmtUsd(commissions.totalGross)}</b>
            </div>
            <div className="ax-kv">
              <span>Total commissions &amp; fees</span>
              <b className={commissions.totalCommission > 0 ? 'neg' : ''}>
                {commissions.totalCommission > 0 ? `-$${commissions.totalCommission.toFixed(2)}` : '$0.00'}
              </b>
            </div>
            <div className="ax-kv">
              <span>True Net P&amp;L (after fees)</span>
              <b className={commissions.totalNet >= 0 ? 'pos' : 'neg'}>{fmtUsd(commissions.totalNet)}</b>
            </div>
            <div className="ax-kv">
              <span>Fee drag % of gross</span>
              <b>{commissions.dragPct.toFixed(1)}%</b>
            </div>
          </div>

          {commissions.bySymbol.length > 0 && (
            <>
              <h4 className="ax-sub">Commission drag by symbol</h4>
              <div className="ax-table-wrap">
                <table className="ax-table" style={{ minWidth: 420 }}>
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th className="ax-r">Trades</th>
                      <th className="ax-r">Gross</th>
                      <th className="ax-r">Fees</th>
                      <th className="ax-r">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {commissions.bySymbol.slice(0, 8).map((r) => (
                      <tr key={r.key}>
                        <td>{r.key}</td>
                        <td className="ax-r">{r.n}</td>
                        <td className={`ax-r ${r.grossPnl >= 0 ? 'pos' : 'neg'}`}>{fmtUsd(r.grossPnl)}</td>
                        <td className="ax-r">-${r.commission.toFixed(2)}</td>
                        <td className={`ax-r ${r.netPnl >= 0 ? 'pos' : 'neg'}`}>{fmtUsd(r.netPnl)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

