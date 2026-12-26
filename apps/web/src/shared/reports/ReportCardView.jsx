import { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Lock,
  TrendingUp,
  Activity,
  Award,
  Clock,
  FileText,
  Download,
} from 'lucide-react';
import ShareCalendar from './ShareCalendar';
import { exportReportTradesCsv } from './reportExport';
import './ReportCardView.css';

function fmtMoney(val, currency = 'USD', { signed = true } = {}) {
  if (val == null || !Number.isFinite(Number(val))) return 'Hidden';
  const num = Number(val);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  if (!signed) return `${sym}${formatted}`;
  if (num > 0) return `+${sym}${formatted}`;
  if (num < 0) return `-${sym}${formatted}`;
  return `${sym}0.00`;
}

function fmtPct(val, { signed = true } = {}) {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  const num = Number(val);
  if (!signed) return `${num.toFixed(2)}%`;
  if (num > 0) return `+${num.toFixed(2)}%`;
  return `${num.toFixed(2)}%`;
}

function fmtPrice(val) {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  const num = Number(val);
  return num.toLocaleString(undefined, { maximumFractionDigits: 6 });
}

function fmtHold(minutes) {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

function fmtMonthLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '—';
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function initialsOf(name) {
  const parts = String(name || 'T').match(/\b[A-Za-z0-9]/g) || [];
  return parts.slice(0, 2).join('').toUpperCase() || 'T';
}

function gradeTone(grade) {
  if (!grade || grade === '—') return 'is-neutral';
  if (grade.startsWith('A')) return 'is-win';
  if (grade.startsWith('B')) return 'is-accent';
  if (grade.startsWith('C')) return 'is-neutral';
  return 'is-loss';
}

function EquityCurveSvg({ points = [], hideAmounts = false, currency = 'USD' }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const chart = useMemo(() => {
    if (!points.length) return null;
    const usePct = hideAmounts || points.every((p) => p.pnl == null);
    const values = points.map((p) => {
      const v = usePct ? p.pct : p.pnl;
      return Number.isFinite(Number(v)) ? Number(v) : 0;
    });

    const minVal = Math.min(0, ...values);
    const maxVal = Math.max(0, ...values);
    const span = maxVal - minVal || 1;
    const w = 640;
    const h = 200;
    const padX = 12;
    const padY = 16;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;

    const coords = points.map((p, idx) => {
      const x =
        points.length === 1
          ? padX + plotW / 2
          : padX + (idx / (points.length - 1)) * plotW;
      const y = padY + ((maxVal - values[idx]) / span) * plotH;
      return { x, y, val: values[idx], raw: p };
    });

    const zeroY = padY + ((maxVal - 0) / span) * plotH;
    const lineD = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${zeroY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${zeroY.toFixed(1)} Z`;

    const lastVal = values[values.length - 1];
    return { w, h, coords, zeroY, lineD, areaD, isPositive: lastVal >= 0, usePct, minVal, maxVal };
  }, [points, hideAmounts]);

  if (!chart) {
    return (
      <div className="rc-chart-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="rc-panel-note">No equity data recorded for this window yet.</span>
      </div>
    );
  }

  const stroke = chart.isPositive ? '#18D49E' : '#F45866';
  const activePoint = hoverIdx != null && chart.coords[hoverIdx] ? chart.coords[hoverIdx] : null;

  return (
    <div
      className="rc-chart-box"
      onMouseLeave={() => setHoverIdx(null)}
    >
      <svg
        viewBox={`0 0 ${chart.w} ${chart.h}`}
        className="rc-chart-svg"
        preserveAspectRatio="none"
        role="img"
        aria-label="Cumulative equity curve"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (!rect.width) return;
          const relX = (e.clientX - rect.left) / rect.width;
          const idx = Math.min(
            chart.coords.length - 1,
            Math.max(0, Math.round(relX * (chart.coords.length - 1)))
          );
          setHoverIdx(idx);
        }}
      >
        <defs>
          <linearGradient id="rc-eq-grad-pos" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#18D49E" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#18D49E" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="rc-eq-grad-neg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F45866" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#F45866" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        <line
          x1="12"
          x2={chart.w - 12}
          y1={chart.zeroY}
          y2={chart.zeroY}
          stroke="rgba(255,255,255,0.14)"
          strokeDasharray="4 4"
          strokeWidth="1"
        />

        <path
          d={chart.areaD}
          fill={chart.isPositive ? 'url(#rc-eq-grad-pos)' : 'url(#rc-eq-grad-neg)'}
        />

        <path
          d={chart.lineD}
          fill="none"
          stroke={stroke}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              x2={activePoint.x}
              y1="10"
              y2={chart.h - 10}
              stroke="rgba(255,255,255,0.22)"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="4.5"
              fill={stroke}
              stroke="#090B0F"
              strokeWidth="2"
            />
          </>
        )}
      </svg>

      {activePoint && (
        <div className="rc-chart-tooltip">
          <span>#{activePoint.raw.i}</span>
          <span>{activePoint.raw.date}</span>
          <strong style={{ color: activePoint.val >= 0 ? '#18D49E' : '#F45866' }}>
            {chart.usePct
              ? fmtPct(activePoint.raw.pct)
              : fmtMoney(activePoint.raw.pnl, currency)}
          </strong>
        </div>
      )}
    </div>
  );
}

function TradesTakenSection({
  report,
  trades = [],
  hideAmounts = false,
  currency = 'USD',
  truncated = false,
}) {
  const [filter, setFilter] = useState('ALL');
  const [newestFirst, setNewestFirst] = useState(true);

  const visibleTrades = useMemo(() => {
    const base = filter === 'ALL' ? trades : trades.filter((t) => t.outcome === filter);
    return newestFirst ? [...base].reverse() : base;
  }, [trades, filter, newestFirst]);

  return (
    <section id="rc-section-trades" className="rc-panel" aria-label="All Trades Taken">
      <div className="rc-panel-head" style={{ flexWrap: 'wrap' }}>
        <div>
          <h2 className="rc-panel-title">All Trades Taken</h2>
          <span className="rc-panel-note">
            {trades.length} executed {trades.length === 1 ? 'trade' : 'trades'}
            {truncated ? ' (most recent 500 shown)' : ''}
          </span>
        </div>

        <div className="rc-trades-controls no-print">
          {[
            { id: 'ALL', label: `All (${trades.length})` },
            { id: 'W', label: `Wins (${trades.filter((t) => t.outcome === 'W').length})` },
            { id: 'L', label: `Losses (${trades.filter((t) => t.outcome === 'L').length})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`rc-filter-btn${filter === opt.id ? ' is-active' : ''}`}
              onClick={() => setFilter(opt.id)}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            className="rc-filter-btn"
            onClick={() => setNewestFirst((v) => !v)}
          >
            {newestFirst ? 'Newest First' : 'Oldest First'}
          </button>
          {trades.length > 0 && (
            <button
              type="button"
              className="rc-filter-btn inline-flex items-center gap-1"
              onClick={() => exportReportTradesCsv(report)}
            >
              <Download size={12} aria-hidden="true" />
              CSV
            </button>
          )}
        </div>
      </div>

      {visibleTrades.length === 0 ? (
        <span className="rc-panel-note">No trades match this selection.</span>
      ) : (
        <div className="rc-trades-scroll">
          <table className="rc-trades-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Date &amp; Time</th>
                <th>Instrument</th>
                <th>Side</th>
                <th>Setup</th>
                <th>Session</th>
                <th>Hold</th>
                <th>Score</th>
                <th style={{ textAlign: 'right' }}>
                  {hideAmounts ? 'Return' : 'Net P&L'}
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleTrades.map((t, idx) => {
                const sideLower = String(t.direction || '').toLowerCase();
                const sideClass = sideLower.includes('long') || sideLower === 'buy'
                  ? 'is-long'
                  : sideLower.includes('short') || sideLower === 'sell'
                    ? 'is-short'
                    : '';
                const outcomeClass = t.outcome === 'W' ? 'is-w' : t.outcome === 'L' ? 'is-l' : 'is-b';

                return (
                  <tr key={`${t.index || idx}-${t.date}-${t.symbol}`}>
                    <td className="font-mono text-[#9098A9]">{t.index ?? idx + 1}</td>
                    <td>
                      <div className="flex flex-col">
                        <span className="font-mono font-medium text-[#F2F4F8]">{t.date}</span>
                        {(t.entryTime || t.exitTime) && (
                          <span className="font-mono text-[11px] text-[#9098A9]">
                            {t.entryTime || '—'}{t.exitTime ? ` → ${t.exitTime}` : ''}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="font-semibold text-[#F2F4F8]">{t.symbol || '—'}</td>
                    <td>
                      {t.direction ? (
                        <span className={`rc-side-tag ${sideClass}`}>{t.direction}</span>
                      ) : (
                        <span className="text-[#596173]">—</span>
                      )}
                    </td>
                    <td className="text-[#C7CEDB]">{t.strategyName || '—'}</td>
                    <td className="font-mono text-[11.5px] text-[#9098A9]">{t.session || '—'}</td>
                    <td className="font-mono text-[#C7CEDB]">{fmtHold(t.durationMinutes)}</td>
                    <td className="font-mono text-[#C7CEDB]">
                      {t.executionScore != null ? `${t.executionScore}/5` : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="inline-flex items-center justify-end gap-2">
                        <span className={`rc-outcome-tag ${outcomeClass}`}>{t.outcome}</span>
                        <span
                          className="font-mono font-semibold"
                          style={{
                            color:
                              t.outcome === 'W'
                                ? '#18D49E'
                                : t.outcome === 'L'
                                  ? '#F45866'
                                  : '#9098A9',
                          }}
                        >
                          {hideAmounts
                            ? (t.netPct != null ? fmtPct(t.netPct) : t.outcome === 'W' ? 'Win' : t.outcome === 'L' ? 'Loss' : 'BE')
                            : fmtMoney(t.netPnl, currency)}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function SingleTradeCardBody({ trade, meta, currency, hideAmounts }) {
  if (!trade) {
    return (
      <div className="rc-panel">
        <span className="rc-panel-note">Trade breakdown details are unavailable.</span>
      </div>
    );
  }

  const sideLower = String(trade.direction || '').toLowerCase();
  const sideClass =
    sideLower.includes('long') || sideLower === 'buy'
      ? 'is-long'
      : sideLower.includes('short') || sideLower === 'sell'
        ? 'is-short'
        : '';
  const allTags = [...(trade.behaviorTags || []), ...(trade.customTags || [])];

  return (
    <>
      <section className="rc-kpi-grid" aria-label="Trade Execution Summary">
        <div className="rc-kpi">
          <div className="rc-kpi-head">
            <span className="rc-kpi-label">Instrument &amp; Side</span>
            <TrendingUp size={15} color={trade.outcome === 'W' ? '#18D49E' : '#F45866'} aria-hidden="true" />
          </div>
          <div className="rc-kpi-val flex items-center gap-2">
            <span>{trade.symbol}</span>
            {trade.direction && (
              <span className={`rc-side-tag ${sideClass}`}>{trade.direction}</span>
            )}
          </div>
          <div className="rc-kpi-sub">
            <span>{trade.date}</span>
            <span>{trade.session || 'Session'}</span>
          </div>
        </div>

        <div className="rc-kpi">
          <div className="rc-kpi-head">
            <span className="rc-kpi-label">Realized R</span>
            <Activity size={15} color="#4DA6FF" aria-hidden="true" />
          </div>
          <div
            className={`rc-kpi-val ${
              trade.realizedR != null ? (trade.realizedR >= 0 ? 'is-win' : 'is-loss') : ''
            }`}
          >
            {trade.realizedR != null
              ? `${trade.realizedR >= 0 ? '+' : ''}${Number(trade.realizedR).toFixed(2)}R`
              : '—'}
          </div>
          <div className="rc-kpi-sub">
            <span>Hold: {fmtHold(trade.durationMinutes)}</span>
            <span>
              {trade.entryTime || '—'}
              {trade.exitTime ? ` → ${trade.exitTime}` : ''}
            </span>
          </div>
        </div>

        <div className="rc-kpi">
          <div className="rc-kpi-head">
            <span className="rc-kpi-label">Playbook Setup</span>
            <Award size={15} color="var(--accent, #E4B45A)" aria-hidden="true" />
          </div>
          <div className="rc-kpi-val" style={{ fontSize: 'calc(18px * var(--font-scale, 1))' }}>
            {trade.strategyName || 'Untagged'}
          </div>
          <div className="rc-kpi-sub">
            <span>Adherence</span>
            <span>
              {trade.adherencePct != null
                ? `${trade.adherencePct}% (${trade.adherenceSummary || ''})`
                : '—'}
            </span>
          </div>
        </div>

        <div className="rc-kpi">
          <div className="rc-kpi-head">
            <span className="rc-kpi-label">Discipline Score</span>
            <Clock size={15} color="#9098A9" aria-hidden="true" />
          </div>
          <div className="rc-kpi-val">
            {trade.executionScore != null ? `${trade.executionScore} / 5` : 'Unrated'}
          </div>
          <div className="rc-kpi-sub">
            <span>Outcome</span>
            <span>
              {hideAmounts
                ? trade.netPct != null
                  ? fmtPct(trade.netPct)
                  : trade.outcome === 'W'
                    ? 'Win'
                    : trade.outcome === 'L'
                      ? 'Loss'
                      : 'BE'
                : fmtMoney(trade.netPnl, currency)}
            </span>
          </div>
        </div>
      </section>

      <section className="rc-single-grid">
        <div className="rc-panel">
          <div className="rc-panel-head">
            <h2 className="rc-panel-title">Order Execution Levels</h2>
            <span className="rc-panel-note">
              {trade.quantity != null ? `Size: ${trade.quantity}` : meta.accountName}
            </span>
          </div>
          <div className="rc-stat-list">
            <div className="rc-stat-row">
              <span className="rc-stat-key">Entry Price</span>
              <span className="rc-stat-val">{fmtPrice(trade.entryPrice)}</span>
            </div>
            <div className="rc-stat-row">
              <span className="rc-stat-key">Exit Price</span>
              <span className="rc-stat-val">{fmtPrice(trade.exitPrice)}</span>
            </div>
            <div className="rc-stat-row">
              <span className="rc-stat-key">Stop Loss</span>
              <span className="rc-stat-val">{fmtPrice(trade.stopLoss)}</span>
            </div>
            <div className="rc-stat-row">
              <span className="rc-stat-key">Take Profit</span>
              <span className="rc-stat-val">{fmtPrice(trade.takeProfit)}</span>
            </div>
          </div>
        </div>

        <div className="rc-panel">
          <div className="rc-panel-head">
            <h2 className="rc-panel-title">Tags &amp; Review</h2>
            <span className="rc-panel-note">
              {allTags.length ? `${allTags.length} tagged` : 'Execution review'}
            </span>
          </div>
          {allTags.length > 0 ? (
            <div className="rc-single-tags">
              {allTags.map((tag, i) => (
                <span key={`${tag}-${i}`} className="rc-single-tag-text">
                  {tag}
                </span>
              ))}
            </div>
          ) : (
            <span className="rc-panel-note">No behavioral or custom tags attached.</span>
          )}

          {meta.includeNotes && trade.notes ? (
            <div className="rc-single-notes">
              <div className="rc-single-notes-head">
                <FileText size={13} aria-hidden="true" />
                <span>Trade Notes</span>
              </div>
              <p className="rc-single-notes-body">{trade.notes}</p>
            </div>
          ) : (
            <span className="rc-panel-note">
              {meta.includeNotes ? 'No notes recorded on this trade.' : 'Private trade notes hidden.'}
            </span>
          )}
        </div>
      </section>
    </>
  );
}

export default function ReportCardView({ report }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!report) return null;

  const trader = report.trader || {};
  const meta = report.meta || {};
  const m = report.metrics || {};

  const displayName = trader.displayName || 'Trader';
  const initials = initialsOf(displayName);
  const showPhoto = Boolean(trader.photoUrl && !imgFailed);
  const hideAmounts = Boolean(meta.hideAmounts);
  const currency = meta.currency || 'USD';
  const isSingleTrade = meta.shareType === 'trade' && Boolean(report.singleTrade);
  const singleTrade = report.singleTrade;

  const showEquityCurve = meta.includeEquityCurve !== false;
  const showCalendar = meta.includeCalendar !== false;
  const showBreakdowns = meta.includeBreakdowns !== false;
  const hasTradesSection = Boolean(meta.includeTrades || (report.trades && report.trades.length > 0));
  const hasCalendarData =
    (Array.isArray(report.dailyReturns) && report.dailyReturns.length > 0) ||
    (Array.isArray(report.trades) && report.trades.length > 0);
  const hasStrategyBreakdown = Array.isArray(report.strategyBreakdown) && report.strategyBreakdown.length > 0;
  const hasWeekdayBreakdown = Array.isArray(report.dayOfWeekBreakdown) && report.dayOfWeekBreakdown.length > 0;

  const pfLabel = m.isInfinitePF
    ? '∞'
    : m.profitFactor != null
      ? Number(m.profitFactor).toFixed(2)
      : '—';

  const payoffLabel = m.payoffRatio != null ? `${Number(m.payoffRatio).toFixed(2)}x` : '∞';

  const dateWindow =
    meta.firstTradeDate && meta.lastTradeDate
      ? meta.firstTradeDate === meta.lastTradeDate
        ? meta.firstTradeDate
        : `${meta.firstTradeDate} → ${meta.lastTradeDate}`
      : 'No trades in range';

  const netPositive = hideAmounts
    ? (m.netPct ?? 0) >= 0
    : (m.netPnl ?? 0) >= 0;

  const maxSymbolAbs = Math.max(
    1,
    ...(report.topSymbols || []).map((s) => Math.abs(hideAmounts ? (s.netPct ?? s.winRate ?? 1) : (s.netPnl ?? 1)))
  );

  const maxSessionTrades = Math.max(
    1,
    ...(report.sessionBreakdown || []).map((s) => s.trades || 0)
  );

  const maxStrategyAbs = Math.max(
    1,
    ...(report.strategyBreakdown || []).map((s) => Math.abs(hideAmounts ? (s.netPct ?? s.winRate ?? 1) : (s.netPnl ?? 1)))
  );

  const maxWeekdayAbs = Math.max(
    1,
    ...(report.dayOfWeekBreakdown || []).map((d) => Math.abs(hideAmounts ? (d.netPct ?? d.winRate ?? 1) : (d.netPnl ?? 1)))
  );

  const jumpTo = (id) => {
    const el = document.getElementById(id);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const navSections = !isSingleTrade
    ? [
        { id: 'rc-section-overview', label: 'Overview', show: true },
        { id: 'rc-section-calendar', label: 'Calendar', show: showCalendar && hasCalendarData },
        { id: 'rc-section-breakdowns', label: 'Breakdowns', show: showBreakdowns },
        { id: 'rc-section-trades', label: `Trades (${(report.trades || []).length})`, show: hasTradesSection },
      ].filter((s) => s.show)
    : [];

  return (
    <article className="rc-card" aria-label={`Report card for ${displayName}`}>
      {/* Hero Header */}
      <header className="rc-hero">
        <div className="rc-identity">
          <div className="rc-avatar-wrap">
            <div className="rc-avatar-inner">
              {showPhoto ? (
                <img
                  src={trader.photoUrl}
                  alt={displayName}
                  className="rc-avatar-img"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                />
              ) : (
                <span aria-hidden="true">{initials}</span>
              )}
            </div>
          </div>

          <div className="rc-title-stack">
            <div className="rc-eyebrow-row">
              <span className="rc-kicker">
                <ShieldCheck size={14} aria-hidden="true" />
                {meta.title || 'Trading Report Card'}
              </span>
              <span className="rc-tag-badge is-verified">
                {report?.tearSheet?.verifiedSeal || report?.share?.verifiedSeal
                  ? 'Broker-Verified Ledger'
                  : 'Verified Ledger'}
              </span>
              {meta.accountName && (
                <span className="rc-tag-badge">{meta.accountName}</span>
              )}
              {hideAmounts && (
                <span className="rc-tag-badge is-privacy">
                  <Lock size={11} aria-hidden="true" />
                  Amounts Hidden
                </span>
              )}
              {report?.share?.expiresAt && (
                <span className="rc-tag-badge">
                  Expires {new Date(report.share.expiresAt).toLocaleDateString()}
                </span>
              )}
            </div>

            <h1 className="rc-main-name">{displayName}</h1>

            <div className="rc-sub-meta">
              {trader.username && (
                <span className="rc-sub-handle">@{trader.username}</span>
              )}
              {trader.username && <span className="rc-sub-sep" aria-hidden="true" />}
              <span>{meta.periodLabel || 'All Time'}</span>
              <span className="rc-sub-sep" aria-hidden="true" />
              <span>{dateWindow}</span>
              {!isSingleTrade && (
                <>
                  <span className="rc-sub-sep" aria-hidden="true" />
                  <span>{m.tradeCount ?? 0} executed trades</span>
                </>
              )}
            </div>
          </div>
        </div>

        {isSingleTrade ? (
          <div className="rc-grade-box" aria-label="Trade Result">
            <div className="rc-grade-top">
              <span className="rc-grade-label">Trade Outcome</span>
              <span className="rc-grade-score">
                {singleTrade.outcome === 'W' ? 'Winner' : singleTrade.outcome === 'L' ? 'Loss' : 'Breakeven'}
              </span>
            </div>
            <div
              className={`rc-grade-value ${
                singleTrade.outcome === 'W' ? 'is-win' : singleTrade.outcome === 'L' ? 'is-loss' : 'is-neutral'
              }`}
              style={{ fontSize: 'calc(26px * var(--font-scale, 1))' }}
            >
              {hideAmounts
                ? singleTrade.netPct != null
                  ? fmtPct(singleTrade.netPct)
                  : singleTrade.realizedR != null
                    ? `${singleTrade.realizedR >= 0 ? '+' : ''}${singleTrade.realizedR.toFixed(2)}R`
                    : singleTrade.outcome
                : fmtMoney(singleTrade.netPnl, currency)}
            </div>
            <p className="rc-grade-summary">
              {singleTrade.strategyName
                ? `${singleTrade.strategyName}${singleTrade.executionScore != null ? ` · Score ${singleTrade.executionScore}/5` : ''}`
                : 'Verified single trade execution snapshot.'}
            </p>
          </div>
        ) : (
          <div className="rc-grade-box" aria-label="Execution Grade">
            <div className="rc-grade-top">
              <span className="rc-grade-label">Execution Grade</span>
              <span className="rc-grade-score">
                {m.score != null ? `Score ${m.score} / 100` : 'Pending sample'}
              </span>
            </div>
            <div className={`rc-grade-value ${gradeTone(m.grade)}`}>{m.grade || '—'}</div>
            <p className="rc-grade-summary">{m.summary || 'Trading performance summary.'}</p>
          </div>
        )}
      </header>

      {/* Section Jump Nav */}
      {navSections.length > 1 && (
        <nav className="rc-jump-nav no-print" aria-label="Report sections">
          {navSections.map((sec) => (
            <button
              key={sec.id}
              type="button"
              className="rc-jump-btn"
              onClick={() => jumpTo(sec.id)}
            >
              {sec.label}
            </button>
          ))}
        </nav>
      )}

      {isSingleTrade ? (
        <SingleTradeCardBody
          trade={singleTrade}
          meta={meta}
          currency={currency}
          hideAmounts={hideAmounts}
        />
      ) : (
        <>
          {/* Primary KPI Strip */}
          <section id="rc-section-overview" className="rc-kpi-grid" aria-label="Key Performance Metrics">
            <div className="rc-kpi">
              <div className="rc-kpi-head">
                <span className="rc-kpi-label">
                  {hideAmounts ? 'Net Return %' : 'Net Realized P&L'}
                </span>
                <TrendingUp size={15} color={netPositive ? '#18D49E' : '#F45866'} aria-hidden="true" />
              </div>
              <div className={`rc-kpi-val ${netPositive ? 'is-win' : 'is-loss'}`}>
                {hideAmounts
                  ? (m.netPct != null ? fmtPct(m.netPct) : `${m.winRate ?? 0}% WR`)
                  : fmtMoney(m.netPnl, currency)}
              </div>
              <div className="rc-kpi-sub">
                <span>{hideAmounts ? 'Dollar amounts hidden' : `Return: ${fmtPct(m.netPct)}`}</span>
                <span>{m.wins ?? 0}W · {m.losses ?? 0}L</span>
              </div>
            </div>

            <div className="rc-kpi">
              <div className="rc-kpi-head">
                <span className="rc-kpi-label">Win Rate</span>
                <Activity size={15} color="#4DA6FF" aria-hidden="true" />
              </div>
              <div className="rc-kpi-val">{Number(m.winRate ?? 0).toFixed(1)}%</div>
              <div className="rc-kpi-sub">
                <span>{m.wins ?? 0} wins</span>
                <span>{m.breakeven ?? 0} BE</span>
              </div>
            </div>

            <div className="rc-kpi">
              <div className="rc-kpi-head">
                <span className="rc-kpi-label">Profit Factor</span>
                <Award size={15} color="var(--accent, #E4B45A)" aria-hidden="true" />
              </div>
              <div className={`rc-kpi-val ${(m.profitFactor ?? 0) >= 1.2 || m.isInfinitePF ? 'is-win' : ''}`}>
                {pfLabel}
              </div>
              <div className="rc-kpi-sub">
                <span>Payoff Ratio</span>
                <span>{payoffLabel}</span>
              </div>
            </div>

            <div className="rc-kpi">
              <div className="rc-kpi-head">
                <span className="rc-kpi-label">Max Drawdown</span>
                <Clock size={15} color="#9098A9" aria-hidden="true" />
              </div>
              <div className="rc-kpi-val is-loss">
                {hideAmounts
                  ? (m.maxDrawdownPct != null ? fmtPct(m.maxDrawdownPct) : '0.00%')
                  : fmtMoney(m.maxDrawdown, currency)}
              </div>
              <div className="rc-kpi-sub">
                <span>Best Streak: {m.bestWinStreak ?? 0}W</span>
                <span>Avg Hold: {fmtHold(m.avgHoldMinutes)}</span>
              </div>
            </div>
          </section>

          {/* Interactive Equity Curve + Execution Breakdown */}
          {showEquityCurve && (
            <section className="rc-mid-grid">
              <div className="rc-panel">
                <div className="rc-panel-head">
                  <h2 className="rc-panel-title">Cumulative Equity Curve</h2>
                  <span className="rc-panel-note">
                    {report.equityCurve?.length
                      ? `${m.tradeCount ?? report.equityCurve.length} trades · ${hideAmounts ? 'Return %' : currency}`
                      : 'No equity points'}
                  </span>
                </div>
                <EquityCurveSvg
                  points={report.equityCurve || []}
                  hideAmounts={hideAmounts}
                  currency={currency}
                />
              </div>

              <div className="rc-panel">
                <div className="rc-panel-head">
                  <h2 className="rc-panel-title">Execution Snapshot</h2>
                  <span className="rc-panel-note">Last {(report.recentForm || []).length} trades</span>
                </div>

                <div className="rc-form-row" aria-label="Recent Trade Outcomes">
                  {(report.recentForm || []).length > 0 ? (
                    report.recentForm.map((res, idx) => (
                      <span
                        key={idx}
                        className={`rc-form-tile ${res === 'W' ? 'is-w' : res === 'L' ? 'is-l' : 'is-b'}`}
                        title={res === 'W' ? 'Win' : res === 'L' ? 'Loss' : 'Breakeven'}
                      >
                        {res}
                      </span>
                    ))
                  ) : (
                    <span className="rc-panel-note">No recent trade markers</span>
                  )}
                </div>

                <div className="rc-stat-list">
                  <div className="rc-stat-row">
                    <span className="rc-stat-key">Expectancy / Trade</span>
                    <span className={`rc-stat-val ${(hideAmounts ? (m.expectancyPct ?? 0) : (m.expectancy ?? 0)) >= 0 ? 'is-win' : 'is-loss'}`}>
                      {hideAmounts ? fmtPct(m.expectancyPct) : fmtMoney(m.expectancy, currency)}
                    </span>
                  </div>
                  <div className="rc-stat-row">
                    <span className="rc-stat-key">Average Win / Loss</span>
                    <span className="rc-stat-val">
                      {hideAmounts
                        ? `Payoff ${payoffLabel}`
                        : `${fmtMoney(m.avgWin, currency)} / ${fmtMoney(m.avgLoss, currency)}`}
                    </span>
                  </div>
                  <div className="rc-stat-row">
                    <span className="rc-stat-key">Best / Worst Trade</span>
                    <span className="rc-stat-val">
                      {hideAmounts
                        ? `${m.bestWinStreak ?? 0}W / ${m.worstLossStreak ?? 0}L streaks`
                        : `${fmtMoney(m.bestTradePnl, currency)} / ${fmtMoney(m.worstTradePnl, currency)}`}
                    </span>
                  </div>
                  <div className="rc-stat-row">
                    <span className="rc-stat-key">Execution Discipline Score</span>
                    <span className="rc-stat-val">
                      {m.avgExecutionScore != null ? `${m.avgExecutionScore} / 5.0` : 'Unrated'}
                    </span>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Trading P&L Calendar */}
          {showCalendar && hasCalendarData && (
            <ShareCalendar
              dailyReturns={report.dailyReturns || []}
              trades={report.trades || []}
              hideAmounts={hideAmounts}
              currency={currency}
            />
          )}

          {/* Breakdowns Grid */}
          {showBreakdowns && (
            <div id="rc-section-breakdowns" className="rc-breakdowns-wrap">
              <section className="rc-bottom-grid">
                <div className="rc-panel">
                  <div className="rc-panel-head">
                    <h2 className="rc-panel-title">Monthly Returns</h2>
                    <span className="rc-panel-note">Last {(report.monthlyReturns || []).length} mos</span>
                  </div>
                  <div className="rc-bar-list">
                    {(report.monthlyReturns || []).slice(-6).map((mo) => {
                      const val = hideAmounts ? mo.netPct : mo.netPnl;
                      const positive = (val ?? mo.winRate - 50) >= 0;
                      return (
                        <div key={mo.month} className="rc-stat-row">
                          <span className="rc-stat-key">
                            {fmtMonthLabel(mo.month)} · {mo.trades}T ({mo.winRate}%)
                          </span>
                          <span className={`rc-stat-val ${positive ? 'is-win' : 'is-loss'}`}>
                            {hideAmounts ? fmtPct(mo.netPct) : fmtMoney(mo.netPnl, currency)}
                          </span>
                        </div>
                      );
                    })}
                    {(!report.monthlyReturns || report.monthlyReturns.length === 0) && (
                      <span className="rc-panel-note">No monthly breakdown available.</span>
                    )}
                  </div>
                </div>

                <div className="rc-panel">
                  <div className="rc-panel-head">
                    <h2 className="rc-panel-title">Top Instruments</h2>
                    <span className="rc-panel-note">By net edge</span>
                  </div>
                  <div className="rc-bar-list">
                    {(report.topSymbols || []).map((sym) => {
                      const val = hideAmounts ? (sym.netPct ?? sym.winRate) : (sym.netPnl ?? 0);
                      const positive = hideAmounts && sym.netPct == null ? sym.winRate >= 50 : val >= 0;
                      const widthPct = Math.min(100, Math.max(8, (Math.abs(val) / maxSymbolAbs) * 100));
                      return (
                        <div key={sym.symbol} className="rc-bar-item">
                          <div className="rc-bar-top">
                            <span className="rc-bar-name">
                              {sym.symbol} <span className="rc-panel-note">({sym.trades}T)</span>
                            </span>
                            <span className="rc-bar-metrics">
                              <span className="rc-panel-note">{sym.winRate}%</span>
                              <span style={{ color: positive ? '#18D49E' : '#F45866' }}>
                                {hideAmounts ? fmtPct(sym.netPct) : fmtMoney(sym.netPnl, currency)}
                              </span>
                            </span>
                          </div>
                          <div className="rc-bar-track">
                            <div
                              className={`rc-bar-fill ${positive ? 'is-win' : 'is-loss'}`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {(!report.topSymbols || report.topSymbols.length === 0) && (
                      <span className="rc-panel-note">No instrument data yet.</span>
                    )}
                  </div>
                </div>

                <div className="rc-panel">
                  <div className="rc-panel-head">
                    <h2 className="rc-panel-title">Session Performance</h2>
                    <span className="rc-panel-note">NY Time</span>
                  </div>
                  <div className="rc-bar-list">
                    {(report.sessionBreakdown || []).slice(0, 5).map((sess) => {
                      const widthPct = Math.min(100, Math.max(8, (sess.trades / maxSessionTrades) * 100));
                      const positive = hideAmounts ? (sess.netPct ?? sess.winRate - 50) >= 0 : (sess.netPnl ?? 0) >= 0;
                      return (
                        <div key={sess.session} className="rc-bar-item">
                          <div className="rc-bar-top">
                            <span className="rc-bar-name">
                              {sess.session} <span className="rc-panel-note">({sess.trades}T)</span>
                            </span>
                            <span className="rc-bar-metrics">
                              <span className="rc-panel-note">{sess.winRate}%</span>
                              <span style={{ color: positive ? '#18D49E' : '#F45866' }}>
                                {hideAmounts ? fmtPct(sess.netPct) : fmtMoney(sess.netPnl, currency)}
                              </span>
                            </span>
                          </div>
                          <div className="rc-bar-track">
                            <div className="rc-bar-fill is-accent" style={{ width: `${widthPct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                    {(!report.sessionBreakdown || report.sessionBreakdown.length === 0) && (
                      <span className="rc-panel-note">No session timestamps available.</span>
                    )}
                  </div>
                </div>
              </section>

              {(hasStrategyBreakdown || hasWeekdayBreakdown) && (
                <section className="rc-single-grid">
                  {hasStrategyBreakdown && (
                    <div className="rc-panel">
                      <div className="rc-panel-head">
                        <h2 className="rc-panel-title">Top Playbooks</h2>
                        <span className="rc-panel-note">By setup</span>
                      </div>
                      <div className="rc-bar-list">
                        {report.strategyBreakdown.map((st) => {
                          const val = hideAmounts ? (st.netPct ?? st.winRate) : (st.netPnl ?? 0);
                          const positive = hideAmounts && st.netPct == null ? st.winRate >= 50 : val >= 0;
                          const widthPct = Math.min(100, Math.max(8, (Math.abs(val) / maxStrategyAbs) * 100));
                          return (
                            <div key={st.strategy} className="rc-bar-item">
                              <div className="rc-bar-top">
                                <span className="rc-bar-name">
                                  {st.strategy} <span className="rc-panel-note">({st.trades}T)</span>
                                </span>
                                <span className="rc-bar-metrics">
                                  <span className="rc-panel-note">{st.winRate}%</span>
                                  <span style={{ color: positive ? '#18D49E' : '#F45866' }}>
                                    {hideAmounts ? fmtPct(st.netPct) : fmtMoney(st.netPnl, currency)}
                                  </span>
                                </span>
                              </div>
                              <div className="rc-bar-track">
                                <div
                                  className={`rc-bar-fill ${positive ? 'is-win' : 'is-loss'}`}
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {hasWeekdayBreakdown && (
                    <div className="rc-panel">
                      <div className="rc-panel-head">
                        <h2 className="rc-panel-title">Day of Week Edge</h2>
                        <span className="rc-panel-note">Consistency</span>
                      </div>
                      <div className="rc-bar-list">
                        {report.dayOfWeekBreakdown.map((d) => {
                          const val = hideAmounts ? (d.netPct ?? d.winRate) : (d.netPnl ?? 0);
                          const positive = hideAmounts && d.netPct == null ? d.winRate >= 50 : val >= 0;
                          const widthPct = Math.min(100, Math.max(8, (Math.abs(val) / maxWeekdayAbs) * 100));
                          return (
                            <div key={d.day} className="rc-bar-item">
                              <div className="rc-bar-top">
                                <span className="rc-bar-name">
                                  {d.day} <span className="rc-panel-note">({d.trades}T)</span>
                                </span>
                                <span className="rc-bar-metrics">
                                  <span className="rc-panel-note">{d.winRate}%</span>
                                  <span style={{ color: positive ? '#18D49E' : '#F45866' }}>
                                    {hideAmounts ? fmtPct(d.netPct) : fmtMoney(d.netPnl, currency)}
                                  </span>
                                </span>
                              </div>
                              <div className="rc-bar-track">
                                <div
                                  className={`rc-bar-fill ${positive ? 'is-win' : 'is-loss'}`}
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {Array.isArray(report?.tearSheet?.monthlyHeatmap) && report.tearSheet.monthlyHeatmap.length > 0 && (
            <section className="rc-panel" aria-label="Monthly Return Heatmap">
              <div className="rc-panel-head">
                <h2 className="rc-panel-title">Monthly Performance Heatmap</h2>
                <span className="rc-panel-note">
                  {report.tearSheet.brokerSyncedCount ?? 0}/{report.tearSheet.totalCount ?? 0} broker-synced trades
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
                {report.tearSheet.monthlyHeatmap.map((cell) => (
                  <div
                    key={cell.ym}
                    className={`rounded-lg border p-2.5 text-xs ${
                      cell.positive
                        ? 'border-[#18D49E]/30 bg-[#18D49E]/10'
                        : 'border-[#F45866]/30 bg-[#F45866]/10'
                    }`}
                  >
                    <div className="font-mono text-[10.5px] text-[#9098A9]">{fmtMonthLabel(cell.ym)}</div>
                    <div className={`mt-1 font-mono font-bold ${cell.positive ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                      {hideAmounts || cell.netPnl == null
                        ? `${cell.winRatePct ?? 0}% WR`
                        : fmtMoney(cell.netPnl, currency)}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#9098A9]">{cell.trades} trades</div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {hasTradesSection && (
            <TradesTakenSection
              report={report}
              trades={report.trades || []}
              hideAmounts={hideAmounts}
              currency={currency}
              truncated={Boolean(meta.tradesTruncated)}
            />
          )}
        </>
      )}

      <footer className="rc-footer">
        <span>
          MavRix Journal Verified {isSingleTrade ? 'Trade' : 'Performance'} Card · {displayName}
        </span>
        <span>
          {meta.generatedAt
            ? `Updated ${new Date(meta.generatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`
            : 'Live Snapshot'}
        </span>
      </footer>
    </article>
  );
}
