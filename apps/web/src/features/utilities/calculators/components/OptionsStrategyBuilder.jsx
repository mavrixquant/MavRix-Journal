import { useMemo, useState } from 'react';
import { Lock, Plus, Trash2, Sparkles } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { isProUser } from '@/features/plan/PlanGate';
import { blackScholes } from '../lib/math.js';

const PRESETS = [
  {
    id: 'vertical-call',
    label: 'Bull Call Spread',
    pro: false,
    legs: [
      { id: 'l1', side: 'long', type: 'call', strike: 100, qty: 1, premium: 4.5 },
      { id: 'l2', side: 'short', type: 'call', strike: 110, qty: 1, premium: 1.5 },
    ],
  },
  {
    id: 'straddle',
    label: 'Long Straddle',
    pro: false,
    legs: [
      { id: 'l1', side: 'long', type: 'call', strike: 100, qty: 1, premium: 4.0 },
      { id: 'l2', side: 'long', type: 'put', strike: 100, qty: 1, premium: 3.8 },
    ],
  },
  {
    id: 'iron-condor',
    label: 'Iron Condor (4-Leg)',
    pro: true,
    legs: [
      { id: 'l1', side: 'long', type: 'put', strike: 90, qty: 1, premium: 1.1 },
      { id: 'l2', side: 'short', type: 'put', strike: 95, qty: 1, premium: 2.3 },
      { id: 'l3', side: 'short', type: 'call', strike: 105, qty: 1, premium: 2.2 },
      { id: 'l4', side: 'long', type: 'call', strike: 110, qty: 1, premium: 1.0 },
    ],
  },
  {
    id: 'butterfly',
    label: 'Call Butterfly',
    pro: true,
    legs: [
      { id: 'l1', side: 'long', type: 'call', strike: 95, qty: 1, premium: 6.4 },
      { id: 'l2', side: 'short', type: 'call', strike: 100, qty: 2, premium: 3.5 },
      { id: 'l3', side: 'long', type: 'call', strike: 105, qty: 1, premium: 1.4 },
    ],
  },
];

function legExpiryPnl(leg, spot) {
  const intrinsic = leg.type === 'call'
    ? Math.max(0, spot - leg.strike)
    : Math.max(0, leg.strike - spot);
  const sgn = leg.side === 'long' ? 1 : -1;
  return sgn * (intrinsic - leg.premium) * leg.qty * 100;
}

