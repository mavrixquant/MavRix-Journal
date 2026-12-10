import { useMemo } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fmtCompact, fmtMoney, toneColor } from '@/features/dashboard/components/viz/format';

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const WIN = [24, 212, 158];
const LOSS = [244, 88, 102];
const BASE = [15, 19, 28];

const mix = (a, b, t) => a.map((c, i) => Math.round(c + (b[i] - c) * t));
const rgb = (c) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;

export default function NotebookCalendarCard({
  month,
  selectedDate,
  today,
  pnlByDate,
  notebookEntries,
  onSelectDate,
  onChangeMonth,
}) {
  const model = useMemo(() => {
    const [y, mo] = month.split('-').map(Number);
    const offset = new Date(y, mo - 1, 1).getDay();
    const dim = new Date(y, mo, 0).getDate();

    const pnlMap = pnlByDate || {};
    const pnlValues = Object.values(pnlMap).map((d) => Math.abs(Number(d?.netPnl) || 0));
    const maxAbs = Math.max(1e-9, ...pnlValues);

    const cells = [];
    for (let i = 0; i < offset; i += 1) cells.push(null);

    let monthV = 0;
    let monthN = 0;
    let notedDays = 0;

    for (let d = 1; d <= dim; d += 1) {
      const date = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const info = pnlMap[date] || null;
      const noteInfo = notebookEntries?.[date] || null;
      if (info) {
        monthV += Number(info.netPnl) || 0;
        monthN += Number(info.count) || 0;
      }
      if (noteInfo) notedDays += 1;
      cells.push({
        d,
        date,
        v: Number(info?.netPnl) || 0,
        n: Number(info?.count) || 0,
        noteInfo,
      });
    }

    const label = new Date(y, mo - 1, 1).toLocaleString('en-US', {
      month: 'short',
      year: 'numeric',
    });

    return { cells, maxAbs, monthV, monthN, notedDays, label };
  }, [month, pnlByDate, notebookEntries]);

  const stepMonth = (delta) => {
    const [y, mo] = month.split('-').map(Number);
    const next = new Date(y, mo - 1 + delta, 1);
    const ym = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    onChangeMonth(ym);
  };

  return (
    <section className="nb-card" aria-label="P&L and Notebook calendar">
      <div className="nb-card-head">
        <div className="nb-card-title-group">
          <h2 className="nb-card-title">P&amp;L Calendar</h2>
          <span className="nb-card-sub">
            {model.monthN > 0 ? (
              <span style={{ color: toneColor(model.monthV) }}>{fmtMoney(model.monthV)}</span>
            ) : (
              'All Live & Demo'
            )}
          </span>
        </div>

        <div className="nb-cal-nav">
          <button
            type="button"
            className="nb-nav-btn is-icon"
            onClick={() => stepMonth(-1)}
            aria-label="Previous month"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="nb-cal-month">{model.label}</span>
          <button
            type="button"
            className="nb-nav-btn is-icon"
            onClick={() => stepMonth(1)}
            aria-label="Next month"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="nb-card-body" style={{ gap: 10 }}>
        <div>
          <div className="nb-cal-dow-row">
            {DOW.map((d, i) => (
              <div key={i} className="nb-cal-dow">
                {d}
              </div>
            ))}
          </div>

          <div className="nb-cal-grid">
            {model.cells.map((c, idx) => {
              if (!c) return <div key={`empty-${idx}`} className="nb-cal-cell is-empty" />;
              const bg = c.n
                ? rgb(
                    mix(
                      BASE,
                      c.v > 0 ? WIN : c.v < 0 ? LOSS : BASE,
                      0.11 + Math.min(1, Math.abs(c.v) / model.maxAbs) * 0.28
                    )
                  )
                : undefined;

              const cls = [
                'nb-cal-cell',
                c.date === selectedDate ? 'is-selected' : '',
                c.date === today ? 'is-today' : '',
              ]
                .filter(Boolean)
                .join(' ');

              const titleParts = [c.date];
              if (c.n > 0) titleParts.push(`${fmtMoney(c.v)} (${c.n} trades)`);
              if (c.noteInfo) titleParts.push('Notebook logged');

              return (
                <button
                  key={c.date}
                  type="button"
                  className={cls}
                  style={bg ? { background: bg } : undefined}
                  onClick={() => onSelectDate(c.date)}
                  title={titleParts.join(' · ')}
                >
                  <span className="nb-cal-top">
                    <span className="nb-cal-day">{c.d}</span>
                    {c.noteInfo && <span className="nb-cal-note-mark" aria-label="Has notebook entry" />}
                  </span>
                  {c.n > 0 && (
                    <span className="nb-cal-pnl" style={{ color: toneColor(c.v) }}>
                      {fmtCompact(c.v, true)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="nb-cal-legend">
          <span className="nb-cal-legend-item">
            <span className="nb-cal-note-mark" />
            <span>{model.notedDays} noted {model.notedDays === 1 ? 'day' : 'days'}</span>
          </span>
          <span>All Live &amp; Demo accounts</span>
        </div>
      </div>
    </section>
  );
}
