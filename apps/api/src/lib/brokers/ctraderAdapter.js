// ============================================================================
// Spotware cTrader Open API Adapter (OAuth2 + Accounts/Deals REST)
// Supports FTMO, Pepperstone, FundedNext, IC Markets cTrader accounts.
// ============================================================================

import { BrokerAdapterError, assertAllowedBrokerUrl, fetchBrokerJson } from './baseAdapter.js';

const CTRADER_BASE = 'https://api.spotware.com';
const ALLOWED_DOMAINS = ['spotware.com', 'ctrader.com'];

export const ctraderAdapter = {
  id: 'ctrader',

  async testAndDiscover(credentials) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('MISSING_TOKEN', 'Authorize with cTrader OAuth or paste your Spotware access token.');
    }

    const baseUrl = assertAllowedBrokerUrl(CTRADER_BASE, ALLOWED_DOMAINS);
    const json = await fetchBrokerJson(`${baseUrl}/connect/tradingaccounts?access_token=${encodeURIComponent(token)}`, {
      method: 'GET',
    });

    const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
    const accounts = list
      .filter((a) => a && (a.accountId || a.ctidTraderAccountId || a.accountNumber))
      .map((a) => {
        const id = String(a.ctidTraderAccountId || a.accountId || a.accountNumber);
        const isLive = Boolean(a.live);
        return {
          externalAccountId: id,
          externalAccountName: `${a.brokerTitle || 'cTrader'} #${a.accountNumber || id}`,
          accountType: isLive ? 'Live' : 'Demo',
          balance: Number(a.balance || 0) / (a.moneyDigits ? 10 ** Number(a.moneyDigits) : 100),
          currency: String(a.depositCurrency || 'USD').toUpperCase(),
        };
      });

    if (accounts.length === 0) {
      throw new BrokerAdapterError('NO_ACCOUNTS', 'cTrader token validated, but no trading accounts were linked.');
    }

    return {
      accounts,
      providerMeta: {
        environment: credentials?.environment === 'live' ? 'live' : 'demo',
        accountCount: accounts.length,
      },
    };
  },

  async fetchActivity({ credentials, externalAccountId, fromIso, toIso }) {
    const token = String(credentials?.accessToken || '').trim();
    if (!token) {
      throw new BrokerAdapterError('AUTH_FAILED', 'Missing cTrader access token.', { isAuthError: true, status: 401 });
    }

    const baseUrl = assertAllowedBrokerUrl(CTRADER_BASE, ALLOWED_DOMAINS);
    const fromMs = new Date(fromIso || Date.now() - 30 * 86_400_000).getTime();
    const toMs = new Date(toIso || Date.now()).getTime();

    const json = await fetchBrokerJson(
      `${baseUrl}/connect/tradingaccounts/${encodeURIComponent(externalAccountId)}/deals?access_token=${encodeURIComponent(token)}&from=${fromMs}&to=${toMs}`,
      { method: 'GET' }
    );

    const deals = Array.isArray(json?.data) ? json.data : [];
    const closedTrades = [];
    const executions = [];

    for (const d of deals) {
      if (!d) continue;
      if (d.closePositionDetail && Number.isFinite(Number(d.closePositionDetail.grossProfit))) {
        const div = d.moneyDigits ? 10 ** Number(d.moneyDigits) : 100;
        const gross = Number(d.closePositionDetail.grossProfit || 0) / div;
        const comm = Math.abs(Number(d.closePositionDetail.commission || 0)) / div;
        const swap = Number(d.closePositionDetail.swap || 0) / div;
        closedTrades.push({
          externalTradeId: `ctrader_${d.dealId || d.positionId}`,
          symbol: String(d.symbolName || d.symbol || 'FX').toUpperCase(),
          direction: String(d.tradeSide || '').toUpperCase() === 'SELL' ? 'Short' : 'Long',
          openedAt: d.createTimestamp ? new Date(Number(d.createTimestamp)).toISOString() : undefined,
          closedAt: d.executionTimestamp ? new Date(Number(d.executionTimestamp)).toISOString() : undefined,
          entryPrice: Number(d.closePositionDetail.entryPrice || d.executionPrice || 0),
          exitPrice: Number(d.executionPrice || 0),
          quantity: Number(d.filledVolume || d.volume || 1) / 100,
          pnl: Number((gross + swap - comm).toFixed(2)),
          commission: comm,
        });
      } else if (Number(d.executionPrice) > 0 && Number(d.filledVolume || d.volume) > 0) {
        executions.push({
          externalFillId: `ctrader_${d.dealId}`,
          symbol: String(d.symbolName || d.symbol || 'FX').toUpperCase(),
          side: String(d.tradeSide || '').toUpperCase() === 'SELL' ? 'SELL' : 'BUY',
          quantity: Number(d.filledVolume || d.volume) / 100,
          price: Number(d.executionPrice),
          commission: Math.abs(Number(d.commission || 0)) / 100,
          multiplier: 1,
          realizedPnl: null,
          timestamp: d.executionTimestamp
            ? new Date(Number(d.executionTimestamp)).toISOString()
            : new Date().toISOString(),
        });
      }
    }

    return {
      executions,
      closedTrades,
      highWaterMark: toIso || new Date().toISOString(),
    };
  },
};
