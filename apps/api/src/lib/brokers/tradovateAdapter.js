// ============================================================================
// Tradovate Personal REST Adapter
// Supports personal Live/Demo logins with Tradovate API Access enabled.
// Note: Standard REST /fill/list returns active-session executions.
// ============================================================================

import {
  BrokerAdapterError,
  assertAllowedBrokerUrl,
  fetchBrokerJson,
} from './baseAdapter.js';

const ALLOWED_TRADOVATE_HOSTS = ['tradovateapi.com'];

function getTradovateBase(environment) {
  const envName = String(environment || 'live').toLowerCase();
  const url = envName === 'demo'
    ? 'https://demo.tradovateapi.com/v1'
    : 'https://live.tradovateapi.com/v1';
  return assertAllowedBrokerUrl(url, ALLOWED_TRADOVATE_HOSTS);
}

async function authenticateTradovate(credentials) {
  const baseUrl = getTradovateBase(credentials?.environment);
  const name = String(credentials?.username || '').trim();
  const password = String(credentials?.password || '');

  if (!name || !password) {
    throw new BrokerAdapterError(
      'MISSING_CREDENTIALS',
      'Tradovate username and password are required.'
    );
  }

  const body = {
    name,
    password,
    appId: String(credentials?.appId || 'MavrixJournal').trim(),
    appVersion: '1.0',
    deviceId: 'mavrix-journal-sync',
  };
  if (credentials?.cid) body.cid = Number(credentials.cid) || credentials.cid;
  if (credentials?.sec) body.sec = String(credentials.sec);

  const res = await fetchBrokerJson(`${baseUrl}/auth/accesstokenrequest`, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  if (res?.['p-ticket']) {
    throw new BrokerAdapterError(
      'TRADOVATE_CAPTCHA_REQUIRED',
      'Tradovate requested an interactive verification step or partner OAuth client credentials (CID/Secret).',
      { status: 403, isAuthError: true }
    );
  }

  if (res?.errorText || !res?.accessToken) {
    throw new BrokerAdapterError(
      'AUTH_FAILED',
      res?.errorText || 'Tradovate authentication failed.',
      { status: 401, isAuthError: true }
    );
  }

  return { baseUrl, accessToken: res.accessToken };
}

export const tradovateAdapter = {
  id: 'tradovate',

  async testAndDiscover(credentials) {
    const { baseUrl, accessToken } = await authenticateTradovate(credentials);
    const list = await fetchBrokerJson(`${baseUrl}/account/list`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    const accounts = [];
    for (const acc of Array.isArray(list) ? list : []) {
      if (!acc.active) continue;
      let balance = 0;
      try {
        const snap = await fetchBrokerJson(`${baseUrl}/cashBalance/getcashbalancesnapshot`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ accountId: acc.id }),
        });
        balance = Number(snap?.totalCashValue || snap?.netLiq || 0) || 0;
      } catch {
        // Optional snapshot fetch
      }
      accounts.push({
        externalAccountId: String(acc.id),
        externalAccountName: String(acc.name || `Tradovate ${acc.id}`),
        accountType: String(credentials?.environment || 'live').toLowerCase() === 'demo' ? 'Demo' : 'Live',
        balance: Math.max(0, balance),
        currency: 'USD',
      });
    }

    return {
      accounts,
      providerMeta: {
        baseUrl,
        username: String(credentials.username).trim(),
        environment: String(credentials.environment || 'live').toLowerCase(),
      },
    };
  },

  async fetchActivity({ credentials, externalAccountId, fromIso }) {
    const { baseUrl, accessToken } = await authenticateTradovate(credentials);
    const headers = { Authorization: `Bearer ${accessToken}` };

    const [orders, fills, pairs] = await Promise.all([
      fetchBrokerJson(`${baseUrl}/order/list`, { method: 'GET', headers }).catch(() => []),
      fetchBrokerJson(`${baseUrl}/fill/list`, { method: 'GET', headers }).catch(() => []),
      fetchBrokerJson(`${baseUrl}/fillPair/list`, { method: 'GET', headers }).catch(() => []),
    ]);

    const acctOrders = new Map();
    for (const o of Array.isArray(orders) ? orders : []) {
      if (String(o.accountId) === String(externalAccountId)) {
        acctOrders.set(o.id, o);
      }
    }

    const contractCache = new Map();
    const resolveSymbol = async (contractId) => {
      if (!contractId) return 'FUT';
      if (contractCache.has(contractId)) return contractCache.get(contractId);
      try {
        const item = await fetchBrokerJson(`${baseUrl}/contract/item?id=${encodeURIComponent(contractId)}`, {
          method: 'GET',
          headers,
        });
        const name = item?.name || `CON-${contractId}`;
        contractCache.set(contractId, name);
        return name;
      } catch {
        return `CON-${contractId}`;
      }
    };

    const acctFills = (Array.isArray(fills) ? fills : []).filter((f) => acctOrders.has(f.orderId));
    const fillById = new Map(acctFills.map((f) => [f.id, f]));
    const fromTs = fromIso ? new Date(fromIso).getTime() : 0;

    // Prefer paired round-trips from fillPair when Tradovate provides them
    const closedTrades = [];
    const pairedFillIds = new Set();

    for (const pair of Array.isArray(pairs) ? pairs : []) {
      const buyFill = fillById.get(pair.buyFillId);
      const sellFill = fillById.get(pair.sellFillId);
      if (!buyFill || !sellFill) continue;

      pairedFillIds.add(buyFill.id);
      pairedFillIds.add(sellFill.id);

      const buyTime = new Date(buyFill.timestamp).getTime();
      const sellTime = new Date(sellFill.timestamp).getTime();
      const entryIsBuy = buyTime <= sellTime;
      const entryFill = entryIsBuy ? buyFill : sellFill;
      const exitFill = entryIsBuy ? sellFill : buyFill;

      if (fromTs && new Date(exitFill.timestamp).getTime() < fromTs) continue;

      const symbol = await resolveSymbol(entryFill.contractId || exitFill.contractId);
      const qty = Number(pair.qty || entryFill.qty || 1);
      const buyPx = Number(pair.buyPrice ?? buyFill.price);
      const sellPx = Number(pair.sellPrice ?? sellFill.price);
      const entryPrice = entryIsBuy ? buyPx : sellPx;
      const exitPrice = entryIsBuy ? sellPx : buyPx;
      const pnl = Number.isFinite(Number(pair.pnl))
        ? Number(pair.pnl)
        : (sellPx - buyPx) * qty;

      closedTrades.push({
        externalTradeId: `tv_pair_${pair.id}`,
        symbol,
        direction: entryIsBuy ? 'Long' : 'Short',
        openedAt: entryFill.timestamp,
        closedAt: exitFill.timestamp,
        entryPrice,
        exitPrice,
        quantity: qty,
        pnl: Number(pnl.toFixed(2)),
        commission: Number(((buyFill.fee || 0) + (sellFill.fee || 0)).toFixed(2)),
      });
    }

    const executions = [];
    for (const f of acctFills) {
      if (pairedFillIds.has(f.id)) continue;
      if (fromTs && new Date(f.timestamp).getTime() < fromTs) continue;
      const symbol = await resolveSymbol(f.contractId);
      executions.push({
        externalFillId: `tv_fill_${f.id}`,
        orderId: String(f.orderId),
        symbol,
        side: String(f.action || '').toLowerCase() === 'sell' ? 'SELL' : 'BUY',
        quantity: Number(f.qty || 1),
        price: Number(f.price || 0),
        commission: Number(f.fee || 0),
        realizedPnl: null,
        timestamp: new Date(f.timestamp).toISOString(),
      });
    }

    return {
      executions,
      closedTrades,
      highWaterMark: new Date().toISOString(),
    };
  },
};
