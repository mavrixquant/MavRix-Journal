import { useEffect, useMemo, useState } from 'react';
import { CalendarClock, Columns3, Pause, Play, RotateCcw, StepBack, StepForward, SkipForward } from 'lucide-react';
import { BACKTEST_INTERVALS } from '@mavrix/shared';
import { tradeTimeToUtcSeconds } from '@/shared/trading/tradeTime';
import IndicatorMenu from '@/shared/charts/IndicatorMenu';
import { SPEEDS } from '../hooks/useReplayEngine';
import { INTERVAL_SECONDS, dayKey, clockOf, snapToBar } from '../../lib/time';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';

function ProgressSlider({ idx, last, min, onCommit, disabled }) {
  const [val, setVal] = useState(idx);
  const [drag, setDrag] = useState(false);
  useEffect(() => { if (!drag) setVal(idx); }, [idx, drag]);

  const commit = () => {
    setDrag(false);
    onCommit(Math.max(min, Number(val)));
  };
  const pct = last > 0 ? (val / last) * 100 : 0;
  const minPct = last > 0 ? (min / last) * 100 : 0;

  return (
    <div className="rp-slider" style={{ '--p': `${pct}%`, '--m': `${minPct}%` }}>
      <input
        type="range"
        min={0}
        max={Math.max(0, last)}
        value={val}
        disabled={disabled || last <= 0}
        onChange={(e) => { setDrag(true); setVal(Number(e.target.value)); }}
        onMouseUp={commit}
        onTouchEnd={commit}
        onKeyUp={commit}
        aria-label="Replay position"
      />
      <span className="rp-slider-lock" aria-hidden />
    </div>
  );
}

