import {
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { apiJson, apiFetch } from './client.js';
import { useSSEFallback } from './sse.js';
import { useEffect } from 'react';
import {
  DEFAULT_GEX_SYMBOL,
  DEFAULT_GEX_SYMBOLS_ENABLED,
} from '@mavrix/shared';

export const gexKeys = {
  all: ['gex'],
  status: () => ['gex', 'status'],
  days: (symbol) => ['gex', 'days', symbol],
  day: (date, symbol) => ['gex', 'day', date, symbol],
  adminDays: (symbol) => ['gex', 'admin', 'days', symbol],
  adminArchive: (params) => ['gex', 'admin', 'archive', params],
  adminStatus: () => ['gex', 'admin', 'status'],
  adminConfig: () => ['gex', 'admin', 'config'],
};

function withSymbol(symbol) {
  const params = new URLSearchParams();
  if (symbol) params.set('symbol', symbol);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

// ---------------------------------------------------------------------------
// User fetchers & mutations
// ---------------------------------------------------------------------------

export async function getGexDays(symbol) {
  const data = await apiJson(`/api/gex${withSymbol(symbol)}`);
  return Array.isArray(data?.days) ? data.days : [];
}

export async function getGexDay(date, symbol) {
  const data = await apiJson(
    `/api/gex/${encodeURIComponent(date)}${withSymbol(symbol)}`
  );
  return data?.day ?? null;
}

export async function getGexStatus() {
  const data = await apiJson('/api/gex/status');
  return data?.status ?? { enabled: false };
}

export async function refreshGexSymbol(symbol) {
  return apiJson(`/api/gex/refresh${withSymbol(symbol)}`, {
    method: 'POST',
    body: JSON.stringify({ symbol }),
  });
}

// ---------------------------------------------------------------------------
// Admin fetchers & mutations
// ---------------------------------------------------------------------------

export async function getAdminGexDays(symbol) {
  const data = await apiJson(`/api/admin/gex${withSymbol(symbol)}`);
  return data.days;
}

export async function getAdminGexArchive({
  symbol = 'ALL',
  search = '',
  locked = 'all',
  limit = 200,
} = {}) {
  const params = new URLSearchParams();
  if (symbol) params.set('symbol', symbol);
  if (search) params.set('search', search);
  if (locked) params.set('locked', locked);
  if (limit) params.set('limit', String(limit));
  return apiJson(`/api/admin/gex/archive?${params.toString()}`);
}

export async function getAdminGexDay(date, symbol) {
  const data = await apiJson(
    `/api/admin/gex/${encodeURIComponent(date)}${withSymbol(symbol)}`
  );
  return data.day;
}

export async function upsertAdminGex({
  date,
  symbol,
  levels,
  converted,
  sourceTimezone,
  isLocked,
  overwrite = false,
}) {
  const qs = overwrite ? '?overwrite=true' : '';
  const data = await apiJson(`/api/admin/gex${qs}`, {
    method: 'POST',
    body: JSON.stringify({
      date,
      symbol,
      levels,
      converted,
      sourceTimezone,
      ...(typeof isLocked === 'boolean' ? { isLocked } : {}),
    }),
  });
  return data.day;
}

export async function toggleAdminGexLock({ date, symbol, isLocked }) {
  const data = await apiJson(
    `/api/admin/gex/${encodeURIComponent(date)}/lock${withSymbol(symbol)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isLocked: Boolean(isLocked) }),
    }
  );
  return data.day;
}

export async function deleteAdminGex(date, symbol) {
  return apiJson(
    `/api/admin/gex/${encodeURIComponent(date)}${withSymbol(symbol)}`,
    { method: 'DELETE' }
  );
}

export async function getAdminGexStatus() {
  const data = await apiJson('/api/admin/gex/status');
  return data.status;
}

export async function getAdminGexConfig() {
  const data = await apiJson('/api/admin/gex/config');
  return data.config;
}

export async function updateAdminGexConfig(partial) {
  return apiJson('/api/admin/gex/config', {
    method: 'PUT',
    body: JSON.stringify(partial),
  });
}

export async function runAdminGexDiagnostics() {
  const data = await apiJson('/api/admin/gex/diagnostics', { method: 'POST' });
  return data.diagnostics;
}

export async function syncAdminGexNow(symbol = null) {
  return apiJson('/api/admin/gex/sync', {
    method: 'POST',
    body: JSON.stringify(symbol ? { symbol } : {}),
  });
}

export async function purgeAdminGexDays(retentionDays) {
  return apiJson('/api/admin/gex/purge', {
    method: 'POST',
    body: JSON.stringify({ retentionDays }),
  });
}

export async function downloadAdminGex(
  symbol,
  { scope = 'symbol', format = 'json' } = {}
) {
  const params = new URLSearchParams();
  if (symbol && scope !== 'all') params.set('symbol', symbol);
  if (scope === 'all') params.set('scope', 'all');
  params.set('format', format);

  const res = await apiFetch(`/api/admin/gex/export?${params.toString()}`);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || `Export failed (${res.status})`);
  }

  const blob = await res.blob();
  const suggested = res.headers.get('X-Suggested-Filename');
  const ext = format === 'text' ? 'txt' : format;
  const fallback =
    scope === 'all' ? `mavrix-gex-all.${ext}` : `mavrix-gex-${symbol}.${ext}`;
  return { blob, filename: suggested || fallback };
}

// ---------------------------------------------------------------------------
// React Query Hooks
// ---------------------------------------------------------------------------

const FIVE_MIN = 5 * 60_000;
const THIRTY_SEC = 30_000;

export function useGexStatus() {
  return useQuery({
    queryKey: gexKeys.status(),
    queryFn: getGexStatus,
    staleTime: THIRTY_SEC,
    refetchInterval: 30_000,
  });
}

export function useGexDays(symbol = DEFAULT_GEX_SYMBOL) {
  const sseFallback = useSSEFallback();
  return useQuery({
    queryKey: gexKeys.days(symbol),
    queryFn: () => getGexDays(symbol),
    enabled: !!symbol,
    staleTime: FIVE_MIN,
    refetchInterval: sseFallback ? 60_000 : false,
  });
}

export function useGexDay(date, symbol = DEFAULT_GEX_SYMBOL) {
  return useQuery({
    queryKey: gexKeys.day(date, symbol),
    queryFn: () => getGexDay(date, symbol),
    enabled: !!date && !!symbol,
    staleTime: FIVE_MIN,
  });
}

export function useRefreshGex() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (symbol) => refreshGexSymbol(symbol),
    onSuccess: (data, symbol) => {
      if (data?.day && data?.date) {
        qc.setQueryData(gexKeys.day(data.date, symbol), data.day);
      }
      if (data?.status) {
        qc.setQueryData(gexKeys.status(), data.status);
      }
      qc.invalidateQueries({ queryKey: gexKeys.days(symbol) });
      qc.invalidateQueries({ queryKey: gexKeys.status() });
    },
  });
}

export function useGexPrefetch(symbols = DEFAULT_GEX_SYMBOLS_ENABLED) {
  const qc = useQueryClient();
  const listKey = (symbols || []).join(',');

  useEffect(() => {
    let cancelled = false;
    const targets =
      Array.isArray(symbols) && symbols.length > 0
        ? symbols
        : DEFAULT_GEX_SYMBOLS_ENABLED;

    (async () => {
      for (const sym of targets) {
        if (cancelled) return;
        try {
          await qc.prefetchQuery({
            queryKey: gexKeys.days(sym),
            queryFn: () => getGexDays(sym),
            staleTime: FIVE_MIN,
          });
          if (cancelled) return;
          const days = qc.getQueryData(gexKeys.days(sym));
          if (!Array.isArray(days) || days.length === 0) continue;
          qc.prefetchQuery({
            queryKey: gexKeys.day(days[0].date, sym),
            queryFn: () => getGexDay(days[0].date, sym),
            staleTime: FIVE_MIN,
          });
        } catch {
          // Silent
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [qc, listKey]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function useAdminGexDays(symbol = DEFAULT_GEX_SYMBOL) {
  return useQuery({
    queryKey: gexKeys.adminDays(symbol),
    queryFn: () => getAdminGexDays(symbol),
    enabled: !!symbol,
    staleTime: THIRTY_SEC,
  });
}

export function useAdminGexArchive(params = {}) {
  return useQuery({
    queryKey: gexKeys.adminArchive(params),
    queryFn: () => getAdminGexArchive(params),
    staleTime: THIRTY_SEC,
  });
}

export function useAdminGexStatus() {
  return useQuery({
    queryKey: gexKeys.adminStatus(),
    queryFn: getAdminGexStatus,
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function useAdminGexConfig() {
  return useQuery({
    queryKey: gexKeys.adminConfig(),
    queryFn: getAdminGexConfig,
    staleTime: THIRTY_SEC,
  });
}

export function useAdminUpdateGexConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: updateAdminGexConfig,
    onSuccess: (res) => {
      if (res?.config) qc.setQueryData(gexKeys.adminConfig(), res.config);
      if (res?.status) qc.setQueryData(gexKeys.adminStatus(), res.status);
      qc.invalidateQueries({ queryKey: gexKeys.all });
    },
  });
}

export function useAdminUpsertGex() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: upsertAdminGex,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: gexKeys.all });
    },
  });
}

export function useAdminToggleGexLock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: toggleAdminGexLock,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: gexKeys.all });
    },
  });
}

export function useAdminDeleteGex() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ date, symbol }) => deleteAdminGex(date, symbol),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: gexKeys.all });
    },
  });
}

export function useAdminSyncGexNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (symbol = null) => syncAdminGexNow(symbol),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: gexKeys.all });
      qc.invalidateQueries({ queryKey: gexKeys.adminStatus() });
      qc.invalidateQueries({ queryKey: gexKeys.status() });
    },
  });
}

export function useAdminRunGexDiagnostics() {
  return useMutation({
    mutationFn: runAdminGexDiagnostics,
  });
}

export function useAdminPurgeGex() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (retentionDays) => purgeAdminGexDays(retentionDays),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: gexKeys.all });
    },
  });
}