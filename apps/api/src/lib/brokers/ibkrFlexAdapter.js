// ============================================================================
// Interactive Brokers (IBKR) Activity Flex Web Service Adapter
// Uses official SendRequest / GetStatement HTTPS XML endpoints.
// ============================================================================

import {
  BrokerAdapterError,
  assertAllowedBrokerUrl,
  fetchBrokerText,
} from './baseAdapter.js';

const FLEX_BASE = 'https://ndcdyn.interactivebrokers.com/AccountManagement/FlexWebService';
const ALLOWED_IBKR_HOSTS = ['interactivebrokers.com'];

function decodeXmlEntities(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

export function extractTagValue(xml, tagName) {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)</${tagName}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1].trim()) : '';
}

export function parseXmlAttributes(attrText) {
  const out = {};
  const re = /([a-zA-Z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(attrText)) !== null) {
    out[m[1]] = decodeXmlEntities(m[2]);
  }
  return out;
}

export function extractXmlElements(xml, tagName) {
  const out = [];
  const re = new RegExp(`<${tagName}\\b([^>]*?)(?:\\/>|>[\\s\\S]*?<\\/${tagName}>)`, 'gi');
  let m;
  while ((m = re.exec(xml)) !== null) {
    out.push(parseXmlAttributes(m[1]));
  }
  return out;
}

