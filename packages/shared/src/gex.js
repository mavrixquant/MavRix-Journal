// ============================================================================
// GEX — symbols, pipeline defaults/config, JSON → TradingView conversion.
// ============================================================================

export const GEX_SYMBOLS = [
  'NQ',
  'ES',
  'SPX',
  'NDX',
  'SPY',
  'QQQ',
  'IWM',
  'DIA',
  'VIX',
  'NVDA',
  'AAPL',
  'TSLA',
];

export const DEFAULT_GEX_SYMBOLS_ENABLED = Object.freeze([
  'NQ',
  'ES',
  'SPX',
  'NDX',
  'SPY',
  'QQQ',
]);

export const GEX_SYMBOL_META = {
  NQ: {
    id: 'NQ',
    label: 'NQ',
    fullName: 'Nasdaq 100 Futures',
    assetClass: 'Futures (NDX Proxy)',
    color: '#4C8BF5',
    cboeTicker: '_NDX',
    yahooTicker: '^NDX',
    futuresYahoo: 'NQ=F',
    coreDefault: true,
    notes: 'Derived from CBOE _NDX delayed chain scaled to NQ=F live basis.',
  },
  ES: {
    id: 'ES',
    label: 'ES',
    fullName: 'S&P 500 Futures',
    assetClass: 'Futures (SPX Proxy)',
    color: '#35C4A1',
    cboeTicker: '_SPX',
    yahooTicker: '^SPX',
    futuresYahoo: 'ES=F',
    coreDefault: true,
    notes: 'Derived from CBOE _SPX delayed chain scaled to ES=F live basis.',
  },
  SPX: {
    id: 'SPX',
    label: 'SPX',
    fullName: 'S&P 500 Index',
    assetClass: 'Index',
    color: '#18D49E',
    cboeTicker: '_SPX',
    yahooTicker: '^SPX',
    futuresYahoo: null,
    coreDefault: true,
    notes: 'Direct CBOE _SPX index & SPXW weekly options chain.',
  },
  NDX: {
    id: 'NDX',
    label: 'NDX',
    fullName: 'Nasdaq 100 Index',
    assetClass: 'Index',
    color: '#60A5FA',
    cboeTicker: '_NDX',
    yahooTicker: '^NDX',
    futuresYahoo: null,
    coreDefault: true,
    notes: 'Direct CBOE _NDX index & NDXP weekly options chain.',
  },
  SPY: {
    id: 'SPY',
    label: 'SPY',
    fullName: 'SPDR S&P 500 ETF',
    assetClass: 'ETF',
    color: '#E4B45A',
    cboeTicker: 'SPY',
    yahooTicker: 'SPY',
    futuresYahoo: null,
    coreDefault: true,
    notes: 'High-liquidity S&P 500 ETF 0DTE & monthly dealer positioning.',
  },
  QQQ: {
    id: 'QQQ',
    label: 'QQQ',
    fullName: 'Invesco QQQ Trust',
    assetClass: 'ETF',
    color: '#A78BFA',
    cboeTicker: 'QQQ',
    yahooTicker: 'QQQ',
    futuresYahoo: null,
    coreDefault: true,
    notes: 'High-liquidity Nasdaq 100 ETF options positioning.',
  },
  IWM: {
    id: 'IWM',
    label: 'IWM',
    fullName: 'Russell 2000 ETF',
    assetClass: 'ETF',
    color: '#F59E0B',
    cboeTicker: 'IWM',
    yahooTicker: 'IWM',
    futuresYahoo: null,
    coreDefault: false,
    notes: 'Small-cap breadth & Russell 2000 ETF options walls.',
  },
  DIA: {
    id: 'DIA',
    label: 'DIA',
    fullName: 'SPDR Dow Jones ETF',
    assetClass: 'ETF',
    color: '#38BDF8',
    cboeTicker: 'DIA',
    yahooTicker: 'DIA',
    futuresYahoo: null,
    coreDefault: false,
    notes: 'Dow Jones Industrial Average ETF gamma walls.',
  },
  VIX: {
    id: 'VIX',
    label: 'VIX',
    fullName: 'CBOE Volatility Index',
    assetClass: 'Volatility',
    color: '#F45866',
    cboeTicker: '_VIX',
    yahooTicker: '^VIX',
    futuresYahoo: null,
    coreDefault: false,
    notes: 'CBOE _VIX options chain for volatility call walls & hedging spikes.',
  },
  NVDA: {
    id: 'NVDA',
    label: 'NVDA',
    fullName: 'NVIDIA Corp.',
    assetClass: 'Mega-Cap Equity',
    color: '#22C55E',
    cboeTicker: 'NVDA',
    yahooTicker: 'NVDA',
    futuresYahoo: null,
    coreDefault: false,
    notes: 'Single-stock dealer gamma & unusual delayed options flow.',
  },
  AAPL: {
    id: 'AAPL',
    label: 'AAPL',
    fullName: 'Apple Inc.',
    assetClass: 'Mega-Cap Equity',
    color: '#94A3B8',
    cboeTicker: 'AAPL',
    yahooTicker: 'AAPL',
    futuresYahoo: null,
    coreDefault: false,
    notes: 'Single-stock dealer gamma & unusual delayed options flow.',
  },
  TSLA: {
    id: 'TSLA',
    label: 'TSLA',
    fullName: 'Tesla Inc.',
    assetClass: 'Mega-Cap Equity',
    color: '#FB7185',
    cboeTicker: 'TSLA',
    yahooTicker: 'TSLA',
    futuresYahoo: null,
    coreDefault: false,
    notes: 'High-beta single-stock gamma walls & short-DTE call/put flow.',
  },
};

