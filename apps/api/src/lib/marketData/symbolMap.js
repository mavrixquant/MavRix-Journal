

// ============================================================================
// FREE DATA PROVIDER STRATEGY
// ============================================================================
// All core feeds work with ZERO API keys:
//   - Crypto:   Binance Public Data + Coinbase Exchange ('crypto'), Yahoo fallback
//   - Forex:    Biquote primary, Dukascopy (.bi5 multi-year) + AV + Yahoo fallback
//   - Metals:   Biquote primary, Dukascopy (.bi5 multi-year) + AV fallback
//   - Futures:  Yahoo Finance (NQ, MNQ, ES, MES, YM, MYM, GC, MGC, CL, MCL)
//   - Indices:  Yahoo Finance primary (^NDX, ^GSPC), Dukascopy (.bi5) fallback
//   - Equities: Yahoo Finance primary (SPY, QQQ, IWM, DIA, GLD, USO, NVDA, AAPL, TSLA, MSFT)
// Optional env-keyed upgrades (used only when keys are configured):
//   - Alpaca (ALPACA_API_KEY + ALPACA_API_SECRET) for US Equities/ETFs
//   - Twelve Data (TWELVE_DATA_API_KEY) for FX/Equities
// ============================================================================

import { isAlpacaConfigured } from './alpacaProvider.js';
import { isTwelveDataConfigured } from './twelveDataProvider.js';
import { DUKASCOPY_SYMBOL_MAP } from './dukascopyProvider.js';
import { STOOQ_SYMBOL_MAP } from './stooqProvider.js';

export const YAHOO_SYMBOL_MAP = {
  // Micro Futures (CME)
  MNQ: 'MNQ=F',
  MES: 'MES=F',
  MYM: 'MYM=F',
  MGC: 'MGC=F',
  MCL: 'MCL=F',

  // Regular Futures
  NQ: 'NQ=F',
  ES: 'ES=F',
  YM: 'YM=F',
  GC: 'GC=F',
  CL: 'CL=F',

  // Index CFDs
  US100: '^NDX',
  US500: '^GSPC',

  // US Equities & ETFs
  SPY:  'SPY',
  QQQ:  'QQQ',
  IWM:  'IWM',
  DIA:  'DIA',
  GLD:  'GLD',
  USO:  'USO',
  NVDA: 'NVDA',
  AAPL: 'AAPL',
  TSLA: 'TSLA',
  MSFT: 'MSFT',

  // Crypto fallback (60 days 1min via Yahoo)
  BTCUSD: 'BTC-USD',
  ETHUSD: 'ETH-USD',
  SOLUSD: 'SOL-USD',

  // Forex fallback
  EURUSD: 'EURUSD=X',
  GBPUSD: 'GBPUSD=X',
  USDJPY: 'USDJPY=X',
  AUDUSD: 'AUDUSD=X',
  USDCAD: 'USDCAD=X',
  USDCHF: 'USDCHF=X',
  NZDUSD: 'NZDUSD=X',
  EURGBP: 'EURGBP=X',
  EURJPY: 'EURJPY=X',
  GBPJPY: 'GBPJPY=X',
};

export const ALPHA_VANTAGE_SYMBOL_MAP = {
  EURUSD: 'EUR',
  GBPUSD: 'GBP',
  USDJPY: 'JPY',
  AUDUSD: 'AUD',
  USDCAD: 'CAD',
  USDCHF: 'CHF',
  NZDUSD: 'NZD',
  EURGBP: 'EUR/GBP',
  EURJPY: 'EUR/JPY',
  GBPJPY: 'GBP/JPY',

  XAUUSD: 'XAU',
  XAGUSD: 'XAG',
};

