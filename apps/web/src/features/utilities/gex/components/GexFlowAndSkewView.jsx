import { useMemo, useState } from 'react';
import { Filter, ArrowUpRight, ArrowDownRight, Search, Activity } from 'lucide-react';

const fmtMoney = (n) => {
  if (!Number.isFinite(n) || n <= 0) return '—';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
};

const fmtNum = (n) => (Number.isFinite(n) ? Number(n).toLocaleString('en-US') : '—');

function IvSkewChart({ ivSkew = [], spot = null }) {
  const valid = useMemo(
    () => (Array.isArray(ivSkew) ? ivSkew.filter((r) => r.callIv != null || r.putIv != null) : []),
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
  const ivVals = valid.flatMap((r) => [r.callIv, r.putIv].filter((v) => v != null));
  const minIv = Math.max(0, Math.floor(Math.min(...ivVals) - 2));
  const maxIv = Math.ceil(Math.max(...ivVals) + 2);

  const xOf = (s) => PL + ((s - minS) / Math.max(maxS - minS, 1)) * pw;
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

  return (
    <div>
      <div className="gxp-chart-legend" style={{ marginBottom: 6 }}>
        <span className="gxp-leg-item">
          <span className="gxp-leg-swatch" style={{ background: '#F45866' }} />
          Put IV (%)
        </span>
        <span className="gxp-leg-item">
          <span className="gxp-leg-swatch" style={{ background: '#18D49E' }} />
          Call IV (%)
        </span>
        {spot && (
          <span className="gxp-leg-item">
            <span className="gxp-leg-swatch" style={{ background: '#EEF0F5' }} />
            Spot ({spot.toLocaleString('en-US', { maximumFractionDigits: 2 })})
          </span>
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{
          display: 'block',
          width: '100%',
          height: 'auto',
          fontFamily: 'var(--font-mono)',
          fontVariantNumeric: 'tabular-nums',
        }}
        role="img"
        aria-label="Implied volatility skew chart"
      >
        {[minIv, midIv, maxIv].map((val, i) => {
          const y = yOf(val);
          return (
            <g key={i}>
              <line x1={PL} x2={W - PR} y1={y} y2={y} stroke="rgba(255,255,255,0.06)" />
              <text x={PL - 6} y={y + 3.5} textAnchor="end" fontSize="9.5" fill="#5B6474">
                {val.toFixed(0)}%
              </text>
            </g>
          );
        })}

        {spot && spot >= minS && spot <= maxS && (
          <line
            x1={xOf(spot)}
            x2={xOf(spot)}
            y1={PT}
            y2={H - PB}
            stroke="rgba(238,240,245,0.55)"
            strokeDasharray="3 3"
          />
        )}

        {putPts && (
          <polyline
            fill="none"
            stroke="#F45866"
            strokeWidth="2"
            strokeLinejoin="round"
            points={putPts}
          />
        )}
        {callPts && (
          <polyline
            fill="none"
            stroke="#18D49E"
            strokeWidth="2"
            strokeLinejoin="round"
            points={callPts}
          />
        )}

        {[0, Math.floor(valid.length / 2), valid.length - 1].map((idx) => {
          const r = valid[idx];
          if (!r) return null;
          return (
            <text
              key={idx}
              x={xOf(r.strike)}
              y={H - 8}
              textAnchor="middle"
              fontSize="9.5"
              fill="#949CAB"
            >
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
  const [sideFilter, setSideFilter] = useState('ALL'); // ALL | CALL | PUT
  const [bucketFilter, setBucketFilter] = useState('ALL'); // ALL | 0DTE | Weekly | Monthly
  const [minVolOi, setMinVolOi] = useState(0); // 0 | 1 | 2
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Balance + DTE Concentration + IV Skew */}
      <div className="gxp-flow-top">
        <section className="gxp-panel">
          <div className="gxp-head">
            <Activity size={14} style={{ color: 'var(--accent)' }} />
            <span className="gxp-title">Delayed Flow &amp; DTE Positioning</span>
            <span className="gxp-head-sub">
              {sourceProvider === 'yahoo_options' ? 'Yahoo Fallback' : 'CBOE ~15m Delayed'}
            </span>
          </div>
          <div className="gxp-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <div className="gxp-bar-caption">
                <span>Call Vol: <b style={{ color: '#18D49E' }}>{fmtNum(callVol)}</b> ({callVolPct}%)</span>
                <span>Put Vol: <b style={{ color: '#F45866' }}>{fmtNum(putVol)}</b> ({100 - callVolPct}%)</span>
              </div>
              <div className="gxp-mix" style={{ height: 8 }}>
                <span style={{ width: `${callVolPct}%`, background: '#18D49E' }} />
                <span style={{ width: `${100 - callVolPct}%`, background: '#F45866' }} />
              </div>
            </div>

            <div>
              <div className="gxp-bar-caption">
                <span>Call Est. Premium: <b style={{ color: '#18D49E' }}>{fmtMoney(callNotional)}</b></span>
                <span>Put Est. Premium: <b style={{ color: '#F45866' }}>{fmtMoney(putNotional)}</b></span>
              </div>
              <div className="gxp-mix" style={{ height: 8 }}>
                <span style={{ width: `${callNotionalPct}%`, background: '#18D49E' }} />
                <span style={{ width: `${100 - callNotionalPct}%`, background: '#F45866' }} />
              </div>
            </div>

            <div>
              <div className="gxp-bar-caption">
                <span>Gamma DTE Concentration</span>
                <span className="gxp-muted">
                  0DTE {dte.zeroDtePct}% · Weekly {dte.weeklyPct}% · Monthly {dte.monthlyPct}%
                </span>
              </div>
              <div className="gxp-mix" style={{ height: 8 }}>
                <span style={{ width: `${dte.zeroDtePct}%`, background: '#E4B45A' }} title={`0DTE ${dte.zeroDtePct}%`} />
                <span style={{ width: `${dte.weeklyPct}%`, background: '#4DA6FF' }} title={`Weekly ${dte.weeklyPct}%`} />
                <span style={{ width: `${dte.monthlyPct}%`, background: '#A78BFA' }} title={`Monthly ${dte.monthlyPct}%`} />
              </div>
            </div>

            <div className="gxp-flow-mini-grid">
              <div>
                <span className="gxp-mini-k">Put/Call OI Ratio</span>
                <span className="gxp-mini-v">{summary?.putCallOiRatio ?? '—'}x</span>
              </div>
              <div>
                <span className="gxp-mini-k">Put/Call Vol Ratio</span>
                <span className="gxp-mini-v">{summary?.putCallVolRatio ?? '—'}x</span>
              </div>
              <div>
                <span className="gxp-mini-k">Contracts Scanned</span>
                <span className="gxp-mini-v">{fmtNum(summary?.contractsScanned)}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="gxp-panel">
          <div className="gxp-head">
            <span className="gxp-title">Implied Volatility Skew Around Spot</span>
            <span className="gxp-head-sub">Strike vs IV %</span>
          </div>
          <div className="gxp-body">
            <IvSkewChart ivSkew={ivSkew} spot={summary?.scaledSpot ?? null} />
          </div>
        </section>
      </div>

      {/* Unusual Strike Flow Table */}
      <section className="gxp-panel">
        <div className="gxp-head" style={{ flexWrap: 'wrap', gap: 10 }}>
          <Filter size={14} style={{ color: 'var(--accent)' }} />
          <span className="gxp-title">Unusual Delayed Options Activity (Vol/OI &amp; Notional)</span>
          <span className="gxp-head-sub" style={{ marginLeft: 0 }}>
            {filtered.length} contracts · Click any row to highlight strike on GEX chart
          </span>
        </div>

        <div className="gxp-flow-toolbar">
          <label className="gxp-search" style={{ minWidth: 190, flex: '1 1 200px', maxWidth: 260 }}>
            <Search size={13} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter strike, expiry, OCC…"
            />
          </label>

          <div className="gxp-seg">
            {['ALL', 'CALL', 'PUT'].map((s) => (
              <button
                key={s}
                type="button"
                className={`gxp-seg-btn${sideFilter === s ? ' is-active' : ''}`}
                style={{ '--k': s === 'CALL' ? '#18D49E' : s === 'PUT' ? '#F45866' : 'var(--accent)' }}
                onClick={() => setSideFilter(s)}
              >
                {s === 'ALL' ? 'All Sides' : s}
              </button>
            ))}
          </div>

          <div className="gxp-seg">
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

          <div className="gxp-seg">
            {[
              [0, 'Any Vol/OI'],
              [1, 'Vol/OI ≥ 1x'],
              [2, 'Vol/OI ≥ 2x'],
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
        </div>

        <div style={{ overflowX: 'auto' }}>
          {filtered.length === 0 ? (
            <div className="gxp-empty-inline">
              No delayed flow contracts match your filters (if using off-hours or Yahoo fallback, click Refresh during US market hours for intraday CBOE volume).
            </div>
          ) : (
            <table className="gxp-table">
              <thead>
                <tr>
                  <th>Contract</th>
                  <th>Side</th>
                  <th className="right">Strike</th>
                  <th className="right">Spot Δ</th>
                  <th>Expiry</th>
                  <th>DTE</th>
                  <th className="right">Volume</th>
                  <th className="right">OI</th>
                  <th className="right">Vol/OI</th>
                  <th className="right">Mid</th>
                  <th className="right">Est. Notional</th>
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
                      title="Click to inspect this strike on the Gamma Profile chart"
                    >
                      <td className="gxp-mono" style={{ fontSize: 11, color: '#949CAB' }}>
                        {row.contractSymbol}
                      </td>
                      <td>
                        <span
                          className="gxp-side-badge"
                          style={{
                            color: isCall ? '#18D49E' : '#F45866',
                            borderColor: isCall ? 'rgba(24,212,158,0.35)' : 'rgba(244,88,102,0.35)',
                            background: isCall ? 'rgba(24,212,158,0.1)' : 'rgba(244,88,102,0.1)',
                          }}
                        >
                          {isCall ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />}
                          {row.side}
                        </span>
                      </td>
                      <td className="right gxp-mono" style={{ fontWeight: 700 }}>
                        {Number(row.strike).toLocaleString('en-US', { maximumFractionDigits: 2 })}
                      </td>
                      <td
                        className="right gxp-mono"
                        style={{ color: row.pctFromSpot >= 0 ? '#18D49E' : '#F45866' }}
                      >
                        {row.pctFromSpot >= 0 ? '+' : ''}
                        {row.pctFromSpot}%
                      </td>
                      <td className="gxp-mono">{row.expiry}</td>
                      <td>
                        <span className="gxp-bucket-tag">{row.bucket}</span>
                      </td>
                      <td className="right gxp-mono" style={{ fontWeight: 700 }}>
                        {fmtNum(row.volume)}
                      </td>
                      <td className="right gxp-mono" style={{ color: '#949CAB' }}>
                        {fmtNum(row.openInterest)}
                      </td>
                      <td
                        className="right gxp-mono"
                        style={{
                          fontWeight: 700,
                          color: hotRatio ? '#E4B45A' : '#EEF0F5',
                        }}
                      >
                        {row.volOiRatio}x
                      </td>
                      <td className="right gxp-mono">${row.mid?.toFixed(2) ?? '0.00'}</td>
                      <td className="right gxp-mono" style={{ fontWeight: 700, color: '#4DA6FF' }}>
                        {fmtMoney(row.notionalUsd)}
                      </td>
                      <td className="right gxp-mono">
                        {row.iv != null ? `${row.iv}%` : '—'}
                      </td>
                      <td className="right gxp-mono" style={{ color: '#949CAB' }}>
                        {row.delta}
                      </td>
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