export const DEFAULT_GEX_SYMBOL = 'NQ';

export const GEX_DEFAULT_TIMEZONE = 'America/New_York';

export const GEX_TYPES = Object.freeze(['BL', 'GEX', 'OTHER']);

export const DEFAULT_GEX_CONFIG = Object.freeze({
  syncEnabled: true,
  intervalMinutes: 15,
  marketHoursOnly: false,
  maxDteDays: 45,
  strikeBandPct: 15,
  retentionDays: 365,
  enabledSymbols: [...DEFAULT_GEX_SYMBOLS_ENABLED],
});

export function normalizeGexConfig(raw = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};

  const intervalNum = Number(src.intervalMinutes);
  const intervalMinutes = Number.isFinite(intervalNum)
    ? Math.min(120, Math.max(5, Math.round(intervalNum)))
    : DEFAULT_GEX_CONFIG.intervalMinutes;

  const dteNum = Number(src.maxDteDays);
  const maxDteDays = Number.isFinite(dteNum)
    ? Math.min(90, Math.max(7, Math.round(dteNum)))
    : DEFAULT_GEX_CONFIG.maxDteDays;

  const bandNum = Number(src.strikeBandPct);
  const strikeBandPct = Number.isFinite(bandNum)
    ? Math.min(30, Math.max(5, Math.round(bandNum)))
    : DEFAULT_GEX_CONFIG.strikeBandPct;

  const retNum = Number(src.retentionDays);
  const retentionDays =
    Number.isFinite(retNum) && retNum === 0
      ? 0
      : Number.isFinite(retNum)
        ? Math.min(3650, Math.max(7, Math.round(retNum)))
        : DEFAULT_GEX_CONFIG.retentionDays;

  const rawSymbols = Array.isArray(src.enabledSymbols)
    ? src.enabledSymbols
        .map((s) => String(s || '').trim().toUpperCase())
        .filter((s, i, arr) => GEX_SYMBOLS.includes(s) && arr.indexOf(s) === i)
    : [];

  const enabledSymbols =
    rawSymbols.length > 0 ? rawSymbols : [...DEFAULT_GEX_SYMBOLS_ENABLED];

  return {
    syncEnabled:
      typeof src.syncEnabled === 'boolean'
        ? src.syncEnabled
        : DEFAULT_GEX_CONFIG.syncEnabled,
    intervalMinutes,
    marketHoursOnly:
      typeof src.marketHoursOnly === 'boolean'
        ? src.marketHoursOnly
        : DEFAULT_GEX_CONFIG.marketHoursOnly,
    maxDteDays,
    strikeBandPct,
    retentionDays,
    enabledSymbols,
  };
}

