// ============================================================================
// Live WebSocket -> SSE Tick Bridge
//
// Connects to free, keyless public crypto exchange WebSockets (Node 22 native
// WebSocket), normalizes real-time ticker messages, throttles emissions per
// symbol (~500ms), broadcasts `'market:tick'` to SSE clients, and periodically
// evaluates matching active price alerts.
//
// Primary:  wss://data-stream.binance.vision/stream?streams=btcusdt@ticker/ethusdt@ticker/solusdt@ticker
// Fallback: wss://ws-feed.exchange.coinbase.com (BTC-USD, ETH-USD, SOL-USD ticker)
// ============================================================================

import { prisma } from './prisma.js';
import { broadcastToAll, getTotalClientCount } from './broadcaster.js';
import { isHealthCheckActive } from './healthCheckMode.js';
import { evaluateUserAlerts } from '../services/alerts.service.js';

const BINANCE_WS_URL =
  process.env.BINANCE_WS_URL ||
  'wss://data-stream.binance.vision/stream?streams=btcusdt@ticker/ethusdt@ticker/solusdt@ticker';
const COINBASE_WS_URL =
  process.env.COINBASE_WS_URL || 'wss://ws-feed.exchange.coinbase.com';

const THROTTLE_MS = Number(process.env.LIVE_TICK_THROTTLE_MS || 500);
const ALERT_CHECK_GAP_MS = Number(process.env.LIVE_TICK_ALERT_GAP_MS || 5_000);
const ALERT_CACHE_TTL_MS = 30_000;

export const BINANCE_STREAM_SYMBOL_MAP = {
  BTCUSDT: 'BTCUSD',
  ETHUSDT: 'ETHUSD',
  SOLUSDT: 'SOLUSD',
};

export const COINBASE_PRODUCT_SYMBOL_MAP = {
  'BTC-USD': 'BTCUSD',
  'ETH-USD': 'ETHUSD',
  'SOL-USD': 'SOLUSD',
};

export function normalizeBinanceTicker(msg) {
  const payload = msg?.data || msg;
  if (!payload || typeof payload !== 'object') return null;

  const rawSym = String(payload.s || '').trim().toUpperCase();
  const symbol = BINANCE_STREAM_SYMBOL_MAP[rawSym];
  if (!symbol) return null;

  const price = Number(payload.c);
  if (!Number.isFinite(price) || price <= 0) return null;

  const openPrice = Number(payload.o);
  const previousClose = Number.isFinite(openPrice) && openPrice > 0 ? openPrice : null;
  const change = Number.isFinite(Number(payload.p))
    ? Number(payload.p)
    : previousClose != null
    ? +(price - previousClose).toFixed(6)
    : null;
  const changePct = Number.isFinite(Number(payload.P))
    ? +Number(payload.P).toFixed(3)
    : previousClose
    ? +(((price - previousClose) / previousClose) * 100).toFixed(3)
    : null;

  const eventMs = Number(payload.E);
  const ts = Number.isFinite(eventMs) && eventMs > 0 ? eventMs : Date.now();

  return {
    symbol,
    price,
    previousClose,
    change,
    changePct,
    dayHigh: Number.isFinite(Number(payload.h)) ? Number(payload.h) : null,
    dayLow: Number.isFinite(Number(payload.l)) ? Number(payload.l) : null,
    volume: Number.isFinite(Number(payload.v)) ? Number(payload.v) : null,
    currency: 'USD',
    exchange: 'BINANCE',
    instrumentType: 'CRYPTO',
    marketState: 'REGULAR',
    ts,
    timeSec: Math.floor(ts / 1000),
  };
}

export function normalizeCoinbaseTicker(msg) {
  if (!msg || msg.type !== 'ticker') return null;
  const product = String(msg.product_id || '').trim().toUpperCase();
  const symbol = COINBASE_PRODUCT_SYMBOL_MAP[product];
  if (!symbol) return null;

  const price = Number(msg.price);
  if (!Number.isFinite(price) || price <= 0) return null;

  const open24h = Number(msg.open_24h);
  const previousClose = Number.isFinite(open24h) && open24h > 0 ? open24h : null;
  const change = previousClose != null ? +(price - previousClose).toFixed(6) : null;
  const changePct = previousClose
    ? +(((price - previousClose) / previousClose) * 100).toFixed(3)
    : null;

  const parsedMs = msg.time ? Date.parse(msg.time) : NaN;
  const ts = Number.isFinite(parsedMs) ? parsedMs : Date.now();

  return {
    symbol,
    price,
    previousClose,
    change,
    changePct,
    dayHigh: Number.isFinite(Number(msg.high_24h)) ? Number(msg.high_24h) : null,
    dayLow: Number.isFinite(Number(msg.low_24h)) ? Number(msg.low_24h) : null,
    volume: Number.isFinite(Number(msg.volume_24h)) ? Number(msg.volume_24h) : null,
    currency: 'USD',
    exchange: 'COINBASE',
    instrumentType: 'CRYPTO',
    marketState: 'REGULAR',
    ts,
    timeSec: Math.floor(ts / 1000),
  };
}