export const BIQUOTE_SYMBOL_MAP = {
  EURUSD: 'EURUSD',
  GBPUSD: 'GBPUSD',
  USDJPY: 'USDJPY',
  AUDUSD: 'AUDUSD',
  USDCAD: 'USDCAD',
  USDCHF: 'USDCHF',
  NZDUSD: 'NZDUSD',
  EURGBP: 'EURGBP',
  EURJPY: 'EURJPY',
  GBPJPY: 'GBPJPY',

  XAUUSD: 'XAUUSD',
  XAGUSD: 'XAGUSD',
};

export const TWELVE_DATA_SYMBOL_MAP = {
  EURUSD: 'EUR/USD',
  GBPUSD: 'GBP/USD',
  USDJPY: 'USD/JPY',
  AUDUSD: 'AUD/USD',
  USDCAD: 'USD/CAD',
  USDCHF: 'USD/CHF',
  NZDUSD: 'NZD/USD',
  EURGBP: 'EUR/GBP',
  EURJPY: 'EUR/JPY',
  GBPJPY: 'GBP/JPY',
  XAUUSD: 'XAU/USD',
  XAGUSD: 'XAG/USD',
  SPY:  'SPY',
  QQQ:  'QQQ',
  IWM:  'IWM',
  DIA:  'DIA',
  GLD:  'GLD',
  USO:  'USO',
  NVDA: 'NVDA',
  AAPL: 'AAPL',
  TSLA: 'TSLA',
  MSFT: 'MSFT',
};

export const SYMBOL_CATEGORIES = {
  futures: ['NQ', 'MNQ', 'ES', 'MES', 'YM', 'MYM', 'GC', 'MGC', 'CL', 'MCL'],
  forex: ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'NZDUSD', 'EURGBP', 'EURJPY', 'GBPJPY'],
  crypto: ['BTCUSD', 'ETHUSD', 'SOLUSD'],
  metals: ['XAUUSD', 'XAGUSD'],
  indices: ['US100', 'US500'],
  equities: ['SPY', 'QQQ', 'IWM', 'DIA', 'GLD', 'USO', 'NVDA', 'AAPL', 'TSLA', 'MSFT'],
};