// Public TradingView script URL for the MavRix GEX indicator. Rendered on
// the GEX Levels page as a quick-access "open in new tab" link.
export const GEX_TRADINGVIEW_URL =
  'https://www.tradingview.com/script/NtvxwL0Q-MavRix-GEX/';


export function classifyGexLevel(item) {
  const name = String(item?.Name ?? '').toUpperCase();
  if (name.includes('BL')) return 'BL';
  if (name.includes('GEX')) return 'GEX';

  const text = String(item?.TextMsg ?? '').trim();
  const first = text.split(/\s+/)[0];
  return first ? first.toUpperCase() : 'OTHER';
}


export function cleanGexLabel(text) {
  return String(text ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/;/g, ',')
    .replace(/\|/g, '-')
    .replace(/\s*\/\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .trim();
}


export function normalizeGexNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return String(n);
}


export function serializeGexLevels(levels) {
  return levels
    .map((l) => `${l.type}|${l.price}|${l.label}`)
    .join(';');
}

export function parseGexString(str) {
  const levels = [];
  const malformed = [];
  const raw = String(str ?? '').trim();
  if (!raw) return { levels, malformed };

  const records = raw.split(';');
  for (const rec of records) {
    const trimmed = rec.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('|');
    if (parts.length !== 3) {
      malformed.push(trimmed);
      continue;
    }
    const [type, priceStr, label] = parts;
    const price = Number(priceStr);
    if (!type || !Number.isFinite(price) || !label) {
      malformed.push(trimmed);
      continue;
    }
    levels.push({ type, price, label });
  }
  return { levels, malformed };
}


const DEFAULT_OPTIONS = Object.freeze({
  skipHidden: true,
  skipCredit: true,
});

export function convertGexJson(input, opts = {}) {
  const options = { ...DEFAULT_OPTIONS, ...opts };
  const errors = [];

  let data = input;
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) {
      return {
        ok: false,
        levels: [],
        converted: '',
        counts: { total: 0, bl: 0, gex: 0, other: 0 },
        errors: ['Input is empty.'],
      };
    }
    try {
      data = JSON.parse(trimmed);
    } catch (err) {
      return {
        ok: false,
        levels: [],
        converted: '',
        counts: { total: 0, bl: 0, gex: 0, other: 0 },
        errors: [`Invalid JSON: ${err.message}`],
      };
    }
  }

  if (!Array.isArray(data)) {
    return {
      ok: false,
      levels: [],
      converted: '',
      counts: { total: 0, bl: 0, gex: 0, other: 0 },
      errors: ['Root JSON must be an array.'],
    };
  }

  const levels = [];

  for (const item of data) {
    if (!item || typeof item !== 'object') continue;
    if (options.skipHidden && item.ShowPrice === false) continue;
    if (
      options.skipCredit &&
      String(item.Name ?? '').toUpperCase().includes('CREDIT')
    ) {
      continue;
    }

    const priceStr = normalizeGexNumber(item.Y1);
    if (priceStr === null) continue;

    const price = Number(priceStr);
    const label = cleanGexLabel(item.TextMsg || item.Name || '');
    const type = classifyGexLevel(item);

    if (!label) continue;

    levels.push({ type, price, label });
  }

  if (levels.length === 0) {
    return {
      ok: false,
      levels: [],
      converted: '',
      counts: { total: 0, bl: 0, gex: 0, other: 0 },
      errors: ['No valid price levels found.'],
    };
  }

  const converted = serializeGexLevels(levels);
  const bl = levels.filter((l) => l.type === 'BL').length;
  const gex = levels.filter((l) => l.type === 'GEX').length;

  return {
    ok: true,
    levels,
    converted,
    counts: {
      total: levels.length,
      bl,
      gex,
      other: levels.length - bl - gex,
    },
    errors,
  };
}