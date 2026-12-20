import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, BellPlus, Camera, Crosshair, FilePlus2, Pause, Play,
  RotateCw, SkipBack, SkipForward, X,
} from 'lucide-react';

import { useMarketCatalog, useMarketBars } from '@/shared/api/marketData';
import { subscribeMarketTicks } from '@/shared/api/sse';
import { queryClient } from '@/shared/api/queryClient';
import { useAccounts } from '@/shared/api/accounts';
import { useJournalTrades } from '@/shared/api/journalTrades';
import { useGexDay, useGexDays } from '@/shared/api/gex';
import { useNotebookEntry } from '@/shared/api/notebook';
import { getUserChartDrawings, saveUserChartDrawings, useAddTradeAttachment, useSessionLevels } from '@/shared/api/proFeatures';
import { GEX_SYMBOLS, parseGexString, computeSessionLevelsFromBars } from '@mavrix/shared';
import { getTimezoneOffsetSeconds, toDisplaySeconds, tradeTimeToUtcSeconds } from '@/shared/trading/tradeTime';
import { dayKey, resolveTimezone } from '@/shared/format/datetime';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { useAuth } from '@/app/providers/AuthProvider';
import { isProUser } from '@/features/plan/PlanGate';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';
import { showUndoToast } from '@/shared/lib/undo';
import AddTradeModal from '@/shared/trade-logs/AddTradeModal';
import { toast } from 'sonner';

import CandlestickChart from './components/CandlestickChart';
import { MultiChartGrid } from './components/MultiChartGrid';
import QuoteHeader from './components/QuoteHeader';
import ChartToolbar from './components/ChartToolbar';
import DrawingToolbar from './components/DrawingToolbar';
import SidePanel from './components/SidePanel';
import SymbolPalette from './components/SymbolPalette';
import StatusBar from './components/StatusBar';
import OrderflowPanel from './components/OrderflowPanel';
import { CSS } from './lib/chartStyles';
import { pricePrecision } from './lib/chartTheme';
import { DRAW_COLORS } from './lib/drawings';
import { snapToBar } from '../backtester/lib/time';

const DEFAULT_SYMBOL = 'NQ';
const DEFAULT_INTERVAL = '1m';
const INTERVAL_KEYS = { 1: '1m', 2: '5m', 3: '15m', 4: '1h', 5: '4h', 6: '1d' };
const TOOL_KEYS = {
  h: 'hline', l: 'trend', y: 'ray', c: 'channel', k: 'pitchfork',
  b: 'rect', g: 'fib', v: 'frvp', p: 'rr', t: 'callout', d: 'brush', m: 'measure',
};
const DAY = 86400000;
const EMPTY = [];
const PRESETS = [
  { id: 'default', label: 'Live', days: null },
  { id: '1d', label: '1D', days: 1 },
  { id: '5d', label: '5D', days: 5 },
  { id: '1m', label: '1M', days: 30 },
  { id: '3m', label: '3M', days: 90 },
  { id: '6m', label: '6M', days: 180 },
  { id: 'ytd', label: 'YTD', ytd: true },
];
const SHORTCUTS = [
  ['1 – 6', 'Switch timeframe'],
  ['/  or  Ctrl K', 'Search symbols'],
  ['[', 'Show or hide side panel'],
  ['F', 'Fullscreen'],
  ['R', 'Refresh data'],
  ['I', 'Indicators'],
  ['J', 'Show or hide journal trades'],
  ['H / L / Y', 'Horizontal line, Trend line, Ray'],
  ['C / K', 'Parallel channel, Andrews pitchfork'],
  ['B / G / V', 'Rectangle, Fib retracement, Range Volume Profile'],
  ['P / T / D / M', 'R:R position, Text callout, Brush, Measure'],
  ['Q', 'Magnet (snap to OHLC)'],
  ['Drag', 'Move a drawing, or drag its handles to resize'],
  ['Del', 'Delete selected drawing'],
  ['Ctrl Z', 'Undo drawing change'],
  ['Esc', 'Cancel tool, deselect, close'],
];

/* -------------------------------- storage -------------------------------- */
const PREF_KEY = 'mavrix:chart:prefs:v2';
const OLD_PREF_KEY = 'mavrix:chart:prefs';
const drawKey = (s) => `mavrix:chart:drawings:${s}`;
const oldLinesKey = (s) => `mavrix:chart:lines:${s}`;

function readJson(key, fallback) {
  try { const r = window.localStorage.getItem(key); return r ? JSON.parse(r) : fallback; } catch { return fallback; }
}
function writeJson(key, value) { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } }

function loadPrefs() {
  const p = readJson(PREF_KEY, null);
  if (p) return p;
  const old = readJson(OLD_PREF_KEY, {});
  // Migrate old volume preference to volume indicator
  const oldIndicators = Array.isArray(old.indicators) ? old.indicators : [];
  const hasOldVolume = old.volume !== false;
  const indicators = oldIndicators.filter((i) => ['ema20', 'ema50', 'sma200', 'vwap', 'bb', 'rsi', 'macd', 'atr', 'volume'].includes(i));
  if (hasOldVolume && !indicators.includes('volume')) {
    indicators.push('volume');
  }
  return {
    chartType: old.ha ? 'ha' : 'candles',
    log: !!old.log,
    gridMode: '1x1',
    indicators: indicators.length ? indicators : ['ema20', 'volume'],
  };
}

function loadDrawings(symbol) {
  const saved = readJson(drawKey(symbol), null);
  if (Array.isArray(saved)) return saved;
  // Migrate horizontal lines saved by the previous chart version.
  const old = readJson(oldLinesKey(symbol), []);
  if (Array.isArray(old) && old.length) {
    const t = Math.floor(Date.now() / 1000);
    return old.filter((p) => Number.isFinite(p)).map((p, i) => ({ id: `legacy${i}`, type: 'hline', color: '#E4B45A', pts: [{ t, p }] }));
  }
  return [];
}

