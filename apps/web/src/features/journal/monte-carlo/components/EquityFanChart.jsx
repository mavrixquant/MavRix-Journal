import { useId, useMemo, useState } from 'react';
import { useElementSize } from '@/features/dashboard/components/viz/useElementSize';
import { clamp, niceTicks, pathFrom } from '@/features/dashboard/components/viz/utils';

const M = { l: 64, r: 18, t: 18, b: 28 };

function formatMoneyShort(val) {
  const n = Number(val) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}$${(abs / 1_000).toFixed(1)}k`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(2)}k`;
  return `${sign}$${Math.round(abs).toLocaleString()}`;
}

function formatMoneyExact(val) {
  const n = Number(val) || 0;
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

function formatPctDelta(val, base) {
  if (!base) return '0.0%';
  const pct = ((val - base) / base) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`;
}

export default function EquityFanChart({ tier, mode, propSpec, ruinThresholdPct }) {
  const uid = useId().replace(/:/g, '');
  const [wrapRef, { width, height }] = useElementSize();
  const [hoverIdx, setHoverIdx] = useState(null);

  const series = useMemo(() => tier?.equityQuantileSeries || [], [tier]);
  const samplePaths = useMemo(() => tier?.samplePaths || [], [tier]);
  const initialBalance = tier?.initialBalance || 100000;

  const model = useMemo(() => {
    if (!series.length) return null;

    let lo = initialBalance;
    let hi = initialBalance;
    for (const pt of series) {
      if (pt.p5 < lo) lo = pt.p5;
      if (pt.p95 > hi) hi = pt.p95;
    }

    const thresholds = [];
    const ruinFloor = initialBalance * (1 - (Number(ruinThresholdPct) || 20) / 100);

    if (mode === 'prop' && propSpec) {
      const maxDdFloor = initialBalance - propSpec.maxDrawdownUsd;
      thresholds.push({
        value: maxDdFloor,
        label: `Max DD (-${propSpec.maxDrawdownPct}%)`,
        tone: 'loss',
      });
      if (propSpec.phases?.[0]) {
        const p1Target = initialBalance + propSpec.phases[0].targetUsd;
        thresholds.push({
          value: p1Target,
          label: `P1 Target (+${propSpec.phases[0].targetPct}%)`,
          tone: 'win',
        });
      }
      if (maxDdFloor < lo && maxDdFloor >= lo * 0.7) lo = maxDdFloor;
      if (propSpec.phases?.[0]) {
        const p1 = initialBalance + propSpec.phases[0].targetUsd;
        if (p1 > hi && p1 <= hi * 1.35) hi = p1;
      }
    } else {
      thresholds.push({
        value: ruinFloor,
        label: `Ruin Floor (-${ruinThresholdPct}%)`,
        tone: 'loss',
      });
      if (ruinFloor < lo && ruinFloor >= lo * 0.7) lo = ruinFloor;
    }

    const span = Math.max(initialBalance * 0.04, hi - lo);
    return {
      lo: Math.max(0, lo - span * 0.08),
      hi: hi + span * 0.08,
      thresholds,
    };
  }, [series, initialBalance, mode, propSpec, ruinThresholdPct]);

  const geo = useMemo(() => {
    if (!model || !series.length || width < 120 || height < 120) return null;
    const N = series.length;
    const innerW = Math.max(10, width - M.l - M.r);
    const innerH = Math.max(10, height - M.t - M.b);

    const x = (idx) => M.l + (N <= 1 ? innerW / 2 : (idx / (N - 1)) * innerW);
    const y = (val) => M.t + innerH - ((val - model.lo) / (model.hi - model.lo)) * innerH;

    const p95Pts = series.map((pt, i) => [x(i), y(pt.p95)]);
    const p75Pts = series.map((pt, i) => [x(i), y(pt.p75)]);
    const p50Pts = series.map((pt, i) => [x(i), y(pt.p50)]);
    const p25Pts = series.map((pt, i) => [x(i), y(pt.p25)]);
    const p5Pts = series.map((pt, i) => [x(i), y(pt.p5)]);

    const band95 = `${pathFrom(p95Pts)}L${p5Pts
      .slice()
      .reverse()
      .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
      .join('L')}Z`;

    const band75 = `${pathFrom(p75Pts)}L${p25Pts
      .slice()
      .reverse()
      .map(([px, py]) => `${px.toFixed(1)},${py.toFixed(1)}`)
      .join('L')}Z`;

    const p50Line = pathFrom(p50Pts);
    const p95Line = pathFrom(p95Pts);
    const p5Line = pathFrom(p5Pts);

    const traceLines = samplePaths.slice(0, 18).map((sp) => ({
      id: sp.id,
      status: sp.propStatus,
      ruined: sp.ruined,
      d: pathFrom(
        sp.values.map((v, i) => [x(i), y(clamp(v, model.lo, model.hi))])
      ),
    }));

    const yTicks = niceTicks(model.lo, model.hi, innerH > 220 ? 5 : 4).filter(
      (t) => t >= model.lo && t <= model.hi
    );

    const xLabelCount = Math.min(N, innerW > 560 ? 6 : 4);
    const xIndices =
      xLabelCount <= 1
        ? [0]
        : [
            ...new Set(
              Array.from({ length: xLabelCount }, (_, k) =>
                Math.round((k * (N - 1)) / (xLabelCount - 1))
              )
            ),
          ];

    return {
      N,
      innerW,
      innerH,
      x,
      y,
      band95,
      band75,
      p50Line,
      p95Line,
      p5Line,
      traceLines,
      yTicks,
      xIndices,
    };
  }, [model, series, samplePaths, width, height]);

  const onPointerMove = (e) => {
    if (!geo || geo.N <= 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = ((e.clientX - rect.left - M.l) / geo.innerW) * (geo.N - 1);
    setHoverIdx(clamp(Math.round(raw), 0, geo.N - 1));
  };

  const activePoint = hoverIdx != null && series[hoverIdx] ? series[hoverIdx] : null;
  const activeX = hoverIdx != null && geo ? geo.x(hoverIdx) : null;
  const tooltipRight = activeX != null && activeX > width * 0.62;

  return (
    <div ref={wrapRef} className="mc-fan-wrap">
      {!series.length && (
        <div className="pc-empty">
          <b>No simulation paths yet</b>
          <span>Adjust parameters or add trades to generate equity trajectories.</span>
        </div>
      )}

      {series.length > 0 && geo && (
        <>
          <svg
            className="mc-fan-svg"
            width={width}
            height={height}
            onPointerMove={onPointerMove}
            onPointerLeave={() => setHoverIdx(null)}
            role="img"
            aria-label="Monte Carlo equity quantile trajectories"
          >
            <defs>
              <linearGradient id={`mcConeOuter-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.14" />
                <stop offset="100%" stopColor="var(--d-loss)" stopOpacity="0.06" />
              </linearGradient>
              <linearGradient id={`mcConeInner-${uid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.08" />
              </linearGradient>
            </defs>

            {/* Y Grid & Labels */}
            {geo.yTicks.map((tick) => {
              const ty = geo.y(tick);
              return (
                <g key={tick}>
                  <line
                    x1={M.l}
                    x2={M.l + geo.innerW}
                    y1={ty}
                    y2={ty}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                  <text
                    x={M.l - 8}
                    y={ty + 3.5}
                    textAnchor="end"
                    className="mc-axis-txt"
                  >
                    {formatMoneyShort(tick)}
                  </text>
                </g>
              );
            })}

            {/* Starting Equity Baseline */}
            {initialBalance >= model.lo && initialBalance <= model.hi && (
              <line
                x1={M.l}
                x2={M.l + geo.innerW}
                y1={geo.y(initialBalance)}
                y2={geo.y(initialBalance)}
                stroke="rgba(255,255,255,0.22)"
                strokeDasharray="3 4"
                strokeWidth="1"
              />
            )}

            {/* Prop / Ruin Reference Lines */}
            {model.thresholds.map((th) => {
              if (th.value < model.lo || th.value > model.hi) return null;
              const ty = geo.y(th.value);
              const color = th.tone === 'win' ? 'var(--d-win)' : 'var(--d-loss)';
              return (
                <g key={th.label}>
                  <line
                    x1={M.l}
                    x2={M.l + geo.innerW}
                    y1={ty}
                    y2={ty}
                    stroke={color}
                    strokeOpacity="0.55"
                    strokeDasharray="5 4"
                    strokeWidth="1.2"
                  />
                  <text
                    x={M.l + geo.innerW - 4}
                    y={ty - 5}
                    textAnchor="end"
                    className="mc-thresh-txt"
                    style={{ fill: color }}
                  >
                    {th.label}
                  </text>
                </g>
              );
            })}

            {/* Sample Thinned Paths */}
            {geo.traceLines.map((tr) => (
              <path
                key={tr.id}
                d={tr.d}
                fill="none"
                stroke={
                  tr.ruined || tr.status === 'daily-loss' || tr.status === 'max-drawdown'
                    ? 'rgba(244, 88, 102, 0.14)'
                    : 'rgba(255, 255, 255, 0.08)'
                }
                strokeWidth="1"
              />
            ))}

            {/* P5–P95 and P25–P75 Cones */}
            <path d={geo.band95} fill={`url(#mcConeOuter-${uid})`} />
            <path d={geo.band75} fill={`url(#mcConeInner-${uid})`} />

            {/* Quantile Boundary Curves */}
            <path
              d={geo.p95Line}
              fill="none"
              stroke="var(--d-win)"
              strokeOpacity="0.72"
              strokeDasharray="4 4"
              strokeWidth="1.4"
            />
            <path
              d={geo.p5Line}
              fill="none"
              stroke="var(--d-loss)"
              strokeOpacity="0.78"
              strokeDasharray="4 4"
              strokeWidth="1.4"
            />

            {/* P50 Median Focal Curve */}
            <path
              d={geo.p50Line}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />

            {/* X-Axis Labels */}
            {geo.xIndices.map((idx) => (
              <text
                key={idx}
                x={geo.x(idx)}
                y={M.t + geo.innerH + 18}
                textAnchor={idx === 0 ? 'start' : idx === geo.N - 1 ? 'end' : 'middle'}
                className="mc-axis-txt"
              >
                {series[idx].trade === 0 ? 'Start' : `T${series[idx].trade}`}
              </text>
            ))}

            {/* Hover Scrub Hairline & Quantile Dots */}
            {activePoint && activeX != null && (
              <g>
                <line
                  x1={activeX}
                  x2={activeX}
                  y1={M.t}
                  y2={M.t + geo.innerH}
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="1"
                />
                <circle cx={activeX} cy={geo.y(activePoint.p95)} r="3.5" fill="var(--d-win)" />
                <circle cx={activeX} cy={geo.y(activePoint.p50)} r="4.5" fill="var(--accent)" stroke="#0D0F14" strokeWidth="1.5" />
                <circle cx={activeX} cy={geo.y(activePoint.p5)} r="3.5" fill="var(--d-loss)" />
              </g>
            )}
          </svg>

          {activePoint && (
            <div
              className={`mc-fan-tip ${tooltipRight ? 'is-left' : 'is-right'}`}
              style={{
                left: tooltipRight ? undefined : Math.min(width - 210, activeX + 12),
                right: tooltipRight ? Math.max(12, width - activeX + 12) : undefined,
              }}
            >
              <div className="mc-tip-head">
                {activePoint.trade === 0 ? 'Initial Equity' : `After Trade #${activePoint.trade}`}
              </div>
              <div className="mc-tip-row pos">
                <span>P95 Upper</span>
                <b>{formatMoneyExact(activePoint.p95)} ({formatPctDelta(activePoint.p95, initialBalance)})</b>
              </div>
              <div className="mc-tip-row">
                <span>P75</span>
                <b>{formatMoneyExact(activePoint.p75)} ({formatPctDelta(activePoint.p75, initialBalance)})</b>
              </div>
              <div className="mc-tip-row is-accent">
                <span>P50 Median</span>
                <b>{formatMoneyExact(activePoint.p50)} ({formatPctDelta(activePoint.p50, initialBalance)})</b>
              </div>
              <div className="mc-tip-row">
                <span>P25</span>
                <b>{formatMoneyExact(activePoint.p25)} ({formatPctDelta(activePoint.p25, initialBalance)})</b>
              </div>
              <div className="mc-tip-row neg">
                <span>P5 Lower</span>
                <b>{formatMoneyExact(activePoint.p5)} ({formatPctDelta(activePoint.p5, initialBalance)})</b>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
