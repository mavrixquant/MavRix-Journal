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
 * Uses piecewise-linear Y mapping anchored to actual strike row centers so
 * Spot, Zero-Gamma Flip, Simulated Spot, and 1D Expected Move bands ALWAYS
 * land accurately even when strikes have uneven spacing (e.g., 5pt near ATM, 25pt OTM).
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

  const spot = Number(summary?.scaledSpot ?? summary?.spot ?? 0);
  const simSpot = spot > 0 ? spot * (1 + whatIfPct / 100) : 0;

  const callWall = Number(bucketStats?.callWall ?? summary?.callWall) || null;
  const putWall = Number(bucketStats?.putWall ?? summary?.putWall) || null;
  const hasFlip =
    bucketStats?.hasFlip !== undefined
      ? Boolean(bucketStats.hasFlip)
      : summary?.hasGammaFlip !== false && Number.isFinite(Number(summary?.zeroGamma));
  const rawFlip = bucketStats?.zeroGamma ?? summary?.zeroGamma;
  const zeroGamma = hasFlip && Number.isFinite(Number(rawFlip)) ? Number(rawFlip) : null;
  const expectedMovePts = Number(summary?.expectedMovePts) || 0;

  const visibleRows = useMemo(() => {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const sorted = [...rows].sort((a, b) => b.strike - a.strike); // highest strike on top
    if (!spot || zoomPct >= 90) {
      return sorted.slice(0, 64);
    }
    const lo = spot * (1 - zoomPct / 100);
    const hi = spot * (1 + zoomPct / 100);
    const filtered = sorted.filter((r) => r.strike >= lo && r.strike <= hi);
    if (filtered.length >= 6) return filtered;
    // If too few rows inside narrow zoom, keep nearest rows around spot
    const nearest = [...sorted]
      .sort((a, b) => Math.abs(a.strike - spot) - Math.abs(b.strike - spot))
      .slice(0, 24)
      .sort((a, b) => b.strike - a.strike);
    return nearest;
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

  const activeRow = useMemo(() => {
    if (hoveredStrike != null) {
      return visibleRows.find((r) => r.strike === hoveredStrike) || null;
    }
    if (selectedStrike != null) {
      return visibleRows.find((r) => r.strike === selectedStrike) || null;
    }
    return null;
  }, [visibleRows, hoveredStrike, selectedStrike]);

  if (visibleRows.length === 0) {
    return (
      <div className="gxp-empty-inline">
        No strikes available in this DTE scope. Try switching to All DTE or widening the zoom range.
      </div>
    );
  }

  const W = 780;
  const PAD_L = 94;
  const PAD_R = 132;
  const PAD_T = 28;
  const PAD_B = 18;
  const ROW_H = visibleRows.length > 42 ? 16 : visibleRows.length > 26 ? 19 : 22;
  const chartH = visibleRows.length * ROW_H;
  const H = PAD_T + chartH + PAD_B;
  const plotW = W - PAD_L - PAD_R;
  const centerX = PAD_L + plotW / 2;
  const halfW = plotW / 2 - 6;

  // Piecewise-linear Y mapping anchored to exact rendered strike row centers (visibleRows is descending)
  const topStrike = visibleRows[0].strike;
  const botStrike = visibleRows[visibleRows.length - 1].strike;
  const priceToY = (p) => {
    if (!Number.isFinite(p)) return null;
    if (visibleRows.length === 1) return PAD_T + ROW_H / 2;
    if (p >= topStrike) return PAD_T + ROW_H / 2;
    if (p <= botStrike) return PAD_T + (visibleRows.length - 1) * ROW_H + ROW_H / 2;
    for (let i = 0; i < visibleRows.length - 1; i++) {
      const hi = visibleRows[i].strike;
      const lo = visibleRows[i + 1].strike;
      if (p <= hi && p >= lo) {
        const span = hi - lo;
        const frac = span > 0 ? (hi - p) / span : 0;
        return PAD_T + (i + frac) * ROW_H + ROW_H / 2;
      }
    }
    return null;
  };

  const spotY = spot > 0 && spot <= topStrike && spot >= botStrike ? priceToY(spot) : null;
  const flipY = zeroGamma != null && zeroGamma <= topStrike && zeroGamma >= botStrike ? priceToY(zeroGamma) : null;
  const simY =
    whatIfPct !== 0 && simSpot > 0 && simSpot <= topStrike && simSpot >= botStrike
      ? priceToY(simSpot)
      : null;

  // Prevent SPOT & FLIP margin badges from overlapping
  let spotBadgeY = spotY;
  let flipBadgeY = flipY;
  if (spotBadgeY != null && flipBadgeY != null && Math.abs(spotBadgeY - flipBadgeY) < 20) {
    if (spotBadgeY <= flipBadgeY) {
      spotBadgeY = Math.max(PAD_T + 8, spotBadgeY - 9);
      flipBadgeY = Math.min(PAD_T + chartH - 8, flipBadgeY + 9);
    } else {
      flipBadgeY = Math.max(PAD_T + 8, flipBadgeY - 9);
      spotBadgeY = Math.min(PAD_T + chartH - 8, spotBadgeY + 9);
    }
  }

  const emUpperY = expectedMovePts > 0 && spot > 0 ? priceToY(Math.min(topStrike, spot + expectedMovePts)) : null;
  const emLowerY = expectedMovePts > 0 && spot > 0 ? priceToY(Math.max(botStrike, spot - expectedMovePts)) : null;

  const isDualSide = metric === 'callPutGex' || metric === 'oi';
  const leftLabel =
    metric === 'callPutGex'
      ? 'Put GEX'
      : metric === 'oi'
        ? 'Put OI'
        : metric === 'netDex'
          ? 'Negative DEX'
          : 'Short gamma (-GEX)';
  const rightLabel =
    metric === 'callPutGex'
      ? 'Call GEX'
      : metric === 'oi'
        ? 'Call OI'
        : metric === 'netDex'
          ? 'Positive DEX'
          : 'Long gamma (+GEX)';

  return (
    <div>
      {/* Fixed-height inspection bar (never causes vertical layout shift on hover) */}
      <div className="gxp-readout-bar" aria-live="polite">
        {activeRow ? (
          <div className="gxp-readout-left" style={{ flexWrap: 'wrap' }}>
            <span className="gxp-mono" style={{ fontWeight: 700, color: '#EEF0F5' }}>
              {fmtPrice(activeRow.strike)}
            </span>
            {spot > 0 && (
              <span className="gxp-mono gxp-muted">
                ({activeRow.strike >= spot ? '+' : ''}
                {(activeRow.strike - spot).toFixed(1)} · {(((activeRow.strike - spot) / spot) * 100).toFixed(2)}%)
              </span>
            )}
            <span className="gxp-dot-sep">·</span>
            <span className="gxp-mono">
              Net{' '}
              <b style={{ color: activeRow.netGex >= 0 ? '#18D49E' : '#F45866' }}>
                {fmtDollars(activeRow.netGex)}
              </b>
            </span>
            <span className="gxp-dot-sep">·</span>
            <span className="gxp-mono gxp-muted">
              C {fmtDollars(activeRow.callGex)} / P {fmtDollars(-activeRow.putGex)}
            </span>
            <span className="gxp-dot-sep">·</span>
            <span className="gxp-mono gxp-muted">
              OI {fmtCount(activeRow.callOi)}C / {fmtCount(activeRow.putOi)}P
            </span>
            <span className="gxp-dot-sep">·</span>
            <span className="gxp-mono gxp-muted">
              Vol {fmtCount(activeRow.callVol)}C / {fmtCount(activeRow.putVol)}P
            </span>
          </div>
        ) : (
          <div className="gxp-readout-left">
            <span className="gxp-leg-inline">
              <i style={{ background: '#F45866' }} /> {leftLabel}
            </span>
            <span className="gxp-leg-inline">
              <i style={{ background: '#18D49E' }} /> {rightLabel}
            </span>
            {zeroGamma != null && (
              <span className="gxp-leg-inline">
                <i style={{ background: '#E4B45A' }} /> Flip {fmtPrice(zeroGamma)}
              </span>
            )}
            {expectedMovePts > 0 && (
              <span className="gxp-leg-inline">
                <i style={{ background: 'rgba(96,165,250,0.55)' }} /> 1D EM ±{fmtPrice(expectedMovePts)}
              </span>
            )}
          </div>
        )}
        <div className="gxp-readout-right">
          {!activeRow && <span className="gxp-muted">Hover or click any strike</span>}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="gxp-svg-chart"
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
            fill="#60A5FA"
            opacity="0.065"
          />
        )}

        {/* Center zero axis */}
        <line
          x1={centerX}
          x2={centerX}
          y1={PAD_T - 4}
          y2={PAD_T + chartH + 4}
          stroke="rgba(255,255,255,0.22)"
          strokeDasharray="2 3"
        />

        {/* Top column labels */}
        <text x={centerX - 10} y={15} textAnchor="end" fontSize="9.5" fill="#F45866" fontWeight="600">
          ← {metric === 'oi' ? 'Put OI' : metric === 'netDex' ? '−DEX' : 'Put / −GEX'}
        </text>
        <text x={centerX + 10} y={15} textAnchor="start" fontSize="9.5" fill="#18D49E" fontWeight="600">
          {metric === 'oi' ? 'Call OI' : metric === 'netDex' ? '+DEX' : 'Call / +GEX'} →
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
          const hideStrikeText =
            (spotBadgeY != null && Math.abs(cy - spotBadgeY) < 12) ||
            (flipBadgeY != null && Math.abs(cy - flipBadgeY) < 12);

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

          const valStr =
            metric === 'oi'
              ? `${fmtCount(row.callOi)} / ${fmtCount(row.putOi)}`
              : metric === 'callPutGex'
                ? fmtDollars((row.callGex || 0) - (row.putGex || 0))
                : fmtDollars(metric === 'netDex' ? row.netDex : row.netGex);

          const tagSuffix = isCallWall && isPutWall ? ' CW/PW' : isCallWall ? ' CW' : isPutWall ? ' PW' : '';
          const showRowText = visibleRows.length <= 44 || idx % 2 === 0 || isHovered || isPinned || isCallWall || isPutWall;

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
                  rx="3"
                  fill={isPinned ? 'rgba(96,165,250,0.11)' : 'rgba(255,255,255,0.045)'}
                  stroke={isPinned ? 'rgba(96,165,250,0.38)' : 'none'}
                />
              )}

              <line x1={PAD_L} x2={W - PAD_R} y1={cy} y2={cy} stroke="rgba(255,255,255,0.035)" />

              {/* Left strike axis */}
              {!hideStrikeText && showRowText && (
                <text
                  x={PAD_L - 8}
                  y={cy + 3.5}
                  textAnchor="end"
                  fontSize={isCallWall || isPutWall || isPinned ? '10.5' : '10'}
                  fontWeight={isCallWall || isPutWall || isPinned ? '700' : '500'}
                  fill={
                    isCallWall
                      ? '#18D49E'
                      : isPutWall
                        ? '#F45866'
                        : isPinned
                          ? '#EEF0F5'
                          : '#949CAB'
                  }
                >
                  {fmtPrice(row.strike)}
                </text>
              )}

              {/* Left bar (Put / -GEX / -DEX) */}
              {leftW > 0 && (
                <rect
                  x={centerX - leftW}
                  y={cy - barH / 2}
                  width={Math.max(2, leftW)}
                  height={barH}
                  rx="1.5"
                  fill={metric === 'netDex' ? '#E4B45A' : '#F45866'}
                  opacity={isHovered || isPinned ? 0.96 : 0.78}
                />
              )}

              {/* Right bar (Call / +GEX / +DEX) */}
              {rightW > 0 && (
                <rect
                  x={centerX}
                  y={cy - barH / 2}
                  width={Math.max(2, rightW)}
                  height={barH}
                  rx="1.5"
                  fill={metric === 'netDex' ? '#60A5FA' : '#18D49E'}
                  opacity={isHovered || isPinned ? 0.96 : 0.82}
                />
              )}

              {/* Right numeric value + concise wall marker (never hides actual $GEX!) */}
              {showRowText && (
                <text
                  x={W - PAD_R + 8}
                  y={cy + 3.5}
                  textAnchor="start"
                  fontSize="9.5"
                  fontWeight={isCallWall || isPutWall || isPinned ? '700' : '500'}
                  fill={
                    isCallWall && isPutWall
                      ? '#E4B45A'
                      : isCallWall
                        ? '#18D49E'
                        : isPutWall
                          ? '#F45866'
                          : '#8E99AB'
                  }
                >
                  {valStr}
                  {tagSuffix}
                </text>
              )}
            </g>
          );
        })}

        {/* Zero-Gamma Flip line & non-overlapping left-margin badge */}
        {flipY != null && (
          <g pointerEvents="none">
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={flipY}
              y2={flipY}
              stroke="#E4B45A"
              strokeWidth="1.4"
              strokeDasharray="5 3"
            />
            <rect x={4} y={flipBadgeY - 8.5} width={PAD_L - 10} height="17" rx="3" fill="#2A2416" stroke="#E4B45A" strokeWidth="0.9" />
            <text x={4 + (PAD_L - 10) / 2} y={flipBadgeY + 3.2} textAnchor="middle" fontSize="9" fontWeight="700" fill="#E4B45A">
              Flip {fmtPrice(zeroGamma)}
            </text>
          </g>
        )}

        {/* Spot horizontal reference & left-margin badge */}
        {spotY != null && (
          <g pointerEvents="none">
            <line
              x1={PAD_L}
              x2={W - PAD_R}
              y1={spotY}
              y2={spotY}
              stroke="#EEF0F5"
              strokeWidth="1.4"
              strokeDasharray="3 3"
            />
            <rect x={4} y={spotBadgeY - 8.5} width={PAD_L - 10} height="17" rx="3" fill="#EEF0F5" />
            <text x={4 + (PAD_L - 10) / 2} y={spotBadgeY + 3.2} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0F1116">
              Spot {fmtPrice(spot)}
            </text>
          </g>
        )}

        {/* What-If Simulated Spot marker */}
        {simY != null && (
          <g pointerEvents="none">
            <line x1={PAD_L} x2={W - PAD_R} y1={simY} y2={simY} stroke="#60A5FA" strokeWidth="1.6" />
            <rect x={W - PAD_R + 6} y={simY - 8.5} width={PAD_R - 12} height="17" rx="3" fill="#60A5FA" />
            <text x={W - PAD_R + 6 + (PAD_R - 12) / 2} y={simY + 3.2} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0F1116">
              Sim {fmtPrice(simSpot)}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
