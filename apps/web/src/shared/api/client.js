import {
  handleOfflinePreviewFetch,
  isOfflinePreviewActive,
} from './offlinePreviewBridge';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const BASE_URL = API_BASE_URL;
const REFRESH_TIMEOUT_MS = 10_000;

let accessToken = null;
let unauthorizedHandler = null;
let twoFactorHandler = null;
let refreshInFlight = null;

export function setAccessToken(token) {
  accessToken = token ?? null;
}

export function getAccessToken() {
  return accessToken;
}

export function keepaliveFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  return fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
    keepalive: true,
  }).catch(() => {});
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function setTwoFactorRequiredHandler(fn) {
  twoFactorHandler = fn;
}

/**
 * Background token refresh used by apiFetch when it sees a 401.
 *
 * Same hardening as authService.refresh: hard 10 s timeout so a Render free
 * tier cold start can never leave the whole app hanging forever.
 */
async function doRefresh() {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);

    try {
      if (isOfflinePreviewActive()) {
        const previewRes = await handleOfflinePreviewFetch('/api/auth/refresh', { method: 'POST' });
        if (previewRes) {
          const previewData = await previewRes.json();
          accessToken = previewData.accessToken ?? null;
          return previewData;
        }
      }
      const res = await fetch(`${BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.requiresTwoFactor) {
        accessToken = null;
        if (twoFactorHandler) twoFactorHandler(data);
        return { requiresTwoFactor: true, sessionToken: data.sessionToken };
      }
      accessToken = data.accessToken ?? null;
      return data;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiFetch(path, options = {}, allowRetry = true) {
  if (isOfflinePreviewActive()) {
    const previewRes = await handleOfflinePreviewFetch(path, options);
    if (previewRes) return previewRes;
  }

  const headers = { ...(options.headers || {}) };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  const isRefreshPath = path === '/api/auth/refresh';
  if (res.status === 401 && allowRetry && !isRefreshPath) {
    const refreshed = await doRefresh();
    if (refreshed) return apiFetch(path, options, false);
    if (unauthorizedHandler) unauthorizedHandler();
  }

  // Maintenance 503 with no token sent (token expired just before the
  // maintenance toggle flipped, or vice versa). Refresh and retry once so
  // the client-side role cache never disagrees with the server.
  if (res.status === 503 && allowRetry && !isRefreshPath && headers.Authorization) {
    const refreshed = await doRefresh();
    if (refreshed?.accessToken) return apiFetch(path, options, false);
  }

  return res;
}

export async function apiJson(path, options = {}) {
  const res = await apiFetch(path, options);
  const text = await res.text();
  let body = null;
  if (text) {
    try { body = JSON.parse(text); } catch { body = { raw: text }; }
  }
  if (!res.ok) {
    const err = new Error(body?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

export async function ensureFreshAccessToken() {
  if (accessToken) return accessToken;
  const data = await doRefresh();
  return data?.accessToken ?? null;
}