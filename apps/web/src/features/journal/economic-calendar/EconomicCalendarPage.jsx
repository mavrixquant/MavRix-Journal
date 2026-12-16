import { useEffect, useMemo, useState } from 'react';
import { ShieldAlert, Lock, Activity, X } from 'lucide-react';

import {
  useCalendarEvents,
  useCalendarCurrencies,
  useCalendarMeta,
} from '@/shared/api/calendar';
import { DEFAULT_CALENDAR_CURRENCIES } from '@mavrix/shared';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useAuth } from '@/app/providers/AuthProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { isProUser } from '@/features/plan/PlanGate';
import { useNewsAudit } from '@/shared/api/proFeatures';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';

import { useCalendarFilters } from './hooks/useCalendarFilters';
import CalendarFilters from './components/CalendarFilters';
import EventList from './components/EventList';
import EventDetailModal from './components/EventDetailModal';
import MarketGlobe from './components/MarketGlobe';
import StatsStrip from './components/StatsStrip';
import ComingUp from './components/ComingUp';

const CSS = `
  .ec-root {
    --line: rgba(255,255,255,.085);
    --line-soft: rgba(255,255,255,.05);
    --ink-1: #EEF0F5;
    --ink-2: #949CAB;
    --ink-3: #5B6474;
    --win: #18D49E;
    width: 100%; margin: 0 auto; box-sizing: border-box;
    display: flex; flex-direction: column; gap: 14px;
    color: var(--ink-1);
    font-family: var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif);
    -webkit-font-smoothing: antialiased;
    font-variant-numeric: tabular-nums;
    height: calc(100vh - 108px); height: calc(100dvh - 108px);
    min-height: 560px; overflow: hidden;
  }
  @media (min-width: 1024px) {
    .ec-root { height: calc(100vh - 116px); height: calc(100dvh - 116px); }
  }

  .ec-card {
    position: relative; border-radius: 18px;
    background: linear-gradient(180deg, rgba(21,24,32,.78), rgba(11,13,18,.68));
    backdrop-filter: blur(18px) saturate(140%);
    -webkit-backdrop-filter: blur(18px) saturate(140%);
    border: 1px solid var(--line);
    box-shadow: 0 20px 50px -30px rgba(0,0,0,.9), inset 0 1px 0 rgba(255,255,255,.06);
    overflow: hidden; flex-shrink: 0;
  }
  .ec-toolbar { padding: 10px 14px; }

  /* Two-column workspace: data on the left, globe + upcoming on the right */
  .ec-main {
    flex: 1 1 auto; min-height: 0;
    display: grid; grid-template-columns: minmax(0, 1fr) 460px; gap: 14px;
  }
  .ec-left { display: flex; flex-direction: column; gap: 14px; min-height: 0; min-width: 0; }
  .ec-right {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    min-width: 0;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    scrollbar-color: rgba(255,255,255,.08) transparent;
  }
  .ec-right::-webkit-scrollbar { width: 6px; }
  .ec-right::-webkit-scrollbar-track { background: transparent; }
  .ec-right::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,.08);
    border-radius: 99px;
  }
  .ec-right::-webkit-scrollbar-thumb:hover {
    background: rgba(255,255,255,.14);
  }
  .ec-grow { flex: 1 0 auto; min-height: 420px; }

  .ec-body { flex: 1 1 auto; min-height: 0; padding: 0; display: flex; flex-direction: column; overflow: hidden; }
  .ec-loading {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 14px; padding: 60px 20px; color: var(--ink-2);
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(12.5px * var(--font-scale, 1));
  }
  .ec-spinner {
    width: 28px; height: 28px; border: 2.5px solid var(--line);
    border-top-color: var(--accent); border-radius: 50%; animation: ecSpin .8s linear infinite;
  }
  .ec-error {
    flex: 1; display: flex; align-items: center; justify-content: center; padding: 60px 20px;
    text-align: center; color: #F45866;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(12.5px * var(--font-scale, 1)); line-height: 1.6;
  }
  @keyframes ecSpin { to { transform: rotate(360deg); } }

  /* ---------- Stats strip ---------- */
  .es-card { padding: 0; }
  .es-grid { display: grid; grid-template-columns: repeat(4, 1fr); }
  .es-tile { display: flex; flex-direction: column; gap: 4px; padding: 14px 20px 12px; }
  .es-tile + .es-tile { border-left: 1px solid var(--line-soft); }
  .es-val {
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    font-size: calc(24px * var(--font-scale, 1)); font-weight: 700; letter-spacing: -.02em; line-height: 1.1; color: var(--ink-1);
    font-variant-numeric: tabular-nums;
  }
  .es-tile.is-high .es-val { color: var(--accent); }
  .es-tile.is-win .es-val { color: var(--win); }
  .es-lab { font-size: calc(12px * var(--font-scale, 1)); color: var(--ink-2); }
  .es-bar { height: 2px; background: var(--line-soft); }
  .es-bar span {
    display: block; height: 100%;
    background: linear-gradient(90deg, var(--accent), var(--accent-2, var(--accent)));
    transition: width .5s cubic-bezier(0.16, 1, 0.3, 1);
  }

  /* ---------- Globe card ---------- */
  .eg-card { padding: 0; }
  .eg-head { display: flex; align-items: flex-start; justify-content: space-between; padding: 16px 18px 0; }
  .eg-title { font-family: var(--font-display, 'Outfit', sans-serif); font-size: calc(14.5px * var(--font-scale, 1)); font-weight: 600; letter-spacing: -.01em; }
  .eg-sub { margin-top: 2px; font-size: calc(12px * var(--font-scale, 1)); color: var(--ink-2); }
  .eg-live {
    display: inline-flex; align-items: center; gap: 6px;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(10.5px * var(--font-scale, 1)); font-weight: 600; color: var(--win);
  }
  .eg-live i {
    width: 6px; height: 6px; border-radius: 50%; background: var(--win);
    box-shadow: 0 0 8px rgba(24,212,158,.55);
  }

  .eg-stage-wrap { position: relative; }
  .eg-stage {
    position: relative;
    height: clamp(230px, 36vh, 360px);
    display: flex; align-items: center; justify-content: center;
    background: radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--accent) 13%, transparent), transparent 62%);
  }
  .eg-canvas { cursor: grab; touch-action: none; max-width: 100%; display: block; }
  .eg-tip {
    position: absolute; transform: translate(-50%, calc(-100% - 16px)); pointer-events: none; white-space: nowrap;
    padding: 5px 9px; border-radius: 8px; background: rgba(11,13,18,.94); border: 1px solid var(--line);
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-2);
  }
  .eg-tip b { color: var(--accent); }
  .eg-loading {
    position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(12px * var(--font-scale, 1)); color: var(--ink-3); pointer-events: none;
  }
  .eg-next {
    position: absolute; left: 12px; right: 12px; bottom: 10px;
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
    padding: 10px 14px; border-radius: 12px; text-align: left; cursor: pointer; font: inherit; color: inherit;
    background: rgba(11,13,18,.78); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
    border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent);
    transition: border-color .18s cubic-bezier(0.16, 1, 0.3, 1), background .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .eg-next:hover { border-color: color-mix(in srgb, var(--accent) 60%, transparent); background: rgba(11,13,18,.9); }
  .eg-next:focus-visible { outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent); }
  .eg-next.is-empty { justify-content: center; color: var(--ink-3); font-size: calc(12px * var(--font-scale, 1)); cursor: default; border-color: var(--line); }
  .eg-next-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .eg-next-label { font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-2); }
  .eg-next-name { font-size: calc(13px * var(--font-scale, 1)); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .eg-count {
    flex-shrink: 0; display: inline-flex; align-items: baseline; gap: 6px;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(20px * var(--font-scale, 1)); font-weight: 700;
    letter-spacing: -.02em; color: var(--accent); font-variant-numeric: tabular-nums;
  }
  .eg-count-d { font-size: calc(12px * var(--font-scale, 1)); color: var(--ink-2); }

  .eg-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 12px 18px 16px; }
  .eg-chip {
    display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 5px;
    border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.025); color: var(--ink-2); cursor: pointer;
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(11px * var(--font-scale, 1)); transition: all .16s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .eg-chip b { font-weight: 700; color: var(--ink-1); }
  .eg-chip:hover { border-color: rgba(255,255,255,.2); background: rgba(255,255,255,.05); }
  .eg-chip:focus-visible { outline: none; border-color: var(--accent); }
  .eg-chip.is-active {
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
    background: color-mix(in srgb, var(--accent) 12%, transparent); color: var(--accent);
  }
  .eg-chip.is-active b { color: var(--accent); }
  .eg-chip-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--accent); box-shadow: 0 0 6px color-mix(in srgb, var(--accent) 60%, transparent); }

  /* ---------- Coming up ---------- */
  .cu-card { display: flex; flex-direction: column; }
  .cu-head { display: flex; align-items: center; gap: 8px; padding: 14px 18px 10px; border-bottom: 1px solid var(--line-soft); flex-shrink: 0; }
  .cu-title { font-family: var(--font-display, 'Outfit', sans-serif); font-size: calc(14.5px * var(--font-scale, 1)); font-weight: 600; letter-spacing: -.01em; }
  .cu-count { font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-3); }
  .cu-toggle {
    margin-left: auto; padding: 5px 10px; border-radius: 8px; cursor: pointer;
    border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.03); color: var(--ink-2);
    font-size: calc(11.5px * var(--font-scale, 1)); font-weight: 500; transition: all .16s;
  }
  .cu-toggle:hover { color: var(--ink-1); border-color: rgba(255,255,255,.2); }
  .cu-toggle:focus-visible { outline: none; border-color: var(--accent); }
  .cu-toggle.is-active {
    color: var(--accent); border-color: color-mix(in srgb, var(--accent) 42%, transparent);
    background: color-mix(in srgb, var(--accent) 10%, transparent);
  }
  .cu-scroll { padding: 8px; }
  .cu-scroll::-webkit-scrollbar { width: 6px; }
  .cu-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,.08); border-radius: 4px; }
  .cu-empty { padding: 28px 16px; text-align: center; color: var(--ink-3); font-size: calc(12.5px * var(--font-scale, 1)); line-height: 1.5; }
  .cu-row {
    width: 100%; display: grid; grid-template-columns: 62px 1fr auto; align-items: center; gap: 12px;
    padding: 9px 10px; border-radius: 10px; border: 1px solid transparent; background: transparent;
    text-align: left; cursor: pointer; font: inherit; color: inherit; transition: background .15s, border-color .15s;
  }
  .cu-row:hover { background: rgba(255,255,255,.04); border-color: rgba(255,255,255,.08); }
  .cu-row:focus-visible { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent); }
  .cu-when { display: flex; flex-direction: column; gap: 2px; }
  .cu-when b { font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(12px * var(--font-scale, 1)); font-weight: 600; color: var(--ink-1); white-space: nowrap; }
  .cu-when i { font-style: normal; font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-3); }
  .cu-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
  .cu-name { font-size: calc(13px * var(--font-scale, 1)); font-weight: 500; letter-spacing: -.01em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cu-meta { display: inline-flex; align-items: center; gap: 6px; font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(10.5px * var(--font-scale, 1)); color: var(--ink-2); }
  .cu-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
  .cu-dot.high { background: var(--accent); box-shadow: 0 0 6px color-mix(in srgb, var(--accent) 55%, transparent); }
  .cu-dot.medium { background: #4DA6FF; }
  .cu-dot.low { background: #5B6474; }
  .cu-in { font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace); font-size: calc(11px * var(--font-scale, 1)); color: var(--ink-3); white-space: nowrap; }

  /* ---------- Responsive ---------- */
  @media (max-width: 1180px) {
    .ec-main { grid-template-columns: minmax(0, 1fr) 400px; }
    .es-val { font-size: calc(20px * var(--font-scale, 1)); }
  }
  @media (min-width: 1600px) {
    .ec-main {
      grid-template-columns: minmax(0, 1300px) 500px;
      justify-content: center;
    }
  }
  @media (max-width: 980px) {
    .ec-root { height: auto; overflow: visible; }
    .ec-main { display: flex; flex-direction: column; }
    .ec-body { height: 620px; flex: none; }
    .cu-card { height: 420px; flex: none; }
    .eg-stage { height: 300px; }
  }
  @media (max-width: 560px) {
    .es-grid { grid-template-columns: repeat(2, 1fr); }
    .es-tile:nth-child(3) { border-left: none; }
    .es-tile:nth-child(n+3) { border-top: 1px solid var(--line-soft); }
  }
  :root[data-density="compact"] .ec-root,
  :root[data-density="compact"] .ec-main,
  :root[data-density="compact"] .ec-left,
  :root[data-density="compact"] .ec-right { gap: 10px; }
  :root[data-density="compact"] .ec-toolbar { padding: 7px 10px; }
  :root[data-density="compact"] .es-tile { padding: 10px 14px 9px; }
  :root[data-density="compact"] .eg-head { padding: 12px 14px 0; }
  :root[data-density="compact"] .eg-chips { padding: 9px 14px 12px; gap: 5px; }
  :root[data-density="compact"] .cu-head { padding: 10px 14px 8px; }
  :root[data-density="compact"] .cu-row { padding: 6px 8px; gap: 9px; }
  :root[data-motion="reduced"] .ec-spinner { animation: none !important; }
  :root[data-motion="reduced"] .es-bar span,
  :root[data-motion="reduced"] .eg-next,
  :root[data-motion="reduced"] .eg-chip,
  :root[data-motion="reduced"] .cu-toggle,
  :root[data-motion="reduced"] .cu-row { transition: none !important; }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .ec-spinner { animation: none !important; }
    :root:not([data-reduce-motion="off"]) .es-bar span,
    :root:not([data-reduce-motion="off"]) .eg-next,
    :root:not([data-reduce-motion="off"]) .eg-chip,
    :root:not([data-reduce-motion="off"]) .cu-toggle,
    :root:not([data-reduce-motion="off"]) .cu-row { transition: none !important; }
  }
`;

