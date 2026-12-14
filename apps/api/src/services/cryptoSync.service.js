import crypto from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { encryptCredentials, decryptCredentials } from '../lib/brokerCrypto.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { generateTradeId } from '@mavrix/shared';
import { applyAutoTagsForAccount } from './autoTags.service.js';

function serializeConn(c) {
  return {
    id: c.id,
    exchange: c.exchange,
    label: c.label,
    accountId: c.accountId,
    keyPrefix: c.keyPrefix,
    status: c.status,
    lastSyncedAt: c.lastSyncedAt,
    lastError: c.lastError,
    createdAt: c.createdAt,
  };
}

/**
 * FIFO execution pairing for spot & perpetual crypto fills.
 */
export function pairCryptoFillsFifo(fills = []) {
  const sorted = [...fills].sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));
  const openLots = new Map(); // symbol -> [{ qty, price, fee, side, ts }]
  const closedTrades = [];

  for (const f of sorted) {
    const sym = String(f.symbol || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const side = String(f.side || '').toLowerCase() === 'sell' ? 'sell' : 'buy';
    let qty = Math.abs(Number(f.qty) || 0);
    const price = Number(f.price) || 0;
    const fee = Math.max(0, Number(f.fee) || 0);
    const ts = Number(f.ts) || Date.now();
    if (!sym || qty <= 0 || price <= 0) continue;

    if (!openLots.has(sym)) openLots.set(sym, []);
    const lots = openLots.get(sym);

    while (qty > 1e-10 && lots.length > 0 && lots[0].side !== side) {
      const head = lots[0];
      const matched = Math.min(qty, head.qty);
      const isLong = head.side === 'buy';
      const pnl = isLong ? (price - head.price) * matched : (head.price - price) * matched;
      const openDate = new Date(head.ts).toISOString();
      const closeDate = new Date(ts).toISOString();
      const tradeRecord = {
        externalBrokerId: `crypto_${sym}_${head.ts}_${ts}_${closedTrades.length}`,
        symbol: sym,
        direction: isLong ? 'Long' : 'Short',
        date: closeDate.slice(0, 10),
        entryTime: openDate.slice(11, 16),
        exitTime: closeDate.slice(11, 16),
        entryPrice: Number(head.price.toFixed(6)),
        exitPrice: Number(price.toFixed(6)),
        quantity: Number(matched.toFixed(6)),
        pnl: Number(pnl.toFixed(2)),
        commission: Number(((head.fee * (matched / head.qty)) + (fee * (matched / Math.abs(Number(f.qty) || matched)))).toFixed(4)),
      };
      closedTrades.push(tradeRecord);

      head.qty -= matched;
      qty -= matched;
      if (head.qty <= 1e-10) lots.shift();
    }

    if (qty > 1e-10) {
      lots.push({ side, qty, price, fee, ts });
    }
  }

  return {
    closedTrades,
    unpairedCount: [...openLots.values()].reduce((acc, arr) => acc + arr.length, 0),
  };
}

