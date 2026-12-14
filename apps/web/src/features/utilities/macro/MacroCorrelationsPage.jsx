import { useMemo, useState } from 'react';
import { Globe2, AlertTriangle, Lock } from 'lucide-react';
import { computeCurrencyStrength } from '@mavrix/shared';

import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useAuth } from '@/app/providers/AuthProvider';
import { isProUser } from '@/features/plan/PlanGate';
import { useMacroCorrelations } from '@/shared/api/proFeatures';

const DEFAULT_PAIRS = [
  { pair: 'EURUSD', changePct: 0.38 },
  { pair: 'GBPUSD', changePct: 0.52 },
  { pair: 'USDJPY', changePct: -0.45 },
  { pair: 'AUDUSD', changePct: 0.29 },
  { pair: 'USDCAD', changePct: -0.22 },
  { pair: 'USDCHF', changePct: -0.18 },
  { pair: 'NZDUSD', changePct: 0.16 },
];

const DEFAULT_CORR_SYMBOLS = ['NQ', 'ES', 'EURUSD', 'USDJPY', 'GC', 'CL'];

export default function MacroCorrelationsPage() {
  const { user } = useAuth();
  const isPro = isProUser(user);

  usePageHeader({
    title: 'Currency Strength & Macro Matrix',
    subtitle: '8-currency relative momentum & cross-asset Pearson correlations',
  });

  const [lookbackDays, setLookbackDays] = useState(60);
  const [manualPairs, setManualPairs] = useState(DEFAULT_PAIRS);
  const activeSyms = DEFAULT_CORR_SYMBOLS;

  const macroQuery = useMacroCorrelations({
    symbols: activeSyms,
    lookbackDays,
    enabled: isPro,
  });

  const strengthRows = useMemo(() => {
    if (isPro && macroQuery.data?.currencyStrength?.some((r) => r.pairsSampled > 0)) {
      return macroQuery.data.currencyStrength;
    }
    return computeCurrencyStrength(manualPairs);
  }, [isPro, macroQuery.data, manualPairs]);

  const corr = macroQuery.data?.correlation;
  const highOverlap = useMemo(() => {
    if (!corr?.matrix || !corr?.symbols) return [];
    const alerts = [];
    for (let i = 0; i < corr.symbols.length; i++) {
      for (let j = i + 1; j < corr.symbols.length; j++) {
        const v = corr.matrix[i]?.[j];
        if (v != null && Math.abs(v) >= 0.78) {
          alerts.push({ a: corr.symbols[i], b: corr.symbols[j], r: v });
        }
      }
    }
    return alerts;
  }, [corr]);

  const updatePair = (pair, val) => {
    setManualPairs((prev) =>
      prev.map((p) => (p.pair === pair ? { ...p, changePct: Number(val) || 0 } : p))
    );
  };

  const corrColor = (v) => {
    if (v == null) return 'bg-white/[0.03] text-[#5B6474]';
    if (v >= 0.7) return 'bg-[#18D49E]/25 text-[#18D49E] border-[#18D49E]/40';
    if (v >= 0.35) return 'bg-[#18D49E]/10 text-[#EEF0F5] border-white/10';
    if (v <= -0.7) return 'bg-[#F45866]/25 text-[#F45866] border-[#F45866]/40';
    if (v <= -0.35) return 'bg-[#F45866]/10 text-[#EEF0F5] border-white/10';
    return 'bg-white/[0.02] text-[#949CAB] border-white/[0.06]';
  };

  return (
    <div className="space-y-5">
      {/* Currency Strength Meter */}
      <section className="rounded-[14px] border border-white/[0.085] bg-[#101217] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div className="flex items-center gap-2">
            <Globe2 size={16} className="text-[#E4B45A]" />
            <h2 className="font-display text-[15px] font-bold text-[#EEF0F5]">
              8-Currency Relative Strength Meter
            </h2>
          </div>
          <span className="font-mono text-[11px] text-[#949CAB]">
            {isPro && macroQuery.data?.currencyStrength?.some((r) => r.pairsSampled > 0)
              ? 'Live MarketBar Feed'
              : 'Interactive Basket Estimator (Free)'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-2.5">
            {strengthRows.map((row) => {
              const pos = row.strengthScore >= 0;
              const width = Math.min(100, Math.abs(row.strengthScore));
              return (
                <div
                  key={row.currency}
                  className="grid grid-cols-12 items-center gap-3 rounded-[9px] border border-white/[0.05] bg-[#07080B]/70 px-3 py-2"
                >
                  <span className="col-span-2 font-mono text-[12.5px] font-bold text-[#EEF0F5]">
                    {row.currency}
                  </span>
                  <div className="col-span-7 h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pos ? 'bg-[#18D49E]' : 'bg-[#F45866]'}`}
                      style={{ width: `${Math.max(4, width)}%` }}
                    />
                  </div>
                  <span
                    className={`col-span-3 text-right font-mono text-[12px] font-bold tabular-nums ${
                      pos ? 'text-[#18D49E]' : 'text-[#F45866]'
                    }`}
                  >
                    {row.strengthScore > 0 ? '+' : ''}
                    {row.strengthScore.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5 rounded-[12px] border border-white/[0.06] bg-[#07080B]/70 p-3.5 space-y-2.5">
            <div className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#949CAB]">
              Session Pair % Moves (Adjust to Recalculate)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {manualPairs.map((p) => (
                <label key={p.pair} className="flex items-center justify-between gap-2 rounded-[8px] border border-white/[0.06] bg-[#101217] px-2.5 py-1.5">
                  <span className="font-mono text-[11.5px] font-semibold text-[#EEF0F5]">{p.pair}</span>
                  <input
                    type="number"
                    step="0.05"
                    value={p.changePct}
                    onChange={(e) => updatePair(p.pair, e.target.value)}
                    className="w-16 bg-transparent text-right font-mono text-[11.5px] text-[#E4B45A] tabular-nums focus:outline-none"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Pro Cross-Asset Correlation Matrix */}
      <section className="rounded-[14px] border border-white/[0.085] bg-[#101217] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
          <div>
            <h2 className="font-display text-[15px] font-bold text-[#EEF0F5]">
              Cross-Asset Correlation Matrix (Pearson r)
            </h2>
            <p className="text-[12px] text-[#949CAB]">
              Detect hidden double-risk exposure across indices, FX, metals, and crypto.
            </p>
          </div>
          {isPro && (
            <div className="flex items-center gap-2">
              {[20, 60, 120].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setLookbackDays(d)}
                  className={`rounded-[7px] border px-2.5 py-1 font-mono text-[11px] font-semibold ${
                    lookbackDays === d
                      ? 'border-[#E4B45A]/50 bg-[#E4B45A]/15 text-[#E4B45A]'
                      : 'border-white/10 text-[#949CAB]'
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          )}
        </div>

        {!isPro ? (
          <div className="rounded-[12px] border border-[#E4B45A]/30 bg-[#E4B45A]/[0.05] p-4 space-y-2">
            <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-wider text-[#E4B45A]">
              <Lock size={13} /> Pro Macro Lab
            </div>
            <p className="text-[13px] text-[#EEF0F5]">
              <b>Goal:</b> Stop accidentally doubling risk on correlated tickers (like NQ + ES or EURUSD + GBPUSD).
            </p>
            <p className="text-[12.5px] text-[#949CAB]">
              <b>Mechanism:</b> Live rolling 20d/60d/120d Pearson return correlation matrix built from server market bars + automated portfolio concentration warnings.
            </p>
          </div>
        ) : macroQuery.isLoading ? (
          <div className="py-10 text-center font-mono text-[12px] text-[#949CAB]">
            Computing rolling Pearson correlation matrix…
          </div>
        ) : !corr?.symbols?.length ? (
          <div className="rounded-[10px] border border-white/[0.07] bg-[#07080B] p-4 text-[12.5px] text-[#949CAB]">
            Not enough historical daily bars synced yet for selected tickers ({activeSyms.join(', ')}). Sync symbols via Admin Market Data or open them in Market Charts first.
          </div>
        ) : (
          <div className="space-y-4">
            {highOverlap.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[#E4B45A]/40 bg-[#E4B45A]/10 px-3.5 py-2.5 text-[12px] text-[#E4B45A]">
                <AlertTriangle size={14} />
                <span className="font-mono font-semibold">
                  Concentration Risk: {highOverlap.map((h) => `${h.a}/${h.b} (${h.r.toFixed(2)})`).join(' · ')}
                </span>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full border-collapse font-mono text-[12px] tabular-nums">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-[#949CAB]">Ticker</th>
                    {corr.symbols.map((s) => (
                      <th key={s} className="p-2 text-center text-[#EEF0F5]">{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {corr.symbols.map((rowSym, i) => (
                    <tr key={rowSym} className="border-t border-white/[0.05]">
                      <td className="p-2 font-bold text-[#EEF0F5]">{rowSym}</td>
                      {corr.symbols.map((colSym, j) => {
                        const val = corr.matrix[i]?.[j];
                        return (
                          <td key={colSym} className="p-1.5 text-center">
                            <span className={`inline-block w-14 rounded-[6px] border py-1 ${corrColor(val)}`}>
                              {val == null ? '—' : val.toFixed(2)}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
