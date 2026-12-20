import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { toast } from 'sonner';
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogAction, AlertDialogCancel,
} from '@/shared/ui/alert-dialog';

import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';
import { resolveTimezone } from '@/shared/format/datetime';
import { useMarketCatalog } from '@/shared/api/marketData';
import {
  useBacktestSession, useBacktestTrades, useBacktestEvents,
  useCreateBacktestTrade, useUpdateBacktestTrade,
  useDeleteBacktestTrade, useUpdateBacktestSession,
  useScaleInBacktestTrade, usePartialCloseBacktestTrade,
} from '@/shared/api/backtestSessions';
import { BACKTEST_INTERVALS } from '@mavrix/shared';
import { createHistoryStack, isEditableTarget, showUndoToast } from '@/shared/lib/undo';
import DrawingToolbar from '@/shared/charts/DrawingToolbar';
import { CSS as MK_CSS } from '@/shared/charts/chartStyles';
import { pricePrecision } from '@/shared/charts/chartTheme';
import { DRAW_COLORS } from '@/shared/charts/drawings';

import ReplayChart from './components/ReplayChart';
import ReplayHeader from './components/ReplayHeader';
import ReplayToolbar from './components/ReplayToolbar';
import ReplayStatus from './components/ReplayStatus';
import TradeTicket from './components/TradeTicket';
import PropHud from './components/PropHud';
import useReplayBars from './hooks/useReplayBars';
import useReplayEngine from './hooks/useReplayEngine';
import { netOf, isClosed } from '../lib/sessionStats';
import { dayKey } from '../lib/time';
import { REPLAY_CSS } from './replayStyles';

const EMPTY = [];
const INDICATORS_KEY = 'mavrix:replay:indicators:v1';
const drawKey = (sid, sym) => `mavrix:replay:drawings:${sid}:${sym}`;
const readJson = (k, f) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : f; } catch { return f; } };
const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };

function Splash({ title, text, action }) {
  return (
    <div className="rp-splash">
      <AlertTriangle size={22} color="#F5B544" />
      <b>{title}</b>
      <p>{text}</p>
      {action}
    </div>
  );
}

