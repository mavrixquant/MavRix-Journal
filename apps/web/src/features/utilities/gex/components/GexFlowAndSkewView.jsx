import { useMemo, useState } from 'react';
import { ArrowUpRight, ArrowDownRight, Search, Activity } from 'lucide-react';

const fmtMoney = (n) => {
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
};

const fmtNum = (n) => (Number.isFinite(n) ? Number(n).toLocaleString('en-US') : '—');

function IvSkewChart({ ivSkew = [], spot = null, skewSummary = null }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const valid = useMemo(
    () =>
      Array.isArray(ivSkew)
        ? ivSkew
            .filter((r) => r.callIv != null || r.putIv != null)
            .sort((a, b) => a.strike - b.strike)
        : [],
    [ivSkew]
  );

  if (valid.length < 3) {
    return (
      <div className="gxp-empty-inline">
        Insufficient implied-volatility points across strikes for this snapshot.
      </div>
    );
  }

  const W = 740;
  const H = 200;
  const PL = 46;
  const PR = 18;
  const PT = 16;
  const PB = 28;
  const pw = W - PL - PR;
  const ph = H - PT - PB;

  const strikes = valid.map((r) => r.strike);
  const minS = Math.min(...strikes);
  const maxS = Math.max(...strikes);
  const sSpan = Math.max(maxS - minS, 0.01);
  const ivVals = valid.flatMap((r) => [r.callIv, r.putIv].filter((v) => v != null));
  const rawMinIv = Math.min(...ivVals);
  const rawMaxIv = Math.max(...ivVals);
  const minIv = Math.max(0, Math.floor(rawMinIv - 2));
  const maxIv = Math.max(minIv + 2, Math.ceil(rawMaxIv + 2));

  const xOf = (s) => PL + ((s - minS) / sSpan) * pw;
  const yOf = (iv) => PT + (1 - (iv - minIv) / Math.max(maxIv - minIv, 1)) * ph;

  const callPts = valid
    .filter((r) => r.callIv != null)
    .map((r) => `${xOf(r.strike).toFixed(1)},${yOf(r.callIv).toFixed(1)}`)
    .join(' ');
  const putPts = valid
    .filter((r) => r.putIv != null)
    .map((r) => `${xOf(r.strike).toFixed(1)},${yOf(r.putIv).toFixed(1)}`)
    .join(' ');

  const midIv = (minIv + maxIv) / 2;
  const hovered = hoverIdx != null ? valid[hoverIdx] : null;

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const targetS = minS + ((Math.max(PL, Math.min(W - PR, relX)) - PL) / pw) * sSpan;
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < valid.length; i++) {
      const d = Math.abs(valid[i].strike - targetS);
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
    setHoverIdx(bestI);
  };

  return (
    <div>
      <div className="gxp-readout-bar" aria-live="polite">
        <div className="gxp-readout-left">
          {hovered ? (
            <>
              <span className="gxp-mono" style={{ fontWeight: 700, color: '#EEF0F5' }}>
                Strike {hovered.strike.toLocaleString('en-US', { maximumFractionDigits: 2 })}
              </span>
              <span className="gxp-dot-sep">·</span>
              <span className="gxp-mono" style={{ color: '#F45866' }}>
                Put {hovered.putIv != null ? `${hovered.putIv}%` : '—'}
              </span>
              <span className="gxp-dot-sep">·</span>
              <span className="gxp-mono" style={{ color: '#18D49E' }}>
                Call {hovered.callIv != null ? `${hovered.callIv}%` : '—'}
              </span>
            </>
          ) : (
            <>
              <span className="gxp-leg-inline">
                <i style={{ background: '#F45866' }} /> Put IV
              </span>
              <span className="gxp-leg-inline">
                <i style={{ background: '#18D49E' }} /> Call IV
              </span>
              {skewSummary?.skew25d != null && (
                <>
                  <span className="gxp-dot-sep">·</span>
                  <span className="gxp-mono gxp-muted">
                    25Δ Skew <b style={{ color: skewSummary.skew25d >= 0 ? '#E4B45A' : '#18D49E' }}>
                      {skewSummary.skew25d >= 0 ? '+' : ''}{skewSummary.skew25d}%
                    </b>
                    {skewSummary.expiry ? ` (${skewSummary.expiry})` : ''}
                  </span>
                </>
              )}
            </>
          )}
        </div>
        <div className="gxp-readout-right">
          {skewSummary?.atmIv != null && !hovered && (
            <span className="gxp-mono gxp-muted">ATM {skewSummary.atmIv}%</span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="gxp-svg-chart"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Implied volatility skew chart"
      >
        {[minIv, midIv, maxIv].map((val, i) => {
          const y = yOf(val);
          return (
            <g key={i}>
              <line x1={PL} x2={W - PR} y1={y} y2={y} stroke="rgba(255,255,255,0.06)" />
              <text x={PL - 6} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="#647084">
                {val.toFixed(0)}%
              </text>
            </g>
          );
        })}

        {spot && spot >= minS && spot <= maxS && (
          <g pointerEvents="none">
            <line
              x1={xOf(spot)}
              x2={xOf(spot)}
              y1={PT}
              y2={H - PB}
              stroke="rgba(238,240,245,0.5)"
              strokeDasharray="3 3"
            />
            <text x={xOf(spot)} y={PT - 4} textAnchor="middle" fontSize="9" fill="#949CAB">
              Spot
            </text>
          </g>
        )}

        {putPts && (
          <polyline fill="none" stroke="#F45866" strokeWidth="2" strokeLinejoin="round" points={putPts} />
        )}
        {callPts && (
          <polyline fill="none" stroke="#18D49E" strokeWidth="2" strokeLinejoin="round" points={callPts} />
        )}

        {hovered && (
          <g pointerEvents="none">
            <line
              x1={xOf(hovered.strike)}
              x2={xOf(hovered.strike)}
              y1={PT}
              y2={H - PB}
              stroke="rgba(255,255,255,0.28)"
              strokeWidth="1"
            />
            {hovered.putIv != null && (
              <circle cx={xOf(hovered.strike)} cy={yOf(hovered.putIv)} r="4" fill="#F45866" stroke="#0F1116" strokeWidth="1.5" />
            )}
            {hovered.callIv != null && (
              <circle cx={xOf(hovered.strike)} cy={yOf(hovered.callIv)} r="4" fill="#18D49E" stroke="#0F1116" strokeWidth="1.5" />
            )}
          </g>
        )}

        {[0, Math.floor(valid.length / 2), valid.length - 1]
          .filter((idx, i, arr) => arr.indexOf(idx) === i)
          .map((idx) => {
            const r = valid[idx];
            if (!r) return null;
            return (
              <text key={idx} x={xOf(r.strike)} y={H - 8} textAnchor="middle" fontSize="9.5" fill="#8E99AB">
                {r.strike.toLocaleString('en-US', { maximumFractionDigits: 1 })}
              </text>
            );
          })}
      </svg>
    </div>
  );
}

/**
 * Delayed Options Flow & IV Skew tab view.
 * Powered exclusively by real CBOE/Yahoo ~15m delayed option chain data.
 */
export default function GexFlowAndSkewView({
  flowSignals = [],
  summary = null,
  ivSkew = [],
  sourceProvider = 'cboe_delayed',
  onJumpToStrike,
}) {
  const [sideFilter, setSideFilter] = useState('ALL');
  const [bucketFilter, setBucketFilter] = useState('ALL');
  const [minVolOi, setMinVolOi] = useState(0);
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (Array.isArray(flowSignals) ? flowSignals : []).filter((row) => {
      if (sideFilter !== 'ALL' && row.side !== sideFilter) return false;
      if (bucketFilter !== 'ALL' && row.bucket !== bucketFilter) return false;
      if (minVolOi > 0 && (Number(row.volOiRatio) || 0) < minVolOi) return false;
      if (
        q &&
        !String(row.strike).includes(q) &&
        !String(row.contractSymbol || '').toLowerCase().includes(q) &&
        !String(row.expiry || '').includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [flowSignals, sideFilter, bucketFilter, minVolOi, search]);

  const hasFilters = sideFilter !== 'ALL' || bucketFilter !== 'ALL' || minVolOi > 0 || search.trim() !== '';
  const resetFilters = () => {
    setSideFilter('ALL');
    setBucketFilter('ALL');
    setMinVolOi(0);
    setSearch('');
  };

  const callVol = Number(summary?.totalCallVol) || 0;
  const putVol = Number(summary?.totalPutVol) || 0;
  const totalVol = Math.max(1, callVol + putVol);
  const callVolPct = Math.round((callVol / totalVol) * 100);

  const callNotional = Number(summary?.totalCallNotional) || 0;
  const putNotional = Number(summary?.totalPutNotional) || 0;
  const totalNotional = Math.max(1, callNotional + putNotional);
  const callNotionalPct = Math.round((callNotional / totalNotional) * 100);

  const dte = summary?.dteConcentration || { zeroDtePct: 0, weeklyPct: 0, monthlyPct: 0 };

  return (
    <div className="gxp-stack">
      <div className="gxp-flow-top">
        <section className="gxp-panel">
          <div className="gxp-head">
            <Activity size={14} className="gxp-icon-accent" />
            <h2 className="gxp-title">Flow &amp; DTE Balance</h2>
            <span className="gxp-head-sub">
              {sourceProvider === 'yahoo_options' ? 'Yahoo fallback' : 'CBOE delayed'}
            </span>
          </div>
          <div className="gxp-body gxp-stack-sm">
            <div>
              <div className="gxp-bar-caption">
                <span>Call vol <b className="gxp-mono gxp-pos">{fmtNum(callVol)}</b> ({callVolPct}%)</span>
                <span>Put vol <b className="gxp-mono gxp-neg">{fmtNum(putVol)}</b> ({100 - callVolPct}%)</span>
              </div>
              <div className="gxp-mix">
                <span style={{ width: `${callVolPct}%`, background: '#18D49E' }} />
                <span style={{ width: `${100 - callVolPct}%`, background: '#F45866' }} />
              </div>
            </div>

            <div>
              <div className="gxp-bar-caption">
                <span>Call est. prem <b className="gxp-mono gxp-pos">{fmtMoney(callNotional)}</b></span>
                <span>Put est. prem <b className="gxp-mono gxp-neg">{fmtMoney(putNotional)}</b></span>
              </div>
              <div className="gxp-mix">
                <span style={{ width: `${callNotionalPct}%`, background: '#18D49E' }} />
                <span style={{ width: `${100 - callNotionalPct}%`, background: '#F45866' }} />
              </div>
            </div>

            <div>
              <div className="gxp-bar-caption">
                <span>Gamma by expiry</span>
                <span className="gxp-muted gxp-mono">
                  0DTE {dte.zeroDtePct}% · Wk {dte.weeklyPct}% · Mo {dte.monthlyPct}%
                </span>
              </div>
              <div className="gxp-mix">
                <span style={{ width: `${dte.zeroDtePct}%`, background: '#E4B45A' }} title={`0DTE ${dte.zeroDtePct}%`} />
                <span style={{ width: `${dte.weeklyPct}%`, background: '#60A5FA' }} title={`Weekly ${dte.weeklyPct}%`} />
                <span style={{ width: `${dte.monthlyPct}%`, background: '#A78BFA' }} title={`Monthly ${dte.monthlyPct}%`} />
              </div>
            </div>

            <div className="gxp-flow-mini-grid">
              <div>
                <span className="gxp-mini-k">Put/Call OI</span>
                <span className="gxp-mini-v">{summary?.putCallOiRatio ?? '—'}x</span>
              </div>
              <div>
                <span className="gxp-mini-k">Put/Call Vol</span>
                <span className="gxp-mini-v">{summary?.putCallVolRatio ?? '—'}x</span>
              </div>
              <div>
                <span className="gxp-mini-k">Contracts</span>
                <span className="gxp-mini-v">{fmtNum(summary?.contractsScanned)}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="gxp-panel">
          <div className="gxp-head">
            <h2 className="gxp-title">IV Skew Around Spot</h2>
            <span className="gxp-head-sub">Strike vs implied vol</span>
          </div>
          <div className="gxp-body">
            <IvSkewChart
              ivSkew={ivSkew}
              spot={summary?.scaledSpot ?? null}
              skewSummary={summary?.ivSkewSummary || null}
            />
          </div>
        </section>
      </div>

      <section className="gxp-panel">
        <div className="gxp-head">
          <h2 className="gxp-title">Unusual Options Activity</h2>
          <span className="gxp-head-sub">
            {filtered.length} contracts · Select any row to inspect strike
          </span>
        </div>

        <div className="gxp-flow-toolbar">
          <label className="gxp-search">
            <Search size={13} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Strike, expiry, or OCC symbol"
              aria-label="Filter unusual options flow"
            />
          </label>

          <div className="gxp-seg" role="group" aria-label="Option side filter">
            {['ALL', 'CALL', 'PUT'].map((s) => (
              <button
                key={s}
                type="button"
                className={`gxp-seg-btn${sideFilter === s ? ' is-active' : ''}`}
                onClick={() => setSideFilter(s)}
              >
                {s === 'ALL' ? 'All' : s === 'CALL' ? 'Calls' : 'Puts'}
              </button>
            ))}
          </div>

          <div className="gxp-seg" role="group" aria-label="Expiration bucket filter">
            {['ALL', '0DTE', 'Weekly', 'Monthly'].map((b) => (
              <button
                key={b}
                type="button"
                className={`gxp-seg-btn${bucketFilter === b ? ' is-active' : ''}`}
                onClick={() => setBucketFilter(b)}
              >
                {b === 'ALL' ? 'All DTE' : b}
              </button>
            ))}
          </div>

          <div className="gxp-seg" role="group" aria-label="Minimum volume to open interest ratio">
            {[
              [0, 'Any Vol/OI'],
              [1, '≥ 1x'],
              [2, '≥ 2x'],
            ].map(([val, lbl]) => (
              <button
                key={val}
                type="button"
                className={`gxp-seg-btn${minVolOi === val ? ' is-active' : ''}`}
                onClick={() => setMinVolOi(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          {hasFilters && (
            <button type="button" className="gxp-text-btn" onClick={resetFilters}>
              Reset
            </button>
          )}
        </div>

        <div className="gxp-table-wrap">
          {filtered.length === 0 ? (
            <div className="gxp-empty-inline">
              <p style={{ margin: '0 0 8px' }}>No delayed options contracts match the current filters.</p>
              {hasFilters && (
                <button type="button" className="gxp-btn" onClick={resetFilters}>
                  Clear filters
                </button>
              )}
            </div>
          ) : (
            <table className="gxp-table">
              <thead>
                <tr>
                  <th>Contract</th>
                  <th>Side</th>
                  <th className="right">Strike</th>
                  <th className="right">vs Spot</th>
                  <th>Expiry</th>
                  <th>DTE</th>
                  <th className="right">Volume</th>
                  <th className="right">OI</th>
                  <th className="right">Vol/OI</th>
                  <th className="right">Mid</th>
                  <th className="right">Est. Prem</th>
                  <th className="right">IV</th>
                  <th className="right">Delta</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const isCall = row.side === 'CALL';
                  const hotRatio = (row.volOiRatio || 0) >= 2;
                  return (
                    <tr
                      key={row.contractSymbol}
                      className="gxp-tr-click"
                      onClick={() => onJumpToStrike?.(row.strike)}
                      title="Inspect this strike on the Gamma Profile chart"
                    >
                      <td className="gxp-mono gxp-muted">{row.contractSymbol}</td>
                      <td>
                        <span className="gxp-inline-side" style={{ color: isCall ? '#18D49E' : '#F45866' }}>
                          {isCall ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                          {isCall ? 'Call' : 'Put'}
                        </span>
                      </td>
                      <td className="right gxp-mono" style={{ fontWeight: 600 }}>
                        {Number(row.strike).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                      </td>
                      <td className="right gxp-mono" style={{ color: row.pctFromSpot >= 0 ? '#18D49E' : '#F45866' }}>
                        {row.pctFromSpot >= 0 ? '+' : ''}
                        {row.pctFromSpot}%
                      </td>
                      <td className="gxp-mono">{row.expiry}</td>
                      <td className="gxp-muted">{row.bucket}</td>
                      <td className="right gxp-mono" style={{ fontWeight: 600 }}>
                        {fmtNum(row.volume)}
                      </td>
                      <td className="right gxp-mono gxp-muted">{fmtNum(row.openInterest)}</td>
                      <td
                        className="right gxp-mono"
                        style={{ fontWeight: hotRatio ? 700 : 500, color: hotRatio ? '#E4B45A' : '#EEF0F5' }}
                      >
                        {row.volOiRatio}x
                      </td>
                      <td className="right gxp-mono">${row.mid?.toFixed(2) ?? '0.00'}</td>
                      <td className="right gxp-mono" style={{ fontWeight: 600, color: '#60A5FA' }}>
                        {fmtMoney(row.notionalUsd)}
                      </td>
                      <td className="right gxp-mono">{row.iv != null ? `${row.iv}%` : '—'}</td>
                      <td className="right gxp-mono gxp-muted">{row.delta}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
