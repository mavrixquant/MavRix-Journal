import { useMemo, useState } from 'react';

const fmtPrice = (p) =>
  Number.isFinite(p)
    ? p.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : '—';

const fmtDollars = (n) => {
  if (!Number.isFinite(n)) return '—';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '+';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return `${sign}$${Math.round(abs)}`;
};

const fmtCount = (n) =>
  Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '0';

/**
 * Interactive SVG Spot-Centered Butterfly / Dual-Side Strike Chart.
 * Renders Net GEX, Call vs Put GEX, Dealer Delta Exposure (DEX), or Open Interest
 * across active option strikes with Zero-Gamma Flip, Call Wall, Put Wall,
 * 1D Expected Move band, What-If simulated Spot, and click-to-pin strike support.
 */
export default function GexStrikeProfileChart({
  rows = [],
  summary = null,
  bucketStats = null,
  metric = 'netGex', // 'netGex' | 'callPutGex' | 'netDex' | 'oi'
  zoomPct = 5, // 3 | 5 | 10 | 100
  whatIfPct = 0,
  selectedStrike = null,
  onSelectStrike,
}) {
  const [hoveredStrike, setHoveredStrike] = useState(null);

  const spot = Number(summary?.scaledSpot ?? summary?.spotPrice ?? 0);
  const simSpot = spot > 0 ? spot * (1 + whatIfPct / 100) : 0;

  const callWall = Number(bucketStats?.callWall ?? summary?.callWall) || null;
  const putWall = Number(bucketStats?.putWall ?? summary?.putWall) || null;
  const zeroGamma = Number(bucketStats?.zeroGamma ?? summary?.zeroGamma) || null;
  const expectedMovePts = Number(summary?.expectedMovePts) || 0;

  const visibleRows = useMemo(() => {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const sorted = [...rows].sort((a, b) => b.strike - a.strike); // highest price on top
    if (!spot || zoomPct >= 90) {
      return sorted.slice(0, 64);
    }
    const lo = spot * (1 - zoomPct / 100);
    const hi = spot * (1 + zoomPct / 100);
    const filtered = sorted.filter((r) => r.strike >= lo && r.strike <= hi);
    return filtered.length >= 4 ? filtered : sorted.slice(0, 48);
  }, [rows, spot, zoomPct]);

  const maxAbs = useMemo(() => {
    if (visibleRows.length === 0) return 1;
    let m = 0;
    for (const r of visibleRows) {
      if (metric === 'netGex') m = Math.max(m, Math.abs(r.netGex || 0));
      else if (metric === 'callPutGex') m = Math.max(m, Math.abs(r.callGex || 0), Math.abs(r.putGex || 0));
      else if (metric === 'netDex') m = Math.max(m, Math.abs(r.netDex || 0));
      else if (metric === 'oi') m = Math.max(m, Math.abs(r.callOi || 0), Math.abs(r.putOi || 0));
    }
    return m > 0 ? m : 1;
  }, [visibleRows, metric]);

  const hoveredRow = useMemo(
    () => visibleRows.find((r) => r.strike === hoveredStrike) || null,
    [visibleRows, hoveredStrike]
  );

  if (visibleRows.length === 0) {
    return (
      <div className="gxp-empty-inline">
        No strike activity inside this DTE / zoom filter. Widen zoom range or switch DTE scope to All.
      </div>
    );
  }

  const W = 780;
  const PAD_L = 88;
  const PAD_R = 112;
  const PAD_T = 30;
  const PAD_B = 26;
  const ROW_H = visibleRows.length > 42 ? 15 : visibleRows.length > 26 ? 18 : 22;
  const chartH = visibleRows.length * ROW_H;
  const H = PAD_T + chartH + PAD_B;
  const plotW = W - PAD_L - PAD_R;
  const centerX = PAD_L + plotW / 2;
  const halfW = plotW / 2 - 6;

  // Map a price onto Y continuously across visibleRows
  const topStrike = visibleRows[0].strike;
  const botStrike = visibleRows[visibleRows.length - 1].strike;
  const strikeSpan = Math.max(topStrike - botStrike, 0.01);
  const priceToY = (p) => {
    const frac = (topStrike - p) / strikeSpan;
    return PAD_T + ROW_H / 2 + frac * Math.max(chartH - ROW_H, 1);
  };

  const spotY = spot > 0 && spot <= topStrike && spot >= botStrike ? priceToY(spot) : null;
  const simY =
    whatIfPct !== 0 && simSpot > 0 && simSpot <= topStrike && simSpot >= botStrike
      ? priceToY(simSpot)
      : null;
  const emUpperY =
    expectedMovePts > 0 && spot > 0
      ? Math.max(PAD_T, priceToY(Math.min(topStrike, spot + expectedMovePts)))
      : null;
  const emLowerY =
    expectedMovePts > 0 && spot > 0
      ? Math.min(PAD_T + chartH, priceToY(Math.max(botStrike, spot - expectedMovePts)))
      : null;

  const isDualSide = metric === 'callPutGex' || metric === 'oi';
  const leftLabel =
    metric === 'callPutGex'
      ? 'Put GEX ($/1%)'
      : metric === 'oi'
        ? 'Put Open Int'
        : metric === 'netDex'
          ? 'Negative DEX (-)'
          : 'Negative GEX (Short Gamma)';
  const rightLabel =
    metric === 'callPutGex'
      ? 'Call GEX ($/1%)'
      : metric === 'oi'
        ? 'Call Open Int'
        : metric === 'netDex'
          ? 'Positive DEX (+)'
          : 'Positive GEX (Long Gamma)';

  return (
    <div style={{ position: 'relative' }}>
      <div className="gxp-chart-legend">
        <span className="gxp-leg-item">
          <span className="gxp-leg-swatch" style={{ background: '#F45866' }} />
          {leftLabel}
        </span>
        <span className="gxp-leg-item">
          <span className="gxp-leg-swatch" style={{ background: '#18D49E' }} />
          {rightLabel}
        </span>
        {zeroGamma && (
          <span className="gxp-leg-item">
            <span className="gxp-leg-swatch" style={{ background: '#E4B45A' }} />
            Zero-Gamma Flip ({fmtPrice(zeroGamma)})
          </span>
        )}
        {expectedMovePts > 0 && (
          <span className="gxp-leg-item">
            <span className="gxp-leg-swatch" style={{ background: 'rgba(77,166,255,0.45)' }} />
            1D Expected Move (±{fmtPrice(expectedMovePts)})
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
        onMouseLeave={() => setHoveredStrike(null)}
        role="img"
        aria-label="Strike gamma profile chart"
      >
        {/* 1D Expected Move subtle band */}
        {emUpperY != null && emLowerY != null && emLowerY > emUpperY && (
          <rect
            x={PAD_L}
            y={emUpperY}
            width={plotW}
            height={emLowerY - emUpperY}
            fill="#4DA6FF"
            opacity="0.075"
          />
        )}

        {/* Center zero axis */}
        <line
          x1={centerX}
          x2={centerX}
          y1={PAD_T - 6}
          y2={PAD_T + chartH + 4}
          stroke="rgba(255,255,255,0.22)"
          strokeDasharray="2 3"
        />

        {/* Top column headers */}
        <text
          x={centerX - 10}
          y={16}
          textAnchor="end"
          fontSize="10"
          fill="#F45866"
          fontWeight="700"
        >
          ← {metric === 'oi' ? 'PUT OI' : metric === 'netDex' ? '-DEX' : 'PUT / -GEX'}
        </text>
        <text
          x={centerX + 10}
          y={16}
          textAnchor="start"
          fontSize="10"
          fill="#18D49E"
          fontWeight="700"
        >
          {metric === 'oi' ? 'CALL OI' : metric === 'netDex' ? '+DEX' : 'CALL / +GEX'} →
        </text>

        {/* Strike rows */}
        {visibleRows.map((row, idx) => {
          const y = PAD_T + idx * ROW_H;
          const cy = y + ROW_H / 2;
          const barH = Math.max(6, ROW_H - 6);
          const isHovered = hoveredStrike === row.strike;
          const isPinned = selectedStrike === row.strike;
          const isCallWall = callWall != null && Math.abs(row.strike - callWall) < 0.01;
          const isPutWall = putWall != null && Math.abs(row.strike - putWall) < 0.01;
          const isFlipNearest =
            zeroGamma != null &&
            Math.abs(row.strike - zeroGamma) <=
              Math.max(0.5, strikeSpan / Math.max(visibleRows.length, 1));

          const showAxisLabel =
            visibleRows.length <= 32 || idx % 2 === 0 || isHovered || isPinned || isCallWall || isPutWall;

          let leftW = 0;
          let rightW = 0;
          if (isDualSide) {
            const lv = metric === 'oi' ? row.putOi || 0 : row.putGex || 0;
            const rv = metric === 'oi' ? row.callOi || 0 : row.callGex || 0;
            leftW = (Math.abs(lv) / maxAbs) * halfW;
            rightW = (Math.abs(rv) / maxAbs) * halfW;
          } else {
            const val = metric === 'netDex' ? row.netDex || 0 : row.netGex || 0;
            const w = (Math.abs(val) / maxAbs) * halfW;
            if (val >= 0) rightW = w;
            else leftW = w;
          }

          const netVal = metric === 'netDex' ? row.netDex : row.netGex;
          const rightText =
            metric === 'oi'
              ? `${fmtCount(row.callOi)} / ${fmtCount(row.putOi)}`
              : metric === 'callPutGex'
                ? fmtDollars((row.callGex || 0) - (row.putGex || 0))
                : fmtDollars(netVal);

          return (
            <g
              key={row.strike}
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHoveredStrike(row.strike)}
              onClick={() => onSelectStrike?.(row.strike)}
            >
              {(isHovered || isPinned) && (
                <rect
                  x={2}
                  y={y}
                  width={W - 4}
                  height={ROW_H}
                  rx="4"
                  fill={isPinned ? 'rgba(77,166,255,0.12)' : 'rgba(255,255,255,0.045)'}
                  stroke={isPinned ? 'rgba(77,166,255,0.45)' : 'none'}
                />
              )}

              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={cy}
                y2={cy}
                stroke="rgba(255,255,255,0.035)"
              />

              {/* Strike price on left */}
              {showAxisLabel && (
                <text
                  x={PAD_L - 8}
                  y={cy + 3.5}
                  textAnchor="end"
                  fontSize={isCallWall || isPutWall || isPinned ? '11' : '10'}
                  fontWeight={isCallWall || isPutWall || isPinned ? '700' : '500'}
                  fill={
                    isCallWall
                      ? '#18D49E'
                      : isPutWall
                        ? '#F45866'
                        : isFlipNearest
                          ? '#E4B45A'
                          : isPinned
                            ? '#EEF0F5'
                            : '#949CAB'
                  }
                >
                  {fmtPrice(row.strike)}
                </text>
              )}

              {/* Negative / Put bar (extending left) */}
              {leftW > 0 && (
                <rect
                  x={centerX - leftW}
                  y={cy - barH / 2}
                  width={Math.max(2, leftW)}
                  height={barH}
                  rx="2"
                  fill={metric === 'netDex' ? '#E4B45A' : '#F45866'}
                  opacity={isHovered || isPinned ? 0.95 : 0.78}
                />
              )}

              {/* Positive / Call bar (extending right) */}
              {rightW > 0 && (
                <rect
                  x={centerX}
                  y={cy - barH / 2}
                  width={Math.max(2, rightW)}
                  height={barH}
                  rx="2"
                  fill={metric === 'netDex' ? '#4DA6FF' : '#18D49E'}
                  opacity={isHovered || isPinned ? 0.95 : 0.82}
                />
              )}

              {/* Wall / Magnet tag or numeric value on right */}
              <text
                x={W - PAD_R + 8}
                y={cy + 3.5}
                textAnchor="start"
                fontSize="10"
                fontWeight={isCallWall || isPutWall ? '700' : '500'}
                fill={isCallWall ? '#18D49E' : isPutWall ? '#F45866' : '#949CAB'}
              >
                {isCallWall ? `CALL WALL` : isPutWall ? `PUT WALL` : showAxisLabel ? rightText : ''}
              </text>
            </g>
          );
        })}

        {/* Zero-Gamma Flip line */}
        {zeroGamma && zeroGamma <= topStrike && zeroGamma >= botStrike && (
          <g pointerEvents="none">
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={priceToY(zeroGamma)}
              y2={priceToY(zeroGamma)}
              stroke="#E4B45A"
              strokeWidth="1.5"
              strokeDasharray="5 3"
            />
            <rect
              x={centerX - 48}
              y={priceToY(zeroGamma) - 9}
              width="96"
              height="18"
              rx="4"
              fill="#14161D"
              stroke="#E4B45A"
              strokeWidth="1"
            />
            <text
              x={centerX}
              y={priceToY(zeroGamma) + 3.5}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              fill="#E4B45A"
            >
              FLIP {fmtPrice(zeroGamma)}
            </text>
          </g>
        )}

        {/* Spot horizontal reference */}
        {spotY != null && (
          <g pointerEvents="none">
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={spotY}
              y2={spotY}
              stroke="#EEF0F5"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
            <rect
              x={4}
              y={spotY - 9}
              width={PAD_L - 10}
              height="18"
              rx="4"
              fill="#EEF0F5"
            />
            <text
              x={4 + (PAD_L - 10) / 2}
              y={spotY + 3.5}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              fill="#07080B"
            >
              SPOT {fmtPrice(spot)}
            </text>
          </g>
        )}

        {/* What-If Simulated Spot marker */}
        {simY != null && (
          <g pointerEvents="none">
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={simY}
              y2={simY}
              stroke="#A78BFA"
              strokeWidth="1.75"
            />
            <rect
              x={W - PAD_R + 6}
              y={simY - 9}
              width={PAD_R - 12}
              height="18"
              rx="4"
              fill="#A78BFA"
            />
            <text
              x={W - PAD_R + 6 + (PAD_R - 12) / 2}
              y={simY + 3.5}
              textAnchor="middle"
              fontSize="9.5"
              fontWeight="700"
              fill="#07080B"
            >
              SIM {fmtPrice(simSpot)}
            </text>
          </g>
        )}
      </svg>

      {/* Interactive strike inspection bar */}
      {hoveredRow && (
        <div className="gxp-hover-bar">
          <span>
            <b>Strike {fmtPrice(hoveredRow.strike)}</b>
            {spot > 0 && (
              <span className="gxp-muted">
                {' '}({hoveredRow.strike >= spot ? '+' : ''}{(hoveredRow.strike - spot).toFixed(1)} pts ·{' '}
                {(((hoveredRow.strike - spot) / spot) * 100).toFixed(2)}%)
              </span>
            )}
          </span>
          <span>
            Net GEX: <b style={{ color: hoveredRow.netGex >= 0 ? '#18D49E' : '#F45866' }}>{fmtDollars(hoveredRow.netGex)}</b>
          </span>
          <span>
            Call/Put GEX: <b>{fmtDollars(hoveredRow.callGex)}</b> / <b style={{ color: '#F45866' }}>{fmtDollars(-hoveredRow.putGex)}</b>
          </span>
          <span>
            Net DEX: <b style={{ color: '#4DA6FF' }}>{fmtDollars(hoveredRow.netDex)}</b>
          </span>
          <span>
            OI (C/P): <b>{fmtCount(hoveredRow.callOi)}</b> / <b>{fmtCount(hoveredRow.putOi)}</b>
          </span>
          <span>
            Vol (C/P): <b>{fmtCount(hoveredRow.callVol)}</b> / <b>{fmtCount(hoveredRow.putVol)}</b>
          </span>
        </div>
      )}
    </div>
  );
}