const isPending = (e) => e.actual === null || e.actual === undefined || e.actual === '';
const pad = (n) => String(n).padStart(2, '0');
const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function useNow(ms) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(iv);
  }, [ms]);
  return now;
}

export default function EconomicCalendarPage() {
  const { user } = useAuth();
  const isPro = isProUser(user);
  const { accountId } = useDashboardAccount();
  const [forensicsOpen, setForensicsOpen] = useState(false);

  const newsAuditQuery = useNewsAudit({ accountId, windowMin: 15, enabled: true });

  const filters = useCalendarFilters();
  const meta = useCalendarMeta();
  const currencies = useCalendarCurrencies();
  const now = useNow(30_000);

  // Main data: follows the filters (list / month views + stats)
  const eventsQuery = useCalendarEvents(filters.query, {
    enabled: !!filters.from && !!filters.to,
  });
  const events = useMemo(() => eventsQuery.data ?? [], [eventsQuery.data]);

  // Side data: the next 7 days, independent of the filters (globe + coming up)
  const dayStamp = new Date(now).toDateString();
  const weekRange = useMemo(() => {
    const t = new Date();
    const end = new Date(t);
    end.setDate(end.getDate() + 7);
    return { from: toIso(t), to: toIso(end) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayStamp]);
  const weekQuery = useCalendarEvents(weekRange);
  const week = useMemo(() => weekQuery.data ?? [], [weekQuery.data]);

  const geoStats = useMemo(() => {
    const map = new Map();
    for (const e of week) {
      if (!e.currency || !DEFAULT_CALENDAR_CURRENCIES.includes(e.currency)) continue;
      const s = map.get(e.currency) ?? { currency: e.currency, count: 0, high: 0, pending: 0 };
      s.count += 1;
      if (e.impact === 'high') s.high += 1;
      if (isPending(e)) s.pending += 1;
      map.set(e.currency, s);
    }
    return DEFAULT_CALENDAR_CURRENCIES
      .map((currency) => map.get(currency))
      .filter(Boolean);
  }, [week]);

  const upcoming = useMemo(() => {
    const scoped = filters.currencies.length
      ? week.filter((e) => filters.currencies.includes(e.currency))
      : week;
    return scoped
      .filter((e) => e.dateTimeUtc && isPending(e) && new Date(e.dateTimeUtc).getTime() >= now - 15 * 60_000)
      .sort((a, b) => new Date(a.dateTimeUtc) - new Date(b.dateTimeUtc));
  }, [week, filters.currencies, now]);

  const nextEvent = useMemo(() => {
    const future = upcoming.filter((e) => new Date(e.dateTimeUtc).getTime() >= now);
    return future.find((e) => e.impact === 'high') ?? future[0] ?? null;
  }, [upcoming, now]);

  const selectedEvent = useMemo(() => {
    if (!filters.selectedEventId) return null;
    return (
      events.find((e) => e.id === filters.selectedEventId) ??
      week.find((e) => e.id === filters.selectedEventId) ??
      null
    );
  }, [events, week, filters.selectedEventId]);

  const [focus, setFocus] = useState(null);
  const handlePickCurrency = (code) => {
    if (!filters.currencies.includes(code)) setFocus({ currency: code, n: Date.now() });
    filters.toggleCurrency(code);
  };

  const showInitialSkeleton = eventsQuery.isPending && eventsQuery.data === undefined;
  const showError = eventsQuery.isError;

  const subText = meta.data?.totalEvents
    ? `${meta.data.totalEvents.toLocaleString()} events cached · live macro feed`
    : 'Live releases · CPI · NFP · FOMC · central banks';

  usePageHeader({ title: 'Economic Calendar', subtitle: subText });

  useMavePageController('economic_calendar', {
    label: 'Economic Calendar',
    getState: () => ({
      from: filters.from,
      to: filters.to,
      rangePreset: filters.rangePreset,
      currencies: filters.currencies,
      impacts: filters.impacts,
      eventsCount: events.length,
      upcomingCount: upcoming.length,
      nextEvent: nextEvent ? { title: nextEvent.title, currency: nextEvent.currency, impact: nextEvent.impact } : null,
      forensicsOpen,
    }),
    actions: {
      set_impact: ({ impacts } = {}) => {
        const raw = Array.isArray(impacts) ? impacts : impacts ? [impacts] : [];
        const valid = ['high', 'medium', 'low'];
        const clean = raw.map((v) => String(v || '').trim().toLowerCase()).filter((v) => valid.includes(v));
        if (raw.length === 1 && String(raw[0]).toLowerCase() === 'all') {
          filters.clearImpacts();
          return { ok: true, summary: 'Showing all impact levels' };
        }
        filters.setImpacts(clean.length >= 3 ? [] : clean);
        return { ok: true, summary: clean.length ? `Filtered calendar to ${clean.join(', ')} impact` : 'Showing all impact levels' };
      },
      set_currencies: ({ currencies: nextList } = {}) => {
        if (nextList === 'all') {
          filters.clearCurrencies();
          return { ok: true, summary: 'Cleared currency filter (showing all)' };
        }
        const raw = Array.isArray(nextList) ? nextList : nextList ? [nextList] : [];
        const clean = [...new Set(raw.map((c) => String(c || '').trim().toUpperCase()).filter(Boolean))];
        filters.setCurrencies(clean);
        return { ok: true, summary: clean.length ? `Filtered calendar currencies to ${clean.join(', ')}` : 'Showing all currencies' };
      },
      set_preset: ({ preset, from, to } = {}) => {
        if (from && to) {
          filters.setCustomRange(from, to);
          return { ok: true, summary: `Set calendar range to ${from} -> ${to}` };
        }
        const key = String(preset || 'today').trim().toLowerCase();
        const nowDate = new Date();
        if (key === 'today') {
          filters.goToToday();
          return { ok: true, summary: 'Set calendar range to Today' };
        }
        if (key === 'tomorrow') {
          const tmr = new Date(nowDate);
          tmr.setDate(tmr.getDate() + 1);
          const iso = toIso(tmr);
          filters.setCustomRange(iso, iso);
          return { ok: true, summary: 'Set calendar range to Tomorrow' };
        }
        if (key === 'week' || key === 'this_week' || key === 'next_7d') {
          const end = new Date(nowDate);
          end.setDate(end.getDate() + 7);
          filters.setCustomRange(toIso(nowDate), toIso(end));
          return { ok: true, summary: 'Set calendar range to next 7 days' };
        }
        return { ok: false, error: 'preset must be today, tomorrow, or week (or provide from/to dates).' };
      },
      toggle_forensics: ({ open } = {}) => {
        setForensicsOpen((prev) => (typeof open === 'boolean' ? open : !prev));
        return { ok: true, summary: 'Toggled News-Day P&L Forensics panel' };
      },
      reset_filters: () => {
        filters.goToToday();
        filters.useDefaultCurrencies();
        filters.clearImpacts();
        return { ok: true, summary: 'Reset Economic Calendar filters to defaults' };
      },
    },
  });

  const nextBlackout = newsAuditQuery.data?.nextBlackoutEvent;
  const inBlackoutZone = nextBlackout && Math.abs(nextBlackout.minutesAway) <= 30;
  const forensics = newsAuditQuery.data?.forensics;

  return (
    <>
      <style>{CSS}</style>
      <div className="ec-root page-fade-in">
        {/* Live High-Impact News Blackout Shield Strip */}
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-[12px] border px-3.5 py-2 text-[12px] ${
            inBlackoutZone
              ? 'border-[#F45866]/50 bg-[#F45866]/10 text-[#EEF0F5]'
              : 'border-white/[0.08] bg-[#101217]/90 text-[#949CAB]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldAlert size={15} className={inBlackoutZone ? 'text-[#F45866]' : 'text-[#E4B45A]'} />
            {nextBlackout ? (
              <span className="truncate">
                <b className="text-[#EEF0F5]">Blackout Shield:</b> {nextBlackout.currency} {nextBlackout.title}{' '}
                <span className="font-mono text-[#E4B45A]">
                  ({nextBlackout.minutesAway >= 0 ? `in ${nextBlackout.minutesAway}m` : `${Math.abs(nextBlackout.minutesAway)}m ago`})
                </span>
              </span>
            ) : (
              <span><b className="text-[#EEF0F5]">Blackout Shield:</b> Clear — no Tier-1 red-folder release within ±15m</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setForensicsOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-white/15 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#EEF0F5] hover:border-[#E4B45A]/50"
          >
            <Activity size={12} /> News-Day P&amp;L Forensics {!isPro && <Lock size={10} className="text-[#E4B45A]" />}
          </button>
        </div>

        <div className="ec-main">
          <section className="ec-left">
  <div className="ec-card ec-toolbar">
            <CalendarFilters
              availableCurrencies={currencies.data ?? []}
              currencies={filters.currencies}
              impacts={filters.impacts}
              toggleCurrency={filters.toggleCurrency}
              clearCurrencies={filters.clearCurrencies}
              toggleImpact={filters.toggleImpact}
              clearImpacts={filters.clearImpacts}
              from={filters.from}
              to={filters.to}
              rangePreset={filters.rangePreset}
              applyPreset={filters.applyPreset}
              setCustomRange={filters.setCustomRange}
            />
          </div>

            <StatsStrip events={events} />

            <div className="ec-card ec-body">
              {showInitialSkeleton && (
                <div className="ec-loading">
                  <div className="ec-spinner" />
                  <span>Loading events…</span>
                </div>
              )}

              {showError && (
                <div className="ec-error">
                  Could not load events. {eventsQuery.error?.message || 'Unknown error.'}
                  <br />
                  If this persists, check that the API is running and the calendar
                  sync has completed at least once.
                </div>
              )}

              {!showInitialSkeleton && !showError && (
                <EventList events={events} onEventClick={filters.openEvent} />
              )}
            </div>
          </section>

          <aside className="ec-right">
            <MarketGlobe
              stats={geoStats}
              selected={filters.currencies}
              focus={focus}
              next={nextEvent}
              loading={weekQuery.isPending}
              onPick={handlePickCurrency}
              onOpenEvent={filters.openEvent}
            />
            <ComingUp events={upcoming} now={now} onOpenEvent={filters.openEvent} />
          </aside>
        </div>
      </div>

      {forensicsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="News-Day Performance Forensics"
        >
          <div className="w-full max-w-[620px] rounded-[16px] border border-white/[0.1] bg-[#101217] p-5 text-[#EEF0F5] shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <div>
                <h3 className="font-display text-[16px] font-bold">News-Day Performance Forensics</h3>
                <p className="text-[12px] text-[#949CAB]">
                  Trades executed within ±15m of red-folder releases vs clean sessions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForensicsOpen(false)}
                className="rounded-lg p-1.5 text-[#949CAB] hover:bg-white/10"
              >
                <X size={16} />
              </button>
            </div>

            {!isPro ? (
              <div className="rounded-[12px] border border-[#E4B45A]/30 bg-[#E4B45A]/[0.06] p-4 space-y-2 text-[12.5px]">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#E4B45A]">
                  <Lock size={12} /> Pro Forensics
                </div>
                <p><b>Goal:</b> Reveal how much slippage and chop near CPI, NFP, and FOMC actually costs your bottom line.</p>
                <p className="text-[#949CAB]"><b>Mechanism:</b> Cross-references every trade entry timestamp against historical high-impact releases (±15m window) and ranks your P&amp;L by event type.</p>
              </div>
            ) : !forensics ? (
              <div className="py-8 text-center font-mono text-[12px] text-[#949CAB]">Loading news forensics…</div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B] p-3">
                    <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">News-Window Trades</span>
                    <span className="font-mono text-[18px] font-bold tabular-nums">{forensics.newsWindowTrades}</span>
                  </div>
                  <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B] p-3">
                    <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">News Avg P&amp;L</span>
                    <span className={`font-mono text-[18px] font-bold tabular-nums ${forensics.newsWindowAvgPnl >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                      ${forensics.newsWindowAvgPnl.toFixed(0)}
                    </span>
                  </div>
                  <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B] p-3">
                    <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">Clean-Session Trades</span>
                    <span className="font-mono text-[18px] font-bold tabular-nums">{forensics.cleanTrades}</span>
                  </div>
                  <div className="rounded-[10px] border border-white/[0.06] bg-[#07080B] p-3">
                    <span className="block font-mono text-[9.5px] uppercase text-[#949CAB]">Clean Avg P&amp;L</span>
                    <span className={`font-mono text-[18px] font-bold tabular-nums ${forensics.cleanAvgPnl >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                      ${forensics.cleanAvgPnl.toFixed(0)}
                    </span>
                  </div>
                </div>

                {forensics.byEvent?.length > 0 && (
                  <div className="max-h-60 overflow-y-auto rounded-[10px] border border-white/[0.06] bg-[#07080B]">
                    <table className="w-full text-left font-mono text-[11.5px] tabular-nums">
                      <thead className="border-b border-white/[0.06] text-[#949CAB]">
                        <tr>
                          <th className="px-3 py-2">Release</th>
                          <th className="px-3 py-2">Ccy</th>
                          <th className="px-3 py-2 text-right">Trades</th>
                          <th className="px-3 py-2 text-right">Net P&amp;L</th>
                        </tr>
                      </thead>
                      <tbody>
                        {forensics.byEvent.map((ev) => (
                          <tr key={`${ev.title}_${ev.currency}`} className="border-t border-white/[0.04]">
                            <td className="px-3 py-2 text-[#EEF0F5]">{ev.title}</td>
                            <td className="px-3 py-2 text-[#E4B45A]">{ev.currency}</td>
                            <td className="px-3 py-2 text-right">{ev.trades}</td>
                            <td className={`px-3 py-2 text-right font-bold ${ev.pnl >= 0 ? 'text-[#18D49E]' : 'text-[#F45866]'}`}>
                              ${ev.pnl.toFixed(0)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedEvent && (
        <EventDetailModal event={selectedEvent} onClose={filters.closeEvent} />
      )}
    </>
  );
}