function formatChartTime(t, interval, tz) {
  if (t == null) return null;
  const z = tz || undefined;
  if (interval === '1d') {
    const d = new Date(`${t}T00:00:00`);
    return Number.isNaN(d.getTime()) ? String(t) : d.toLocaleDateString('en-US', { timeZone: z, month: 'short', day: 'numeric', year: 'numeric' });
  }
  const d = new Date(Number(t) * 1000);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString('en-US', { timeZone: z, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}

export default function MarketChartPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings } = useSettings();
  const { user } = useAuth();
  const isPro = isProUser(user);
  const { accountId } = useDashboardAccount();
  const chartRef = useRef(null);
  const rootRef = useRef(null);

  const symbol = (searchParams.get('symbol') || DEFAULT_SYMBOL).toUpperCase();
  const interval = searchParams.get('interval') || DEFAULT_INTERVAL;
  const fromParam = searchParams.get('from') || null;
  const toParam = searchParams.get('to') || null;
  const presetParam = searchParams.get('range') || null;

  /* ------------------------------ persisted prefs ------------------------------ */
  const prefs = useRef(loadPrefs()).current;
  const [chartType, setChartType] = useState(prefs.chartType || 'candles');
  const [logScale] = useState(!!prefs.log);
  const [magnet, setMagnet] = useState(!!prefs.magnet);
  const [gridMode, setGridMode] = useState(prefs.gridMode || '1x1');
  const [indicators, setIndicators] = useState(Array.isArray(prefs.indicators) ? prefs.indicators : ['ema20', 'volume']);
  const [panelOpen, setPanelOpen] = useState(prefs.panelOpen !== false);
  const [panelTab, setPanelTab] = useState(prefs.panelTab || 'watch');
  const [drawColor, setDrawColor] = useState(prefs.drawColor || DRAW_COLORS[0]);
  const [showTrades, setShowTrades] = useState(prefs.showTrades !== false);
  const [showLabels, setShowLabels] = useState(!!prefs.showLabels);
  const [showNotebookLevels, setShowNotebookLevels] = useState(prefs.showNotebookLevels !== false);
  const [showVpvr, setShowVpvr] = useState(!!prefs.showVpvr);
  const [showTpo, setShowTpo] = useState(!!prefs.showTpo);
  const [showSessionLevels, setShowSessionLevels] = useState(!!prefs.showSessionLevels);
  const [showKillzones, setShowKillzones] = useState(!!prefs.showKillzones);
  const [anchoredVwapTime, setAnchoredVwapTime] = useState(null);
  // Multi-chart sync preferences
  const [syncCrosshair, setSyncCrosshair] = useState(true);
  const [syncSymbol, setSyncSymbol] = useState(false);
  const [syncInterval, setSyncInterval] = useState(false);
  useEffect(() => {
    writeJson(PREF_KEY, {
      chartType, log: logScale, magnet, gridMode, indicators, panelOpen, panelTab,
      drawColor, showTrades, showLabels, showNotebookLevels,
      showVpvr, showTpo, showSessionLevels, showKillzones,
    });
  }, [chartType, logScale, magnet, gridMode, indicators, panelOpen, panelTab, drawColor, showTrades, showLabels, showNotebookLevels, showVpvr, showTpo, showSessionLevels, showKillzones]);

  const { accounts = [] } = useAccounts();
  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === accountId) || { id: accountId, type: 'Live', name: 'Active Account' },
    [accounts, accountId],
  );
  const addTradeAttachment = useAddTradeAttachment();

  /* ----------------------------------- UI state ----------------------------------- */
  const [drawer, setDrawer] = useState(false);
  const [full, setFull] = useState(false);
  const [help, setHelp] = useState(false);
  const [palette, setPalette] = useState(false);
  const [indOpen, setIndOpen] = useState(false);
  const [tool, setTool] = useState('cursor');
  const [selectedId, setSelectedId] = useState(null);
  const [hideDrawings, setHideDrawings] = useState(false);
  const [focus, setFocus] = useState(null);
  const [activeTradeId, setActiveTradeId] = useState(null);
  const [crosshairOhlc, setCrosshairOhlc] = useState(null);
  const [showOrderflow, setShowOrderflow] = useState(false);
  const [replayActive, setReplayActive] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(2);
  const [replayIndex, setReplayIndex] = useState(0);
  const [ctxMenu, setCtxMenu] = useState(null);
  const [draftModal, setDraftModal] = useState({ open: false, initialDraft: null });
  const [snapshotPicker, setSnapshotPicker] = useState(null); // { dataUrl }
  const fullRef = useRef(false);
  fullRef.current = full;

  /* ----------------------------------- drawings (local + cross-device sync) ----------------------------------- */
  const [drawings, setDrawingsState] = useState(() => loadDrawings(symbol));
  const historyRef = useRef([]);
  const [canUndo, setCanUndo] = useState(false);
  const symbolRef = useRef(symbol);
  const drawingsRef = useRef(drawings);
  drawingsRef.current = drawings;
  const dirtyLocalRef = useRef(false);
  const saveTimerRef = useRef(null);
  const pendingSaveRef = useRef(null);

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const pending = pendingSaveRef.current;
    pendingSaveRef.current = null;
    if (pending) {
      saveUserChartDrawings(pending.symbol, pending.drawings).catch(() => {});
    }
  }, []);

  const scheduleRemoteSave = useCallback((sym, nextDrawings) => {
    pendingSaveRef.current = { symbol: sym, drawings: nextDrawings };
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      const pending = pendingSaveRef.current;
      pendingSaveRef.current = null;
      if (pending) {
        saveUserChartDrawings(pending.symbol, pending.drawings).catch(() => {});
      }
    }, 700);
  }, []);

  useEffect(() => () => flushPendingSave(), [flushPendingSave]);

  useEffect(() => {
    flushPendingSave();
    symbolRef.current = symbol;
    dirtyLocalRef.current = false;
    const local = loadDrawings(symbol);
    setDrawingsState(local);
    historyRef.current = [];
    setCanUndo(false);
    setSelectedId(null);
    setTool('cursor');
    setFocus(null);
    setActiveTradeId(null);

    let cancelled = false;
    getUserChartDrawings(symbol)
      .then((res) => {
        if (cancelled || symbolRef.current !== symbol || dirtyLocalRef.current) return;
        const remote = Array.isArray(res?.drawings) ? res.drawings : [];
        if (remote.length > 0) {
          setDrawingsState(remote);
          writeJson(drawKey(symbol), remote);
        } else if (local.length > 0) {
          // One-time migration of existing localStorage drawings to server storage
          saveUserChartDrawings(symbol, local).catch(() => {});
        }
      })
      .catch(() => { /* keep local drawings if offline */ });

    return () => { cancelled = true; };
  }, [symbol, flushPendingSave]);

  const setDrawings = useCallback((next) => {
    dirtyLocalRef.current = true;
    historyRef.current = [...historyRef.current.slice(-39), drawingsRef.current];
    setCanUndo(true);
    setDrawingsState(next);
    writeJson(drawKey(symbolRef.current), next);
    scheduleRemoteSave(symbolRef.current, next);
  }, [scheduleRemoteSave]);

  const undo = useCallback(() => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    dirtyLocalRef.current = true;
    setCanUndo(historyRef.current.length > 0);
    setDrawingsState(prev);
    writeJson(drawKey(symbolRef.current), prev);
    scheduleRemoteSave(symbolRef.current, prev);
    setSelectedId(null);
  }, [scheduleRemoteSave]);

  const removeDrawing = useCallback((id) => {
    setDrawings(drawingsRef.current.filter((d) => d.id !== id));
    setSelectedId((cur) => (cur === id ? null : cur));
  }, [setDrawings]);

  const toggleHideDrawing = useCallback((id) => {
    setDrawings(drawingsRef.current.map((d) => (d.id === id ? { ...d, hidden: !d.hidden } : d)));
  }, [setDrawings]);

  const toggleLockDrawing = useCallback((id) => {
    setDrawings(drawingsRef.current.map((d) => (d.id === id ? { ...d, locked: !d.locked } : d)));
  }, [setDrawings]);

  const clearDrawings = useCallback(() => {
    const prev = drawingsRef.current;
    if (!prev.length) {
      setSelectedId(null);
      return;
    }
    const clearedSymbol = symbolRef.current;
    setDrawings([]);
    setSelectedId(null);
    showUndoToast({
      message: `Cleared ${prev.length} drawing${prev.length === 1 ? '' : 's'}`,
      onUndo: () => {
        if (symbolRef.current !== clearedSymbol) return;
        if (drawingsRef.current.length === 0) undo();
        else setDrawings(prev);
      },
    });
  }, [setDrawings, undo]);

  /* --------------------------------- URL params --------------------------------- */
  const setSymbol = useCallback((next) => {
    const sp = new URLSearchParams(searchParams);
    sp.set('symbol', next);
    sp.delete('from'); sp.delete('to'); sp.delete('range');
    setSearchParams(sp, { replace: true });
    setDrawer(false);
  }, [searchParams, setSearchParams]);

  const setIntervalParam = useCallback((next) => {
    const sp = new URLSearchParams(searchParams);
    sp.set('interval', next);
    setSearchParams(sp, { replace: true });
  }, [searchParams, setSearchParams]);

  const setRange = useCallback((fromDate, toDate, presetId = null) => {
    const sp = new URLSearchParams(searchParams);
    if (fromDate && toDate) {
      sp.set('from', fromDate.toISOString());
      sp.set('to', toDate.toISOString());
      if (presetId) sp.set('range', presetId); else sp.delete('range');
    } else {
      sp.delete('from'); sp.delete('to'); sp.delete('range');
    }
    setSearchParams(sp, { replace: true });
  }, [searchParams, setSearchParams]);

  /* ------------------------------------- data ------------------------------------- */
  const displayTz = useMemo(() => resolveTimezone(settings?.preferences?.timezone || 'auto'), [settings]);
  const { data: catalog } = useMarketCatalog();
  const barsQuery = useMarketBars({ symbol, interval, from: fromParam, to: toParam, enabled: !!catalog });

  const bars = useMemo(() => {
    if (!barsQuery.data) return [];
    const pages = [...barsQuery.data.pages];
    if (!fromParam) pages.reverse();
    const flat = pages.flatMap((p) => p.bars || []);
    const seen = new Map();
    for (const b of flat) {
      const isFlat = b.open === b.high && b.high === b.low && b.low === b.close;
      if (isFlat && (!b.volume || Number(b.volume) === 0)) continue;
      seen.set(b.time, b);
    }
    const out = [...seen.values()];
    out.sort((a, b) => {
      const at = typeof a.time === 'number' ? a.time : new Date(a.time).getTime();
      const bt = typeof b.time === 'number' ? b.time : new Date(b.time).getTime();
      return at - bt;
    });
    return out;
  }, [barsQuery.data, fromParam]);

  const filling = barsQuery.data?.pages?.[0]?.filling;
  const hasMoreOlder = barsQuery.data?.pages?.[barsQuery.data.pages.length - 1]?.hasMoreOlder;

  const [currentTime, setCurrentTime] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    if (interval === '1d') return;
    const intervalMs = 30000; // update every 30 seconds
    const timer = setInterval(() => {
      setCurrentTime(Math.floor(Date.now() / 1000));
    }, intervalMs);
    return () => clearInterval(timer);
  }, [interval]);

  const displayOffset = useMemo(() => {
    if (interval === '1d') return 0;
    const ref = bars.length > 0 ? bars[Math.floor(bars.length / 2)].time : currentTime;
    return getTimezoneOffsetSeconds(displayTz, ref);
  }, [bars, interval, displayTz, currentTime]);

  // Shift to the display timezone. Drop any bar whose shifted time would not be strictly
  // increasing (can happen around DST changes) because the chart library throws on duplicates.
  const displayBars = useMemo(() => {
    if (displayOffset === 0 || interval === '1d') return bars;
    const out = [];
    let prev = -Infinity;
    for (const b of bars) {
      const t = b.time + displayOffset;
      if (t <= prev) continue;
      out.push({ ...b, time: t });
      prev = t;
    }
    return out;
  }, [bars, displayOffset, interval]);

  const lastBarTime = bars.length > 0 ? bars[bars.length - 1].time : null;
  const fitKey = `${symbol}-${interval}-${fromParam}-${toParam}`;
  const symInfo = catalog?.symbols?.find((s) => s.code === symbol);
  const precision = pricePrecision(symInfo, symbol);

  // Inline Bar Replay slicing
  useEffect(() => {
    setReplayActive(false);
    setReplayPlaying(false);
  }, [symbol, interval]);

  useEffect(() => {
    if (!replayActive || !replayPlaying) return undefined;
    const ms = Math.max(100, Math.round(1000 / Math.max(1, replaySpeed)));
    const timer = setInterval(() => {
      setReplayIndex((idx) => {
        if (idx >= displayBars.length - 1) {
          setReplayPlaying(false);
          return idx;
        }
        return idx + 1;
      });
    }, ms);
    return () => clearInterval(timer);
  }, [replayActive, replayPlaying, replaySpeed, displayBars.length]);

  const renderedBars = useMemo(() => {
    if (!replayActive || !displayBars.length) return displayBars;
    const clamped = Math.max(1, Math.min(displayBars.length - 1, replayIndex));
    return displayBars.slice(0, clamped + 1);
  }, [replayActive, displayBars, replayIndex]);

  const toggleReplay = useCallback(() => {
    setReplayActive((prev) => {
      if (prev) {
        setReplayPlaying(false);
        return false;
      }
      if (displayBars.length < 5) {
        toast.info('Need at least 5 bars loaded for inline Bar Replay.');
        return false;
      }
      setReplayIndex(Math.max(2, Math.floor(displayBars.length * 0.7)));
      setReplayPlaying(false);
      return true;
    });
  }, [displayBars.length]);

  /* ---------------------------- GEX levels (for GEX indicator) ---------------------------- */
  // GEX is only available for NQ and ES. Resolve the latest uploaded day (newest first) so the
  // chart always shows the most recent GEX levels regardless of which bars are loaded.
  const isGexSymbol = GEX_SYMBOLS.includes(symbol);
  const { data: gexDays } = useGexDays(isGexSymbol ? symbol : null);
  const latestGexDate = gexDays?.[0]?.date ?? null;
  const { data: gexDay } = useGexDay(latestGexDate, symbol);

  const gexLevels = useMemo(() => {
    if (!gexDay) return [];

    // The converted string is the canonical format used by the GEX page and
    // remains compatible with older rows whose JSON levels are unavailable.
    const parsed = parseGexString(gexDay.converted);
    if (parsed.levels.length) return parsed.levels;

    const raw = typeof gexDay.levels === 'string'
      ? (() => { try { return JSON.parse(gexDay.levels); } catch { return []; } })()
      : gexDay.levels;
    return Array.isArray(raw)
      ? raw
        .map((level) => ({
          type: String(level?.type || '').trim().toUpperCase(),
          price: Number(level?.price),
          label: String(level?.label || '').trim(),
        }))
        .filter((level) => Number.isFinite(level.price))
      : [];
  }, [gexDay]);

  /* ---------------------------- Daily Notebook Key Levels ---------------------------- */
  const todayIso = useMemo(() => dayKey(new Date().toISOString(), displayTz), [displayTz]);
  const { data: todayNotebook } = useNotebookEntry(todayIso, 'live_demo');
  const notebookLevels = useMemo(() => {
    const raw = todayNotebook?.entry?.keyLevels;
    if (!Array.isArray(raw)) return [];
    return raw
      .map((lvl) => {
        const sym = String(lvl?.symbol || '').trim().toUpperCase().replace(/^\//, '');
        const price = Number(String(lvl?.price ?? '').replace(/,/g, '').trim());
        const label = String(lvl?.label || lvl?.note || '').trim();
        return { symbol: sym, price, label };
      })
      .filter((lvl) => Number.isFinite(lvl.price) && lvl.price > 0 && (!lvl.symbol || lvl.symbol === symbol));
  }, [todayNotebook, symbol]);

  /* ---------------------------- Auto Session Levels (ORB/IB/ONH/PDH) ---------------------------- */
  const sessionLevelsQuery = useSessionLevels({
    symbol,
    orbMinutes: 15,
    enabled: Boolean(showSessionLevels && symbol && isPro),
  });
  const localSessionLevels = useMemo(() => {
    if (!showSessionLevels || bars.length < 4 || interval === '1d') return null;
    return computeSessionLevelsFromBars(bars, { orbMinutes: 15 });
  }, [showSessionLevels, bars, interval]);
  const activeSessionLevels = sessionLevelsQuery.data?.levels || localSessionLevels;

  /* ------------------------ journal trades -> boxes, markers, list ------------------------ */
  const journalResult = useJournalTrades({ accountId });
  const journal = journalResult?.trades || EMPTY;
  const { chartTrades, chartMarkers, tradeRows, journalTotal } = useMemo(() => {
    const symTrades = journal.filter((t) => {
      const s = String(t.symbol || t.instrument || '').toUpperCase();
      return !s || s === symbol;
    });
    if (interval === '1d' || displayBars.length === 0) return { chartTrades: [], chartMarkers: [], tradeRows: [], journalTotal: symTrades.length };
    const first = displayBars[0].time;
    const last = displayBars[displayBars.length - 1].time;
    const boxes = [], marks = [], rows = [];
    for (const t of symTrades) {
      const entryUtc = tradeTimeToUtcSeconds(t.date, t.entryTime, displayTz);
      if (entryUtc == null) continue;
      const entry = toDisplaySeconds(entryUtc, displayTz);
      if (entry < first || entry > last) continue;
      const exitUtc = t.exitTime ? tradeTimeToUtcSeconds(t.exitDate || t.date, t.exitTime, displayTz) : null;
      const exit = exitUtc != null ? toDisplaySeconds(exitUtc, displayTz) : null;
      const long = /long|buy/i.test(String(t.side || t.direction || ''));
      const pnl = Number(t.pnl ?? t.netPnl);
      const win = Number.isFinite(pnl) ? pnl >= 0 : null;
      const idx = snapToBar(displayBars, entry);
      if (idx < 0) continue;
      const label = Number.isFinite(pnl) ? `${pnl >= 0 ? '+' : ''}${pnl.toFixed(0)}` : '';
      marks.push({
        time: displayBars[idx].time,
        position: long ? 'belowBar' : 'aboveBar',
        shape: long ? 'arrowUp' : 'arrowDown',
        color: win === false ? '#F45866' : win ? '#18D49E' : '#E4B45A',
        text: label,
      });
      rows.push({
        id: t.id || `${t.date}-${t.entryTime}`, date: t.date, time: t.entryTime, long,
        net: (Number(t.pnl) || 0) - (Number(t.commission) || 0), displayTs: displayBars[idx].time,
      });
      if (exit != null) {
        const exitIdx = snapToBar(displayBars, exit);
        boxes.push({
          entryTimeSec: displayBars[idx].time,
          exitTimeSec: displayBars[Math.max(exitIdx, idx)].time,
          entryPrice: Number(t.entryPrice) || null,
          stopLoss: Number(t.stopLoss) || null,
          takeProfit: Number(t.takeProfit) || null,
          label, win,
        });
      }
    }
    marks.sort((a, b) => a.time - b.time);
    rows.sort((a, b) => b.displayTs - a.displayTs);
    return { chartTrades: boxes, chartMarkers: marks, tradeRows: rows, journalTotal: symTrades.length };
  }, [journal, displayBars, interval, symbol, displayTz]);

  const rangeStats = useMemo(() => {
    if (bars.length === 0) return null;
    let hi = -Infinity, lo = Infinity;
    for (const b of bars) {
      const h = Number(b.high), l = Number(b.low);
      if (h > hi) hi = h;
      if (l < lo) lo = l;
    }
    const first = Number(bars[0].open), last = Number(bars[bars.length - 1].close);
    if (!Number.isFinite(hi) || !Number.isFinite(lo)) return null;
    return { hi, lo, pct: first ? ((last - first) / first) * 100 : 0 };
  }, [bars]);

  /* ----------------------------------- ranges ----------------------------------- */
  const activePreset = !fromParam ? 'default' : PRESETS.some((p) => p.id === presetParam) ? presetParam : 'custom';
  const applyPreset = useCallback((p) => {
    if (p.id === 'default') return setRange(null, null);
    const to = new Date(); to.setHours(23, 59, 59, 999);
    const from = new Date();
    if (p.ytd) from.setMonth(0, 1);
    else from.setTime(from.getTime() - p.days * DAY);
    from.setHours(0, 0, 0, 0);
    return setRange(from, to, p.id);
  }, [setRange]);
  const handleRangeChange = useCallback((f, t) => setRange(f, t, null), [setRange]);

  const handleLoadOlder = useCallback(() => {
    if (barsQuery.hasNextPage && !barsQuery.isFetchingNextPage) return barsQuery.fetchNextPage();
    return undefined;
  }, [barsQuery]);

  const handleRefresh = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['market-data', 'bars'] });
    queryClient.invalidateQueries({ queryKey: ['market-data', 'quote'] });
    queryClient.invalidateQueries({ queryKey: ['market-data', 'quotes'] });
  }, []);

  // Fullscreen only the chart root container (.mk-root), not the whole document.
  const toggleFull = useCallback(() => {
    const next = !fullRef.current;
    setFull(next);
    try {
      if (next) {
        const target = rootRef.current;
        if (target?.requestFullscreen && !document.fullscreenElement) {
          target.requestFullscreen()?.catch?.(() => {});
        }
      } else if (document.fullscreenElement) {
        document.exitFullscreen?.()?.catch?.(() => {});
      }
    } catch { /* overlay mode still works */ }
  }, []);
  useEffect(() => {
    const onFs = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      if (document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
    };
  }, []);

  usePageHeader({ title: 'Chart', subtitle: `${symbol} · ${interval.toUpperCase()} · ${displayTz}` });

  /* ---------------------------------- handlers ---------------------------------- */
  const toggleIndicator = useCallback((id) => setIndicators((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])), []);
  const focusTrade = useCallback((row) => {
    setActiveTradeId(row.id);
    setFocus({ time: row.displayTs, nonce: Date.now() });
    setDrawer(false);
  }, []);
  const openPanel = useCallback((tab) => {
    if (tab) setPanelTab(tab);
    setPanelOpen(true);
    if (window.matchMedia('(max-width: 1100px)').matches) setDrawer(true);
  }, []);

  /* ------------------------------ keyboard shortcuts ------------------------------ */
  useEffect(() => {
    const onKey = (e) => {
      const el = e.target;
      const typing = el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.isContentEditable;
      const k = e.key;
      if ((e.metaKey || e.ctrlKey) && k.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); return; }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && k.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === 'Escape') {
        if (help) setHelp(false);
        else if (tool !== 'cursor') setTool('cursor');
        else if (selectedId) setSelectedId(null);
        else if (drawer) setDrawer(false);
        else if (fullRef.current) toggleFull();
        return;
      }
      if (typing || palette) return;
      const lower = k.length === 1 ? k.toLowerCase() : k;
      if (INTERVAL_KEYS[k]) setIntervalParam(INTERVAL_KEYS[k]);
      else if (k === '/') { e.preventDefault(); setPalette(true); }
      else if (k === '?') setHelp((v) => !v);
      else if (k === '[') setPanelOpen((v) => !v);
      else if (lower === 'f') toggleFull();
      else if (lower === 'r') handleRefresh();
      else if (lower === 'i') setIndOpen((v) => !v);
      else if (lower === 'j') setShowTrades((v) => !v);
      else if (lower === 'q') setMagnet((v) => !v);
      else if (TOOL_KEYS[lower]) setTool((cur) => (cur === TOOL_KEYS[lower] ? 'cursor' : TOOL_KEYS[lower]));
      else if ((k === 'Delete' || k === 'Backspace') && selectedId) { e.preventDefault(); removeDrawing(selectedId); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [help, tool, selectedId, drawer, palette, undo, setIntervalParam, handleRefresh, toggleFull, removeDrawing]);

  /* ------------------------------------ render ------------------------------------ */
  const isLive = !fromParam && !replayActive;

  useEffect(() => {
    if (!isLive || gridMode !== '1x1') return undefined;
    return subscribeMarketTicks(symbol, (tick) => {
      chartRef.current?.applyLiveTick({
        price: tick.price,
        timeSec: tick.timeSec,
      });
    });
  }, [symbol, isLive, gridMode]);

  useEffect(() => {
    if (!ctxMenu) return undefined;
    const close = () => setCtxMenu(null);
    const onKey = (e) => { if (e.key === 'Escape') setCtxMenu(null); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  const buildDraftFromContext = useCallback((ctx) => {
    const tSec = Number(ctx?.timeSec) || Math.floor(Date.now() / 1000);
    const d = new Date(tSec * 1000);
    const date = Number.isNaN(d.getTime()) ? new Date().toISOString().slice(0, 10) : d.toISOString().slice(0, 10);
    const entryTime = Number.isNaN(d.getTime())
      ? '09:30'
      : d.toLocaleTimeString('en-GB', { timeZone: displayTz, hour: '2-digit', minute: '2-digit', hour12: false });

    const rr = ctx?.rrDrawing;
    if (rr && Array.isArray(rr.pts) && rr.pts.length >= 2) {
      const entryPrice = Number(rr.pts[0].p);
      const stopLoss = Number(rr.pts[1].p);
      const takeProfit = rr.pts[2] ? Number(rr.pts[2].p) : entryPrice + (entryPrice - stopLoss) * 2;
      const isLong = entryPrice >= stopLoss;
      return {
        symbol,
        date,
        entryTime,
        direction: isLong ? 'Long' : 'Short',
        entryPrice: Number(entryPrice.toFixed(precision)),
        stopLoss: Number(stopLoss.toFixed(precision)),
        takeProfit: Number(takeProfit.toFixed(precision)),
        quantity: 1,
        notes: 'Logged from chart R:R box.',
      };
    }
    return {
      symbol,
      date,
      entryTime,
      direction: 'Long',
      entryPrice: Number(Number(ctx?.price || 0).toFixed(precision)),
      quantity: 1,
      notes: 'Drafted from chart price level.',
    };
  }, [symbol, displayTz, precision]);

  const recentJournalTrades = useMemo(() => {
    const symList = journal.filter((t) => String(t.symbol || t.instrument || '').toUpperCase() === symbol);
    const base = symList.length > 0 ? symList : journal;
    return [...base].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 12);
  }, [journal, symbol]);
  useMavePageController('market-chart', {
    label: 'Market Chart',
    getState: () => ({
      symbol,
      interval,
      chartType,
      indicators,
      magnet,
      tool,
      gridMode,
      panelOpen,
      panelTab,
      showTrades,
      showLabels,
      showNotebookLevels,
      showVpvr,
      showTpo,
      showSessionLevels,
      showKillzones,
      drawingsCount: drawings.length,
      fullscreen: full,
      activePreset,
    }),
    actions: {
      set_symbol: ({ symbol: next } = {}) => {
        const clean = String(next || '').trim().toUpperCase();
        if (!clean) return { ok: false, error: 'symbol is required.' };
        setSymbol(clean);
        return { ok: true, summary: `Switched chart symbol to ${clean}` };
      },
      set_interval: ({ interval: next } = {}) => {
        const clean = String(next || '').trim();
        if (!clean) return { ok: false, error: 'interval is required (e.g. 1m, 5m, 15m, 1h, 4h, 1d).' };
        setIntervalParam(clean);
        return { ok: true, summary: `Switched chart timeframe to ${clean}` };
      },
      set_chart_type: ({ chartType: next } = {}) => {
        if (!['candles', 'hollow', 'ha', 'line', 'area'].includes(next)) {
          return { ok: false, error: 'chartType must be candles, hollow, ha, line, or area.' };
        }
        setChartType(next);
        return { ok: true, summary: `Set chart type to ${next}` };
      },
      toggle_indicator: ({ id } = {}) => {
        if (!id) return { ok: false, error: 'Indicator id is required.' };
        toggleIndicator(String(id));
        return { ok: true, summary: `Toggled indicator ${id}` };
      },
      set_indicators: ({ indicators: next } = {}) => {
        if (!Array.isArray(next)) return { ok: false, error: 'indicators must be an array.' };
        setIndicators(next.map(String));
        return { ok: true, summary: `Updated indicators (${next.length})` };
      },
      toggle_magnet: ({ enabled } = {}) => {
        const next = typeof enabled === 'boolean' ? enabled : !magnet;
        setMagnet(next);
        return { ok: true, summary: `Magnet ${next ? 'enabled' : 'disabled'}` };
      },
      set_tool: ({ tool: nextTool } = {}) => {
        setTool(String(nextTool || 'cursor'));
        return { ok: true, summary: `Selected drawing tool ${nextTool || 'cursor'}` };
      },
      set_grid_mode: ({ mode } = {}) => {
        if (!['1x1', '2x1', '1x2', '2x2'].includes(mode)) {
          return { ok: false, error: 'mode must be 1x1, 2x1, 1x2, or 2x2.' };
        }
        setGridMode(mode);
        return { ok: true, summary: `Set chart grid to ${mode}` };
      },
      toggle_panel: ({ open, tab } = {}) => {
        if (tab) setPanelTab(String(tab));
        const next = typeof open === 'boolean' ? open : !panelOpen;
        setPanelOpen(next);
        return { ok: true, summary: `${next ? 'Opened' : 'Closed'} side panel` };
      },
      toggle_trades: ({ enabled } = {}) => {
        const next = typeof enabled === 'boolean' ? enabled : !showTrades;
        setShowTrades(next);
        return { ok: true, summary: `Journal trades overlay ${next ? 'shown' : 'hidden'}` };
      },
      toggle_labels: ({ enabled } = {}) => {
        const next = typeof enabled === 'boolean' ? enabled : !showLabels;
        setShowLabels(next);
        return { ok: true, summary: `Trade labels ${next ? 'shown' : 'hidden'}` };
      },
      toggle_notebook_levels: ({ enabled } = {}) => {
        const next = typeof enabled === 'boolean' ? enabled : !showNotebookLevels;
        setShowNotebookLevels(next);
        return { ok: true, summary: `Notebook key levels ${next ? 'shown' : 'hidden'}` };
      },
      toggle_vpvr: ({ enabled } = {}) => {
        if (!isPro) return { ok: false, error: 'VPVR requires MavRix Pro.' };
        const next = typeof enabled === 'boolean' ? enabled : !showVpvr;
        setShowVpvr(next);
        return { ok: true, summary: `VPVR ${next ? 'enabled' : 'disabled'}` };
      },
      toggle_tpo: ({ enabled } = {}) => {
        if (!isPro) return { ok: false, error: 'TPO requires MavRix Pro.' };
        const next = typeof enabled === 'boolean' ? enabled : !showTpo;
        setShowTpo(next);
        return { ok: true, summary: `Market Profile TPO ${next ? 'enabled' : 'disabled'}` };
      },
      toggle_session_levels: ({ enabled } = {}) => {
        if (!isPro) return { ok: false, error: 'Session levels require MavRix Pro.' };
        const next = typeof enabled === 'boolean' ? enabled : !showSessionLevels;
        setShowSessionLevels(next);
        return { ok: true, summary: `Auto session levels ${next ? 'enabled' : 'disabled'}` };
      },
      toggle_killzones: ({ enabled } = {}) => {
        const next = typeof enabled === 'boolean' ? enabled : !showKillzones;
        setShowKillzones(next);
        return { ok: true, summary: `Killzones ${next ? 'enabled' : 'disabled'}` };
      },
      apply_preset: ({ preset } = {}) => {
        const found = PRESETS.find(
          (p) =>
            p.id.toLowerCase() === String(preset || '').toLowerCase() ||
            p.label.toLowerCase() === String(preset || '').toLowerCase()
        );
        if (!found) {
          return { ok: false, error: `Unknown range preset "${preset}". Available: ${PRESETS.map((p) => p.id).join(', ')}.` };
        }
        applyPreset(found);
        return { ok: true, summary: `Applied ${found.label} chart range` };
      },
      undo_drawing: () => {
        undo();
        return { ok: true, summary: 'Undid last drawing change' };
      },
      clear_drawings: () => {
        clearDrawings();
        return { ok: true, summary: 'Cleared drawings for current symbol' };
      },
      refresh: () => {
        handleRefresh();
        return { ok: true, summary: 'Refreshed chart market data' };
      },
      toggle_fullscreen: () => {
        toggleFull();
        return { ok: true, summary: 'Toggled chart fullscreen mode' };
      },
      open_symbol_palette: () => {
        setPalette(true);
        return { ok: true, summary: 'Opened symbol search palette' };
      },
      screenshot: () => {
        chartRef.current?.screenshot?.();
        return { ok: true, summary: 'Captured chart screenshot' };
      },
    },
  });

  const panelProps = {
    tab: panelTab, onTab: setPanelTab, onClose: () => { setDrawer(false); setPanelOpen(false); },
    catalog: catalog?.symbols ?? EMPTY, activeSymbol: symbol, onSymbol: setSymbol,
    tradeRows, tradeCount: tradeRows.length, journalTotal, activeTradeId, onFocusTrade: focusTrade,
    showTrades, onToggleTrades: setShowTrades, showLabels, onToggleLabels: setShowLabels,
    drawings, selectedId, onSelect: (id) => { setSelectedId(id); setTool('cursor'); },
    onRemoveDrawing: removeDrawing, onToggleHideDrawing: toggleHideDrawing, onToggleLockDrawing: toggleLockDrawing, onClearDrawings: clearDrawings,
    precision, enabledIndicators: indicators, onToggleIndicator: toggleIndicator,
  };

  return (
    <>
      <style>{CSS}</style>
      <div ref={rootRef} className={`mk-root${full ? ' is-full' : ' page-fade-in'}${panelOpen ? '' : ' is-panel-closed'}${drawer ? ' is-drawer' : ''}`}>
        <div className="mk-shell">
          <QuoteHeader symbol={symbol} symInfo={symInfo} precision={precision} onOpenSymbols={() => setPalette(true)} onOpenDrawer={() => openPanel()} />

          <ChartToolbar
            interval={interval} onIntervalChange={setIntervalParam}
            chartType={chartType} onChartType={setChartType}
            enabledIndicators={indicators} onToggleIndicator={toggleIndicator} onClearIndicators={() => setIndicators([])}
            indicatorsOpen={indOpen} onIndicatorsOpenChange={setIndOpen}
            showNotebookLevels={showNotebookLevels}
            onToggleNotebookLevels={() => setShowNotebookLevels((v) => !v)}
            notebookLevelCount={notebookLevels.length}
            showVpvr={showVpvr}
            onToggleVpvr={() => {
              if (!isPro) { toast.info('Visible Range Volume Profile (VPVR) is included with MavRix Pro.'); return; }
              setShowVpvr((v) => !v);
            }}
            showTpo={showTpo}
            onToggleTpo={() => {
              if (!isPro) { toast.info('Market Profile (30m TPO) is included with MavRix Pro.'); return; }
              setShowTpo((v) => !v);
            }}
            showSessionLevels={showSessionLevels}
            onToggleSessionLevels={() => {
              if (!isPro) { toast.info('Auto Session Levels (ORB, IB, ONH/ONL, PDH/PDL) are included with MavRix Pro.'); return; }
              setShowSessionLevels((v) => !v);
            }}
            showKillzones={showKillzones}
            onToggleKillzones={() => setShowKillzones((v) => !v)}
            anchoredVwapActive={anchoredVwapTime != null}
            anchoredVwapArming={tool === 'avwap'}
            onToggleAvwap={() => {
              if (!isPro) { toast.info('Anchored VWAP is included with MavRix Pro.'); return; }
              if (anchoredVwapTime != null) setAnchoredVwapTime(null);
              else setTool((cur) => (cur === 'avwap' ? 'cursor' : 'avwap'));
            }}
            showOrderflow={showOrderflow}
            onToggleOrderflow={() => setShowOrderflow((v) => !v)}
            replayActive={replayActive}
            onToggleReplay={toggleReplay}
            onCreateAlert={() => {
              const targetPrice = crosshairOhlc?.close ?? (bars.length ? bars[bars.length - 1].close : undefined);
              window.dispatchEvent(new CustomEvent('mavrix:open-alert', {
                detail: { symbol, targetPrice },
              }));
            }}
            from={fromParam} to={toParam} presets={PRESETS} activePreset={activePreset} onPreset={applyPreset} onRangeChange={handleRangeChange}
            canUndo={canUndo} onUndo={undo} onScreenshot={() => chartRef.current?.screenshot()}
            onRefresh={handleRefresh} isRefreshing={barsQuery.isFetching && !barsQuery.isFetchingNextPage}
            onToggleFullscreen={toggleFull} isFullscreen={full} onHelp={() => setHelp(true)}
            panelOpen={panelOpen} onTogglePanel={() => setPanelOpen((v) => !v)}
            gridMode={gridMode} onGridModeChange={setGridMode}
            syncCrosshair={syncCrosshair} onSyncCrosshair={setSyncCrosshair}
            syncSymbol={syncSymbol} onSyncSymbol={setSyncSymbol}
            syncInterval={syncInterval} onSyncInterval={setSyncInterval}
          />

          <div className={`mk-body${gridMode !== '1x1' ? ' is-multigrid' : ''}`}>
            {gridMode === '1x1' && (
              <DrawingToolbar
                tool={tool} onTool={setTool} magnet={magnet} onMagnet={() => setMagnet((v) => !v)}
                color={drawColor} onColor={setDrawColor} hidden={hideDrawings} onToggleHidden={() => setHideDrawings((v) => !v)}
                count={drawings.length} onClear={clearDrawings}
                onUndo={undo} canUndo={canUndo}
              />
            )}

            <div className="mk-stage">
              {gridMode !== '1x1' ? (
                <MultiChartGrid
                  mode={gridMode}
                  displayTz={displayTz}
                  journal={journal}
                  showTrades={showTrades}
                  showTradeLabels={showLabels}
                  sync={{
                    crosshair: syncCrosshair,
                    symbol: syncSymbol,
                    interval: syncInterval,
                  }}
                />
              ) : (
                <>
                  {(filling || barsQuery.isFetchingNextPage) && <div className="mk-bar"><i /></div>}
                  <CandlestickChart
                    ref={chartRef}
                    bars={renderedBars} interval={interval} symbol={symbol} precision={precision}
                    chartType={chartType} enabledIndicators={indicators} onToggleIndicator={toggleIndicator}
                    logScale={logScale} magnet={magnet}
                    tool={tool} onToolChange={setTool}
                    drawings={hideDrawings ? EMPTY : drawings} onDrawingsChange={setDrawings}
                    selectedId={selectedId} onSelect={setSelectedId} drawColor={drawColor}
                    markers={chartMarkers} trades={chartTrades} showTrades={showTrades} showTradeLabels={showLabels}
                    focus={focus} fitKey={fitKey} fitMode={fromParam ? 'all' : 'recent'}
                    hasMoreOlder={hasMoreOlder} onRequestOlder={handleLoadOlder} displayOffset={displayOffset} loading={barsQuery.isLoading}
                    onOhlcChange={setCrosshairOhlc}
                    gexLevels={gexLevels}
                    notebookLevels={notebookLevels}
                    showNotebookLevels={showNotebookLevels}
                    showVpvr={showVpvr}
                    showTpo={showTpo}
                    showKillzones={showKillzones}
                    showSessionLevels={showSessionLevels}
                    sessionLevels={activeSessionLevels}
                    anchoredVwapTime={anchoredVwapTime}
                    onAnchoredVwapChange={setAnchoredVwapTime}
                    onContextMenu={(info) => setCtxMenu(info)}
                  />
                  {showOrderflow && (
                    <OrderflowPanel
                      symbol={symbol}
                      bars={renderedBars}
                      precision={precision}
                      onClose={() => setShowOrderflow(false)}
                    />
                  )}
                  {replayActive && (
                    <div
                      role="region"
                      aria-label="Inline Bar Replay Controls"
                      style={{
                        position: 'absolute',
                        bottom: 36,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 13,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: '6px 12px',
                        borderRadius: 11,
                        background: 'rgba(11,13,18,0.94)',
                        border: '1px solid rgba(228,180,90,0.35)',
                        backdropFilter: 'blur(10px)',
                        boxShadow: '0 14px 36px -12px rgba(0,0,0,0.85)',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: 11,
                        color: '#EEF0F5',
                        maxWidth: 'calc(100% - 24px)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => { setReplayPlaying(false); setReplayIndex((i) => Math.max(1, i - 1)); }}
                        aria-label="Step back 1 bar"
                        style={{ display: 'inline-flex', padding: 5, borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#C9CFDA', cursor: 'pointer' }}
                      >
                        <SkipBack size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplayPlaying((p) => !p)}
                        aria-label={replayPlaying ? 'Pause replay' : 'Play replay'}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 6, border: 0, background: '#E4B45A', color: '#060709', fontWeight: 800, cursor: 'pointer' }}
                      >
                        {replayPlaying ? <Pause size={12} /> : <Play size={12} />}
                        {replayPlaying ? 'Pause' : 'Play'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setReplayPlaying(false); setReplayIndex((i) => Math.min(displayBars.length - 1, i + 1)); }}
                        aria-label="Step forward 1 bar"
                        style={{ display: 'inline-flex', padding: 5, borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#C9CFDA', cursor: 'pointer' }}
                      >
                        <SkipForward size={13} />
                      </button>
                      <input
                        type="range"
                        min={1}
                        max={Math.max(1, displayBars.length - 1)}
                        value={replayIndex}
                        onChange={(e) => { setReplayPlaying(false); setReplayIndex(Number(e.target.value)); }}
                        aria-label="Replay bar position"
                        style={{ width: 120, accentColor: '#E4B45A' }}
                      />
                      <span style={{ color: '#949CAB', fontSize: 10 }}>
                        {replayIndex + 1}/{displayBars.length}
                      </span>
                      <select
                        value={replaySpeed}
                        onChange={(e) => setReplaySpeed(Number(e.target.value))}
                        aria-label="Replay speed"
                        style={{ background: 'rgba(255,255,255,0.06)', color: '#EEF0F5', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 6, padding: '3px 6px', fontSize: 10.5 }}
                      >
                        <option value={1}>1x</option>
                        <option value={2}>2x</option>
                        <option value={5}>5x</option>
                        <option value={10}>10x</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => { setReplayActive(false); setReplayPlaying(false); }}
                        style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(244,88,102,0.35)', background: 'rgba(244,88,102,0.12)', color: '#F45866', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Exit
                      </button>
                    </div>
                  )}
                  {showSessionLevels && activeSessionLevels?.orbStats?.breakoutDays > 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 36,
                        left: 14,
                        zIndex: 4,
                        padding: '4px 10px',
                        borderRadius: 7,
                        background: 'rgba(11,13,18,0.88)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        fontFamily: "'JetBrains Mono', monospace",
                        fontSize: 10.5,
                        color: '#949CAB',
                        pointerEvents: 'none',
                      }}
                    >
                      15m ORB Continuation:{' '}
                      <b style={{ color: '#18D49E' }}>
                        {activeSessionLevels.orbStats.continuationRatePct ?? 0}%
                      </b>{' '}
                      · Fakeout:{' '}
                      <b style={{ color: '#F45866' }}>
                        {activeSessionLevels.orbStats.fakeoutRatePct ?? 0}%
                      </b>{' '}
                      ({activeSessionLevels.orbStats.breakoutDays}d)
                    </div>
                  )}
                  {barsQuery.isLoading && bars.length === 0 && <div className="mk-skel" aria-hidden />}
                  {barsQuery.isError && bars.length === 0 && (
                    <div className="mk-state" role="alert">
                      <AlertTriangle size={22} color="#E4B45A" />
                      <b>Couldn’t load {symbol} {interval.toUpperCase()} data</b>
                      <p>The market data service didn’t respond. Check your connection and try again.</p>
                      <button type="button" className="mk-retry" onClick={() => barsQuery.refetch()}><RotateCw size={12} /> Retry</button>
                    </div>
                  )}
                </>
              )}
            </div>

            {drawer && <div className="mk-scrim" onClick={() => setDrawer(false)} />}
            <SidePanel {...panelProps} />
          </div>

          <StatusBar
            barCount={renderedBars.length} rangeStats={rangeStats} precision={precision} tz={displayTz}
            lastCandle={formatChartTime(lastBarTime, interval, displayTz)} isLive={isLive}
            loadingOlder={barsQuery.isFetchingNextPage} filling={!!filling}
            ohlc={crosshairOhlc} symbol={symbol} interval={interval} chartType={chartType}
          />
        </div>

        <SymbolPalette open={palette} onClose={() => setPalette(false)} catalog={catalog?.symbols ?? EMPTY} value={symbol} onPick={setSymbol} />

        {ctxMenu && (
          <div
            role="menu"
            aria-label="Chart context actions"
            onPointerDown={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              left: Math.min(ctxMenu.clientX, window.innerWidth - 250),
              top: Math.min(ctxMenu.clientY, window.innerHeight - 210),
              width: 238,
              zIndex: 3800,
              padding: 6,
              borderRadius: 11,
              background: '#101217',
              border: '1px solid rgba(255,255,255,0.14)',
              boxShadow: '0 20px 48px -12px rgba(0,0,0,0.92)',
            }}
          >
            <div className="mk-menu-head">
              {symbol} @ {Number(ctxMenu.price).toFixed(precision)}
            </div>
            <button
              type="button"
              className="mk-menu-item"
              onClick={() => {
                window.dispatchEvent(new CustomEvent('mavrix:open-alert', {
                  detail: { symbol, targetPrice: Number(ctxMenu.price.toFixed(precision)) },
                }));
                setCtxMenu(null);
              }}
            >
              <BellPlus size={13} />
              <span>Set Price Alert Here</span>
            </button>
            <button
              type="button"
              className="mk-menu-item"
              onClick={() => {
                if (!isPro) {
                  toast.info('Anchored VWAP is included with MavRix Pro.');
                } else {
                  setAnchoredVwapTime(ctxMenu.barTime || ctxMenu.timeSec);
                }
                setCtxMenu(null);
              }}
            >
              <Crosshair size={13} />
              <span>Anchor VWAP Here</span>
            </button>
            <button
              type="button"
              className="mk-menu-item"
              onClick={() => {
                const draft = buildDraftFromContext(ctxMenu);
                setDraftModal({ open: true, initialDraft: draft });
                setCtxMenu(null);
              }}
            >
              <FilePlus2 size={13} />
              <span>{ctxMenu.rrDrawing ? 'Log Selected R:R to Journal' : 'Log Trade Draft Here'}</span>
            </button>
            <button
              type="button"
              className="mk-menu-item"
              onClick={() => {
                const dataUrl = chartRef.current?.takeSnapshotDataUrl?.();
                setCtxMenu(null);
                if (!dataUrl) {
                  toast.error('Could not capture chart snapshot.');
                  return;
                }
                setSnapshotPicker({ dataUrl });
              }}
            >
              <Camera size={13} />
              <span>Attach Snapshot to Trade</span>
            </button>
          </div>
        )}

        {snapshotPicker && (
          <div className="mk-help-scrim" onClick={() => setSnapshotPicker(null)}>
            <div className="mk-help" role="dialog" aria-label="Attach Snapshot to Trade" onClick={(e) => e.stopPropagation()} style={{ width: 'min(480px, 100%)' }}>
              <div className="mk-help-head">
                Attach Snapshot to Trade ({symbol})
                <button type="button" onClick={() => setSnapshotPicker(null)} aria-label="Close"><X size={13} /></button>
              </div>
              <img
                src={snapshotPicker.dataUrl}
                alt="Chart snapshot preview"
                style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 8, marginBottom: 12, border: '1px solid rgba(255,255,255,0.1)' }}
              />
              {recentJournalTrades.length === 0 ? (
                <p style={{ fontSize: 12, color: '#949CAB', margin: 0 }}>No journal trades found in the selected account. Log a trade first, or use “Log Trade Draft Here”.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                  {recentJournalTrades.map((t) => {
                    const pnlVal = Number(t.pnl ?? 0);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={addTradeAttachment.isPending}
                        onClick={async () => {
                          try {
                            await addTradeAttachment.mutateAsync({
                              tradeId: t.id,
                              payload: {
                                fileName: `${symbol}-${interval}-${Date.now()}.png`,
                                mimeType: 'image/png',
                                dataUrl: snapshotPicker.dataUrl,
                                caption: `${symbol} ${interval.toUpperCase()} chart snapshot`,
                              },
                            });
                            toast.success(`Attached snapshot to ${t.symbol || symbol} trade (${t.date}).`);
                            setSnapshotPicker(null);
                          } catch (err) {
                            toast.error(err?.message || 'Failed to attach chart snapshot.');
                          }
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: '1px solid rgba(255,255,255,0.08)',
                          background: 'rgba(255,255,255,0.03)',
                          color: '#EEF0F5',
                          cursor: 'pointer',
                          fontSize: 12,
                          fontFamily: "'JetBrains Mono', monospace",
                        }}
                      >
                        <span><b>{t.symbol || symbol}</b> · {t.date} {t.entry || t.entryTime || ''}</span>
                        <span style={{ color: pnlVal >= 0 ? '#18D49E' : '#F45866', fontWeight: 700 }}>
                          {pnlVal >= 0 ? '+' : '-'}${Math.abs(pnlVal).toFixed(2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        <AddTradeModal
          isOpen={draftModal.open}
          onClose={() => setDraftModal({ open: false, initialDraft: null })}
          account={activeAccount}
          initialDraft={draftModal.initialDraft}
        />

        {help && (
          <div className="mk-help-scrim" onClick={() => setHelp(false)}>
            <div className="mk-help" role="dialog" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
              <div className="mk-help-head">Keyboard shortcuts <button type="button" onClick={() => setHelp(false)} aria-label="Close"><X size={13} /></button></div>
              <ul>{SHORTCUTS.map(([k, d]) => (<li key={k}><span>{d}</span><span className="mk-kbd">{k}</span></li>))}</ul>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
