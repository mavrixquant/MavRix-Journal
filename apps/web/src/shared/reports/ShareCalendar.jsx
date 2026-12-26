import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';

const DOW_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function fmtMoneyShort(val, currency = 'USD') {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  const n = Number(val);
  const abs = Math.abs(n);
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  const sign = n > 0 ? '+' : n < 0 ? '-' : '';
  if (abs >= 10_000) return `${sign}${sym}${(abs / 1000).toFixed(1)}k`;
  if (abs >= 1000) return `${sign}${sym}${(abs / 1000).toFixed(2)}k`;
  return `${sign}${sym}${abs.toFixed(0)}`;
}

function fmtMoneyFull(val, currency = 'USD') {
  if (val == null || !Number.isFinite(Number(val))) return 'Hidden';
  const n = Number(val);
  const sym = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  const formatted = Math.abs(n).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (n > 0) return `+${sym}${formatted}`;
  if (n < 0) return `-${sym}${formatted}`;
  return `${sym}0.00`;
}

function fmtPct(val) {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  const n = Number(val);
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function fmtMonthTitle(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '—';
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, 1));
  return dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function fmtDayTitle(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function deriveDailyFromTrades(trades = [], hideAmounts = false) {
  const map = new Map();
  for (const t of trades) {
    const date = typeof t?.date === 'string' ? t.date.slice(0, 10) : '';
    if (!date) continue;
    if (!map.has(date)) {
      map.set(date, {
        date,
        trades: 0,
        wins: 0,
        losses: 0,
        breakeven: 0,
        netPnl: 0,
        netPct: 0,
        hasPct: false,
        symbols: new Set(),
      });
    }
    const row = map.get(date);
    row.trades += 1;
    if (t.outcome === 'W') row.wins += 1;
    else if (t.outcome === 'L') row.losses += 1;
    else row.breakeven += 1;
    if (!hideAmounts && Number.isFinite(Number(t.netPnl))) {
      row.netPnl += Number(t.netPnl);
    }
    if (Number.isFinite(Number(t.netPct))) {
      row.netPct += Number(t.netPct);
      row.hasPct = true;
    }
    if (t.symbol) row.symbols.add(String(t.symbol).toUpperCase());
  }

  return [...map.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      trades: d.trades,
      wins: d.wins,
      losses: d.losses,
      breakeven: d.breakeven,
      winRate: d.trades ? +((d.wins / d.trades) * 100).toFixed(1) : 0,
      netPnl: hideAmounts ? null : +d.netPnl.toFixed(2),
      netPct: d.hasPct ? +d.netPct.toFixed(2) : null,
      symbols: [...d.symbols].slice(0, 5),
    }));
}

function buildMonthGrid(ym, dayMap) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return [];
  const [y, m] = ym.split('-').map(Number);
  const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');

  const weeks = [];
  let current = [];

  for (let i = 0; i < firstDow; i += 1) {
    current.push(null);
  }

  for (let d = 1; d <= daysInMonth; d += 1) {
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    const entry = dayMap.get(iso) || null;
    current.push({ day: d, iso, data: entry });
    if (current.length === 7) {
      weeks.push(current);
      current = [];
    }
  }

  if (current.length > 0) {
    while (current.length < 7) current.push(null);
    weeks.push(current);
  }

  return weeks;
}