export function shouldEmitTick(lastEmitBySymbol, symbol, nowMs, minGapMs = THROTTLE_MS) {
  const prev = lastEmitBySymbol.get(symbol) || 0;
  if (nowMs - prev < minGapMs) return false;
  lastEmitBySymbol.set(symbol, nowMs);
  return true;
}

let running = false;
let activeWs = null;
let reconnectTimer = null;
let providerMode = 'binance';
let reconnectAttempt = 0;
let binanceFailures = 0;

const lastEmitMap = new Map();
const lastPriceMap = new Map();
const lastAlertCheckMap = new Map();

const MISSING_TABLE_BACKOFF_MS = 10 * 60_000;
let alertCacheLoadedAt = 0;
let alertUsersBySymbol = new Map(); // symbol (or '') -> Set<userId>
let alertRefreshInFlight = null;
let warnedMissingAlertTable = false;

const bridgeStatus = {
  enabled: false,
  connected: false,
  provider: 'binance',
  lastTickAt: null,
  lastError: null,
};

export function resetAlertCacheForTests() {
  alertCacheLoadedAt = 0;
  alertUsersBySymbol = new Map();
  alertRefreshInFlight = null;
  warnedMissingAlertTable = false;
}

export async function getAlertUsersForSymbol(symbol) {
  const now = Date.now();
  if (now - alertCacheLoadedAt > ALERT_CACHE_TTL_MS && !alertRefreshInFlight) {
    alertRefreshInFlight = (async () => {
      try {
        const rows = await prisma.alertRule.findMany({
          where: { enabled: true },
          select: { userId: true, symbol: true },
        });
        const nextMap = new Map();
        for (const r of rows) {
          const sym = String(r.symbol || '').trim().toUpperCase();
          if (!nextMap.has(sym)) nextMap.set(sym, new Set());
          nextMap.get(sym).add(r.userId);
        }
        alertUsersBySymbol = nextMap;
        alertCacheLoadedAt = Date.now();
        warnedMissingAlertTable = false;
      } catch (err) {
        if (err?.code === 'P2021') {
          alertUsersBySymbol = new Map();
          alertCacheLoadedAt = Date.now() + MISSING_TABLE_BACKOFF_MS;
          if (!warnedMissingAlertTable) {
            warnedMissingAlertTable = true;
            console.warn('[live-ticks] alert_rules table unavailable yet; pausing alert checks for 10m');
          }
        } else {
          // Back off until next TTL window so WebSocket ticks don't hammer Postgres
          alertCacheLoadedAt = Date.now();
        }
      } finally {
        alertRefreshInFlight = null;
      }
    })();
  }
  if (alertRefreshInFlight) await alertRefreshInFlight.catch(() => {});

  const users = new Set();
  const specific = alertUsersBySymbol.get(symbol);
  if (specific) for (const u of specific) users.add(u);
  const wildcard = alertUsersBySymbol.get('');
  if (wildcard) for (const u of wildcard) users.add(u);
  return [...users];
}

async function maybeEvaluateAlerts(tick) {
  if (isHealthCheckActive()) return;
  const now = Date.now();
  const prevCheck = lastAlertCheckMap.get(tick.symbol) || 0;
  if (now - prevCheck < ALERT_CHECK_GAP_MS) {
    lastPriceMap.set(tick.symbol, tick.price);
    return;
  }
  lastAlertCheckMap.set(tick.symbol, now);

  const prevPrice = lastPriceMap.get(tick.symbol);
  lastPriceMap.set(tick.symbol, tick.price);

  const userIds = await getAlertUsersForSymbol(tick.symbol);
  if (userIds.length === 0) return;

  const marketState = {
    symbol: tick.symbol,
    price: tick.price,
    prevPrice: prevPrice ?? tick.previousClose ?? tick.price,
  };

  for (const userId of userIds) {
    try {
      await evaluateUserAlerts(userId, [marketState]);
    } catch {
      /* ignore per-user error */
    }
  }
}