async function fetchExchangeFills(exchange, creds) {
  const { apiKey, apiSecret } = creds;
  const ts = Date.now();

  if (exchange === 'bybit') {
    const recvWindow = '5000';
    const qs = 'category=linear&limit=100';
    const sigPayload = `${ts}${apiKey}${recvWindow}${qs}`;
    const sign = crypto.createHmac('sha256', apiSecret).update(sigPayload).digest('hex');
    const res = await fetch(`https://api.bybit.com/v5/execution/list?${qs}`, {
      headers: {
        'X-BAPI-API-KEY': apiKey,
        'X-BAPI-SIGN': sign,
        'X-BAPI-TIMESTAMP': String(ts),
        'X-BAPI-RECV-WINDOW': recvWindow,
      },
      signal: AbortSignal.timeout(10000),
    });
    const json = await res.json();
    if (!res.ok || json.retCode !== 0) {
      throw new HttpError(400, json?.retMsg || `Bybit API rejected credentials (${res.status})`);
    }
    return (json.result?.list || []).map((x) => ({
      symbol: x.symbol,
      side: x.side,
      qty: Number(x.execQty),
      price: Number(x.execPrice),
      fee: Number(x.execFee),
      ts: Number(x.execTime),
    }));
  }

  if (exchange === 'binance') {
    const qs = `timestamp=${ts}&limit=200`;
    const sign = crypto.createHmac('sha256', apiSecret).update(qs).digest('hex');
    const res = await fetch(`https://fapi.binance.com/fapi/v1/userTrades?${qs}&signature=${sign}`, {
      headers: { 'X-MBX-APIKEY': apiKey },
      signal: AbortSignal.timeout(10000),
    });
    const json = await res.json();
    if (!res.ok || !Array.isArray(json)) {
      throw new HttpError(400, json?.msg || `Binance API rejected credentials (${res.status})`);
    }
    return json.map((x) => ({
      symbol: x.symbol,
      side: x.side || (x.buyer ? 'buy' : 'sell'),
      qty: Number(x.qty),
      price: Number(x.price),
      fee: Number(x.commission || 0),
      ts: Number(x.time),
    }));
  }

  if (exchange === 'kraken') {
    const nonce = String(ts * 1000);
    const bodyStr = new URLSearchParams({ nonce }).toString();
    const path = '/0/private/TradesHistory';
    const sha256 = crypto.createHash('sha256').update(nonce + bodyStr).digest();
    const secretBuf = Buffer.from(apiSecret, 'base64');
    const sig = crypto.createHmac('sha512', secretBuf).update(Buffer.concat([Buffer.from(path), sha256])).digest('base64');
    const res = await fetch(`https://api.kraken.com${path}`, {
      method: 'POST',
      headers: {
        'API-Key': apiKey,
        'API-Sign': sig,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: bodyStr,
      signal: AbortSignal.timeout(10000),
    });
    const json = await res.json();
    if (!res.ok || (Array.isArray(json.error) && json.error.length > 0)) {
      throw new HttpError(400, json?.error?.[0] || `Kraken API error (${res.status})`);
    }
    const trades = Object.values(json.result?.trades || {});
    return trades.map((x) => ({
      symbol: x.pair,
      side: x.type,
      qty: Number(x.vol),
      price: Number(x.price),
      fee: Number(x.fee || 0),
      ts: Math.round(Number(x.time) * 1000),
    }));
  }

  // Coinbase Advanced Trade read-only fills
  const path = '/api/v3/brokerage/orders/historical/fills';
  const cbTimestamp = String(Math.floor(ts / 1000));
  const msg = `${cbTimestamp}GET${path}`;
  const sig = crypto.createHmac('sha256', apiSecret).update(msg).digest('hex');
  const res = await fetch(`https://api.coinbase.com${path}?limit=100`, {
    headers: {
      'CB-ACCESS-KEY': apiKey,
      'CB-ACCESS-SIGN': sig,
      'CB-ACCESS-TIMESTAMP': cbTimestamp,
    },
    signal: AbortSignal.timeout(10000),
  });
  const json = await res.json();
  if (!res.ok || !Array.isArray(json.fills)) {
    throw new HttpError(400, json?.message || `Coinbase API rejected credentials (${res.status})`);
  }
  return json.fills.map((x) => ({
    symbol: x.product_id,
    side: x.side,
    qty: Number(x.size),
    price: Number(x.price),
    fee: Number(x.commission || 0),
    ts: Date.parse(x.trade_time),
  }));
}

export async function listCryptoConnections(userId) {
  const rows = await prisma.cryptoExchangeConnection.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(serializeConn);
}

export async function createCryptoConnection(userId, payload) {
  if (payload.accountId) {
    const acc = await prisma.account.findFirst({ where: { id: payload.accountId, userId }, select: { id: true } });
    if (!acc) throw new HttpError(404, 'Target MavRix account not found');
  }
  const enc = encryptCredentials({
    apiKey: payload.apiKey,
    apiSecret: payload.apiSecret,
    passphrase: payload.passphrase || '',
  });
  const row = await prisma.cryptoExchangeConnection.create({
    data: {
      userId,
      exchange: payload.exchange,
      label: payload.label,
      accountId: payload.accountId || null,
      encryptedCredentials: enc.encrypted,
      credentialsIv: enc.iv,
      credentialsTag: enc.tag,
      keyPrefix: `${payload.apiKey.slice(0, 6)}••••`,
    },
  });
  broadcastToUser(userId, 'invalidate', { keys: [['crypto-connections']] });
  return serializeConn(row);
}

export async function deleteCryptoConnection(userId, id) {
  const existing = await prisma.cryptoExchangeConnection.findFirst({ where: { id, userId } });
  if (!existing) throw new HttpError(404, 'Connection not found');
  await prisma.cryptoExchangeConnection.delete({ where: { id } });
  broadcastToUser(userId, 'invalidate', { keys: [['crypto-connections']] });
  return { ok: true };
}

export async function syncCryptoConnection(userId, connectionId, { targetAccountId } = {}) {
  const conn = await prisma.cryptoExchangeConnection.findFirst({ where: { id: connectionId, userId } });
  if (!conn) throw new HttpError(404, 'Crypto exchange connection not found');

  const accountId = targetAccountId || conn.accountId;
  if (!accountId) {
    throw new HttpError(400, 'Select a MavRix account to receive synced crypto trades');
  }
  const acc = await prisma.account.findFirst({ where: { id: accountId, userId }, select: { id: true } });
  if (!acc) throw new HttpError(404, 'Target account not found');

  const creds = decryptCredentials({
    encrypted: conn.encryptedCredentials,
    iv: conn.credentialsIv,
    tag: conn.credentialsTag,
  });

  let fills;
  try {
    fills = await fetchExchangeFills(conn.exchange, creds);
  } catch (err) {
    await prisma.cryptoExchangeConnection.update({
      where: { id: conn.id },
      data: { status: 'auth_error', lastError: String(err?.message || 'Exchange sync error').slice(0, 200) },
    });
    throw err;
  }

  const { closedTrades, unpairedCount } = pairCryptoFillsFifo(fills);
  const createdIds = [];
  let createdCount = 0;

  for (const t of closedTrades) {
    const tradeId = generateTradeId(t);
    const exists = await prisma.trade.findFirst({
      where: {
        accountId,
        OR: [{ externalBrokerId: t.externalBrokerId }, { tradeId }],
      },
      select: { id: true },
    });
    if (exists) continue;

    const created = await prisma.trade.create({
      data: {
        accountId,
        tradeId,
        date: t.date,
        entryTime: t.entryTime,
        exitTime: t.exitTime,
        direction: t.direction,
        symbol: t.symbol,
        entryPrice: t.entryPrice,
        exitPrice: t.exitPrice,
        quantity: t.quantity,
        pnl: t.pnl,
        commission: t.commission,
        source: 'broker_sync',
        externalBrokerId: t.externalBrokerId,
      },
      select: { id: true },
    });
    createdIds.push(created.id);
    createdCount += 1;
  }

  if (createdIds.length > 0) {
    await applyAutoTagsForAccount(userId, accountId, createdIds).catch(() => {});
  }

  await prisma.cryptoExchangeConnection.update({
    where: { id: conn.id },
    data: { status: 'active', lastSyncedAt: new Date(), lastError: null, accountId },
  });

  broadcastToUser(userId, 'invalidate', { keys: [['crypto-connections'], ['trades', accountId], ['trades']] });
  return {
    fetchedFills: fills.length,
    closedTrades: closedTrades.length,
    created: createdCount,
    unpairedLots: unpairedCount,
  };
}
