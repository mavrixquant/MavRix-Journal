// ============================================================================
// Charles Schwab / thinkorswim Individual Trader API Adapter (OAuth2 REST)
// ============================================================================

import { BrokerAdapterError, assertAllowedBrokerUrl, fetchBrokerJson } from './baseAdapter.js';

const SCHWAB_TRADER_BASE = 'https://api.schwabapi.com/trader/v1';
const ALLOWED_DOMAINS = ['schwabapi.com'];

export const schwabAdapter = {
  id: 'schwab',

  async testAndDiscover(credentials) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('MISSING_TOKEN', 'Authorize with Charles Schwab OAuth or paste your Trader API access token.');
    }

    const baseUrl = assertAllowedBrokerUrl(SCHWAB_TRADER_BASE, ALLOWED_DOMAINS);
    const accountsJson = await fetchBrokerJson(`${baseUrl}/accounts?fields=positions`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });

    const list = Array.isArray(accountsJson) ? accountsJson : [];
    const accounts = list
      .map((entry) => entry?.securitiesAccount || entry)
      .filter((a) => a && a.accountNumber)
      .map((a) => ({
        externalAccountId: String(a.accountNumber),
        externalAccountName: `Schwab ${a.type || 'Account'} ••••${String(a.accountNumber).slice(-4)}`,
        accountType: 'Live',
        balance: Number(a.currentBalances?.liquidationValue ?? a.initialBalances?.liquidationValue ?? 0) || 0,
        currency: 'USD',
      }));

    if (accounts.length === 0) {
      throw new BrokerAdapterError('NO_ACCOUNTS', 'Schwab token authenticated, but no brokerage accounts were returned.');
    }

    return {
      accounts,
      providerMeta: {
        accountCount: accounts.length,
      },
    };
  },

  async fetchActivity({ credentials, externalAccountId, fromIso, toIso }) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('AUTH_FAILED', 'Missing Schwab access token.', { isAuthError: true, status: 401 });
    }

    const baseUrl = assertAllowedBrokerUrl(SCHWAB_TRADER_BASE, ALLOWED_DOMAINS);
    const nums = await fetchBrokerJson(`${baseUrl}/accounts/accountNumbers`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
    });
    const matched = (Array.isArray(nums) ? nums : []).find(
      (n) => String(n.accountNumber) === String(externalAccountId) || String(n.hashValue) === String(externalAccountId)
    );
    const acctHash = matched?.hashValue || externalAccountId;

    const startDate = encodeURIComponent(new Date(fromIso || Date.now() - 30 * 86_400_000).toISOString());
    const endDate = encodeURIComponent(new Date(toIso || Date.now()).toISOString());
    const txJson = await fetchBrokerJson(
      `${baseUrl}/accounts/${encodeURIComponent(acctHash)}/transactions?startDate=${startDate}&endDate=${endDate}&types=TRADE`,
      {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    const txs = Array.isArray(txJson) ? txJson : [];
    const executions = [];

    for (const tx of txs) {
      const items = Array.isArray(tx?.transferItems) ? tx.transferItems : [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const inst = item?.instrument || {};
        if (!inst.symbol || inst.assetType === 'CURRENCY') continue;
        const amount = Number(item.amount || 0);
        const price = Number(item.price || 0);
        if (!amount || !Number.isFinite(price) || price <= 0) continue;

        executions.push({
          externalFillId: `schwab_${tx.activityId || tx.time}_${i}`,
          symbol: String(inst.underlyingSymbol || inst.symbol).toUpperCase().replace(/\s+/g, ''),
          side: amount > 0 ? 'BUY' : 'SELL',
          quantity: Math.abs(amount),
          price,
          commission: Math.abs(Number(item.feeType === 'COMMISSION' ? item.cost : 0)),
          multiplier: inst.assetType === 'OPTION' ? Number(inst.multiplier || 100) : 1,
          realizedPnl: null,
          timestamp: tx.tradeDate || tx.time || new Date().toISOString(),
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