export default function ReplayToolbar({
  engine, baseInterval, viewInterval, onViewInterval, tz, currentBar, onArm, tool, disabled, range,
  indicators, onToggleIndicator, onClearIndicators, indicatorsOpen, onIndicatorsOpenChange,
  bars, splitCount = 1, onSplitCount, newsEvents = [],
}) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const { settings } = useSettings();
  const dailyTradingTime = settings?.preferences?.dailyTradingTime;

  useEffect(() => {
    if (!currentBar) return;
    setDate(dayKey(currentBar.utc * 1000, tz) || '');
    setTime(clockOf(currentBar.utc * 1000, tz) || '');
  }, [currentBar, tz]);

  const baseSec = INTERVAL_SECONDS[baseInterval];
  const views = baseInterval === '1d'
    ? ['1d']
    : BACKTEST_INTERVALS.filter((i) => i !== '1d' && INTERVAL_SECONDS[i] >= baseSec);

  const go = (e) => {
    e.preventDefault();
    if (!date) return;
    // Only dates that have data can be jumped to.
    const day = range ? (date < range.min ? range.min : date > range.max ? range.max : date) : date;
    if (day !== date) setDate(day);
    const utc = tradeTimeToUtcSeconds(day, time || '00:00', tz);
    if (utc != null) engine.jumpToTime(utc);
  };

  // Find next date with data at the user's daily trading time
  const jumpToNextDailyTradingTime = () => {
    if (!dailyTradingTime || !bars?.length || !range) return;

    const currentDateStr = dayKey(currentBar?.utc * 1000, tz) || range.min;
    const barsArray = bars;

    // Build a set of dates that have bars
    const datesWithData = new Set();
    for (const bar of barsArray) {
      datesWithData.add(dayKey(bar.utc * 1000, tz));
    }

    // Get sorted unique dates
    const sortedDates = Array.from(datesWithData).sort();
    if (!sortedDates.length) return;

    // Find current date index
    const currentIdx = sortedDates.indexOf(currentDateStr);
    const startIdx = currentIdx >= 0 ? currentIdx + 1 : 0;

    // Search forward for next date with data at the daily trading time
    for (let i = startIdx; i < sortedDates.length; i++) {
      const dateStr = sortedDates[i];
      const utc = tradeTimeToUtcSeconds(dateStr, dailyTradingTime, tz);
      if (utc != null) {
        // Check if there's a bar at or near this time
        const targetIdx = snapToBar(barsArray, utc);
        if (targetIdx >= 0 && targetIdx < barsArray.length) {
          engine.jumpToTime(utc);
          return;
        }
      }
    }

    // If not found after current date, wrap around and search from beginning
    for (let i = 0; i <= (currentIdx >= 0 ? currentIdx : 0); i++) {
      const dateStr = sortedDates[i];
      const utc = tradeTimeToUtcSeconds(dateStr, dailyTradingTime, tz);
      if (utc != null) {
        const targetIdx = snapToBar(barsArray, utc);
        if (targetIdx >= 0 && targetIdx < barsArray.length) {
          engine.jumpToTime(utc);
          return;
        }
      }
    }
  };

  const noBars = engine.last < 0;
  const off = disabled || noBars;
  const canJumpToDaily = !!dailyTradingTime && bars?.length > 0 && range;

  // Show only events at or before the current replay bar (no future spoiler)
  const latestNews = useMemo(() => {
    if (!currentBar || !newsEvents?.length) return null;
    const past = newsEvents.filter((ev) => ev.utcSec <= currentBar.utc);
    return past.length ? past[past.length - 1] : null;
  }, [currentBar, newsEvents]);

  return (
    <div className="rp-bar" role="toolbar" aria-label="Replay controls">
      <div className="rp-group">
        <button type="button" className="rp-icon" onClick={engine.reset} disabled={off} title="Reset replay" aria-label="Reset replay"><RotateCcw size={15} /></button>
        <button type="button" className="rp-icon" onClick={() => engine.step(-1)} disabled={off || engine.idx <= engine.minIdx} title="Step back" aria-label="Step back"><StepBack size={15} /></button>
        <button
          type="button"
          className={`rp-play${engine.playing ? ' is-on' : ''}`}
          onClick={engine.toggle}
          disabled={off || engine.endReached || !engine.writable}
          aria-label={engine.playing ? 'Pause' : 'Play'}
          title="Play / pause (Space)"
        >
          {engine.playing ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button type="button" className="rp-icon" onClick={() => engine.step(1)} disabled={off || engine.endReached || !engine.writable} title="Step forward (→)" aria-label="Step forward"><StepForward size={15} /></button>
      </div>

      <div className="rp-seg" role="group" aria-label="Speed">
        {SPEEDS.map((s) => (
          <button key={s} type="button" className={engine.speed === s ? 'is-on' : ''} onClick={() => engine.setSpeed(s)}>{s}x</button>
        ))}
      </div>

      <ProgressSlider
        idx={Math.max(0, engine.idx)}
        last={engine.last}
        min={engine.minIdx}
        onCommit={(n) => engine.advanceTo(n)}
        disabled={off || !engine.writable}
      />

      <form className="rp-jump" onSubmit={go}>
        <input type="date" value={date} min={range?.min} max={range?.max} onChange={(e) => setDate(e.target.value)} aria-label="Jump to date" title={range ? `Available ${range.min} → ${range.max}` : undefined} />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Jump to time" />
        <button type="submit" className="rp-btn" disabled={off || !engine.writable}>Go</button>
        {canJumpToDaily && (
          <button
            type="button"
            className="rp-btn rp-btn-daily"
            onClick={jumpToNextDailyTradingTime}
            disabled={off || !engine.writable}
            title={`Jump to next ${dailyTradingTime}`}
            aria-label={`Jump to next daily trading time (${dailyTradingTime})`}
          >
            <SkipForward size={14} />
            <span>Next {dailyTradingTime}</span>
          </button>
        )}
      </form>

      <div className="rp-seg" role="group" aria-label="Timeframe">
        {views.map((v) => (
          <button key={v} type="button" className={viewInterval === v ? 'is-on' : ''} onClick={() => onViewInterval(v)}>{v.toUpperCase()}</button>
        ))}
      </div>

      {onSplitCount && (
        <div className="rp-seg" role="group" aria-label="Split layout">
          <button type="button" className={splitCount === 1 ? 'is-on' : ''} onClick={() => onSplitCount(1)} title="Single pane">1P</button>
          <button type="button" className={splitCount === 2 ? 'is-on' : ''} onClick={() => onSplitCount(2)} title="2-Pane HTF + LTF"><Columns3 size={11} style={{ display: 'inline', marginRight: 2 }} />2P</button>
          <button type="button" className={splitCount === 3 ? 'is-on' : ''} onClick={() => onSplitCount(3)} title="3-Pane Multi-TF">3P</button>
        </div>
      )}

      <IndicatorMenu
        enabledIndicators={indicators} onToggleIndicator={onToggleIndicator} onClearIndicators={onClearIndicators}
        interval={viewInterval} open={indicatorsOpen} onOpenChange={onIndicatorsOpenChange}
      />

      {latestNews && (
        <span
          className={`rp-news-chip${latestNews.impact === 'High' ? ' is-high' : ''}`}
          title={`${latestNews.currency} ${latestNews.title} (${latestNews.impact})`}
        >
          <CalendarClock size={12} />
          <span>{latestNews.currency}: {latestNews.title.slice(0, 22)}{latestNews.title.length > 22 ? '…' : ''}</span>
        </span>
      )}

      <div className="rp-group rp-order-btns">
        <button type="button" className={`rp-buy${tool === 'rrLong' ? ' is-on' : ''}`} onClick={() => onArm(tool === 'rrLong' ? 'cursor' : 'rrLong')} disabled={off || !engine.writable} title="Click the chart to place a long position">Long</button>
        <button type="button" className={`rp-sell${tool === 'rrShort' ? ' is-on' : ''}`} onClick={() => onArm(tool === 'rrShort' ? 'cursor' : 'rrShort')} disabled={off || !engine.writable} title="Click the chart to place a short position">Short</button>
      </div>
    </div>
  );
}
