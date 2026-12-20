import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Copy,
  EyeOff,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { usePublicTraderTrackRecord } from '@/shared/api/wave3';

function EquityCurveChart({ points = [], showUsd = false }) {
  if (!points || points.length < 2) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-white/10 text-xs text-[#9098A9]">
        Insufficient verified executions to render equity curve.
      </div>
    );
  }
  const W = 720;
  const H = 180;
  const pad = 16;
  const values = points.map((p) => (showUsd && p.equityUsd != null ? p.equityUsd : p.returnPct));
  const min = Math.min(...values, showUsd ? values[0] : 0);
  const max = Math.max(...values, showUsd ? values[0] : 0);
  const range = max - min || 1;
  const stepX = (W - pad * 2) / Math.max(1, values.length - 1);

  const coords = values.map((v, i) => [
    pad + i * stepX,
    H - pad - ((v - min) / range) * (H - pad * 2),
  ]);
  const line = coords.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const positive = values[values.length - 1] >= (showUsd ? values[0] : 0);
  const stroke = positive ? '#18D49E' : '#F45866';

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-48 w-full" preserveAspectRatio="none">
      <defs>
        <linearGradient id="pubEqFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W - pad},${H - pad} L${pad},${H - pad} Z`} fill="url(#pubEqFill)" />
      <path d={line} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export default function PublicTraderProfilePage() {
  const { handle } = useParams();
  const { data, isLoading, isError, error } = usePublicTraderTrackRecord(handle);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success('Profile link copied');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Unable to copy link');
    }
  };

  const trader = data?.trader;
  const stats = data?.stats;
  const symbols = data?.symbols || [];
  const recentTrades = data?.recentTrades || [];

  return (
    <div className="min-h-screen bg-[#07080B] px-4 py-6 text-[#EEF0F5]">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Topbar */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#101217] px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5 text-white no-underline">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E4B45A] font-black text-[#090B0E]">
              M
            </span>
            <div>
              <div className="text-sm font-bold">MavRix Journal</div>
              <div className="font-mono text-[10px] uppercase tracking-widest text-[#9098A9]">
                Verified Public Track Record · No Login Required
              </div>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {trader && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-[#C7CEDB] hover:text-white"
              >
                {copied ? <Check size={13} className="text-[#18D49E]" /> : <Copy size={13} />}
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </button>
            )}
            <Link
              to="/journal"
              className="rounded-lg bg-[#E4B45A] px-3 py-1.5 text-xs font-bold text-[#090B0E] no-underline hover:brightness-105"
            >
              Open MavRix
            </Link>
          </div>
        </header>

        {isLoading ? (
          <div className="space-y-4">
            <div className="h-32 animate-pulse rounded-2xl bg-white/[0.04]" />
            <div className="h-56 animate-pulse rounded-2xl bg-white/[0.04]" />
          </div>
        ) : isError || !trader ? (
          <div className="rounded-2xl border border-white/10 bg-[#101217] p-12 text-center">
            <Lock size={26} className="mx-auto text-[#E4B45A]" />
            <h1 className="mt-3 text-xl font-bold text-white">Public Trader Profile Unavailable</h1>
            <p className="mx-auto mt-1 max-w-md text-xs text-[#9098A9]">
              {error?.message || 'This handle is private or does not exist.'}
            </p>
            <Link
              to="/"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-white"
            >
              <ArrowLeft size={13} /> Back to Home
            </Link>
          </div>
        ) : (
          <>
            {/* Trader Hero */}
            <section className="rounded-2xl border border-white/10 bg-[#101217] p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E4B45A]/30 bg-[#E4B45A]/10 text-xl font-black text-[#E4B45A]">
                    {(trader.displayName || trader.handle || 'T')[0].toUpperCase()}
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-extrabold text-white">{trader.displayName}</h1>
                      <span className="font-mono text-xs text-[#9098A9]">@{trader.handle}</span>
                      <span className="inline-flex items-center gap-1 rounded border border-[#18D49E]/40 bg-[#18D49E]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#18D49E]">
                        <BadgeCheck size={11} /> Verified Accounts ({trader.verifiedAccountsCount})
                      </span>
                    </div>
                    {trader.bio && <p className="mt-1 text-xs text-[#C7CEDB]">{trader.bio}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#9098A9]">
                      <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-2 py-0.5">
                        <ShieldCheck size={11} className="text-[#18D49E]" />
                        {trader.brokerSyncedTradesCount} Broker-Synced Trades
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/[0.03] px-2 py-0.5">
                        <EyeOff size={11} className="text-[#E4B45A]" />
                        Private Notes &amp; PII Redacted
                      </span>
                      {!trader.showDollarAmounts && (
                        <span className="rounded border border-white/10 bg-white/[0.03] px-2 py-0.5">
                          Percentages-Only Mode
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* KPIs */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Total Trades</div>
                <div className="mt-1 font-mono text-lg font-bold text-white">{stats.tradeCount}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Win Rate</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#18D49E]">{stats.winRate}%</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Profit Factor</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#E4B45A]">{stats.profitFactor}</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Return %</div>
                <div className={`mt-1 font-mono text-lg font-bold ${stats.totalReturnPct >= 0 ? 'text-[#18D49E]' : 'text-[#FB7185]'}`}>
                  {stats.totalReturnPct >= 0 ? '+' : ''}
                  {stats.totalReturnPct}%
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
                <div className="font-mono text-[10px] uppercase text-[#9098A9]">Max Drawdown</div>
                <div className="mt-1 font-mono text-lg font-bold text-[#FB7185]">-{stats.maxDrawdownPct}%</div>
              </div>
              {trader.showDollarAmounts && stats.netPnl != null && (
                <div className="rounded-xl border border-white/10 bg-[#101217] p-3.5">
                  <div className="font-mono text-[10px] uppercase text-[#9098A9]">Net P&amp;L</div>
                  <div className={`mt-1 font-mono text-lg font-bold ${stats.netPnl >= 0 ? 'text-[#18D49E]' : 'text-[#FB7185]'}`}>
                    {stats.netPnl >= 0 ? '+' : '-'}${Math.abs(stats.netPnl).toLocaleString()}
                  </div>
                </div>
              )}
            </section>

            {/* Equity Curve */}
            <section className="rounded-2xl border border-white/10 bg-[#101217] p-4">
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#9098A9]">
                Cumulative Verified Return Curve
              </h2>
              <EquityCurveChart points={data.equityCurve} showUsd={Boolean(trader.showDollarAmounts)} />
            </section>

            {/* Symbols + Recent Executions */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <section className="rounded-2xl border border-white/10 bg-[#101217] p-4 lg:col-span-5">
                <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#9098A9]">
                  Top Symbols
                </h2>
                {symbols.length === 0 ? (
                  <p className="text-xs text-[#9098A9]">No symbol history yet.</p>
                ) : (
                  <div className="space-y-2">
                    {symbols.map((s) => (
                      <div
                        key={s.symbol}
                        className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-[#0A0C10] px-3 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-white">{s.symbol}</span>
                          <span className="ml-2 text-[#9098A9]">{s.trades} trades · {s.winRate}% WR</span>
                        </div>
                        <span className={`font-mono font-bold ${s.netPct >= 0 ? 'text-[#18D49E]' : 'text-[#FB7185]'}`}>
                          {s.netPct >= 0 ? '+' : ''}
                          {s.netPct}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-2xl border border-white/10 bg-[#101217] p-4 lg:col-span-7">
                <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#9098A9]">
                  Recent Verified Executions (Notes Stripped)
                </h2>
                {recentTrades.length === 0 ? (
                  <p className="text-xs text-[#9098A9]">No verified trades yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-white/10 font-mono text-[10px] uppercase text-[#9098A9]">
                        <tr>
                          <th className="py-2">Date</th>
                          <th className="py-2">Symbol</th>
                          <th className="py-2">Side</th>
                          <th className="py-2">Score</th>
                          <th className="py-2 text-right">Return</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {recentTrades.map((t, i) => (
                          <tr key={i}>
                            <td className="py-2 font-mono text-[#9098A9]">{t.date}</td>
                            <td className="py-2 font-mono font-bold text-white">{t.symbol}</td>
                            <td className={`py-2 font-bold ${t.direction === 'Long' ? 'text-[#18D49E]' : 'text-[#FB7185]'}`}>
                              {t.direction}
                            </td>
                            <td className="py-2 font-mono text-[#C7CEDB]">
                              {t.executionScore != null ? `${t.executionScore}/5` : '—'}
                            </td>
                            <td className={`py-2 text-right font-mono font-bold ${t.returnPct >= 0 ? 'text-[#18D49E]' : 'text-[#FB7185]'}`}>
                              {t.returnPct >= 0 ? '+' : ''}
                              {t.returnPct}%
                              {trader.showDollarAmounts && t.netPnl != null ? ` (${t.netPnl >= 0 ? '+' : '-'}$${Math.abs(t.netPnl)})` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