function handleNormalizedTick(tick) {
  if (!tick || !running || isHealthCheckActive()) return;
  const now = Date.now();

  void maybeEvaluateAlerts(tick);

  if (getTotalClientCount() === 0) return;
  if (!shouldEmitTick(lastEmitMap, tick.symbol, now, THROTTLE_MS)) return;

  bridgeStatus.lastTickAt = new Date(now).toISOString();
  try {
    broadcastToAll('market:tick', tick);
  } catch {
    /* ignore */
  }
}

function scheduleReconnect() {
  if (!running) return;
  if (reconnectTimer) clearTimeout(reconnectTimer);

  reconnectAttempt += 1;
  // Switch between Binance and Coinbase on consecutive failures
  if (providerMode === 'binance' && binanceFailures >= 2) {
    providerMode = 'coinbase';
    binanceFailures = 0;
  } else if (providerMode === 'coinbase' && reconnectAttempt % 5 === 0) {
    providerMode = 'binance';
  }

  const delayMs = Math.min(60_000, Math.round(1500 * 2 ** Math.min(reconnectAttempt - 1, 5)));
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connectSocket();
  }, delayMs);
  if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref();
}

function connectSocket() {
  if (!running) return;
  if (typeof globalThis.WebSocket !== 'function') {
    bridgeStatus.lastError = 'WebSocket not available in runtime';
    return;
  }

  const mode = providerMode;
  const url = mode === 'coinbase' ? COINBASE_WS_URL : BINANCE_WS_URL;
  bridgeStatus.provider = mode;

  let ws;
  try {
    ws = new globalThis.WebSocket(url);
  } catch (err) {
    bridgeStatus.lastError = err?.message || 'WebSocket init error';
    if (mode === 'binance') binanceFailures += 1;
    scheduleReconnect();
    return;
  }

  activeWs = ws;
  let opened = false;

  ws.addEventListener('open', () => {
    if (!running || activeWs !== ws) return;
    opened = true;
    reconnectAttempt = 0;
    if (mode === 'binance') binanceFailures = 0;
    bridgeStatus.connected = true;
    bridgeStatus.lastError = null;

    if (mode === 'coinbase') {
      try {
        ws.send(
          JSON.stringify({
            type: 'subscribe',
            product_ids: Object.keys(COINBASE_PRODUCT_SYMBOL_MAP),
            channels: ['ticker'],
          })
        );
      } catch {
        /* ignore */
      }
    }
  });

  ws.addEventListener('message', (event) => {
    if (!running || activeWs !== ws) return;
    let parsed;
    try {
      const raw = typeof event.data === 'string' ? event.data : String(event.data || '');
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const tick =
      mode === 'coinbase'
        ? normalizeCoinbaseTicker(parsed)
        : normalizeBinanceTicker(parsed);
    if (tick) handleNormalizedTick(tick);
  });

  ws.addEventListener('error', () => {
    if (activeWs !== ws) return;
    bridgeStatus.connected = false;
    bridgeStatus.lastError = `${mode} WebSocket error`;
    if (mode === 'binance' && !opened) binanceFailures += 1;
  });

  ws.addEventListener('close', () => {
    if (activeWs !== ws) return;
    activeWs = null;
    bridgeStatus.connected = false;
    if (mode === 'binance' && !opened) binanceFailures += 1;
    scheduleReconnect();
  });
}

export function startLiveTickBridge() {
  if (running) return;
  if (process.env.LIVE_TICK_BRIDGE_ENABLED === 'false') return;
  if (typeof globalThis.WebSocket !== 'function') {
    console.warn('[live-ticks] global WebSocket unavailable; streaming disabled');
    return;
  }
  running = true;
  bridgeStatus.enabled = true;
  providerMode = 'binance';
  reconnectAttempt = 0;
  binanceFailures = 0;
  connectSocket();
}

export function stopLiveTickBridge() {
  running = false;
  bridgeStatus.enabled = false;
  bridgeStatus.connected = false;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (activeWs) {
    try {
      activeWs.close();
    } catch {
      /* ignore */
    }
    activeWs = null;
  }
}

export function getLiveTickBridgeStatus() {
  return { ...bridgeStatus };
}
