import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiJson } from './client';

const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export const reportsKeys = {
  all: ['reports'],
  preview: (params) => ['reports', 'preview', params],
  shares: () => ['reports', 'shares'],
  publicCard: (token) => ['reports', 'public', token],
  publicHandle: (handle) => ['reports', 'public-handle', handle],
  publicAnnotations: (token) => ['reports', 'public-annotations', token],
};

export async function getReportPreview(params = {}) {
  const sp = new URLSearchParams();
  if (params.accountId) sp.set('accountId', params.accountId);
  if (params.shareType) sp.set('shareType', params.shareType);
  if (params.period) sp.set('period', params.period);
  if (params.period === 'custom' && params.dateFrom) sp.set('dateFrom', params.dateFrom);
  if (params.period === 'custom' && params.dateTo) sp.set('dateTo', params.dateTo);
  if (Array.isArray(params.tradeIds) && params.tradeIds.length > 0) {
    sp.set('tradeIds', params.tradeIds.join(','));
  }
  if (params.hideAmounts) sp.set('hideAmounts', 'true');
  if (params.showAccountName === false) sp.set('showAccountName', 'false');
  if (params.includeTrades) sp.set('includeTrades', 'true');
  if (params.includeNotes) sp.set('includeNotes', 'true');
  if (params.includeCalendar === false) sp.set('includeCalendar', 'false');
  if (params.includeEquityCurve === false) sp.set('includeEquityCurve', 'false');
  if (params.includeBreakdowns === false) sp.set('includeBreakdowns', 'false');
  if (params.snapshotOnly !== undefined) sp.set('snapshotOnly', String(Boolean(params.snapshotOnly)));
  if (params.title) sp.set('title', params.title);
  const qs = sp.toString();
  const data = await apiJson(`/api/reports/preview${qs ? `?${qs}` : ''}`);
  return data?.report ?? null;
}

export async function listReportShares() {
  const data = await apiJson('/api/reports/shares');
  return data.shares ?? [];
}

export async function createReportShare(payload) {
  return apiJson('/api/reports/shares', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function revokeReportShare(shareId) {
  return apiJson(`/api/reports/shares/${encodeURIComponent(shareId)}`, {
    method: 'DELETE',
  });
}

/**
 * Unauthenticated public fetch — intentionally omits credentials and avoids
 * apiFetch's 401 refresh handler so anyone can open a shared Report Card
 * link cleanly without signing in.
 */
export async function fetchPublicReportCard(token) {
  if (!token) {
    const err = new Error('Missing report token');
    err.status = 404;
    throw err;
  }

  const res = await fetch(
    `${BASE_URL}/api/reports/public/${encodeURIComponent(token)}`,
    {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    }
  );

  const text = await res.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text };
    }
  }

  if (!res.ok) {
    const err = new Error(body?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }

  return body?.report;
}

export async function fetchPublicTearSheetByHandle(handle) {
  if (!handle) {
    const err = new Error('Missing trader handle');
    err.status = 404;
    throw err;
  }
  const res = await fetch(
    `${BASE_URL}/api/reports/public/handle/${encodeURIComponent(handle)}/tear-sheet`,
    {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    }
  );
  const text = await res.text();
  let body = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text };
    }
  }
  if (!res.ok) {
    const err = new Error(body?.error || `HTTP ${res.status}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body?.report;
}

export async function fetchPublicAnnotations(token) {
  if (!token) return { annotations: [], mentorEnabled: false };
  const res = await fetch(
    `${BASE_URL}/api/reports/public/${encodeURIComponent(token)}/annotations`,
    {
      method: 'GET',
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    }
  );
  if (!res.ok) return { annotations: [], mentorEnabled: false };
  return res.json();
}

export async function postPublicAnnotation(token, payload) {
  const res = await fetch(
    `${BASE_URL}/api/reports/public/${encodeURIComponent(token)}/annotations`,
    {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body?.error || `HTTP ${res.status}`);
  }
  return body?.annotation;
}

export function useReportPreview(params, { enabled = true } = {}) {
  return useQuery({
    queryKey: reportsKeys.preview(params),
    queryFn: () => getReportPreview(params),
    enabled,
    staleTime: 30_000,
  });
}

export function useReportShares({ enabled = true } = {}) {
  return useQuery({
    queryKey: reportsKeys.shares(),
    queryFn: listReportShares,
    enabled,
    staleTime: 30_000,
  });
}

export function useCreateShareLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createReportShare,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reportsKeys.shares() });
    },
  });
}

export function useRevokeShareLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: revokeReportShare,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reportsKeys.shares() });
    },
  });
}

export function usePublicReportCard(token) {
  return useQuery({
    queryKey: reportsKeys.publicCard(token),
    queryFn: () => fetchPublicReportCard(token),
    enabled: !!token,
    retry: (failureCount, err) => err?.status !== 404 && failureCount < 2,
    retryDelay: (n) => Math.min(1000 * 2 ** n, 4000),
    staleTime: 60_000,
  });
}

export function usePublicTearSheetByHandle(handle) {
  return useQuery({
    queryKey: reportsKeys.publicHandle(handle),
    queryFn: () => fetchPublicTearSheetByHandle(handle),
    enabled: !!handle,
    retry: (failureCount, err) => err?.status !== 404 && failureCount < 2,
    staleTime: 60_000,
  });
}

export function usePublicAnnotations(token, { enabled = true } = {}) {
  return useQuery({
    queryKey: reportsKeys.publicAnnotations(token),
    queryFn: () => fetchPublicAnnotations(token),
    enabled: Boolean(enabled && token),
    staleTime: 20_000,
  });
}

export function useCreatePublicAnnotation(token) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) => postPublicAnnotation(token, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reportsKeys.publicAnnotations(token) });
    },
  });
}
