// ============================================================================
// ProjectX / TopstepX Gateway API Adapter
// Docs reference: api.topstepx.com & ProjectX Gateway v1 endpoints.
// ============================================================================

import {
  BrokerAdapterError,
  assertAllowedBrokerUrl,
  fetchBrokerJson,
} from './baseAdapter.js';

const ALLOWED_PROJECTX_HOSTS = ['topstepx.com', 'projectx.com'];

function normalizeBaseUrl(credentials) {
  const candidate = credentials?.baseUrl || 'https://api.topstepx.com';
  return assertAllowedBrokerUrl(candidate, ALLOWED_PROJECTX_HOSTS);
}

function normalizeSymbolFromContractId(contractId) {
  if (!contractId) return 'FUT';
  const raw = String(contractId);
  // Format often looks like CON.F.US.MNQ.H26 -> MNQ
  const parts = raw.split('.');
  if (parts.length >= 4 && parts[0] === 'CON') {
    return parts[3];
  }
  return raw.slice(0, 16);
}

async function authenticateProjectX(credentials) {
  const baseUrl = normalizeBaseUrl(credentials);
  const userName = String(credentials?.userName || '').trim();
  const apiKey = String(credentials?.apiKey || '').trim();

  if (!userName || !apiKey) {
    throw new BrokerAdapterError(
      'MISSING_CREDENTIALS',
      'ProjectX username and API key are required.'
    );
  }

  const res = await fetchBrokerJson(`${baseUrl}/api/Auth/loginKey`, {
    method: 'POST',
    body: JSON.stringify({ userName, apiKey }),
  });

  if (!res?.success || !res?.token) {
    const code = res?.errorCode ?? 'AUTH_FAILED';
    throw new BrokerAdapterError(
      'AUTH_FAILED',
      res?.errorMessage || `ProjectX authentication failed (errorCode ${code}).`,
      { status: 401, isAuthError: true }
    );
  }

  return { baseUrl, token: res.token };
}

function classifyAccountType(acct) {
  const name = String(acct?.name || '').toLowerCase();
  if (acct?.simulated === true) return 'Demo';
  if (name.includes('combine') || name.includes('eval') || name.includes('practice') || name.includes('sim')) {
    return 'Demo';
  }
  return 'Live';
}

export const projectxAdapter = {
  id: 'projectx',

  async testAndDiscover(credentials) {
    const { baseUrl, token } = await authenticateProjectX(credentials);
    const res = await fetchBrokerJson(`${baseUrl}/api/Account/search`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ onlyActiveAccounts: false }),
    });

    if (!res?.success) {
      throw new BrokerAdapterError(
        'DISCOVERY_FAILED',
        res?.errorMessage || 'Failed to discover ProjectX accounts.'
      );
    }

    const rawAccounts = Array.isArray(res.accounts) ? res.accounts : [];
    const accounts = rawAccounts.map((a) => ({
      externalAccountId: String(a.id),
      externalAccountName: String(a.name || `Account ${a.id}`),
      accountType: classifyAccountType(a),
      balance: Number.isFinite(Number(a.balance)) ? Math.max(0, Number(a.balance)) : 0,
      currency: 'USD',
      canTrade: a.canTrade !== false,
      isVisible: a.isVisible !== false,
    }));

    return {
      accounts,
      providerMeta: { baseUrl, userName: String(credentials.userName).trim() },
    };
  },

  async fetchActivity({ credentials, externalAccountId, fromIso, toIso }) {
    const { baseUrl, token } = await authenticateProjectX(credentials);
    const numericId = Number(externalAccountId);
    const accountId = Number.isFinite(numericId) ? numericId : externalAccountId;

    const tradeRes = await fetchBrokerJson(`${baseUrl}/api/Trade/search`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        accountId,
        startTimestamp: fromIso,
        endTimestamp: toIso,
      }),
    });

    if (!tradeRes?.success) {
      throw new BrokerAdapterError(
        'FETCH_FAILED',
        tradeRes?.errorMessage || 'Failed to fetch ProjectX trade activity.'
      );
    }

    const rawTrades = Array.isArray(tradeRes.trades) ? tradeRes.trades : [];
    const contractMap = new Map();

    // Optionally resolve clean contract symbols if unique contracts <= 20
    const uniqueContracts = [...new Set(rawTrades.map((t) => t.contractId).filter(Boolean))].slice(0, 20);
    await Promise.all(
      uniqueContracts.map(async (cid) => {
        try {
          const cRes = await fetchBrokerJson(`${baseUrl}/api/Contract/searchById`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({ contractId: cid }),
          });
          const sym = cRes?.contract?.name || cRes?.contract?.symbolId;
          if (sym) contractMap.set(cid, String(sym));
        } catch {
          // Ignore single contract lookup failure; fallback parses contractId string.
        }
      })
    );

    const executions = [];
    for (const t of rawTrades) {
      if (t.voided) continue;
      const side = Number(t.side) === 1 ? 'SELL' : 'BUY';
      const symbol = contractMap.get(t.contractId) || normalizeSymbolFromContractId(t.contractId);
      const quantity = Number(t.size) || 0;
      const price = Number(t.price);
      const fees = Number.isFinite(Number(t.fees)) ? Number(t.fees) : 0;
      const hasRealized = t.profitAndLoss !== null && t.profitAndLoss !== undefined;
      const pnl = hasRealized ? Number(t.profitAndLoss) : null;

      if (!Number.isFinite(price) || quantity <= 0 || !t.creationTimestamp) continue;

      executions.push({
        externalFillId: `px_${t.id}`,
        orderId: t.orderId ? String(t.orderId) : null,
        symbol,
        side,
        quantity,
        price,
        commission: fees,
        realizedPnl: pnl,
        timestamp: new Date(t.creationTimestamp).toISOString(),
        isClosedEvent: hasRealized,
      });
    }

    return {
      executions,
      closedTrades: [],
      highWaterMark: toIso,
    };
  },
};
