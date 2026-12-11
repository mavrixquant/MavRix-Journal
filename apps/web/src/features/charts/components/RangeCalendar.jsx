import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const CSS = `
  .rc-wrap { display: flex; flex-direction: column; gap: 12px; }
  .rc-grid { display: flex; gap: 16px; }
  .rc-month { width: 210px; }
  .rc-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; min-height: 26px; }
  .rc-title { font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 700; color: #EEF0F5; font-family: var(--font-mono, 'JetBrains Mono', monospace); }
  .rc-nav { background: none; border: none; color: #949CAB; cursor: pointer; padding: 4px; border-radius: 6px; }
  .rc-nav:hover { background: rgba(255,255,255,.06); color: var(--accent); }
  .rc-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; margin-bottom: 4px; }
  .rc-dow { text-align: center; font-size: calc(9px * var(--font-scale, 1)); font-weight: 700; color: #5B6474; font-family: var(--font-mono, 'JetBrains Mono', monospace); letter-spacing: .06em; }
  .rc-days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 2px; }
  .rc-day { aspect-ratio: 1; display: flex; align-items: center; justify-content: center; font-size: calc(11.5px * var(--font-scale, 1)); font-family: var(--font-mono, 'JetBrains Mono', monospace); font-variant-numeric: tabular-nums; background: transparent; border: 1px solid transparent; border-radius: 6px; color: #EEF0F5; cursor: pointer; transition: background-color .1s; }
  .rc-day:hover:not(:disabled) { background: rgba(255,255,255,.08); }
  .rc-day.is-today { font-weight: 700; color: var(--accent); border-color: color-mix(in srgb, var(--accent) 40%, transparent); }
  .rc-day.is-range { background: color-mix(in srgb, var(--accent) 12%, transparent); border-radius: 0; }
  .rc-day.is-start { background: linear-gradient(90deg, transparent 50%, color-mix(in srgb, var(--accent) 12%, transparent) 50%); border-radius: 6px 0 0 6px; }
  .rc-day.is-end { background: linear-gradient(90deg, color-mix(in srgb, var(--accent) 12%, transparent) 50%, transparent 50%); border-radius: 0 6px 6px 0; }
  .rc-day.is-selected { background: var(--accent) !important; color: #060709 !important; font-weight: 700; border-radius: 6px; }
  .rc-foot { display: flex; justify-content: space-between; align-items: center; padding-top: 8px; border-top: 1px solid rgba(255,255,255,.06); }
  .rc-range { font-size: calc(11px * var(--font-scale, 1)); font-family: var(--font-mono, 'JetBrains Mono', monospace); color: #949CAB; }
  .rc-btn { background: transparent; border: none; font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 600; color: #949CAB; cursor: pointer; padding: 6px 12px; border-radius: 6px; font-family: var(--font-mono, 'JetBrains Mono', monospace); }
  .rc-btn:hover { color: #EEF0F5; background: rgba(255,255,255,.06); }
  .rc-btn-primary { background: var(--accent); color: #060709; }
  .rc-btn-primary:hover { background: var(--accent-2); color: #060709; }

  :root[data-density="compact"] .rc-wrap { gap: 8px; }
  :root[data-density="compact"] .rc-grid { gap: 12px; }
  :root[data-density="compact"] .rc-btn { padding: 4px 10px; }
  :root[data-motion="reduced"] .rc-day { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .rc-day { transition: none !important; }
  }

  @media (max-width: 560px) {
    .rc-grid { flex-direction: column; align-items: center; gap: 20px; }
    .rc-month { width: 100%; max-width: 280px; }
    .rc-foot { flex-direction: column; align-items: stretch; gap: 8px; }
    .rc-foot > div { justify-content: center; text-align: center; }
    .rc-foot > div:last-child { display: flex; gap: 8px; }
  }
`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOWS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

const getDaysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();
const getFirstDayOfMonth = (year, month) => new Date(year, month, 1).getDay();
const fmt = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function RangeCalendar({ initialFrom, initialTo, onApply, onClose, onClear }) {
  const [from, setFrom] = useState(initialFrom ? new Date(initialFrom) : new Date());
  const [to, setTo] = useState(initialTo ? new Date(initialTo) : new Date());
  const [selecting, setSelecting] = useState('from');

  const [viewYear, setViewYear] = useState(from.getFullYear());
  const [viewMonth, setViewMonth] = useState(from.getMonth());

  const nextMonth = viewMonth === 11 ? { y: viewYear + 1, m: 0 } : { y: viewYear, m: viewMonth + 1 };

  const handleDayClick = (d) => {
    if (selecting === 'from') {
      setFrom(d);
      if (d > to) setTo(d);
      setSelecting('to');
    } else {
      if (d < from) { setFrom(d); setTo(from); } else setTo(d);
      setSelecting('from');
    }
  };

  const isSelected = (d) => (from && d.toDateString() === from.toDateString()) || (to && d.toDateString() === to.toDateString());
  const isInRange = (d) => from && to && d > from && d < to;

  const renderMonth = (y, m, isSecondary) => {
    const daysInMonth = getDaysInMonth(y, m);
    const firstDay = getFirstDayOfMonth(y, m);
    const today = new Date();

    const blanks = Array.from({ length: firstDay }).map((_, i) => <div key={`b-${i}`} />);
    const days = Array.from({ length: daysInMonth }).map((_, i) => {
      const d = new Date(y, m, i + 1);
      const isStart = from && d.toDateString() === from.toDateString();
      const isEnd = to && d.toDateString() === to.toDateString();
      let cls = 'rc-day';
      if (isSelected(d)) cls += ' is-selected';
      else if (isStart) cls += ' is-start';
      else if (isEnd) cls += ' is-end';
      else if (isInRange(d)) cls += ' is-range';
      if (d.toDateString() === today.toDateString()) cls += ' is-today';
      return (
        <button key={i} type="button" className={cls} onClick={() => handleDayClick(d)}>{i + 1}</button>
      );
    });

    return (
      <div className="rc-month">
        <div className="rc-head">
          <span className="rc-title">{MONTHS[m]} {y}</span>
          {!isSecondary && (
            <div style={{ display: 'flex', gap: 4 }}>
              <button type="button" className="rc-nav" aria-label="Previous month" onClick={() => { if (m === 0) { setViewMonth(11); setViewYear(y - 1); } else setViewMonth(m - 1); }}><ChevronLeft size={14} /></button>
              <button type="button" className="rc-nav" aria-label="Next month" onClick={() => { if (m === 11) { setViewMonth(0); setViewYear(y + 1); } else setViewMonth(m + 1); }}><ChevronRight size={14} /></button>
            </div>
          )}
        </div>
        <div className="rc-week">{DOWS.map((d) => <span key={d} className="rc-dow">{d}</span>)}</div>
        <div className="rc-days">{blanks}{days}</div>
      </div>
    );
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="rc-wrap">
        <div className="rc-grid">
          {renderMonth(viewYear, viewMonth, false)}
          {renderMonth(nextMonth.y, nextMonth.m, true)}
        </div>
        <div className="rc-foot">
          <div className="rc-range">{fmt(from)} – {fmt(to)}</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="rc-btn" onClick={() => { if (onClear) onClear(); else if (onClose) onClose(); }}>Clear</button>
            <button type="button" className="rc-btn rc-btn-primary" onClick={() => onApply(from, to)}>Apply</button>
          </div>
        </div>
      </div>
    </>
  );
}
