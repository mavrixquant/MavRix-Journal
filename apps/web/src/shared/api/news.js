import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from './client';
import { useSSEFallback } from './sse';

export const newsKeys = {
  all: ['news'],
  list: (filters) => ['news', 'list', filters],
  status: () => ['news', 'status'],
  adminStatus: () => ['news', 'admin', 'status'],
};

export async function getMarketNews({
  category = 'all',
  impact = 'all',
  symbol,
  currency,
  q,
  limit = 40,
  before,
} = {}) {
  const params = new URLSearchParams();
  if (category && category !== 'all') params.set('category', category);
  if (impact && impact !== 'all') params.set('impact', impact);
  if (symbol) params.set('symbol', symbol);
  if (currency) params.set('currency', currency);
  if (q && String(q).trim()) params.set('q', String(q).trim());
  if (limit) params.set('limit', String(limit));
  if (before) params.set('before', before);
  const qs = params.toString();
  return apiJson(`/api/news${qs ? `?${qs}` : ''}`);
}

export async function getNewsStatus() {
  return apiJson('/api/news/status');
}

export async function getAdminNewsStatus() {
  return apiJson('/api/admin/news/status');
}

export async function syncMarketNews() {
  return apiJson('/api/admin/news/sync', { method: 'POST' });
}

export function useMarketNews(filters = {}) {
  const sseFallback = useSSEFallback();
  const normalized = {
    category: filters.category || 'all',
    impact: filters.impact || 'all',
    symbol: filters.symbol || '',
    currency: filters.currency || '',
    q: filters.q || '',
    limit: filters.limit || 40,
  };

  return useInfiniteQuery({
    queryKey: newsKeys.list(normalized),
    queryFn: ({ pageParam }) =>
      getMarketNews({
        ...normalized,
        before: pageParam || undefined,
      }),
    initialPageParam: null,
    getNextPageParam: (lastPage) =>
      lastPage?.hasMore && lastPage?.nextCursor ? lastPage.nextCursor : undefined,
    staleTime: 30_000,
    refetchInterval: sseFallback ? 60_000 : 120_000,
    retry: (n, err) => (err?.status >= 400 && err?.status < 500 ? false : n < 2),
  });
}

export function useNewsStatus() {
  return useQuery({
    queryKey: newsKeys.status(),
    queryFn: getNewsStatus,
    staleTime: 60_000,
  });
}

export function useAdminNewsStatus({ enabled = false } = {}) {
  return useQuery({
    queryKey: newsKeys.adminStatus(),
    queryFn: getAdminNewsStatus,
    enabled,
    staleTime: 30_000,
  });
}

export function useSyncMarketNews() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: syncMarketNews,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: newsKeys.all });
    },
  });
}
