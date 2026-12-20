// ============================================================================
// Broker OAuth2 Popup Manager (OANDA, cTrader, Schwab, tastytrade)
// Strict server-side authorization code exchange, single-use globalThis state,
// and SameSite=None HttpOnly CSRF nonce cookie binding.
// ============================================================================

import crypto from 'node:crypto';
import { env } from '../../config/env.js';

const STATE_TTL_MS = 10 * 60_000;
const OAUTH_NONCE_COOKIE = 'mavrix_broker_oauth_nonce';

const store =
  globalThis.__mavrixBrokerOauthStore ||
  (globalThis.__mavrixBrokerOauthStore = {
    states: new Map(),
    results: new Map(),
  });

function pruneExpired() {
  const now = Date.now();
  for (const [k, v] of store.states.entries()) {
    if (v.expiresAt <= now) store.states.delete(k);
  }
  for (const [k, v] of store.results.entries()) {
    if (v.expiresAt <= now) store.results.delete(k);
  }
}

export const OAUTH_PROVIDER_CONFIGS = {
  oanda: {
    id: 'oanda',
    authorizeUrl: 'https://api-fxtrade.oanda.com/oauth2/authorize',
    tokenUrl: 'https://api-fxtrade.oanda.com/oauth2/token',
    scope: 'accounts transactions',
    envKey: 'oanda',
  },
  ctrader: {
    id: 'ctrader',
    authorizeUrl: 'https://id.ctrader.com/my/settings/openapi/grantingaccess',
    tokenUrl: 'https://openapi.ctrader.com/apps/token',
    scope: 'accounts',
    envKey: 'ctrader',
  },
  schwab: {
    id: 'schwab',
    authorizeUrl: 'https://api.schwabapi.com/v1/oauth/authorize',
    tokenUrl: 'https://api.schwabapi.com/v1/oauth/token',
    scope: 'api',
    envKey: 'schwab',
  },
  tastytrade: {
    id: 'tastytrade',
    authorizeUrl: 'https://my.tastytrade.com/auth.html',
    tokenUrl: 'https://api.tastyworks.com/oauth/token',
    scope: 'read',
    envKey: 'tastytrade',
  },
};

export function getOAuthCredentialsConfig(provider) {
  const cfg = OAUTH_PROVIDER_CONFIGS[provider];
  if (!cfg) return null;
  const creds = env.brokerOAuth?.[cfg.envKey] || {};
  return {
    ...cfg,
    clientId: String(creds.clientId || '').trim(),
    clientSecret: String(creds.clientSecret || '').trim(),
    configured: Boolean(creds.clientId && creds.clientSecret),
  };
}

export function getOAuthCallbackUrl(provider, req) {
  const configuredAppUrl = env.brokerOAuth?.appUrl;
  const hostOrigin =
    configuredAppUrl ||
    `${req.protocol || 'http'}://${req.get?.('host') || `localhost:${env.port}`}`;
  return `${hostOrigin.replace(/\/+$/, '')}/api/brokers/oauth/${provider}/callback`;
}

export function createOAuthAuthorizationSession({ userId, provider, openerOrigin, req }) {
  pruneExpired();
  const cfg = getOAuthCredentialsConfig(provider);
  if (!cfg) {
    return { supported: false, configured: false, reason: 'Provider does not use OAuth2.' };
  }

  const redirectUri = getOAuthCallbackUrl(provider, req);
  if (!cfg.configured) {
    return {
      supported: true,
      configured: false,
      redirectUri,
      reason: `Server environment variables (${provider.toUpperCase()}_CLIENT_ID / _SECRET) are not configured yet. Paste your personal/session token below or configure free OAuth credentials on the server.`,
    };
  }

  const safeOpenerOrigin = env.allowedOrigins.includes(openerOrigin)
    ? openerOrigin
    : env.clientOrigin;

  const state = crypto.randomBytes(24).toString('hex');
  const nonce = crypto.randomBytes(24).toString('hex');

  store.states.set(state, {
    userId,
    provider,
    nonce,
    openerOrigin: safeOpenerOrigin,
    redirectUri,
    expiresAt: Date.now() + STATE_TTL_MS,
  });

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: cfg.scope,
    state,
  });

  return {
    supported: true,
    configured: true,
    state,
    nonce,
    cookieName: OAUTH_NONCE_COOKIE,
    redirectUri,
    authorizeUrl: `${cfg.authorizeUrl}?${params.toString()}`,
  };
}

