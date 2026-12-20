// ============================================================================
// tastytrade Open API Adapter (OAuth2 / Session Token REST)
// ============================================================================

import { BrokerAdapterError, assertAllowedBrokerUrl, fetchBrokerJson } from './baseAdapter.js';

const HOSTS = {
  live: 'https://api.tastyworks.com',
  sandbox: 'https://api.cert.tastyworks.com',
};
const ALLOWED_DOMAINS = ['tastyworks.com', 'tastytrade.com'];

function resolveBaseUrl(environment) {
  return assertAllowedBrokerUrl(environment === 'sandbox' ? HOSTS.sandbox : HOSTS.live, ALLOWED_DOMAINS);
}

export const tastytradeAdapter = {
  id: 'tastytrade',

  async testAndDiscover(credentials) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('MISSING_TOKEN', 'Authorize with tastytrade OAuth or paste your session token.');
    }

    const baseUrl = resolveBaseUrl(credentials?.environment);
    const json = await fetchBrokerJson(`${baseUrl}/customers/me/accounts`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    const items = Array.isArray(json?.data?.items) ? json.data.items : [];
    const accounts = items
      .map((entry) => entry?.account || entry)
      .filter((a) => a && a['account-number'])
      .map((a) => ({
        externalAccountId: String(a['account-number']),
        externalAccountName: `tastytrade ${a['account-type-name'] || ''} (${a['account-number']})`.trim(),
        accountType: credentials?.environment === 'sandbox' ? 'Demo' : 'Live',
        balance: Number(a['net-liquidating-value'] || 0) || 0,
        currency: 'USD',
      }));

    if (accounts.length === 0) {
      throw new BrokerAdapterError('NO_ACCOUNTS', 'tastytrade authenticated, but no accounts were returned.');
    }

    return {
      accounts,
      providerMeta: {
        environment: credentials?.environment === 'sandbox' ? 'sandbox' : 'live',
        accountCount: accounts.length,
      },
    };
  },

  async fetchActivity({ credentials, externalAccountId, fromIso, toIso }) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('AUTH_FAILED', 'Missing tastytrade token.', { isAuthError: true, status: 401 });
    }

    const baseUrl = resolveBaseUrl(credentials?.environment);
    const startDate = encodeURIComponent(new Date(fromIso || Date.now() - 30 * 86_400_000).toISOString().slice(0, 10));
    const endDate = encodeURIComponent(new Date(toIso || Date.now()).toISOString().slice(0, 10));

    const json = await fetchBrokerJson(
      `${baseUrl}/accounts/${encodeURIComponent(externalAccountId)}/transactions?start-date=${startDate}&end-date=${endDate}&type=Trade`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const txs = Array.isArray(json?.data?.items) ? json.data.items : [];
    const executions = [];

    for (const tx of txs) {
      const symbol = String(tx['underlying-symbol'] || tx.symbol || '').trim();
      const qty = Number(tx.quantity || 0);
      const price = Number(tx.price || 0);
      if (!symbol || !qty || !Number.isFinite(price) || price <= 0) continue;
      const action = String(tx.action || '').toUpperCase();
      const side = action.includes('SELL') ? 'SELL' : 'BUY';
      const isOption = String(tx['instrument-type'] || '').toLowerCase().includes('option');

      executions.push({
        externalFillId: `tasty_${tx.id}`,
        symbol: symbol.toUpperCase(),
        side,
        quantity: Math.abs(qty),
        price,
        commission: Math.abs(Number(tx.commission || 0)) + Math.abs(Number(tx['regulatory-fees'] || 0)),
        multiplier: isOption ? 100 : Number(tx['multiplier'] || 1) || 1,
        realizedPnl: null,
        timestamp: tx['executed-at'] || tx['transaction-date'] || new Date().toISOString(),
      });
    }

    return {
      executions,
      closedTrades: [],
      highWaterMark: toIso || new Date().toISOString(),
    };
  },
};