export default function ReplayChartPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings } = useSettings();
  const tz = useMemo(() => resolveTimezone(settings?.preferences?.timezone || 'auto'), [settings]);
  const chartRef = useRef(null);

  const sessionQ = useBacktestSession(sessionId);
  const tradesQ = useBacktestTrades(sessionId);
  const session = sessionQ.data;
  const trades = tradesQ.data || EMPTY;

  const requested = (searchParams.get('symbol') || '').toUpperCase();
  const symbol = session
    ? (session.instruments.includes(requested) ? requested : session.instruments[0])
    : '';
  const [viewInterval, setViewInterval] = useState(null);
  const view = viewInterval || session?.interval || '5m';

  usePageHeader({ title: 'Replay', subtitle: session?.name });

  const { data: catalog } = useMarketCatalog();
  const symInfo = catalog?.symbols?.find((s) => s.code === symbol);
  const precision = pricePrecision(symInfo, symbol);

  const barsQ = useReplayBars({
    symbol, interval: session?.interval,
    fromDate: session?.fromDate, toDate: session?.toDate,
    enabled: !!session && !!catalog,
  });

  const eventsQ = useBacktestEvents(sessionId, { enabled: !!session });
  const newsEvents = eventsQ.data || EMPTY;

  const createM = useCreateBacktestTrade(sessionId);
  const updateM = useUpdateBacktestTrade(sessionId);
  const deleteM = useDeleteBacktestTrade(sessionId);
  const scaleInM = useScaleInBacktestTrade(sessionId);
  const partialCloseM = usePartialCloseBacktestTrade(sessionId);
  const sessionM = useUpdateBacktestSession();

  const engine = useReplayEngine({
    session, symbol, bars: barsQ.bars, trades, tz,
    createTrade: createM.mutateAsync,
    updateTrade: updateM.mutateAsync,
    deleteTrade: deleteM.mutateAsync,
    updateSession: sessionM.mutateAsync,
    scaleInTrade: scaleInM.mutateAsync,
    partialCloseTrade: partialCloseM.mutateAsync,
    precision,
    onConcluded: (reason) => {
      toast(reason === 'prop_breach' ? 'Session ended: prop rule breached.' : 'Session concluded.');
      navigate(`/backtester/${sessionId}`);
    },
  });

  const [splitCount, setSplitCount] = useState(1);
  const [secondaryViews, setSecondaryViews] = useState(['1h', '4h']);

  /* ------------------------------ ui state ------------------------------ */
  const [panelOpen, setPanelOpen] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [selectedTradeId, setSelectedTradeId] = useState(null);
  const [crosshairOhlc, setCrosshairOhlc] = useState(null);

  // Indicators: instance ids (see IndicatorMenu). Computed only from candles up to the replay cursor.
  const [indicators, setIndicators] = useState(() => readJson(INDICATORS_KEY, EMPTY));
  const [indOpen, setIndOpen] = useState(false);
  const toggleIndicator = useCallback((id) => setIndicators((p) => {
    const next = p.includes(id) ? p.filter((x) => x !== id) : [...p, id];
    writeJson(INDICATORS_KEY, next);
    return next;
  }), []);
  const clearIndicators = useCallback(() => { setIndicators([]); writeJson(INDICATORS_KEY, []); }, []);
  const activeOrders = engine.openPositions.length + engine.pendingOrders.length;

  /* ------------------------------ full screen ------------------------------ */
  const [fs, setFs] = useState(false);
  const nativeFs = useRef(false);
  const toggleFs = useCallback(async () => {
    if (!fs) {
      setFs(true);
      try {
        if (document.fullscreenEnabled && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          nativeFs.current = true;
        }
      } catch { nativeFs.current = false; } // CSS-only full screen (e.g. iOS)
    } else {
      setFs(false);
      nativeFs.current = false;
      if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch { /* already out */ } }
    }
  }, [fs]);
  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && nativeFs.current) { nativeFs.current = false; setFs(false); }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  const setSymbol = useCallback((s) => {
    if (s === symbol) return;
    if (activeOrders > 0) {
      toast('Close your open position or cancel your pending order before switching instrument.');
      return;
    }
    const sp = new URLSearchParams(searchParams);
    sp.set('symbol', s);
    setSearchParams(sp, { replace: true });
  }, [symbol, activeOrders, searchParams, setSearchParams]);

  // Arm the one-click position tool (or disarm it).
  const armTool = useCallback((t) => {
    setTool(t);
    if (t !== 'cursor') { setSelectedId(null); setSelectedTradeId(null); }
  }, []);

  /* ------------------------------ drawings ------------------------------ */
  const [tool, setTool] = useState('cursor');
  const [magnet, setMagnet] = useState(false);
  const [drawColor, setDrawColor] = useState(DRAW_COLORS[0]);
  const [hideDrawings, setHideDrawings] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [drawings, setDrawingsState] = useState(EMPTY);
  const historyRef = useRef(createHistoryStack(40));
  const [canUndo, setCanUndo] = useState(false);
  const symRef = useRef(symbol);
  const drawingsRef = useRef(drawings);
  drawingsRef.current = drawings;

  useEffect(() => {
    symRef.current = symbol;
    if (!sessionId || !symbol) return;
    setDrawingsState(readJson(drawKey(sessionId, symbol), EMPTY));
    historyRef.current.clear();
    setCanUndo(false);
    setSelectedId(null);
    setTool('cursor');
  }, [sessionId, symbol]);

  const setDrawings = useCallback((next) => {
    historyRef.current.push(drawingsRef.current);
    setCanUndo(true);
    setDrawingsState(next);
    writeJson(drawKey(sessionId, symRef.current), next);
  }, [sessionId]);

  const undo = useCallback(() => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    setCanUndo(historyRef.current.canUndo());
    setDrawingsState(prev);
    writeJson(drawKey(sessionId, symRef.current), prev);
    setSelectedId(null);
  }, [sessionId]);

  const clearDrawings = useCallback(() => {
    const prev = drawingsRef.current;
    if (!prev.length) {
      setSelectedId(null);
      return;
    }
    const clearedSymbol = symRef.current;
    setDrawings([]);
    setSelectedId(null);
    showUndoToast({
      message: `Cleared ${prev.length} drawing${prev.length === 1 ? '' : 's'}`,
      onUndo: () => {
        if (symRef.current !== clearedSymbol) return;
        if (drawingsRef.current.length === 0) undo();
        else setDrawings(prev);
      },
    });
  }, [setDrawings, undo]);

  /* ------------------------------ keyboard ------------------------------ */
  useEffect(() => {
    const onKey = (e) => {
      if (isEditableTarget(e.target)) return;
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') { e.preventDefault(); engine.toggle(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); engine.step(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); engine.step(-1); }
      else if (e.key === '[') setPanelOpen((v) => !v);
      else if (e.key === 'f' || e.key === 'F') toggleFs();
      else if (e.key === 'i' || e.key === 'I') setIndOpen((v) => !v);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        setDrawings(drawingsRef.current.filter((d) => d.id !== selectedId));
        setSelectedId(null);
      } else if (e.key === 'Escape') {
        if (fs && !nativeFs.current) setFs(false);
        setTool('cursor'); setSelectedId(null); setDrawer(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [engine, selectedId, setDrawings, undo, toggleFs, fs]);

  /* ------------------------------ derived ------------------------------ */
  const balance = useMemo(
    () => (session ? session.startingBalance + trades.filter(isClosed).reduce((s, t) => s + netOf(t), 0) : 0),
    [session, trades],
  );
  const equity = balance + engine.openPnl;

  // A selected 3-point position drawing is what the order panel works with.
  const selectedDrawing = useMemo(
    () => drawings.find((d) => d.id === selectedId && d.type === 'rr' && d.pts?.length >= 3) || null,
    [drawings, selectedId],
  );
  const removeDrawing = useCallback((id) => {
    setDrawings(drawingsRef.current.filter((d) => d.id !== id));
    setSelectedId(null);
  }, [setDrawings]);

  // Dates the replay can jump to = the days actually covered by the loaded bars.
  const dateRange = useMemo(() => {
    const b = barsQ.bars;
    if (!b.length) return null;
    return { min: dayKey(b[0].utc * 1000, tz), max: dayKey(b[b.length - 1].utc * 1000, tz) };
  }, [barsQ.bars, tz]);

  // State for reset confirmation dialog (N8)
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetTradeCount, setResetTradeCount] = useState(0);

  // Event listener for reset confirmation (N8)
  useEffect(() => {
    const handleResetConfirmation = (e) => {
      setResetTradeCount(e.detail.tradeCount);
      setResetDialogOpen(true);
    };
    window.addEventListener('backtester-reset-confirmation', handleResetConfirmation);
    return () => window.removeEventListener('backtester-reset-confirmation', handleResetConfirmation);
  }, []);

  const handleResetConfirm = () => {
    setResetDialogOpen(false);
    engine.reset(true);
  };

  const handleResetCancel = () => {
    setResetDialogOpen(false);
  };

  // State for conclude confirmation dialog
  const [concludeDialogOpen, setConcludeDialogOpen] = useState(false);

  const onConclude = () => {
    setConcludeDialogOpen(true);
  };

  const handleConcludeConfirm = () => {
    setConcludeDialogOpen(false);
    engine.conclude();
  };

  const handleConcludeCancel = () => {
    setConcludeDialogOpen(false);
  };

  useMavePageController('replay-chart', {
    label: 'Backtest Replay',
    getState: () => ({
      sessionId,
      sessionName: session?.name || null,
      status: session?.status || null,
      symbol,
      availableSymbols: session?.instruments || [],
      viewInterval: view,
      playing: engine.playing,
      speed: engine.speed,
      idx: engine.idx,
      totalBars: barsQ.bars.length,
      currentBar: engine.currentBar
        ? { utc: engine.currentBar.utc, close: engine.currentBar.close }
        : null,
      balance,
      equity,
      openPositionsCount: engine.openPositions.length,
      pendingOrdersCount: engine.pendingOrders.length,
      indicators,
    }),
    actions: {
      play: () => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        engine.play();
        return { ok: true, summary: 'Started replay playback' };
      },
      pause: () => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        engine.pause();
        return { ok: true, summary: 'Paused replay playback' };
      },
      toggle_play: () => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        engine.toggle();
        return { ok: true, summary: engine.playing ? 'Paused replay' : 'Started replay' };
      },
      step: ({ steps = 1 } = {}) => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        const n = Number(steps) || 1;
        engine.step(n);
        return { ok: true, summary: `Stepped replay by ${n} bar${Math.abs(n) === 1 ? '' : 's'}` };
      },
      set_speed: ({ speed } = {}) => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        const s = Number(speed);
        if (!Number.isFinite(s) || s <= 0) return { ok: false, error: 'Valid positive speed required.' };
        engine.setSpeed(s);
        return { ok: true, summary: `Set replay speed to ${s}x` };
      },
      jump_to_time: ({ utcSec } = {}) => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        const t = Number(utcSec);
        if (!Number.isFinite(t)) return { ok: false, error: 'utcSec timestamp required.' };
        engine.jumpToTime(t);
        return { ok: true, summary: 'Jumped replay cursor to requested timestamp' };
      },
      set_symbol: ({ symbol: next } = {}) => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        const clean = String(next || '').trim().toUpperCase();
        if (!session.instruments.includes(clean)) {
          return { ok: false, error: `Instrument "${clean}" is not in this session (${session.instruments.join(', ')}).` };
        }
        setSymbol(clean);
        return { ok: true, summary: `Switched replay instrument to ${clean}` };
      },
      set_view_interval: ({ interval: next } = {}) => {
        setViewInterval(next || null);
        return { ok: true, summary: `Set replay view timeframe to ${next || session?.interval}` };
      },
      toggle_indicator: ({ id } = {}) => {
        if (!id) return { ok: false, error: 'Indicator id is required.' };
        toggleIndicator(String(id));
        return { ok: true, summary: `Toggled replay indicator ${id}` };
      },
      clear_indicators: () => {
        clearIndicators();
        return { ok: true, summary: 'Cleared replay indicators' };
      },
      toggle_fullscreen: () => {
        toggleFs();
        return { ok: true, summary: 'Toggled replay fullscreen' };
      },
      toggle_order_panel: ({ open } = {}) => {
        const next = typeof open === 'boolean' ? open : !panelOpen;
        setPanelOpen(next);
        return { ok: true, summary: `${next ? 'Opened' : 'Closed'} replay order panel` };
      },
      place_order: async ({ side, entry, quantity = 1, stopLoss, takeProfit } = {}) => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        const normSide = /^short|sell$/i.test(String(side || '')) ? 'Short' : 'Long';
        const price = entry != null ? Number(entry) : engine.currentBar?.close;
        if (!Number.isFinite(price)) return { ok: false, error: 'No current bar price available.' };
        const qty = Number(quantity) || 1;
        await engine.placeOrder({
          side: normSide,
          entry: price,
          quantity: qty,
          stopLoss: stopLoss != null ? Number(stopLoss) : null,
          takeProfit: takeProfit != null ? Number(takeProfit) : null,
        });
        return { ok: true, summary: `Placed ${normSide} order (${qty} ${symbol} @ ${price})` };
      },
      close_all_positions: async () => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        if (!engine.openPositions.length) return { ok: false, error: 'No open replay positions.' };
        for (const pos of engine.openPositions) {
          await engine.closeManual(pos);
        }
        return { ok: true, summary: `Closed ${engine.openPositions.length} open replay position(s)` };
      },
      cancel_pending_order: async ({ tradeId } = {}) => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        const ord = tradeId
          ? engine.pendingOrders.find((o) => o.id === tradeId)
          : engine.pendingOrders[0];
        if (!ord) return { ok: false, error: 'No matching pending order found.' };
        await engine.cancelOrder(ord);
        return { ok: true, summary: `Cancelled pending order ${ord.id}` };
      },
      conclude_session: async () => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        await engine.conclude();
        return { ok: true, summary: `Concluded backtest session "${session.name}"` };
      },
      reset_replay: async () => {
        if (!session) return { ok: false, error: 'Replay session is loading.' };
        await engine.reset(true);
        return { ok: true, summary: `Reset replay session "${session.name}"` };
      },
    },
  });

  /* ------------------------------ states ------------------------------ */
  if (sessionQ.isLoading || tradesQ.isLoading) {
    return <><style>{MK_CSS}{REPLAY_CSS}</style><div className="rp-page-state"><div className="rp-splash"><div className="rp-spinner" /><b>Loading session…</b></div></div></>;
  }
  if (sessionQ.isError || !session) {
    return (
      <><style>{MK_CSS}{REPLAY_CSS}</style>
        <div className="rp-page-state">
          <Splash title="Session not found" text="It may have been deleted, or it belongs to another account."
            action={<Link className="rp-btn" to="/backtester">Back to sessions</Link>} />
        </div>
      </>
    );
  }

  const loading = barsQ.isLoading || (!barsQ.done && !barsQ.isError);
  const propLabel = session.propFirmConfig
    ? (session.propFirmConfig.firmName === 'Other' ? session.propFirmConfig.firmNameCustom : session.propFirmConfig.firmName)
    : '';

  return (
    <>
      <style>{MK_CSS}{REPLAY_CSS}</style>
      <div className={`mk-root rp-root page-fade-in${panelOpen ? '' : ' is-panel-closed'}${drawer ? ' is-drawer' : ''}${fs ? ' is-fs' : ''}`}>
        <div className="mk-shell">
          <ReplayHeader
            session={session} symbol={symbol} onSymbol={setSymbol} canSwitch={activeOrders === 0}
            currentBar={engine.currentBar} precision={precision} tz={tz}
            balance={balance} equity={equity}
            onConclude={onConclude} concludeDisabled={!engine.writable || engine.busy}
            panelOpen={panelOpen} onTogglePanel={() => { setPanelOpen((v) => !v); setDrawer((v) => !v); }}
            propLabel={propLabel}
            fullscreen={fs} onToggleFullscreen={toggleFs}
          />

          <ReplayToolbar
            engine={engine} baseInterval={session.interval} viewInterval={view} onViewInterval={setViewInterval}
            tz={tz} currentBar={engine.currentBar} onArm={armTool} tool={tool} disabled={loading} range={dateRange}
            indicators={indicators} onToggleIndicator={toggleIndicator} onClearIndicators={clearIndicators}
            indicatorsOpen={indOpen} onIndicatorsOpenChange={setIndOpen}
            bars={barsQ.bars}
            splitCount={splitCount} onSplitCount={setSplitCount}
            newsEvents={newsEvents}
          />

          <div className="mk-body">
            <DrawingToolbar
              tool={tool} onTool={setTool} magnet={magnet} onMagnet={() => setMagnet((v) => !v)}
              color={drawColor} onColor={setDrawColor} hidden={hideDrawings}
              onToggleHidden={() => setHideDrawings((v) => !v)}
              count={drawings.length} onClear={clearDrawings}
              canUndo={canUndo} onUndo={undo}
            />

            <div className="mk-stage">
              {loading && <div className="mk-bar"><i /></div>}
              <div className={`rp-panes${splitCount > 1 ? ` is-split-${splitCount}` : ''}`}>
                <div className="rp-pane rp-pane-main">
                  <ReplayChart
                    ref={chartRef}
                    sessionId={session.id} symbol={symbol}
                    baseInterval={session.interval} viewInterval={view}
                    bars={barsQ.bars} idx={engine.idx} trades={trades} tz={tz} precision={precision}
                    engine={engine}
                    newsEvents={newsEvents}
                    onSelectTrade={setSelectedTradeId}
                    onOhlcChange={setCrosshairOhlc}
                    chartProps={{
                      tool, onToolChange: setTool, magnet,
                      drawings: hideDrawings ? EMPTY : drawings, onDrawingsChange: setDrawings,
                      selectedId, onSelect: setSelectedId, drawColor,
                      enabledIndicators: indicators, onToggleIndicator: toggleIndicator, showVolume: true,
                    }}
                  />
                </div>
                {splitCount >= 2 && [0, ...(splitCount === 3 ? [1] : [])].map((paneIdx) => {
                  const tf = secondaryViews[paneIdx] || (paneIdx === 0 ? '1h' : '4h');
                  return (
                    <div key={paneIdx} className="rp-pane">
                      <div className="rp-pane-head">
                        <span>HTF Sync</span>
                        <select
                          aria-label={`Secondary pane ${paneIdx + 1} timeframe`}
                          value={tf}
                          onChange={(e) => setSecondaryViews((prev) => {
                            const next = prev.slice();
                            next[paneIdx] = e.target.value;
                            return next;
                          })}
                        >
                          {BACKTEST_INTERVALS.filter((i) => i !== '1d').map((i) => (
                            <option key={i} value={i}>{i.toUpperCase()}</option>
                          ))}
                        </select>
                      </div>
                      <ReplayChart
                        sessionId={`${session.id}-htf-${paneIdx}`}
                        symbol={symbol}
                        baseInterval={session.interval}
                        viewInterval={tf}
                        bars={barsQ.bars}
                        idx={engine.idx}
                        trades={trades}
                        tz={tz}
                        precision={precision}
                        engine={engine}
                        newsEvents={newsEvents}
                        onSelectTrade={setSelectedTradeId}
                        chartProps={{
                          tool: 'cursor',
                          drawings: EMPTY,
                          enabledIndicators: indicators,
                          showVolume: false,
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              {session.type === 'prop' && <PropHud prop={engine.prop} currency={session.currency} />}

              {loading && (
                <div className="rp-loader" role="status">
                  <div className="rp-spinner" />
                  <b>Loading {symbol} {session.interval.toUpperCase()}</b>
                  <span>{barsQ.bars.length.toLocaleString()} bars · {session.fromDate} → {session.toDate}</span>
                </div>
              )}

              {barsQ.isError && barsQ.bars.length === 0 && (
                <Splash
                  title={`Couldn't load ${symbol} data`}
                  text="The market data service didn't respond. Check your connection and try again."
                  action={<button type="button" className="rp-btn" onClick={() => barsQ.refetch()}><RotateCw size={12} /> Retry</button>}
                />
              )}

              {barsQ.done && barsQ.bars.length === 0 && (
                <Splash
                  title="No data in this range"
                  text={`There are no ${symbol} ${session.interval} bars between ${session.fromDate} and ${session.toDate}. Try another range or instrument.`}
                  action={<Link className="rp-btn" to="/backtester">Back to sessions</Link>}
                />
              )}
            </div>

            {drawer && <div className="mk-scrim" onClick={() => setDrawer(false)} />}

            <aside className="mk-panel rp-panel" aria-label="Order panel">
              <TradeTicket
                session={session} symbol={symbol} currentBar={engine.currentBar} precision={precision}
                trades={trades} engine={engine}
                drawing={selectedDrawing} onPlaced={removeDrawing} onArm={armTool}
                selectedTradeId={selectedTradeId}
              />
            </aside>
          </div>

          <ReplayStatus
            symbol={symbol} baseInterval={session.interval} barCount={barsQ.bars.length} idx={engine.idx}
            tz={tz} loading={loading} loaded={barsQ.bars.length} filling={false}
            currentBar={engine.currentBar} open={engine.openPositions.length} pending={engine.pendingOrders.length}
            ohlc={crosshairOhlc} viewInterval={view} precision={precision}
          />
        </div>
      </div>

      {/* Reset confirmation dialog (N8) */}
      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset replay?</AlertDialogTitle>
            <AlertDialogDescription>
              {resetTradeCount > 0
                ? `This will delete ${resetTradeCount} ${resetTradeCount === 1 ? 'trade' : 'trades'} and reset the replay to the starting point.`
                : 'This will reset the replay to the starting point.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleResetCancel}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleResetConfirm}>Reset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Conclude confirmation dialog */}
      <AlertDialog open={concludeDialogOpen} onOpenChange={setConcludeDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Conclude session?</AlertDialogTitle>
            <AlertDialogDescription>
              {engine.openPositions.length > 0
                ? `${engine.openPositions.length} open position${engine.openPositions.length === 1 ? '' : 's'} will be closed at the current price. Trades will be locked.`
                : 'Trades will be locked (you can reopen from the dashboard).'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={handleConcludeCancel}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConcludeConfirm}>Conclude</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