function fmtUsd(v) {
  if (!Number.isFinite(v)) return '—';
  const sign = v > 0 ? '+' : v < 0 ? '-' : '';
  return `${sign}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

export default function OptionsStrategyBuilder() {
  const { user } = useAuth();
  const isPro = isProUser(user);

  const [spot, setSpot] = useState(100);
  const [dte, setDte] = useState(21);
  const [iv, setIv] = useState(24);
  const [legs, setLegs] = useState(PRESETS[0].legs);

  const visibleLegs = isPro ? legs : legs.slice(0, 2);

  const applyPreset = (preset) => {
    if (preset.pro && !isPro) return;
    setLegs(preset.legs.map((l, i) => ({ ...l, id: `p_${Date.now()}_${i}` })));
  };

  const addLeg = () => {
    if (!isPro && visibleLegs.length >= 2) return;
    setLegs((prev) => [
      ...prev,
      { id: `leg_${Date.now()}`, side: 'long', type: 'call', strike: Number(spot) || 100, qty: 1, premium: 2.5 },
    ]);
  };

  const updateLeg = (id, key, val) => {
    setLegs((prev) => prev.map((l) => (l.id === id ? { ...l, [key]: val } : l)));
  };

  const removeLeg = (id) => {
    if (visibleLegs.length <= 1) return;
    setLegs((prev) => prev.filter((l) => l.id !== id));
  };

  const model = useMemo(() => {
    const baseSpot = Math.max(1, Number(spot) || 100);
    const minX = Math.max(1, baseSpot * 0.78);
    const maxX = baseSpot * 1.22;
    const steps = 60;
    const points = [];
    let maxProfit = -Infinity;
    let maxLoss = Infinity;
    const breakevens = [];

    const tYears = Math.max(0.001, (Number(dte) || 1) / 365);
    const sigma = Math.max(0.02, (Number(iv) || 20) / 100);

    for (let i = 0; i <= steps; i++) {
      const s = minX + ((maxX - minX) * i) / steps;
      const expiryPnl = visibleLegs.reduce((acc, l) => acc + legExpiryPnl(l, s), 0);
      let theoPnl = expiryPnl;
      if (isPro) {
        theoPnl = visibleLegs.reduce((acc, l) => {
          const g = blackScholes({ type: l.type, S: s, K: l.strike, T: tYears, sigma, r: 0.045, q: 0 });
          const sgn = l.side === 'long' ? 1 : -1;
          return acc + sgn * (g.price - l.premium) * l.qty * 100;
        }, 0);
      }
      if (expiryPnl > maxProfit) maxProfit = expiryPnl;
      if (expiryPnl < maxLoss) maxLoss = expiryPnl;
      if (points.length > 0) {
        const prev = points[points.length - 1];
        if ((prev.expiryPnl < 0 && expiryPnl >= 0) || (prev.expiryPnl >= 0 && expiryPnl < 0)) {
          const frac = Math.abs(prev.expiryPnl) / (Math.abs(prev.expiryPnl) + Math.abs(expiryPnl) || 1);
          breakevens.push(prev.s + (s - prev.s) * frac);
        }
      }
      points.push({ s, expiryPnl, theoPnl });
    }

    const greeks = visibleLegs.reduce(
      (acc, l) => {
        const g = blackScholes({ type: l.type, S: baseSpot, K: l.strike, T: tYears, sigma, r: 0.045, q: 0 });
        const sgn = l.side === 'long' ? 1 : -1;
        return {
          delta: acc.delta + sgn * g.delta * l.qty * 100,
          gamma: acc.gamma + sgn * g.gamma * l.qty * 100,
          theta: acc.theta + sgn * g.theta * l.qty * 100,
          vega: acc.vega + sgn * g.vega * l.qty * 100,
        };
      },
      { delta: 0, gamma: 0, theta: 0, vega: 0 }
    );

    const netDebit = visibleLegs.reduce(
      (acc, l) => acc + (l.side === 'long' ? 1 : -1) * l.premium * l.qty * 100,
      0
    );

    return { points, maxProfit, maxLoss, breakevens, greeks, netDebit, minX, maxX };
  }, [visibleLegs, spot, dte, iv, isPro]);

  // SVG dimensions
  const W = 680;
  const H = 240;
  const PAD = 28;
  const ys = model.points.flatMap((p) => (isPro ? [p.expiryPnl, p.theoPnl] : [p.expiryPnl])).concat([0]);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const ySpan = Math.max(100, maxY - minY);
  const mapX = (s) => PAD + ((s - model.minX) / (model.maxX - model.minX || 1)) * (W - PAD * 2);
  const mapY = (v) => H - PAD - ((v - minY) / ySpan) * (H - PAD * 2);

  const expiryPath = model.points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.s).toFixed(1)} ${mapY(p.expiryPnl).toFixed(1)}`)
    .join(' ');
  const theoPath = isPro
    ? model.points
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.s).toFixed(1)} ${mapY(p.theoPnl).toFixed(1)}`)
        .join(' ')
    : '';
  const zeroY = mapY(0);
  const spotX = mapX(Number(spot) || 100);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Legs & Underlying */}
        <section className="lg:col-span-5 rounded-[14px] border border-white/[0.085] bg-[#101217] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#EEF0F5]">
              Strategy Legs ({visibleLegs.length}{!isPro ? ' / 2 Free' : ''})
            </span>
            <button
              type="button"
              onClick={addLeg}
              disabled={!isPro && visibleLegs.length >= 2}
              className="inline-flex items-center gap-1 rounded-[7px] border border-white/15 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#EEF0F5] transition hover:border-[#E4B45A]/50 hover:text-[#E4B45A] disabled:opacity-45"
            >
              {!isPro && visibleLegs.length >= 2 ? <Lock size={11} /> : <Plus size={11} />}
              Add Leg
            </button>
          </div>

          {/* Presets */}
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((pr) => (
              <button
                key={pr.id}
                type="button"
                onClick={() => applyPreset(pr)}
                className={`inline-flex items-center gap-1 rounded-[6px] border px-2 py-1 font-mono text-[10.5px] transition ${
                  pr.pro && !isPro
                    ? 'border-white/[0.06] bg-white/[0.02] text-[#5B6474] cursor-not-allowed'
                    : 'border-white/10 bg-white/[0.03] text-[#949CAB] hover:border-[#E4B45A]/40 hover:text-[#EEF0F5]'
                }`}
                title={pr.pro && !isPro ? '4-leg presets require Pro' : pr.label}
              >
                {pr.pro && !isPro && <Lock size={10} />}
                {pr.label}
              </button>
            ))}
          </div>

          {/* Underlying & Greeks Simulation controls */}
          <div className="grid grid-cols-3 gap-2.5">
            <label className="block">
              <span className="block font-mono text-[10px] uppercase text-[#949CAB] mb-1">Spot Price</span>
              <input
                type="number"
                value={spot}
                onChange={(e) => setSpot(Number(e.target.value))}
                className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-1.5 font-mono text-[12.5px] text-[#EEF0F5] tabular-nums"
              />
            </label>
            <label className="block">
              <span className="flex items-center gap-1 font-mono text-[10px] uppercase text-[#949CAB] mb-1">
                DTE {!isPro && <Lock size={9} className="text-[#E4B45A]" />}
              </span>
              <input
                type="number"
                min={1}
                value={dte}
                disabled={!isPro}
                onChange={(e) => setDte(Number(e.target.value))}
                className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-1.5 font-mono text-[12.5px] text-[#EEF0F5] tabular-nums disabled:opacity-50"
              />
            </label>
            <label className="block">
              <span className="flex items-center gap-1 font-mono text-[10px] uppercase text-[#949CAB] mb-1">
                IV % {!isPro && <Lock size={9} className="text-[#E4B45A]" />}
              </span>
              <input
                type="number"
                min={1}
                value={iv}
                disabled={!isPro}
                onChange={(e) => setIv(Number(e.target.value))}
                className="w-full rounded-[8px] border border-white/10 bg-[#07080B] px-2.5 py-1.5 font-mono text-[12.5px] text-[#EEF0F5] tabular-nums disabled:opacity-50"
              />
            </label>
          </div>

          {/* Legs editor */}
          <div className="space-y-2">
            {visibleLegs.map((leg, idx) => (
              <div
                key={leg.id}
                className="grid grid-cols-12 items-center gap-1.5 rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 p-2"
              >
                <select
                  aria-label={`Leg ${idx + 1} side`}
                  value={leg.side}
                  onChange={(e) => updateLeg(leg.id, 'side', e.target.value)}
                  className="col-span-3 rounded-[6px] border border-white/10 bg-[#101217] px-1.5 py-1 font-mono text-[11px] text-[#EEF0F5]"
                >
                  <option value="long">Long</option>
                  <option value="short">Short</option>
                </select>
                <select
                  aria-label={`Leg ${idx + 1} type`}
                  value={leg.type}
                  onChange={(e) => updateLeg(leg.id, 'type', e.target.value)}
                  className="col-span-2 rounded-[6px] border border-white/10 bg-[#101217] px-1.5 py-1 font-mono text-[11px] text-[#EEF0F5]"
                >
                  <option value="call">Call</option>
                  <option value="put">Put</option>
                </select>
                <input
                  type="number"
                  aria-label={`Leg ${idx + 1} strike`}
                  value={leg.strike}
                  onChange={(e) => updateLeg(leg.id, 'strike', Number(e.target.value))}
                  placeholder="Strike"
                  className="col-span-3 rounded-[6px] border border-white/10 bg-[#101217] px-2 py-1 font-mono text-[11.5px] text-[#EEF0F5] tabular-nums"
                />
                <input
                  type="number"
                  step="0.05"
                  aria-label={`Leg ${idx + 1} premium`}
                  value={leg.premium}
                  onChange={(e) => updateLeg(leg.id, 'premium', Number(e.target.value))}
                  placeholder="Prem"
                  className="col-span-2 rounded-[6px] border border-white/10 bg-[#101217] px-2 py-1 font-mono text-[11.5px] text-[#EEF0F5] tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  aria-label={`Leg ${idx + 1} qty`}
                  value={leg.qty}
                  onChange={(e) => updateLeg(leg.id, 'qty', Math.max(1, Number(e.target.value) || 1))}
                  className="col-span-1 rounded-[6px] border border-white/10 bg-[#101217] px-1.5 py-1 font-mono text-[11px] text-[#EEF0F5] text-center tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => removeLeg(leg.id)}
                  disabled={visibleLegs.length <= 1}
                  className="col-span-1 inline-flex justify-center text-[#949CAB] hover:text-[#F45866] disabled:opacity-30"
                  aria-label="Remove leg"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>

          {!isPro && (
            <div className="rounded-[10px] border border-[#E4B45A]/30 bg-[#E4B45A]/[0.06] p-3 text-[12px] text-[#EEF0F5]">
              <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#E4B45A] mb-1">
                <Sparkles size={12} /> Pro Strategy Lab
              </div>
              <p className="text-[#949CAB] leading-relaxed">
                Free unlocks up to 2-leg verticals &amp; straddles at expiration. Upgrade to Pro to model 4-leg Iron Condors, live Black-Scholes T+0 curves, IV crush scenarios, and Portfolio Greeks.
              </p>
            </div>
          )}
        </section>

        {/* Right: Payoff Diagram & Summary Tiles */}
        <section className="lg:col-span-7 rounded-[14px] border border-white/[0.085] bg-[#101217] p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 p-2.5">
              <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">Net Debit / Credit</span>
              <span className={`font-mono text-[15px] font-bold tabular-nums ${model.netDebit <= 0 ? 'text-[#18D49E]' : 'text-[#EEF0F5]'}`}>
                {model.netDebit <= 0 ? `${fmtUsd(Math.abs(model.netDebit))} CR` : `${fmtUsd(-model.netDebit)} DR`}
              </span>
            </div>
            <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 p-2.5">
              <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">Max Profit (Range)</span>
              <span className="font-mono text-[15px] font-bold text-[#18D49E] tabular-nums">{fmtUsd(model.maxProfit)}</span>
            </div>
            <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 p-2.5">
              <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">Max Loss (Range)</span>
              <span className="font-mono text-[15px] font-bold text-[#F45866] tabular-nums">{fmtUsd(model.maxLoss)}</span>
            </div>
            <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 p-2.5">
              <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">Breakeven(s)</span>
              <span className="font-mono text-[13px] font-bold text-[#E4B45A] tabular-nums">
                {model.breakevens.length ? model.breakevens.map((b) => b.toFixed(2)).join(' · ') : '—'}
              </span>
            </div>
          </div>

          <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B] p-3">
            <div className="flex items-center justify-between text-[11px] font-mono text-[#949CAB] mb-2">
              <span>Payoff Curve vs Underlying ({model.minX.toFixed(0)} – {model.maxX.toFixed(0)})</span>
              <span className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-[#18D49E]">
                  <i className="inline-block h-[2px] w-3 bg-[#18D49E]" /> Expiry
                </span>
                {isPro && (
                  <span className="inline-flex items-center gap-1.5 text-[#4DA6FF]">
                    <i className="inline-block h-[2px] w-3 bg-[#4DA6FF]" /> T+0 ({dte}d / {iv}% IV)
                  </span>
                )}
              </span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 overflow-visible">
              <line x1={PAD} y1={zeroY} x2={W - PAD} y2={zeroY} stroke="rgba(255,255,255,0.18)" strokeDasharray="4 4" />
              <line x1={spotX} y1={PAD} x2={spotX} y2={H - PAD} stroke="#E4B45A" strokeOpacity="0.45" strokeDasharray="3 3" />
              <path d={expiryPath} fill="none" stroke="#18D49E" strokeWidth="2.4" strokeLinecap="round" />
              {isPro && (
                <path d={theoPath} fill="none" stroke="#4DA6FF" strokeWidth="1.8" strokeDasharray="5 3" />
              )}
              <text x={spotX + 4} y={PAD + 10} fill="#E4B45A" fontSize="10" fontFamily="monospace">
                Spot {spot}
              </text>
              <text x={PAD} y={H - 6} fill="#5B6474" fontSize="10" fontFamily="monospace">
                {model.minX.toFixed(1)}
              </text>
              <text x={W - PAD - 30} y={H - 6} fill="#5B6474" fontSize="10" fontFamily="monospace">
                {model.maxX.toFixed(1)}
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-4 gap-2.5">
            {[
              { label: 'Net Delta', val: isPro ? model.greeks.delta.toFixed(1) : 'Pro' },
              { label: 'Net Gamma', val: isPro ? model.greeks.gamma.toFixed(2) : 'Pro' },
              { label: 'Theta / Day', val: isPro ? fmtUsd(model.greeks.theta) : 'Pro' },
              { label: 'Vega / 1% IV', val: isPro ? fmtUsd(model.greeks.vega) : 'Pro' },
            ].map((g) => (
              <div key={g.label} className="rounded-[10px] border border-white/[0.06] bg-[#07080B]/70 px-3 py-2">
                <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">{g.label}</span>
                <span className="font-mono text-[13.5px] font-bold text-[#EEF0F5] tabular-nums">{g.val}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
