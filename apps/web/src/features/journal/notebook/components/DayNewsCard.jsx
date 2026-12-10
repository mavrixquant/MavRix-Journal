import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useCalendarEvents } from '@/shared/api/calendar';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { dayKey, formatTime } from '@/shared/format/datetime';

function shiftIsoDate(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

const IMPACT_RANK = { high: 0, medium: 1, low: 2, holiday: 3 };

export default function DayNewsCard({ date }) {
  const { settings } = useSettings();
  const [impactScope, setImpactScope] = useState('high');

  const timezone = settings?.preferences?.timezone || 'auto';
  const timeFormat = settings?.preferences?.timeFormat || '24h';

  const from = useMemo(() => shiftIsoDate(date, -1), [date]);
  const to = useMemo(() => shiftIsoDate(date, 1), [date]);

  const query = useCalendarEvents({ from, to }, { enabled: /^\d{4}-\d{2}-\d{2}$/.test(date) });

  const dayEvents = useMemo(() => {
    const raw = query.data || [];
    const matched = raw.filter((ev) => {
      if (ev.dateTimeUtc) {
        return dayKey(ev.dateTimeUtc, timezone) === date;
      }
      return ev.date === date;
    });

    return matched.sort((a, b) => {
      const ta = a.dateTimeUtc ? new Date(a.dateTimeUtc).getTime() : 0;
      const tb = b.dateTimeUtc ? new Date(b.dateTimeUtc).getTime() : 0;
      if (ta !== tb) return ta - tb;
      return (IMPACT_RANK[a.impact] ?? 9) - (IMPACT_RANK[b.impact] ?? 9);
    });
  }, [query.data, timezone, date]);

  const highCount = useMemo(
    () => dayEvents.filter((e) => e.impact === 'high').length,
    [dayEvents]
  );

  const visibleEvents = useMemo(() => {
    if (impactScope === 'high') return dayEvents.filter((e) => e.impact === 'high');
    return dayEvents;
  }, [dayEvents, impactScope]);

  return (
    <section className="nb-card" aria-label="Economic Calendar news for selected day">
      <div className="nb-card-head">
        <div className="nb-card-title-group">
          <h2 className="nb-card-title">Economic News</h2>
          <span className="nb-card-sub">
            {highCount} high · {dayEvents.length} total
          </span>
        </div>

        <div className="nb-seg" role="tablist" aria-label="News impact filter">
          <button
            type="button"
            role="tab"
            aria-selected={impactScope === 'high'}
            className={`nb-seg-btn${impactScope === 'high' ? ' is-active' : ''}`}
            onClick={() => setImpactScope('high')}
          >
            High
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={impactScope === 'all'}
            className={`nb-seg-btn${impactScope === 'all' ? ' is-active' : ''}`}
            onClick={() => setImpactScope('all')}
          >
            All
          </button>
        </div>
      </div>

      <div className="nb-card-body" style={{ gap: 10 }}>
        {query.isLoading ? (
          <div className="nb-state-msg">Loading economic releases...</div>
        ) : query.isError ? (
          <div className="nb-state-msg is-error">
            Unable to load calendar events for {date}.
          </div>
        ) : visibleEvents.length === 0 ? (
          <div className="nb-state-msg">
            {impactScope === 'high' && dayEvents.length > 0
              ? `No high-impact releases on ${date}. Switch to All to view ${dayEvents.length} lower-impact events.`
              : `No economic releases scheduled for ${date}.`}
          </div>
        ) : (
          <div className="nb-news-list">
            {visibleEvents.map((ev) => {
              const timeStr = ev.dateTimeUtc
                ? formatTime(ev.dateTimeUtc, timeFormat, timezone)
                : ev.timeUtc || 'All day';

              const impactClass =
                ev.impact === 'high'
                  ? 'nb-impact-high'
                  : ev.impact === 'medium'
                    ? 'nb-impact-medium'
                    : 'nb-impact-low';

              const impactLabel =
                ev.impact === 'high'
                  ? 'High'
                  : ev.impact === 'medium'
                    ? 'Med'
                    : ev.impact === 'holiday'
                      ? 'Holiday'
                      : 'Low';

              return (
                <div key={ev.id} className="nb-news-row">
                  <div className="nb-news-time">{timeStr}</div>
                  <div className="nb-news-main">
                    <div className="nb-news-title">{ev.event}</div>
                    <div className="nb-news-meta">
                      <span className={impactClass}>{impactLabel}</span>
                      {ev.currency && <span>· {ev.currency}</span>}
                      {ev.actual != null && ev.actual !== '' && (
                        <span>· Act {ev.actual}</span>
                      )}
                      {ev.forecast != null && ev.forecast !== '' && (
                        <span>· Fcst {ev.forecast}</span>
                      )}
                      {ev.previous != null && ev.previous !== '' && (
                        <span>· Prev {ev.previous}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="nb-cal-legend">
          <span>Synced from Economic Calendar</span>
          <Link
            to="/utilities/calendar"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              color: 'var(--accent)',
              textDecoration: 'none',
            }}
          >
            <span>Open calendar</span>
            <ArrowUpRight size={12} />
          </Link>
        </div>
      </div>
    </section>
  );
}