export function getNonceCookieName() {
  return OAUTH_NONCE_COOKIE;
}

export async function handleOAuthCallback({ provider, code, state, error, errorDescription, nonceCookie }) {
  pruneExpired();
  const entry = state ? store.states.get(state) : null;
  if (state) store.states.delete(state);

  if (!entry || entry.provider !== provider) {
    return {
      ok: false,
      openerOrigin: env.clientOrigin,
      error: 'OAuth authorization session expired or invalid. Please retry from Broker Sync.',
    };
  }

  if (!nonceCookie || nonceCookie !== entry.nonce) {
    return {
      ok: false,
      openerOrigin: entry.openerOrigin,
      error: 'OAuth CSRF cookie mismatch. Ensure cookies are enabled and retry.',
    };
  }

  if (error) {
    return {
      ok: false,
      openerOrigin: entry.openerOrigin,
      error: errorDescription || error || 'Broker OAuth authorization was canceled.',
    };
  }

  if (!code) {
    return {
      ok: false,
      openerOrigin: entry.openerOrigin,
      error: 'Missing authorization code returned by broker.',
    };
  }

  const cfg = getOAuthCredentialsConfig(provider);
  if (!cfg?.configured) {
    return {
      ok: false,
      openerOrigin: entry.openerOrigin,
      error: 'Broker OAuth credentials missing on server.',
    };
  }

  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: String(code),
      redirect_uri: entry.redirectUri,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
    });

    const res = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });
    const tokenJson = await res.json().catch(() => ({}));
    if (!res.ok || !tokenJson?.access_token) {
      return {
        ok: false,
        openerOrigin: entry.openerOrigin,
        error: tokenJson?.error_description || tokenJson?.error || `Token exchange failed (${res.status})`,
      };
    }

    const resultKey = crypto.randomBytes(20).toString('hex');
    store.results.set(resultKey, {
      userId: entry.userId,
      provider,
      accessToken: String(tokenJson.access_token),
      refreshToken: tokenJson.refresh_token ? String(tokenJson.refresh_token) : '',
      expiresIn: Number(tokenJson.expires_in || 0) || null,
      expiresAt: Date.now() + 5 * 60_000,
    });

    return {
      ok: true,
      openerOrigin: entry.openerOrigin,
      provider,
      resultKey,
    };
  } catch (err) {
    return {
      ok: false,
      openerOrigin: entry.openerOrigin,
      error: err?.message || 'OAuth token exchange error',
    };
  }
}

export function consumeOAuthResult(userId, resultKey) {
  pruneExpired();
  const res = store.results.get(resultKey);
  if (!res || res.userId !== userId) return null;
  store.results.delete(resultKey);
  return {
    provider: res.provider,
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
    expiresIn: res.expiresIn,
  };
}

export function renderOAuthCallbackHtml(payload) {
  const safeOrigin = JSON.stringify(payload.openerOrigin || env.clientOrigin);
  const safeMessage = JSON.stringify({
    type: 'mavrix:broker-oauth',
    ok: Boolean(payload.ok),
    provider: payload.provider || '',
    resultKey: payload.resultKey || null,
    error: payload.error || null,
  });

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>MavRix Broker Authorization</title></head>
<body style="background:#0B0E11;color:#E5E7EB;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
  <div style="text-align:center;max-width:420px;padding:24px;border:1px solid #1E293B;border-radius:12px;background:#11161C">
    <h2 style="margin:0 0 8px;font-size:16px">${payload.ok ? 'Broker Authorized' : 'Authorization Failed'}</h2>
    <p style="margin:0 0 14px;font-size:13px;color:#9CA3AF">${payload.ok ? 'Returning credentials securely to MavRix Journal...' : String(payload.error || 'Could not complete authorization').replace(/[<>&"]/g, '')}</p>
    <script>
      (function() {
        var msg = ${safeMessage};
        var target = ${safeOrigin};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, target);
          }
        } catch (e) {}
        setTimeout(function() { window.close(); }, 600);
      })();
    </script>
  </div>
</body>
</html>`;
}
