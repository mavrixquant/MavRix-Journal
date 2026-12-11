import { useMemo, useState } from 'react';
import { CalendarRange, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOWS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toIso(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseIsoParts(iso) {
  if (!iso || !ISO_RE.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

export function formatIsoShort(iso) {
  const parts = parseIsoParts(iso);
  if (!parts) return iso || '';
  const dt = new Date(Date.UTC(parts.y, parts.m, parts.d));
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatRangeButtonLabel(dateFrom, dateTo) {
  if (!dateFrom && !dateTo) return 'Date Range';
  if (dateFrom && dateTo) {
    if (dateFrom === dateTo) return formatIsoShort(dateFrom);
    const p1 = parseIsoParts(dateFrom);
    const p2 = parseIsoParts(dateTo);
    if (p1 && p2 && p1.y === p2.y) {
      const s1 = new Date(Date.UTC(p1.y, p1.m, p1.d)).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      return `${s1} – ${formatIsoShort(dateTo)}`;
    }
    return `${formatIsoShort(dateFrom)} – ${formatIsoShort(dateTo)}`;
  }
  if (dateFrom) return `From ${formatIsoShort(dateFrom)}`;
  return `Through ${formatIsoShort(dateTo)}`;
}

export default function PeriodRangePicker({
  active = false,
  dateFrom = '',
  dateTo = '',
  onApply,
  onClear,
}) {
  const [open, setOpen] = useState(false);

  const initialAnchor = useMemo(() => {
    const parsed = parseIsoParts(dateFrom) || parseIsoParts(todayIso());
    return parsed || { y: 2026, m: 0, d: 1 };
  }, [dateFrom]);

  const [draftFrom, setDraftFrom] = useState(() => dateFrom || '');
  const [draftTo, setDraftTo] = useState(() => dateTo || '');
  const [selecting, setSelecting] = useState('from');
  const [hoverIso, setHoverIso] = useState(null);
  const [viewYear, setViewYear] = useState(initialAnchor.y);
  const [viewMonth, setViewMonth] = useState(initialAnchor.m);

  const handleOpenChange = (nextOpen) => {
    if (nextOpen) {
      const f = dateFrom || '';
      const t = dateTo || '';
      setDraftFrom(f);
      setDraftTo(t);
      setSelecting('from');
      setHoverIso(null);
      const anchor = parseIsoParts(f) || parseIsoParts(todayIso());
      if (anchor) {
        setViewYear(anchor.y);
        setViewMonth(anchor.m);
      }
    }
    setOpen(nextOpen);
  };

  const nextMonth = viewMonth === 11 ? { y: viewYear + 1, m: 0 } : { y: viewYear, m: viewMonth + 1 };
  const today = todayIso();

  const handleDayClick = (iso) => {
    if (selecting === 'from') {
      setDraftFrom(iso);
      setDraftTo(draftTo && iso <= draftTo ? draftTo : iso);
      setSelecting('to');
    } else {
      if (draftFrom && iso < draftFrom) {
        setDraftFrom(iso);
        setDraftTo(draftFrom);
      } else {
        setDraftTo(iso);
      }
      setSelecting('from');
    }
  };

  const previewEnd =
    selecting === 'to' && draftFrom && hoverIso && hoverIso >= draftFrom ? hoverIso : draftTo;
  const rangeStart = draftFrom && previewEnd && draftFrom > previewEnd ? previewEnd : draftFrom;
  const rangeEnd = draftFrom && previewEnd && draftFrom > previewEnd ? draftFrom : previewEnd;

  const canApply = Boolean(
    (draftFrom && ISO_RE.test(draftFrom)) || (draftTo && ISO_RE.test(draftTo))
  );

  const handleApply = () => {
    let f = ISO_RE.test(draftFrom) ? draftFrom : null;
    let t = ISO_RE.test(draftTo) ? draftTo : null;
    if (f && t && f > t) [f, t] = [t, f];
    if (!f && !t) return;
    onApply?.(f, t);
    setOpen(false);
  };

  const handleClear = () => {
    setDraftFrom('');
    setDraftTo('');
    onClear?.();
    setOpen(false);
  };

  const shiftMonth = (delta) => {
    const next = viewMonth + delta;
    if (next < 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else if (next > 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth(next);
    }
  };

  const renderMonth = (y, m, side) => {
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const firstDay = new Date(y, m, 1).getDay();

    const blanks = Array.from({ length: firstDay }).map((_, idx) => <div key={`b-${idx}`} />);
    const days = Array.from({ length: daysInMonth }).map((_, idx) => {
      const day = idx + 1;
      const iso = toIso(y, m, day);
      const isStart = Boolean(rangeStart && iso === rangeStart);
      const isEnd = Boolean(rangeEnd && iso === rangeEnd);
      const isBetween = Boolean(rangeStart && rangeEnd && iso > rangeStart && iso < rangeEnd);
      const isToday = iso === today;

      let cls = 'rcp-day';
      if (isStart || isEnd) cls += ' is-selected';
      if (isStart && rangeEnd && rangeStart !== rangeEnd) cls += ' is-range-start';
      if (isEnd && rangeStart && rangeStart !== rangeEnd) cls += ' is-range-end';
      if (isBetween) cls += ' is-in-range';
      if (isToday) cls += ' is-today';

      return (
        <button
          key={iso}
          type="button"
          className={cls}
          aria-label={`Select ${formatIsoShort(iso)}`}
          aria-pressed={isStart || isEnd}
          onMouseEnter={() => {
            if (selecting === 'to') setHoverIso(iso);
          }}
          onClick={() => handleDayClick(iso)}
        >
          {day}
        </button>
      );
    });

    return (
      <div className="rcp-month">
        <div className="rcp-month-head">
          {side === 'left' ? (
            <button
              type="button"
              className="rcp-nav-btn"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft size={14} />
            </button>
          ) : (
            <span className="rcp-nav-spacer" aria-hidden="true" />
          )}

          <span className="rcp-month-title">
            {MONTHS[m]} {y}
          </span>

          {side === 'right' ? (
            <button
              type="button"
              className="rcp-nav-btn"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight size={14} />
            </button>
          ) : (
            <span className="rcp-nav-spacer" aria-hidden="true" />
          )}
        </div>

        <div className="rcp-week">
          {DOWS.map((d) => (
            <span key={d} className="rcp-dow">
              {d}
            </span>
          ))}
        </div>

        <div className="rcp-days" onMouseLeave={() => setHoverIso(null)}>
          {blanks}
          {days}
        </div>
      </div>
    );
  };

  const buttonLabel = active ? formatRangeButtonLabel(dateFrom, dateTo) : 'Date Range';

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`rc-seg-btn rc-seg-date-btn${active ? ' is-active' : ''}`}
          aria-expanded={open}
        >
          <CalendarRange size={13} aria-hidden="true" />
          <span>{buttonLabel}</span>
          <ChevronDown size={12} aria-hidden="true" className="opacity-70" />
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" sideOffset={8} collisionPadding={12} className="rcp-popover">
        <div className="rcp-inputs-row">
          <label className="rcp-date-field">
            <span className="rcp-date-field-label">From</span>
            <input
              type="date"
              value={draftFrom}
              max={draftTo || undefined}
              onChange={(e) => {
                const v = e.target.value;
                setDraftFrom(v);
                const parsed = parseIsoParts(v);
                if (parsed) {
                  setViewYear(parsed.y);
                  setViewMonth(parsed.m);
                }
              }}
              className="rcp-date-input"
            />
          </label>
          <span className="rcp-date-sep" aria-hidden="true">
            →
          </span>
          <label className="rcp-date-field">
            <span className="rcp-date-field-label">To</span>
            <input
              type="date"
              value={draftTo}
              min={draftFrom || undefined}
              onChange={(e) => setDraftTo(e.target.value)}
              className="rcp-date-input"
            />
          </label>
        </div>

        <div className="rcp-calendars">
          {renderMonth(viewYear, viewMonth, 'left')}
          {renderMonth(nextMonth.y, nextMonth.m, 'right')}
        </div>

        <div className="rcp-footer">
          <span className="rcp-summary">
            {draftFrom || draftTo
              ? formatRangeButtonLabel(draftFrom, draftTo)
              : 'Pick start and end dates'}
          </span>
          <div className="rcp-footer-actions">
            <button type="button" className="rcp-btn" onClick={handleClear}>
              Reset
            </button>
            <button
              type="button"
              className="rcp-btn is-primary"
              disabled={!canApply}
              onClick={handleApply}
            >
              Apply Range
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
