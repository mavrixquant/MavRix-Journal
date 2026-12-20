import crypto from 'node:crypto';
import { warn } from '../lib/logger.js';

const required = (key) => {
  const v = process.env[key];
  if (!v) throw new Error(`Missing env var: ${key}`);
  return v;
};

const optional = (key, fallback = '') => process.env[key] || fallback;

const parseOrigins = (...values) => {
  const list = [];
  const seen = new Set();
  for (const val of values) {
    if (!val) continue;
    for (const part of String(val).split(',')) {
      const normalized = part.trim().replace(/\/+$/, '');
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        list.push(normalized);
      }
    }
  }
  return list;
};

const parseTrustProxy = (raw) => {
  if (raw === undefined || raw === '') return 1;
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : raw;
};

const validateUrl = (url, allowedHosts = []) => {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') {
      throw new Error(`URL must use HTTPS: ${url}`);
    }
    if (allowedHosts.length > 0 && !allowedHosts.some(h => u.hostname === h || u.hostname.endsWith('.' + h))) {
      warn('config', `base URL hostname "${u.hostname}" not in allowlist ${allowedHosts.join(', ')}`);
    }
    return url;
  } catch (e) {
    throw new Error(`Invalid base URL "${url}": ${e.message}`, { cause: e });
  }
};

const accessSecret = required('JWT_ACCESS_SECRET');
const refreshSecret = required('JWT_REFRESH_SECRET');
const twoFactorSecret =
  optional('TWO_FACTOR_SESSION_SECRET') ||
  crypto.createHmac('sha256', accessSecret).update('mavrix:2fa-session:v1').digest('hex');

const primaryClientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const allowedOrigins = parseOrigins(primaryClientOrigin, process.env.CLIENT_ORIGINS);

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  clientOrigin: primaryClientOrigin.replace(/\/+$/, ''),
  allowedOrigins,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),

  databaseUrl: required('DATABASE_URL'),

  jwt: {
    accessSecret,
    refreshSecret,
    twoFactorSecret,
    accessTtl: process.env.ACCESS_TOKEN_TTL || '15m',
    refreshTtl: process.env.REFRESH_TOKEN_TTL || '30d',
  },

  isProd: (process.env.NODE_ENV || 'development') === 'production',

  admin: {
    bootstrapEmail: process.env.ADMIN_BOOTSTRAP_EMAIL || '',
    bootstrapPassword: process.env.ADMIN_BOOTSTRAP_PASSWORD || '',
  },

  calendar: {
    syncEnabled: process.env.CALENDAR_SYNC_ENABLED !== 'false',
    syncIntervalMs: Number(process.env.CALENDAR_SYNC_INTERVAL_MS || 60_000),
    forwardDays: Number(process.env.CALENDAR_FORWARD_DAYS || 45),
    backwardDays: Number(process.env.CALENDAR_BACKWARD_DAYS || 30),
    chunkDays: Number(process.env.CALENDAR_CHUNK_DAYS || 7),
    fetchTimeoutMs: Number(process.env.CALENDAR_FETCH_TIMEOUT_MS || 15_000),
    baseUrl: validateUrl(process.env.BIQUOTE_BASE_URL || 'https://biquote.io', ['biquote.io']),
  },

  marketData: {
    yahooBaseUrl: validateUrl(process.env.YAHOO_BASE_URL || 'https://query1.finance.yahoo.com', ['finance.yahoo.com']),
    yahooTimeoutMs: Number(process.env.YAHOO_TIMEOUT_MS || 10_000),
    yahooMaxConcurrent: Number(process.env.YAHOO_MAX_CONCURRENT || 2),
    yahooMinGapMs: Number(process.env.YAHOO_MIN_GAP_MS || 1000),

    cryptoMaxConcurrent: Number(process.env.CRYPTO_MAX_CONCURRENT || 4),
    cryptoMinGapMs: Number(process.env.CRYPTO_MIN_GAP_MS || 120),

    alphaVantageApiKey: process.env.ALPHA_VANTAGE_API_KEY || '',
    alphaVantageBaseUrl: validateUrl(process.env.ALPHA_VANTAGE_BASE_URL || 'https://www.alphavantage.co/query', ['alphavantage.co']),
    alphaVantageTimeoutMs: Number(process.env.ALPHA_VANTAGE_TIMEOUT_MS || 10_000),
    alphaVantageMaxConcurrent: Number(process.env.ALPHA_VANTAGE_MAX_CONCURRENT || 2),
    alphaVantageMinGapMs: Number(process.env.ALPHA_VANTAGE_MIN_GAP_MS || 1000),

    alpacaApiKey: process.env.ALPACA_API_KEY || '',
    alpacaApiSecret: process.env.ALPACA_API_SECRET || '',
    alpacaBaseUrl: validateUrl(process.env.ALPACA_DATA_BASE_URL || 'https://data.alpaca.markets', ['alpaca.markets']),

    twelveDataApiKey: process.env.TWELVE_DATA_API_KEY || '',
    twelveDataBaseUrl: validateUrl(process.env.TWELVE_DATA_BASE_URL || 'https://api.twelvedata.com', ['twelvedata.com']),

    finnhubApiKey: process.env.FINNHUB_API_KEY || '',

    cacheTtl: {
      '1m':  Number(process.env.YAHOO_TTL_1M  || 60_000),
      '5m':  Number(process.env.YAHOO_TTL_5M  || 5  * 60_000),
      '15m': Number(process.env.YAHOO_TTL_15M || 15 * 60_000),
      '1h':  Number(process.env.YAHOO_TTL_1H  || 30 * 60_000),
      '4h':  Number(process.env.YAHOO_TTL_4H  || 60 * 60_000),
      '1d':  Number(process.env.YAHOO_TTL_1D  || 60 * 60_000),
    },
  },

  twoFactor: {
    encryptionKey: optional('TWO_FACTOR_ENCRYPTION_KEY'),
    issuer: optional('TOTP_ISSUER', 'MavRix Journal'),
    reauthHours: Number(optional('TWO_FACTOR_REAUTH_HOURS', 12)),
    sessionTtl: optional('TWO_FACTOR_SESSION_TTL', '10m'),
    otpTtlMs: Number(optional('TWO_FACTOR_OTP_TTL_MS', 600_000)),
    otpMaxAttempts: Number(optional('TWO_FACTOR_OTP_MAX_ATTEMPTS', 5)),
    backupCodeCount: Number(optional('TWO_FACTOR_BACKUP_CODE_COUNT', 10)),
  },

  brokerSync: {
    enabled: process.env.BROKER_SYNC_ENABLED !== 'false',
    pollMs: Number(process.env.BROKER_SYNC_POLL_MS || 30_000),
    fetchTimeoutMs: Number(process.env.BROKER_FETCH_TIMEOUT_MS || 15_000),
    encryptionKey: optional('BROKER_CREDENTIALS_ENCRYPTION_KEY') || optional('TWO_FACTOR_ENCRYPTION_KEY'),
  },

  brokerOAuth: {
    appUrl: (process.env.APP_URL || `http://localhost:${Number(process.env.PORT || 4000)}`).replace(/\/+$/, ''),
    oanda: {
      clientId: process.env.OANDA_CLIENT_ID || '',
      clientSecret: process.env.OANDA_CLIENT_SECRET || '',
    },
    ctrader: {
      clientId: process.env.CTRADER_CLIENT_ID || '',
      clientSecret: process.env.CTRADER_CLIENT_SECRET || '',
    },
    schwab: {
      clientId: process.env.SCHWAB_CLIENT_ID || '',
      clientSecret: process.env.SCHWAB_CLIENT_SECRET || '',
    },
    tastytrade: {
      clientId: process.env.TASTYTRADE_CLIENT_ID || '',
      clientSecret: process.env.TASTYTRADE_CLIENT_SECRET || '',
    },
  },
};

// FIXED 2026-11-18 — startup validation for required secrets and config.
if (!env.twoFactor.encryptionKey) {
  warn('config', 'TWO_FACTOR_ENCRYPTION_KEY is not set. TOTP secret encryption will fail at runtime.');
}
if (!env.brokerSync.encryptionKey) {
  warn('config', 'BROKER_CREDENTIALS_ENCRYPTION_KEY is not set. Broker auto-sync credentials encryption will fall back or fail until configured.');
}
if (env.isProd && env.admin.bootstrapPassword) {
  warn('config', 'ADMIN_BOOTSTRAP_PASSWORD is set in production. Remove after initial bootstrap.');
}