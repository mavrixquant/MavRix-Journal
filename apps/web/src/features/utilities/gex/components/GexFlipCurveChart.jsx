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

function interpolateCurve(points, targetSpot) {
  if (!points.length || !Number.isFinite(targetSpot)) return null;
  if (targetSpot <= points[0].spot) return points[0].netGex;
  const last = points[points.length - 1];
  if (targetSpot >= last.spot) return last.netGex;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (targetSpot >= a.spot && targetSpot <= b.spot) {
      const span = b.spot - a.spot;
      const frac = span > 0 ? (targetSpot - a.spot) / span : 0;
      return a.netGex + (b.netGex - a.netGex) * frac;
    }
  }
  return null;
}

/**
 * Interactive SVG Cumulative Dealer Net GEX vs Hypothetical Spot Price curve.
 * Shows the exact SpotGamma-style Zero-Gamma Flip crossing and tracks the
 * What-If Spot Simulator dynamically.
 */
export default function GexFlipCurveChart({
  curve = [],
  spot = null,
  zeroGamma = null,
  hasGammaFlip = false,
  whatIfPct = 0,
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const points = useMemo(
    () =>
      Array.isArray(curve)
        ? curve
            .filter((p) => Number.isFinite(Number(p?.spot)) && Number.isFinite(Number(p?.netGex)))
            .map((p) => ({ spot: Number(p.spot), netGex: Number(p.netGex) }))
            .sort((a, b) => a.spot - b.spot)
        : [],
    [curve]
  );

  const simSpot = spot > 0 ? spot * (1 + whatIfPct / 100) : null;
  const simGex = useMemo(
    () => (whatIfPct !== 0 && simSpot != null ? interpolateCurve(points, simSpot) : null),
    [points, simSpot, whatIfPct]
  );

  if (points.length < 4) {
    return (
      <div className="gxp-empty-inline">
        Aggregate gamma curve unavailable for this snapshot. Refresh during or after a live sync to compute the spot-shock flip curve.
      </div>
    );
  }

  const W = 780;
  const H = 200;
  const PL = 62;
  const PR = 18;
  const PT = 18;
  const PB = 28;
  const pw = W - PL - PR;
  const ph = H - PT - PB;

  const minS = points[0].spot;
  const maxS = points[points.length - 1].spot;
  const sSpan = Math.max(maxS - minS, 0.01);

  const rawMinG = Math.min(0, ...points.map((p) => p.netGex));
  const rawMaxG = Math.max(0, ...points.map((p) => p.netGex));
  const gPad = Math.max((rawMaxG - rawMinG) * 0.12, 1);
  const minG = rawMinG - gPad;
  const maxG = rawMaxG + gPad;
  const gSpan = Math.max(maxG - minG, 1);

  const xOf = (s) => PL + ((s - minS) / sSpan) * pw;
  const yOf = (g) => PT + (1 - (g - minG) / gSpan) * ph;
  const zeroY = yOf(0);

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.spot).toFixed(1)},${yOf(p.netGex).toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${xOf(maxS).toFixed(1)},${zeroY.toFixed(1)} L${xOf(minS).toFixed(1)},${zeroY.toFixed(1)} Z`;

  const hoverPt = hoverIdx != null ? points[hoverIdx] : null;
  const activeReadout =
    hoverPt != null
      ? { label: 'Hover', spot: hoverPt.spot, netGex: hoverPt.netGex }
      : simGex != null
        ? { label: `Simulated (${whatIfPct > 0 ? '+' : ''}${whatIfPct.toFixed(1)}%)`, spot: simSpot, netGex: simGex }
        : spot != null
          ? { label: 'Current Spot', spot, netGex: interpolateCurve(points, spot) }
          : null;

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const clampedX = Math.max(PL, Math.min(W - PR, relX));
    const targetS = minS + ((clampedX - PL) / pw) * sSpan;
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < points.length; i++) {
      const d = Math.abs(points[i].spot - targetS);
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
          <span className="gxp-readout-key">{activeReadout?.label || 'Curve'}</span>
          {activeReadout && (
            <>
              <span className="gxp-mono">Spot {fmtPrice(activeReadout.spot)}</span>
              <span className="gxp-dot-sep">·</span>
              <span
                className="gxp-mono"
                style={{
                  color:
                    activeReadout.netGex == null
                      ? '#949CAB'
                      : activeReadout.netGex >= 0
                        ? '#18D49E'
                        : '#F45866',
                  fontWeight: 600,
                }}
              >
                Net GEX {fmtDollars(activeReadout.netGex)}
              </span>
            </>
          )}
        </div>
        <div className="gxp-readout-right">
          {hasGammaFlip && Number.isFinite(zeroGamma) ? (
            <span className="gxp-mono" style={{ color: '#E4B45A' }}>
              Flip {fmtPrice(zeroGamma)}
            </span>
          ) : (
            <span style={{ color: '#949CAB' }}>No zero crossing within ±12%</span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="gxp-svg-chart"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Aggregate dealer Net GEX versus hypothetical spot price curve"
      >
        <defs>
          <clipPath id="gxp-above-zero">
            <rect x={PL} y={PT} width={pw} height={Math.max(0, zeroY - PT)} />
          </clipPath>
          <clipPath id="gxp-below-zero">
            <rect x={PL} y={zeroY} width={pw} height={Math.max(0, PT + ph - zeroY)} />
          </clipPath>
        </defs>

        {/* Subtle horizontal guides */}
        {[rawMinG, 0, rawMaxG]
          .filter((v, idx, arr) => idx === arr.findIndex((x) => Math.abs(x - v) < 1))
          .map((val, idx) => {
            const y = yOf(val);
            const isZero = Math.abs(val) < 1;
            return (
              <g key={idx}>
                <line
                  x1={PL}
                  x2={W - PR}
                  y1={y}
                  y2={y}
                  stroke={isZero ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.06)'}
                  strokeDasharray={isZero ? '3 3' : undefined}
                />
                <text x={PL - 8} y={y + 3.5} textAnchor="end" fontSize="9.5" fill={isZero ? '#949CAB' : '#647084'}>
                  {isZero ? '$0' : fmtDollars(val)}
                </text>
              </g>
            );
          })}

        {/* Positive & negative fills clipped at $0 */}
        <path d={areaPath} fill="#18D49E" opacity="0.14" clipPath="url(#gxp-above-zero)" />
        <path d={areaPath} fill="#F45866" opacity="0.14" clipPath="url(#gxp-below-zero)" />
        <path d={linePath} fill="none" stroke="#18D49E" strokeWidth="2" clipPath="url(#gxp-above-zero)" />
        <path d={linePath} fill="none" stroke="#F45866" strokeWidth="2" clipPath="url(#gxp-below-zero)" />

        {/* Zero-Gamma Flip vertical line */}
        {hasGammaFlip && Number.isFinite(zeroGamma) && zeroGamma >= minS && zeroGamma <= maxS && (
          <g pointerEvents="none">
            <line
              x1={xOf(zeroGamma)}
              x2={xOf(zeroGamma)}
              y1={PT}
              y2={H - PB}
              stroke="#E4B45A"
              strokeWidth="1.25"
              strokeDasharray="4 3"
            />
            <circle cx={xOf(zeroGamma)} cy={zeroY} r="4" fill="#E4B45A" stroke="#0F1116" strokeWidth="1.5" />
          </g>
        )}

        {/* Current spot vertical reference */}
        {Number.isFinite(spot) && spot >= minS && spot <= maxS && (
          <g pointerEvents="none">
            <line
              x1={xOf(spot)}
              x2={xOf(spot)}
              y1={PT}
              y2={H - PB}
              stroke="rgba(238,240,245,0.6)"
              strokeWidth="1.25"
              strokeDasharray="2 3"
            />
            <text x={xOf(spot)} y={PT - 5} textAnchor="middle" fontSize="9.5" fill="#EEF0F5" fontWeight="600">
              Spot
            </text>
          </g>
        )}

        {/* What-If simulated spot marker */}
        {whatIfPct !== 0 && simSpot != null && simSpot >= minS && simSpot <= maxS && simGex != null && (
          <g pointerEvents="none">
            <line x1={xOf(simSpot)} x2={xOf(simSpot)} y1={PT} y2={H - PB} stroke="#60A5FA" strokeWidth="1.5" />
            <circle cx={xOf(simSpot)} cy={yOf(simGex)} r="4.5" fill="#60A5FA" stroke="#0F1116" strokeWidth="1.5" />
          </g>
        )}

        {/* Hover crosshair */}
        {hoverPt && (
          <g pointerEvents="none">
            <line
              x1={xOf(hoverPt.spot)}
              x2={xOf(hoverPt.spot)}
              y1={PT}
              y2={H - PB}
              stroke="rgba(255,255,255,0.3)"
              strokeWidth="1"
            />
            <circle
              cx={xOf(hoverPt.spot)}
              cy={yOf(hoverPt.netGex)}
              r="4"
              fill={hoverPt.netGex >= 0 ? '#18D49E' : '#F45866'}
              stroke="#0F1116"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* X-axis tick labels */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const val = minS + t * sSpan;
          return (
            <text key={t} x={xOf(val)} y={H - 8} textAnchor="middle" fontSize="9.5" fill="#7D889B">
              {fmtPrice(val)}
            </text>
          );
        })}
      </svg>
    </div>
  );
}