export default function ShareCalendar({
  dailyReturns = [],
  trades = [],
  hideAmounts = false,
  currency = 'USD',
  sectionId = 'rc-section-calendar',
}) {
  const days = useMemo(() => {
    if (Array.isArray(dailyReturns) && dailyReturns.length > 0) return dailyReturns;
    return deriveDailyFromTrades(trades, hideAmounts);
  }, [dailyReturns, trades, hideAmounts]);

  const { dayMap, months } = useMemo(() => {
    const map = new Map();
    const mSet = new Set();
    for (const d of days) {
      if (!d?.date) continue;
      map.set(d.date, d);
      mSet.add(d.date.slice(0, 7));
    }
    return {
      dayMap: map,
      months: [...mSet].sort(),
    };
  }, [days]);

  const [activeMonth, setActiveMonth] = useState(() => months[months.length - 1] || '');
  const [selectedIso, setSelectedIso] = useState(null);

  useEffect(() => {
    if (!months.length) return;
    if (!activeMonth || !months.includes(activeMonth)) {
      setActiveMonth(months[months.length - 1]);
    }
  }, [months, activeMonth]);

  const activeIdx = months.indexOf(activeMonth);
  const weeks = useMemo(() => buildMonthGrid(activeMonth, dayMap), [activeMonth, dayMap]);

  const monthStats = useMemo(() => {
    let totalTrades = 0;
    let totalWins = 0;
    let totalLosses = 0;
    let greenDays = 0;
    let redDays = 0;
    let netPnl = 0;
    let netPct = 0;
    let hasPct = false;
    let activeDays = 0;

    for (const d of days) {
      if (!d.date.startsWith(activeMonth)) continue;
      activeDays += 1;
      totalTrades += d.trades || 0;
      totalWins += d.wins || 0;
      totalLosses += d.losses || 0;
      const metric = hideAmounts ? (d.netPct ?? d.wins - d.losses) : (d.netPnl ?? 0);
      if (metric > 0) greenDays += 1;
      else if (metric < 0) redDays += 1;
      if (!hideAmounts && Number.isFinite(Number(d.netPnl))) netPnl += Number(d.netPnl);
      if (Number.isFinite(Number(d.netPct))) {
        netPct += Number(d.netPct);
        hasPct = true;
      }
    }

    return {
      activeDays,
      totalTrades,
      totalWins,
      totalLosses,
      greenDays,
      redDays,
      winRate: totalTrades ? ((totalWins / totalTrades) * 100).toFixed(1) : '0.0',
      netPnl: hideAmounts ? null : netPnl,
      netPct: hasPct ? netPct : null,
    };
  }, [days, activeMonth, hideAmounts]);

  const selectedDay = selectedIso ? dayMap.get(selectedIso) || null : null;
  const selectedDayTrades = useMemo(() => {
    if (!selectedIso || !Array.isArray(trades) || trades.length === 0) return [];
    return trades.filter((t) => String(t?.date || '').slice(0, 10) === selectedIso);
  }, [selectedIso, trades]);

  if (!days.length) {
    return (
      <section id={sectionId} className="rc-panel" aria-label="Trading P&L Calendar">
        <div className="rc-panel-head">
          <div className="flex items-center gap-2">
            <CalendarDays size={16} color="var(--accent, #E4B45A)" aria-hidden="true" />
            <h2 className="rc-panel-title">Trading P&amp;L Calendar</h2>
          </div>
          <span className="rc-panel-note">Daily breakdown</span>
        </div>
        <span className="rc-panel-note">No daily trading activity recorded for this window yet.</span>
      </section>
    );
  }

  return (
    <section id={sectionId} className="rc-panel rc-cal-panel" aria-label="Trading P&L Calendar">
      <div className="rc-cal-header">
        <div className="flex flex-wrap items-center gap-2.5">
          <CalendarDays size={16} color="var(--accent, #E4B45A)" aria-hidden="true" />
          <h2 className="rc-panel-title">Trading P&amp;L Calendar</h2>
          <span className="rc-cal-summary-chip">
            {monthStats.greenDays} green · {monthStats.redDays} red
          </span>
        </div>

        <div className="rc-cal-nav no-print">
          <button
            type="button"
            className="rc-cal-nav-btn"
            disabled={activeIdx <= 0}
            aria-label="Previous month"
            onClick={() => {
              if (activeIdx > 0) {
                setActiveMonth(months[activeIdx - 1]);
                setSelectedIso(null);
              }
            }}
          >
            <ChevronLeft size={14} />
          </button>

          {months.length > 1 ? (
            <select
              aria-label="Select calendar month"
              className="rc-cal-month-select"
              value={activeMonth}
              onChange={(e) => {
                setActiveMonth(e.target.value);
                setSelectedIso(null);
              }}
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {fmtMonthTitle(m)}
                </option>
              ))}
            </select>
          ) : (
            <span className="rc-cal-month-label">{fmtMonthTitle(activeMonth)}</span>
          )}

          <button
            type="button"
            className="rc-cal-nav-btn"
            disabled={activeIdx < 0 || activeIdx >= months.length - 1}
            aria-label="Next month"
            onClick={() => {
              if (activeIdx < months.length - 1) {
                setActiveMonth(months[activeIdx + 1]);
                setSelectedIso(null);
              }
            }}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Month Summary Strip */}
      <div className="rc-cal-stats">
        <div className="rc-cal-stat">
          <span className="rc-cal-stat-label">Month {hideAmounts ? 'Return' : 'Net P&L'}</span>
          <span
            className={`rc-cal-stat-val ${
              (hideAmounts ? (monthStats.netPct ?? monthStats.greenDays - monthStats.redDays) : (monthStats.netPnl ?? 0)) >= 0
                ? 'is-win'
                : 'is-loss'
            }`}
          >
            {hideAmounts
              ? (monthStats.netPct != null ? fmtPct(monthStats.netPct) : `${monthStats.winRate}% WR`)
              : fmtMoneyFull(monthStats.netPnl, currency)}
          </span>
        </div>
        <div className="rc-cal-stat">
          <span className="rc-cal-stat-label">Active Days</span>
          <span className="rc-cal-stat-val">{monthStats.activeDays}</span>
        </div>
        <div className="rc-cal-stat">
          <span className="rc-cal-stat-label">Trades</span>
          <span className="rc-cal-stat-val">
            {monthStats.totalTrades} <span className="rc-cal-stat-muted">({monthStats.totalWins}W/{monthStats.totalLosses}L)</span>
          </span>
        </div>
        <div className="rc-cal-stat">
          <span className="rc-cal-stat-label">Win Rate</span>
          <span className="rc-cal-stat-val">{monthStats.winRate}%</span>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="rc-cal-scroll">
        <div className="rc-cal-grid" role="grid" aria-label={`${fmtMonthTitle(activeMonth)} trading calendar`}>
          <div className="rc-cal-dow-row" role="row">
            {DOW_LABELS.map((d) => (
              <div key={d} className="rc-cal-dow" role="columnheader">
                {d}
              </div>
            ))}
            <div className="rc-cal-dow rc-cal-week-head" role="columnheader">
              Week
            </div>
          </div>

          {weeks.map((week, wIdx) => {
            let wkTrades = 0;
            let wkDays = 0;
            let wkPnl = 0;
            let wkPct = 0;
            let wkHasPct = false;
            let wkWins = 0;
            let wkLosses = 0;

            for (const cell of week) {
              if (!cell?.data) continue;
              wkDays += 1;
              wkTrades += cell.data.trades || 0;
              wkWins += cell.data.wins || 0;
              wkLosses += cell.data.losses || 0;
              if (!hideAmounts && Number.isFinite(Number(cell.data.netPnl))) {
                wkPnl += Number(cell.data.netPnl);
              }
              if (Number.isFinite(Number(cell.data.netPct))) {
                wkPct += Number(cell.data.netPct);
                wkHasPct = true;
              }
            }

            const wkMetric = hideAmounts ? (wkHasPct ? wkPct : wkWins - wkLosses) : wkPnl;
            const wkTone = wkDays === 0 ? 'is-empty' : wkMetric > 0 ? 'is-win' : wkMetric < 0 ? 'is-loss' : 'is-flat';

            return (
              <div key={`w-${wIdx}`} className="rc-cal-week-row" role="row">
                {week.map((cell, cIdx) => {
                  if (!cell) {
                    return <div key={`empty-${wIdx}-${cIdx}`} className="rc-cal-cell is-pad" aria-hidden="true" />;
                  }
                  const d = cell.data;
                  const isWeekend = cIdx >= 5;
                  if (!d) {
                    return (
                      <div
                        key={cell.iso}
                        className={`rc-cal-cell is-empty${isWeekend ? ' is-weekend' : ''}`}
                      >
                        <span className="rc-cal-day-num">{cell.day}</span>
                      </div>
                    );
                  }

                  const metric = hideAmounts
                    ? d.netPct != null
                      ? d.netPct
                      : d.wins - d.losses
                    : d.netPnl ?? 0;
                  const tone = metric > 0 ? 'is-win' : metric < 0 ? 'is-loss' : 'is-flat';
                  const isSelected = selectedIso === cell.iso;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      className={`rc-cal-cell is-active ${tone}${isSelected ? ' is-selected' : ''}`}
                      onClick={() => setSelectedIso((prev) => (prev === cell.iso ? null : cell.iso))}
                      aria-label={`${fmtDayTitle(cell.iso)}: ${d.trades} trades, ${
                        hideAmounts
                          ? d.netPct != null
                            ? fmtPct(d.netPct)
                            : `${d.winRate}% win rate`
                          : fmtMoneyFull(d.netPnl, currency)
                      }`}
                    >
                      <div className="rc-cal-cell-top">
                        <span className="rc-cal-day-num">{cell.day}</span>
                        <span className="rc-cal-cell-count">{d.trades}T</span>
                      </div>
                      <div className="rc-cal-cell-val">
                        {hideAmounts
                          ? d.netPct != null
                            ? fmtPct(d.netPct)
                            : `${d.wins}W/${d.losses}L`
                          : fmtMoneyShort(d.netPnl, currency)}
                      </div>
                      <div className="rc-cal-cell-sub">
                        {d.wins}W · {d.losses}L
                      </div>
                    </button>
                  );
                })}

                <div className={`rc-cal-cell rc-cal-week-total ${wkTone}`}>
                  <span className="rc-cal-week-tag">W{wIdx + 1}</span>
                  {wkDays > 0 ? (
                    <>
                      <span className="rc-cal-cell-val">
                        {hideAmounts
                          ? wkHasPct
                            ? fmtPct(wkPct)
                            : `${wkWins}W/${wkLosses}L`
                          : fmtMoneyShort(wkPnl, currency)}
                      </span>
                      <span className="rc-cal-cell-sub">
                        {wkDays}d · {wkTrades}T
                      </span>
                    </>
                  ) : (
                    <span className="rc-cal-cell-sub">—</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive Day Drilldown */}
      {selectedDay && (
        <div className="rc-cal-detail" role="region" aria-label={`Details for ${selectedDay.date}`}>
          <div className="rc-cal-detail-head">
            <div>
              <div className="rc-cal-detail-date">{fmtDayTitle(selectedDay.date)}</div>
              <div className="rc-panel-note">
                {selectedDay.trades} {selectedDay.trades === 1 ? 'trade' : 'trades'} ·{' '}
                {selectedDay.wins}W / {selectedDay.losses}L
                {selectedDay.breakeven ? ` / ${selectedDay.breakeven}BE` : ''} · {selectedDay.winRate}% WR
                {selectedDay.symbols?.length ? ` · ${selectedDay.symbols.join(', ')}` : ''}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <strong
                className="font-mono text-sm"
                style={{
                  color:
                    (hideAmounts ? (selectedDay.netPct ?? selectedDay.wins - selectedDay.losses) : (selectedDay.netPnl ?? 0)) >= 0
                      ? '#18D49E'
                      : '#F45866',
                }}
              >
                {hideAmounts
                  ? selectedDay.netPct != null
                    ? fmtPct(selectedDay.netPct)
                    : `${selectedDay.winRate}% WR`
                  : fmtMoneyFull(selectedDay.netPnl, currency)}
              </strong>
              <button
                type="button"
                className="rc-cal-nav-btn"
                aria-label="Close day details"
                onClick={() => setSelectedIso(null)}
              >
                <X size={13} />
              </button>
            </div>
          </div>

          {selectedDayTrades.length > 0 && (
            <div className="rc-cal-detail-trades">
              {selectedDayTrades.map((t, i) => (
                <div key={`${t.index ?? i}-${t.symbol}`} className="rc-cal-detail-trade-row">
                  <span className="font-mono text-[#9098A9]">{t.entryTime || '—'}</span>
                  <span className="font-semibold text-[#F2F4F8]">{t.symbol}</span>
                  <span className="font-mono text-[11px] text-[#C7CEDB]">{t.direction || '—'}</span>
                  <span className="truncate text-[#9098A9]">{t.strategyName || '—'}</span>
                  <span
                    className="ml-auto font-mono font-semibold"
                    style={{
                      color: t.outcome === 'W' ? '#18D49E' : t.outcome === 'L' ? '#F45866' : '#9098A9',
                    }}
                  >
                    {hideAmounts
                      ? t.netPct != null
                        ? fmtPct(t.netPct)
                        : t.outcome
                      : fmtMoneyFull(t.netPnl, currency)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
