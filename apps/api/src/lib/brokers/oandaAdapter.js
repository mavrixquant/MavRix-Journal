// ============================================================================
// OANDA v20 REST Adapter
// Connects to fxTrade (live) or fxPractice (practice) using OAuth or v20 token.
// ============================================================================

import { BrokerAdapterError, assertAllowedBrokerUrl, fetchBrokerJson } from './baseAdapter.js';

const OANDA_HOSTS = {
  live: 'https://api-fxtrade.oanda.com',
  practice: 'https://api-fxpractice.oanda.com',
};

const ALLOWED_DOMAINS = ['oanda.com'];

function resolveBaseUrl(environment) {
  const raw = environment === 'live' ? OANDA_HOSTS.live : OANDA_HOSTS.practice;
  return assertAllowedBrokerUrl(raw, ALLOWED_DOMAINS);
}

export const oandaAdapter = {
  id: 'oanda',

  async testAndDiscover(credentials) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('MISSING_TOKEN', 'Paste an OANDA v20 token or authorize via OAuth.');
    }
    const baseUrl = resolveBaseUrl(credentials?.environment);
    const listJson = await fetchBrokerJson(`${baseUrl}/v3/accounts`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    const summaries = Array.isArray(listJson?.accounts) ? listJson.accounts : [];
    const accounts = [];
    for (const item of summaries.slice(0, 15)) {
      const id = String(item?.id || '').trim();
      if (!id) continue;
      let detail;
      try {
        const res = await fetchBrokerJson(`${baseUrl}/v3/accounts/${encodeURIComponent(id)}/summary`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${token}` },
        });
        detail = res?.account || null;
      } catch {
        detail = null;
      }

      accounts.push({
        externalAccountId: id,
        externalAccountName: detail?.alias ? `OANDA ${detail.alias} (${id})` : `OANDA ${id}`,
        accountType: credentials?.environment === 'live' ? 'Live' : 'Demo',
        balance: Number(detail?.balance ?? 0) || 0,
        currency: String(detail?.currency || 'USD').toUpperCase(),
      });
    }

    if (accounts.length === 0) {
      throw new BrokerAdapterError('NO_ACCOUNTS', 'Authenticated with OANDA v20, but no accounts were returned.');
    }

    return {
      accounts,
      providerMeta: {
        environment: credentials?.environment === 'live' ? 'live' : 'practice',
        accountCount: accounts.length,
      },
    };
  },

  async fetchActivity({ credentials, externalAccountId, fromIso, toIso }) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('AUTH_FAILED', 'Missing OANDA access token.', { isAuthError: true, status: 401 });
    }
    const baseUrl = resolveBaseUrl(credentials?.environment);
    const fromParam = encodeURIComponent(new Date(fromIso || Date.now() - 30 * 86_400_000).toISOString());
    const toParam = encodeURIComponent(new Date(toIso || Date.now()).toISOString());
    const url = `${baseUrl}/v3/accounts/${encodeURIComponent(externalAccountId)}/transactions?from=${fromParam}&to=${toParam}&type=ORDER_FILL`;

    const rangeJson = await fetchBrokerJson(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    const pages = Array.isArray(rangeJson?.pages) ? rangeJson.pages : [];
    const executions = [];

    for (const pageUrl of pages.slice(0, 15)) {
      const safePageUrl = assertAllowedBrokerUrl(pageUrl, ALLOWED_DOMAINS);
      const pageJson = await fetchBrokerJson(safePageUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const txList = Array.isArray(pageJson?.transactions) ? pageJson.transactions : [];
      for (const tx of txList) {
        if (tx?.type !== 'ORDER_FILL') continue;
        const units = Number(tx.units || 0);
        if (!units || !Number.isFinite(units)) continue;
        const symbol = String(tx.instrument || '').replace(/_/g, '');
        const side = units > 0 ? 'BUY' : 'SELL';
        const price = Number(tx.fullPrice?.closeoutAsk || tx.price || 0);
        if (!Number.isFinite(price) || price <= 0) continue;

        executions.push({
          externalFillId: `oanda_${tx.id}`,
          symbol,
          side,
          quantity: Math.abs(units),
          price,
          commission: Math.abs(Number(tx.commission || 0)),
          multiplier: 1,
          realizedPnl: Number.isFinite(Number(tx.pl)) ? Number(tx.pl) : null,
          timestamp: tx.time || new Date().toISOString(),
        });
      }
    }

    return {
      executions,
      closedTrades: [],
      highWaterMark: toIso || new Date().toISOString(),
    };
  },
};