// Resolve symbol with smart provider selection based on data needs
export function resolveSymbol(internalSymbol, provider = 'auto') {
  const raw = String(internalSymbol || '').trim().toUpperCase();
  if (!raw) return null;

  const isFutures  = SYMBOL_CATEGORIES.futures.includes(raw);
  const isCrypto   = SYMBOL_CATEGORIES.crypto.includes(raw);
  const isForex    = SYMBOL_CATEGORIES.forex.includes(raw);
  const isMetals   = SYMBOL_CATEGORIES.metals.includes(raw);
  const isIndices  = SYMBOL_CATEGORIES.indices.includes(raw);
  const isEquities = SYMBOL_CATEGORIES.equities.includes(raw);

  // FUTURES: Yahoo primary
  if (isFutures) {
    if ((provider === 'auto' || provider === 'yahoo') && YAHOO_SYMBOL_MAP[raw]) {
      return {
        provider: 'yahoo',
        providerSymbol: YAHOO_SYMBOL_MAP[raw],
        fallbackProviders: [],
        category: 'futures',
        note: 'Yahoo: 60 days 1min max, 5+ years daily',
      };
    }
  }

  // CRYPTO: Keyless Binance + Coinbase ('crypto') primary, Yahoo fallback
  if (isCrypto) {
    if (provider === 'auto' || provider === 'crypto') {
      return {
        provider: 'crypto',
        providerSymbol: raw,
        fallbackProviders: YAHOO_SYMBOL_MAP[raw] ? ['yahoo'] : [],
        category: 'crypto',
        note: 'Binance Vision + Coinbase Exchange (keyless), Yahoo fallback',
      };
    }
    if (provider === 'yahoo' && YAHOO_SYMBOL_MAP[raw]) {
      return {
        provider: 'yahoo',
        providerSymbol: YAHOO_SYMBOL_MAP[raw],
        fallbackProviders: [],
        category: 'crypto',
        note: 'Yahoo fallback for crypto',
      };
    }
  }

  // INDEX CFDs: Yahoo primary, Dukascopy (.bi5) historical fallback
  if (isIndices) {
    if ((provider === 'auto' || provider === 'yahoo') && YAHOO_SYMBOL_MAP[raw]) {
      return {
        provider: 'yahoo',
        providerSymbol: YAHOO_SYMBOL_MAP[raw],
        fallbackProviders: [
          ...(DUKASCOPY_SYMBOL_MAP[raw] ? ['dukascopy'] : []),
          ...(STOOQ_SYMBOL_MAP[raw] ? ['stooq'] : []),
        ],
        category: 'indices',
        note: 'Yahoo index feed, Dukascopy .bi5 & Stooq daily fallbacks',
      };
    }
    if (provider === 'dukascopy' && DUKASCOPY_SYMBOL_MAP[raw]) {
      return {
        provider: 'dukascopy',
        providerSymbol: raw,
        fallbackProviders: [],
        category: 'indices',
        note: 'Dukascopy .bi5 historical archive',
      };
    }
    if (provider === 'stooq' && STOOQ_SYMBOL_MAP[raw]) {
      return {
        provider: 'stooq',
        providerSymbol: raw,
        fallbackProviders: [],
        category: 'indices',
        note: 'Stooq daily index archive (keyless)',
      };
    }
  }

  // US EQUITIES & ETFs: Alpaca when keyed -> Yahoo keyless primary -> TwelveData fallback
  if (isEquities) {
    const alpacaReady = isAlpacaConfigured();
    const tdReady = isTwelveDataConfigured();

    if ((provider === 'auto' || provider === 'alpaca') && alpacaReady) {
      return {
        provider: 'alpaca',
        providerSymbol: raw,
        fallbackProviders: ['yahoo', ...(tdReady ? ['twelvedata'] : [])],
        category: 'equities',
        note: 'Alpaca IEX equities feed, Yahoo fallback',
      };
    }
    if ((provider === 'auto' || provider === 'yahoo') && YAHOO_SYMBOL_MAP[raw]) {
      return {
        provider: 'yahoo',
        providerSymbol: YAHOO_SYMBOL_MAP[raw],
        fallbackProviders: [
          ...(alpacaReady ? ['alpaca'] : []),
          ...(tdReady ? ['twelvedata'] : []),
          ...(STOOQ_SYMBOL_MAP[raw] ? ['stooq'] : []),
        ],
        category: 'equities',
        note: 'Yahoo Finance keyless equities & ETFs (Stooq daily fallback)',
      };
    }
    if (provider === 'stooq' && STOOQ_SYMBOL_MAP[raw]) {
      return {
        provider: 'stooq',
        providerSymbol: raw,
        fallbackProviders: [],
        category: 'equities',
        note: 'Stooq keyless daily equities archive',
      };
    }
    if (provider === 'twelvedata' && tdReady && TWELVE_DATA_SYMBOL_MAP[raw]) {
      return {
        provider: 'twelvedata',
        providerSymbol: TWELVE_DATA_SYMBOL_MAP[raw],
        fallbackProviders: [],
        category: 'equities',
        note: 'Twelve Data equities fallback',
      };
    }
  }

  // FOREX: Biquote primary -> Dukascopy historical -> Alpha Vantage -> Yahoo
  if (isForex) {
    const tdReady = isTwelveDataConfigured();
    if ((provider === 'auto' || provider === 'biquote') && BIQUOTE_SYMBOL_MAP[raw]) {
      return {
        provider: 'biquote',
        providerSymbol: BIQUOTE_SYMBOL_MAP[raw],
        fallbackProviders: [
          'dukascopy',
          ...(tdReady ? ['twelvedata'] : []),
          'alphavantage',
          'yahoo',
        ],
        category: 'forex',
        note: 'Biquote primary (keyless MT5), Dukascopy / AV / Yahoo fallbacks',
      };
    }

    if (provider === 'dukascopy' && DUKASCOPY_SYMBOL_MAP[raw]) {
      return {
        provider: 'dukascopy',
        providerSymbol: raw,
        fallbackProviders: [],
        category: 'forex',
        note: 'Dukascopy multi-year 1m/1h .bi5 archive',
      };
    }

    if (provider === 'twelvedata' && tdReady && TWELVE_DATA_SYMBOL_MAP[raw]) {
      return {
        provider: 'twelvedata',
        providerSymbol: TWELVE_DATA_SYMBOL_MAP[raw],
        fallbackProviders: [],
        category: 'forex',
        note: 'Twelve Data optional FX fallback',
      };
    }

    if (provider === 'alphavantage' && ALPHA_VANTAGE_SYMBOL_MAP[raw]) {
      return {
        provider: 'alphavantage',
        providerSymbol: ALPHA_VANTAGE_SYMBOL_MAP[raw],
        fallbackProviders: ['biquote', 'yahoo'],
        category: 'forex',
        note: 'Alpha Vantage fallback (25 req/day limit)',
      };
    }

    if (provider === 'yahoo') {
      return {
        provider: 'yahoo',
        providerSymbol: YAHOO_SYMBOL_MAP[raw] || `${raw}=X`,
        fallbackProviders: [],
        category: 'forex',
        note: 'Yahoo FX fallback',
      };
    }
  }

  // METALS: Biquote primary -> Dukascopy historical -> Alpha Vantage daily
  if (isMetals) {
    if ((provider === 'auto' || provider === 'biquote') && BIQUOTE_SYMBOL_MAP[raw]) {
      return {
        provider: 'biquote',
        providerSymbol: BIQUOTE_SYMBOL_MAP[raw],
        fallbackProviders: ['dukascopy', 'alphavantage'],
        category: 'metals',
        note: 'Biquote intraday metals, Dukascopy & AV fallbacks',
      };
    }

    if (provider === 'dukascopy' && DUKASCOPY_SYMBOL_MAP[raw]) {
      return {
        provider: 'dukascopy',
        providerSymbol: raw,
        fallbackProviders: [],
        category: 'metals',
        note: 'Dukascopy .bi5 historical metals',
      };
    }

    if (provider === 'alphavantage' && ALPHA_VANTAGE_SYMBOL_MAP[raw]) {
      return {
        provider: 'alphavantage',
        providerSymbol: ALPHA_VANTAGE_SYMBOL_MAP[raw],
        fallbackProviders: [],
        category: 'metals',
        note: 'AV: Daily only, 20+ years history',
      };
    }
  }

  // Generic fallback: Yahoo
  if ((provider === 'auto' || provider === 'yahoo') && YAHOO_SYMBOL_MAP[raw]) {
    return {
      provider: 'yahoo',
      providerSymbol: YAHOO_SYMBOL_MAP[raw],
      fallbackProviders: [],
      category: 'other',
      note: 'Yahoo: Primary source',
    };
  }

  return null;
}