export function parseIbkrDateTime(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;

  // Format: YYYYMMDD;HHMMSS or YYYYMMDD;HH:MM:SS or YYYY-MM-DD HH:MM:SS
  const compact = s.match(/^(\d{4})(\d{2})(\d{2})[;T ](\d{2}):?(\d{2}):?(\d{2})$/);
  if (compact) {
    const [, y, m, d, hh, mm, ss] = compact;
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}.000Z`;
  }
  const dateOnly = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    return `${y}-${m}-${d}T00:00:00.000Z`;
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

async function fetchFlexStatementXml(credentials) {
  const token = String(credentials?.flexToken || '').trim();
  const queryId = String(credentials?.queryId || '').trim();
  if (!token || !queryId) {
    throw new BrokerAdapterError(
      'MISSING_CREDENTIALS',
      'IBKR Flex Token and Activity Flex Query ID are required.'
    );
  }

  const base = assertAllowedBrokerUrl(FLEX_BASE, ALLOWED_IBKR_HOSTS);
  const sendUrl = `${base}/SendRequest?t=${encodeURIComponent(token)}&q=${encodeURIComponent(queryId)}&v=3`;
  const sendXml = await fetchBrokerText(sendUrl);

  const sendStatus = extractTagValue(sendXml, 'Status');
  if (sendStatus !== 'Success') {
    const errCode = extractTagValue(sendXml, 'ErrorCode');
    const errMsg = extractTagValue(sendXml, 'ErrorMessage') || 'IBKR Flex SendRequest failed.';
    const isAuth = errCode === '1012' || errCode === '1015' || errCode === '1013' || errCode === '1003';
    throw new BrokerAdapterError('IBKR_FLEX_ERROR', `${errMsg} (Code ${errCode || 'unknown'})`, {
      status: isAuth ? 401 : 400,
      isAuthError: isAuth,
    });
  }

  const referenceCode = extractTagValue(sendXml, 'ReferenceCode');
  const statementUrlBase = extractTagValue(sendXml, 'Url') || `${base}/GetStatement`;
  const safeGetBase = assertAllowedBrokerUrl(statementUrlBase, ALLOWED_IBKR_HOSTS);
  const getUrl = `${safeGetBase}?q=${encodeURIComponent(referenceCode)}&t=${encodeURIComponent(token)}&v=3`;

  // IBKR often returns 1019 ("Statement generation in progress") on the first call.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 1200 * attempt));
    }
    const stmtXml = await fetchBrokerText(getUrl);
    if (stmtXml.includes('<FlexQueryResponse') || stmtXml.includes('<FlexStatements')) {
      return stmtXml;
    }
    const status = extractTagValue(stmtXml, 'Status');
    const errCode = extractTagValue(stmtXml, 'ErrorCode');
    if (status === 'Warn' || errCode === '1019') {
      continue;
    }
    const errMsg = extractTagValue(stmtXml, 'ErrorMessage') || 'Unable to retrieve IBKR Flex statement.';
    throw new BrokerAdapterError('IBKR_STATEMENT_ERROR', errMsg, { status: 400 });
  }

  throw new BrokerAdapterError(
    'IBKR_GENERATING',
    'IBKR Flex statement is still generating. Try again in a moment.',
    { status: 503 }
  );
}

export function parseIbkrFlexXml(xml) {
  const statements = extractXmlElements(xml, 'FlexStatement');
  const acctInfos = extractXmlElements(xml, 'AccountInformation');
  const eqSummaries = extractXmlElements(xml, 'EquitySummaryByReportDateInBase');

  const discoveredMap = new Map();
  for (const st of statements) {
    if (!st.accountId) continue;
    discoveredMap.set(st.accountId, {
      externalAccountId: st.accountId,
      externalAccountName: `IBKR ${st.accountId}`,
      accountType: st.accountId.startsWith('DU') || st.accountId.startsWith('DF') ? 'Demo' : 'Live',
      balance: 0,
      currency: 'USD',
    });
  }
  for (const info of acctInfos) {
    const id = info.accountId;
    if (!id) continue;
    const prev = discoveredMap.get(id) || {
      externalAccountId: id,
      externalAccountName: info.acctAlias || `IBKR ${id}`,
      accountType: id.startsWith('DU') || id.startsWith('DF') ? 'Demo' : 'Live',
      balance: 0,
      currency: 'USD',
    };
    if (info.acctAlias) prev.externalAccountName = info.acctAlias;
    if (info.currency && ['USD', 'EUR', 'GBP', 'INR'].includes(info.currency)) {
      prev.currency = info.currency;
    }
    discoveredMap.set(id, prev);
  }
  for (const eq of eqSummaries) {
    const id = eq.accountId;
    if (!id || !discoveredMap.has(id)) continue;
    const total = Number(eq.total || eq.cash || 0);
    if (Number.isFinite(total) && total > 0) {
      discoveredMap.get(id).balance = total;
    }
  }

  const rawTrades = [
    ...extractXmlElements(xml, 'Trade'),
    ...extractXmlElements(xml, 'TradeConfirm'),
  ];

  const executionsByAccount = new Map();
  for (const t of rawTrades) {
    const accountId = t.accountId;
    if (!accountId) continue;
    const symbol = (t.underlyingSymbol || t.symbol || '').trim();
    const rawSide = String(t.buySell || '').toUpperCase();
    const side = rawSide.startsWith('SELL') || rawSide === 'S' ? 'SELL' : rawSide.startsWith('BUY') || rawSide === 'B' ? 'BUY' : null;
    const quantity = Math.abs(Number(t.quantity || 0));
    const price = Number(t.tradePrice || t.price || 0);
    const commission = Math.abs(Number(t.ibCommission || t.commission || 0));
    const pnl = t.fifoPnlRealized !== undefined && t.fifoPnlRealized !== '' ? Number(t.fifoPnlRealized) : null;
    const timestamp = parseIbkrDateTime(t.dateTime || t.tradeDate || t.orderTime);
    const fillId = t.ibExecID || t.tradeID || t.execID;

    if (!symbol || !side || quantity <= 0 || !Number.isFinite(price) || !timestamp || !fillId) {
      continue;
    }

    if (!executionsByAccount.has(accountId)) {
      executionsByAccount.set(accountId, []);
    }
    executionsByAccount.get(accountId).push({
      externalFillId: `ibkr_${fillId}`,
      orderId: t.ibOrderID ? String(t.ibOrderID) : null,
      symbol,
      side,
      quantity,
      price,
      commission,
      realizedPnl: Number.isFinite(pnl) ? pnl : null,
      timestamp,
      openClose: String(t.openCloseIndicator || '').toUpperCase(),
      multiplier: Number(t.multiplier || 1) || 1,
    });
  }

  return {
    accounts: [...discoveredMap.values()],
    executionsByAccount,
  };
}

export const ibkrFlexAdapter = {
  id: 'ibkr_flex',

  async testAndDiscover(credentials) {
    const xml = await fetchFlexStatementXml(credentials);
    const { accounts } = parseIbkrFlexXml(xml);
    if (accounts.length === 0) {
      throw new BrokerAdapterError(
        'NO_ACCOUNTS',
        'Flex statement succeeded, but no AccountId was found. Include Account Information or Trades sections in your Flex Query.'
      );
    }
    return {
      accounts,
      providerMeta: { queryId: String(credentials.queryId).trim() },
    };
  },

  async fetchActivity({ credentials, externalAccountId, fromIso }) {
    const xml = await fetchFlexStatementXml(credentials);
    const { executionsByAccount } = parseIbkrFlexXml(xml);
    const allExecutions = executionsByAccount.get(externalAccountId) || [];
    const fromTs = fromIso ? new Date(fromIso).getTime() : 0;

    const filtered = allExecutions.filter((e) => {
      if (!fromTs) return true;
      return new Date(e.timestamp).getTime() >= fromTs;
    });

    return {
      executions: filtered,
      closedTrades: [],
      highWaterMark: new Date().toISOString(),
    };
  },
};
