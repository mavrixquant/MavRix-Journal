// ============================================================================
// Shared Broker Adapter contract, SSRF host guard, and resilient HTTP fetch.
// ============================================================================

import { env } from '../../config/env.js';

export class BrokerAdapterError extends Error {
  constructor(code, message, { status = 400, isAuthError = false, retryAfterMs = null } = {}) {
    super(message);
    this.name = 'BrokerAdapterError';
    this.code = code;
    this.status = status;
    this.isAuthError = isAuthError;
    this.retryAfterMs = retryAfterMs;
  }
}

export function assertAllowedBrokerUrl(rawUrl, allowedDomains) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new BrokerAdapterError('INVALID_ENDPOINT', 'Invalid broker endpoint URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new BrokerAdapterError('INVALID_ENDPOINT', 'Broker endpoints must use HTTPS.');
  }

  const host = parsed.hostname.toLowerCase();
  const allowed = allowedDomains.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  if (!allowed) {
    throw new BrokerAdapterError(
      'UNTRUSTED_ENDPOINT',
      `Endpoint host "${host}" is not in the verified broker allowlist.`
    );
  }

  return parsed.toString().replace(/\/+$/, '');
}

export async function fetchBrokerJson(url, options = {}) {
  const timeoutMs = Number(options.timeoutMs || env.brokerSync?.fetchTimeoutMs || 15_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new BrokerAdapterError('TIMEOUT', `Broker request timed out after ${timeoutMs}ms`, {
        status: 504,
      });
    }
    throw new BrokerAdapterError('NETWORK_ERROR', err?.message || 'Network error reaching broker', {
      status: 502,
    });
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after') || 60);
    throw new BrokerAdapterError(
      'RATE_LIMITED',
      `Broker API rate limit reached. Retry in ${retryAfter}s.`,
      { status: 429, retryAfterMs: retryAfter * 1000 }
    );
  }

  const text = await res.text().catch(() => '');
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (res.status === 401 || res.status === 403) {
    throw new BrokerAdapterError(
      'AUTH_FAILED',
      json?.errorMessage || json?.errorText || 'Broker authentication rejected or expired.',
      { status: 401, isAuthError: true }
    );
  }

  if (!res.ok) {
    throw new BrokerAdapterError(
      'BROKER_HTTP_ERROR',
      json?.errorMessage || json?.message || `Broker returned HTTP ${res.status}`,
      { status: res.status }
    );
  }

  return json;
}

export async function fetchBrokerText(url, options = {}) {
  const timeoutMs = Number(options.timeoutMs || env.brokerSync?.fetchTimeoutMs || 15_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new BrokerAdapterError('TIMEOUT', `Broker request timed out after ${timeoutMs}ms`, {
        status: 504,
      });
    }
    throw new BrokerAdapterError('NETWORK_ERROR', err?.message || 'Network error reaching broker', {
      status: 502,
    });
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 429) {
    const retryAfter = Number(res.headers.get('retry-after') || 60);
    throw new BrokerAdapterError(
      'RATE_LIMITED',
      `Broker API rate limit reached. Retry in ${retryAfter}s.`,
      { status: 429, retryAfterMs: retryAfter * 1000 }
    );
  }

  const text = await res.text().catch(() => '');
  if (!res.ok) {
    throw new BrokerAdapterError(
      'BROKER_HTTP_ERROR',
      `Broker returned HTTP ${res.status}: ${text.slice(0, 160)}`,
      { status: res.status, isAuthError: res.status === 401 || res.status === 403 }
    );
  }
  return text;
}