export const SYMBOL_CATALOG = [
  { code: 'EURUSD', label: 'Euro / US Dollar',             category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'GBPUSD', label: 'British Pound / US Dollar',    category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'USDJPY', label: 'US Dollar / Japanese Yen',     category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'AUDUSD', label: 'Australian Dollar / USD',      category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'USDCAD', label: 'US Dollar / Canadian Dollar',  category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'USDCHF', label: 'US Dollar / Swiss Franc',      category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'NZDUSD', label: 'New Zealand Dollar / USD',     category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'EURGBP', label: 'Euro / British Pound',         category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'EURJPY', label: 'Euro / Japanese Yen',          category: 'Forex', exchange: 'MT5', provider: 'biquote' },
  { code: 'GBPJPY', label: 'British Pound / Japanese Yen', category: 'Forex', exchange: 'MT5', provider: 'biquote' },

  { code: 'XAUUSD', label: 'Gold Spot / USD',   category: 'Metals', exchange: 'MT5', provider: 'biquote' },
  { code: 'XAGUSD', label: 'Silver Spot / USD', category: 'Metals', exchange: 'MT5', provider: 'biquote' },

  { code: 'NQ',  label: 'Nasdaq 100',       category: 'Futures',     exchange: 'CME',   provider: 'yahoo' },
  { code: 'MNQ', label: 'Micro Nasdaq 100', category: 'Futures',     exchange: 'CME',   provider: 'yahoo' },
  { code: 'ES',  label: 'S&P 500',          category: 'Futures',     exchange: 'CME',   provider: 'yahoo' },
  { code: 'MES', label: 'Micro S&P 500',    category: 'Futures',     exchange: 'CME',   provider: 'yahoo' },
  { code: 'YM',  label: 'Dow 30',           category: 'Futures',     exchange: 'CBOT',  provider: 'yahoo' },
  { code: 'MYM', label: 'Micro Dow 30',     category: 'Futures',     exchange: 'CBOT',  provider: 'yahoo' },

  { code: 'US100', label: 'Nasdaq 100 Index', category: 'Indices', exchange: 'NDX', provider: 'yahoo' },
  { code: 'US500', label: 'S&P 500 Index',    category: 'Indices', exchange: 'SPX', provider: 'yahoo' },

  { code: 'SPY',  label: 'SPDR S&P 500 ETF',     category: 'ETFs',     exchange: 'ARCA',   provider: 'yahoo' },
  { code: 'QQQ',  label: 'Invesco QQQ Trust',    category: 'ETFs',     exchange: 'NASDAQ', provider: 'yahoo' },
  { code: 'IWM',  label: 'iShares Russell 2000', category: 'ETFs',     exchange: 'ARCA',   provider: 'yahoo' },
  { code: 'DIA',  label: 'SPDR Dow Jones ETF',   category: 'ETFs',     exchange: 'ARCA',   provider: 'yahoo' },
  { code: 'GLD',  label: 'SPDR Gold Shares',     category: 'ETFs',     exchange: 'ARCA',   provider: 'yahoo' },
  { code: 'USO',  label: 'United States Oil',    category: 'ETFs',     exchange: 'ARCA',   provider: 'yahoo' },
  { code: 'NVDA', label: 'NVIDIA Corp',          category: 'Equities', exchange: 'NASDAQ', provider: 'yahoo' },
  { code: 'AAPL', label: 'Apple Inc',            category: 'Equities', exchange: 'NASDAQ', provider: 'yahoo' },
  { code: 'TSLA', label: 'Tesla Inc',            category: 'Equities', exchange: 'NASDAQ', provider: 'yahoo' },
  { code: 'MSFT', label: 'Microsoft Corp',       category: 'Equities', exchange: 'NASDAQ', provider: 'yahoo' },

  { code: 'GC',  label: 'Gold Futures',     category: 'Commodities', exchange: 'COMEX', provider: 'yahoo' },
  { code: 'MGC', label: 'Micro Gold',       category: 'Commodities', exchange: 'COMEX', provider: 'yahoo' },
  { code: 'CL',  label: 'Crude Oil (WTI)',  category: 'Commodities', exchange: 'NYMEX', provider: 'yahoo' },
  { code: 'MCL', label: 'Micro Crude Oil',  category: 'Commodities', exchange: 'NYMEX', provider: 'yahoo' },

  { code: 'BTCUSD', label: 'Bitcoin',  category: 'Crypto', exchange: 'Binance', provider: 'crypto' },
  { code: 'ETHUSD', label: 'Ethereum', category: 'Crypto', exchange: 'Binance', provider: 'crypto' },
  { code: 'SOLUSD', label: 'Solana',   category: 'Crypto', exchange: 'Binance', provider: 'crypto' },
];

export const SUPPORTED_INTERVALS = ['1m', '5m', '15m', '1h', '4h', '1d'];

export function isSupported(symbol) {
  return resolveSymbol(symbol) !== null;
}