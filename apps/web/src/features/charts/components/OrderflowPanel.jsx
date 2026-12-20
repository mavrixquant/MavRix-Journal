import { useEffect, useMemo, useState } from 'react';
import { Activity, Layers, Wifi, WifiOff, X } from 'lucide-react';
import { buildBarEstimatedFootprint, resolveBinanceStreamPair } from '../lib/orderflow';

function fmtQty(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '0';
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  if (n >= 10) return n.toFixed(1);
  return n.toFixed(3).replace(/\.?0+$/, '');
}

function fmtPx(v, prec = 2) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: prec,
    maximumFractionDigits: Math.max(prec, 2),
  });
}

export default function OrderflowPanel({ symbol, bars = [], precision = 2, onClose }) {
  const binancePair = useMemo(() => resolveBinanceStreamPair(symbol), [symbol]);
  const [tab, setTab] = useState(binancePair ? 'l2' : 'footprint');
  const [wsState, setWsState] = useState('idle'); // idle | connecting | live | fallback
  const [book, setBook] = useState({ bids: [], asks: [] });
  const [tape, setTape] = useState([]);

  useEffect(() => {
    setTab(binancePair ? 'l2' : 'footprint');
    setBook({ bids: [], asks: [] });
    setTape([]);
  }, [binancePair, symbol]);

  useEffect(() => {
    if (!binancePair) {
      setWsState('fallback');
      return undefined;
    }
    let active = true;
    let ws = null;
    setWsState('connecting');
    try {
      const url = `wss://stream.binance.com:9443/stream?streams=${binancePair}@depth20@100ms/${binancePair}@aggTrade`;
      ws = new WebSocket(url);
      ws.onopen = () => {
        if (active) setWsState('live');
      };
      ws.onerror = () => {
        if (active) setWsState('fallback');
      };
      ws.onclose = () => {
        if (active) setWsState((prev) => (prev === 'live' ? 'fallback' : prev));
      };
      ws.onmessage = (evt) => {
        if (!active) return;
        try {
          const msg = JSON.parse(evt.data);
          const stream = String(msg?.stream || '');
          const data = msg?.data || {};
          if (stream.includes('@depth20')) {
            const asks = (data.asks || []).slice(0, 12).map(([p, q]) => ({ price: Number(p), size: Number(q) })).reverse();
            const bids = (data.bids || []).slice(0, 12).map(([p, q]) => ({ price: Number(p), size: Number(q) }));
            setBook({ asks, bids });
          } else if (stream.includes('@aggTrade')) {
            const trade = {
              id: data.a || `${data.T}-${Math.random()}`,
              price: Number(data.p),
              size: Number(data.q),
              side: data.m ? 'sell' : 'buy', // buyer is maker => market sell hit bid
              time: data.T ? new Date(data.T).toLocaleTimeString('en-US', { hour12: false }) : '',
            };
            setTape((prev) => [trade, ...prev].slice(0, 28));
          }
        } catch { /* ignore malformed frame */ }
      };
    } catch {
      setWsState('fallback');
    }
    return () => {
      active = false;
      try { ws?.close(); } catch { /* ignore */ }
    };
  }, [binancePair]);

  const footprint = useMemo(() => buildBarEstimatedFootprint(bars, { barLimit: 12, priceBins: 14 }), [bars]);
  const maxBookSize = useMemo(() => {
    const all = [...book.asks, ...book.bids].map((r) => r.size);
    return Math.max(1e-9, ...all);
  }, [book]);

  const bidAskTotals = useMemo(() => {
    const bidSum = book.bids.reduce((acc, r) => acc + r.size, 0);
    const askSum = book.asks.reduce((acc, r) => acc + r.size, 0);
    const total = bidSum + askSum;
    return {
      bidPct: total > 0 ? Math.round((bidSum / total) * 100) : 50,
      askPct: total > 0 ? Math.round((askSum / total) * 100) : 50,
    };
  }, [book]);

  return (
    <aside
      aria-label="Orderflow & Footprint Drawer"
      style={{
        position: 'absolute',
        top: 10,
        right: 12,
        bottom: 36,
        width: 312,
        maxWidth: 'calc(100% - 24px)',
        zIndex: 14,
        display: 'flex',
        flexDirection: 'column',
        borderRadius: 12,
        border: '1px solid rgba(255,255,255,0.12)',
        background: 'rgba(11,13,18,0.95)',
        backdropFilter: 'blur(12px)',
        boxShadow: '0 24px 60px -18px rgba(0,0,0,0.92)',
        overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <Layers size={14} color="#E4B45A" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: '#EEF0F5' }}>
            <span>Orderflow · {symbol}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 2, fontSize: 10, color: wsState === 'live' ? '#18D49E' : '#949CAB', fontFamily: "'JetBrains Mono', monospace" }}>
            {binancePair && wsState === 'live' ? <Wifi size={10} /> : <WifiOff size={10} />}
            <span>
              {binancePair && wsState === 'live'
                ? 'Binance Public WS (Free L2)'
                : 'Bar-Estimated (Free Feed)'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close orderflow drawer"
          style={{
            width: 24, height: 24, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#949CAB', cursor: 'pointer',
          }}
        >
          <X size={13} />
        </button>
      </div>

      {binancePair && (
        <div style={{ display: 'flex', gap: 4, padding: '6px 10px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          {[
            { id: 'l2', label: 'Live L2 + Tape' },
            { id: 'footprint', label: 'Bar Footprint' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                flex: 1,
                padding: '5px 8px',
                borderRadius: 7,
                border: tab === t.id ? '1px solid rgba(228,180,90,0.4)' : '1px solid transparent',
                background: tab === t.id ? 'rgba(228,180,90,0.12)' : 'rgba(255,255,255,0.03)',
                color: tab === t.id ? '#E4B45A' : '#949CAB',
                fontSize: 10.5,
                fontWeight: 700,
                fontFamily: "'JetBrains Mono', monospace",
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 10, fontFamily: "'JetBrains Mono', monospace" }}>
        {tab === 'l2' && binancePair ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 10, color: '#949CAB' }}>
              <span>Bid Depth <b style={{ color: '#18D49E' }}>{bidAskTotals.bidPct}%</b></span>
              <span>Ask Depth <b style={{ color: '#F45866' }}>{bidAskTotals.askPct}%</b></span>
            </div>
            <div style={{ height: 5, borderRadius: 99, overflow: 'hidden', display: 'flex', background: 'rgba(255,255,255,0.08)' }}>
              <div style={{ width: `${bidAskTotals.bidPct}%`, background: '#18D49E' }} />
              <div style={{ width: `${bidAskTotals.askPct}%`, background: '#F45866' }} />
            </div>

            {book.asks.length === 0 && book.bids.length === 0 ? (
              <div style={{ padding: 18, textAlign: 'center', fontSize: 11, color: '#7E8796' }}>
                {wsState === 'connecting'
                  ? `Connecting to Binance stream (${binancePair.toUpperCase()})...`
                  : 'Public WebSocket offline or sandboxed — switch to Bar Footprint above for OHLCV delta.'}
              </div>
            ) : (
              <>
                <div style={{ fontSize: 9.5, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7E8796' }}>Asks / Bids (Top 12)</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {book.asks.map((row, idx) => (
                    <div key={`a-${idx}`} style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', padding: '2px 6px', fontSize: 10.5, borderRadius: 4 }}>
                      <span style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${Math.min(100, (row.size / maxBookSize) * 100)}%`, background: 'rgba(244,88,102,0.16)', borderRadius: 4 }} />
                      <span style={{ position: 'relative', color: '#F45866' }}>{fmtPx(row.price, precision)}</span>
                      <span style={{ position: 'relative', color: '#C9CFDA' }}>{fmtQty(row.size)}</span>
                    </div>
                  ))}
                  <div style={{ height: 1, background: 'rgba(255,255,255,0.1)', margin: '3px 0' }} />
                  {book.bids.map((row, idx) => (
                    <div key={`b-${idx}`} style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', padding: '2px 6px', fontSize: 10.5, borderRadius: 4 }}>
                      <span style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: `${Math.min(100, (row.size / maxBookSize) * 100)}%`, background: 'rgba(24,212,158,0.16)', borderRadius: 4 }} />
                      <span style={{ position: 'relative', color: '#18D49E' }}>{fmtPx(row.price, precision)}</span>
                      <span style={{ position: 'relative', color: '#C9CFDA' }}>{fmtQty(row.size)}</span>
                    </div>
                  ))}
                </div>

                <div style={{ fontSize: 9.5, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7E8796', marginTop: 4 }}>Live Aggregated Tape</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  {tape.slice(0, 14).map((t) => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '2px 4px', borderRadius: 4, background: 'rgba(255,255,255,0.02)' }}>
                      <span style={{ color: t.side === 'buy' ? '#18D49E' : '#F45866', fontWeight: 700 }}>{fmtPx(t.price, precision)}</span>
                      <span style={{ color: '#EEF0F5' }}>{fmtQty(t.size)}</span>
                      <span style={{ color: '#7E8796' }}>{t.time}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ padding: '7px 9px', borderRadius: 8, background: 'rgba(228,180,90,0.08)', border: '1px solid rgba(228,180,90,0.2)', fontSize: 10, lineHeight: 1.45, color: '#C9CFDA' }}>
              Estimated Bid/Ask pressure derived from free OHLCV candle structure across the last 12 bars.
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, padding: '5px 8px', borderRadius: 7, background: 'rgba(255,255,255,0.03)' }}>
              <span style={{ color: '#949CAB' }}>12-Bar Net Delta</span>
              <b style={{ color: footprint.totalDelta >= 0 ? '#18D49E' : '#F45866' }}>
                {footprint.totalDelta >= 0 ? '+' : ''}{fmtQty(footprint.totalDelta)}
              </b>
            </div>

            <div style={{ fontSize: 9.5, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7E8796' }}>Price Cluster Footprint (Free Feed)</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {footprint.clusters.length === 0 ? (
                <div style={{ fontSize: 11, color: '#7E8796', padding: 12, textAlign: 'center' }}>Need at least 2 bars with price movement.</div>
              ) : (
                footprint.clusters.map((bin, idx) => {
                  const pct = footprint.maxClusterVol > 0 ? Math.round((bin.totalVol / footprint.maxClusterVol) * 100) : 0;
                  return (
                    <div key={idx} style={{ position: 'relative', display: 'grid', gridTemplateColumns: '74px 1fr 56px', alignItems: 'center', gap: 6, padding: '3px 6px', borderRadius: 5, fontSize: 10, background: 'rgba(255,255,255,0.02)' }}>
                      <span style={{ color: '#EEF0F5' }}>{fmtPx(bin.priceMid, precision)}</span>
                      <div style={{ position: 'relative', height: 10, borderRadius: 4, overflow: 'hidden', background: 'rgba(255,255,255,0.05)' }}>
                        <div style={{ width: `${pct}%`, height: '100%', background: bin.delta >= 0 ? 'rgba(24,212,158,0.48)' : 'rgba(244,88,102,0.48)' }} />
                      </div>
                      <span style={{ textAlign: 'right', color: bin.delta >= 0 ? '#18D49E' : '#F45866', fontWeight: bin.imbalanceSide ? 800 : 600 }}>
                        {bin.delta >= 0 ? '+' : ''}{fmtQty(bin.delta)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <div style={{ fontSize: 9.5, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#7E8796', marginTop: 4 }}>Recent Bar Delta Breakdown</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              {footprint.bars.slice(0, 8).map((b, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, padding: '3px 6px', borderRadius: 4, background: 'rgba(255,255,255,0.02)' }}>
                  <span style={{ color: '#18D49E' }}>B {fmtQty(b.buyVol)}</span>
                  <span style={{ color: '#F45866' }}>S {fmtQty(b.sellVol)}</span>
                  <span style={{ color: b.delta >= 0 ? '#18D49E' : '#F45866', fontWeight: 700 }}>
                    Δ {b.delta >= 0 ? '+' : ''}{fmtQty(b.delta)}
                  </span>
                  <span style={{ color: '#949CAB' }}>Σ {fmtQty(b.cumDelta)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div style={{ padding: '7px 10px', borderTop: '1px solid rgba(255,255,255,0.06)', fontSize: 9.5, color: '#7E8796', display: 'flex', alignItems: 'center', gap: 5 }}>
        <Activity size={11} />
        <span>Zero paid L2 feeds required · Free Tier / Sandbox</span>
      </div>
    </aside>
  );
}
