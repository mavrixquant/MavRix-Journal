import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, apiJson, API_BASE_URL } from './client';
import { tradesKeys } from './trades';

// ============================================================================
// Paper Trading & Live Prop Risk HUD API
// ============================================================================
export function usePaperDesk(paperAccountId = null, { refetchInterval = 8000 } = {}) {
  const qs = paperAccountId ? `?paperAccountId=${encodeURIComponent(paperAccountId)}` : '';
  return useQuery({
    queryKey: ['paper-desk', paperAccountId || 'default'],
    queryFn: () => apiJson(`/api/paper${qs}`),
    refetchInterval,
  });
}

export function useFloatingPropRisk(accountId = null, { enabled = true, refetchInterval = 12000 } = {}) {
  const qs = accountId ? `?accountId=${encodeURIComponent(accountId)}` : '';
  return useQuery({
    queryKey: ['live-risk', accountId || 'all'],
    queryFn: () => apiJson(`/api/paper/risk/live${qs}`),
    enabled,
    refetchInterval,
  });
}

export function useUpdatePaperAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }) =>
      apiJson(`/api/paper/account/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paper-desk'] });
      qc.invalidateQueries({ queryKey: ['live-risk'] });
    },
  });
}

export function usePlacePaperOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiJson('/api/paper/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paper-desk'] });
      qc.invalidateQueries({ queryKey: ['live-risk'] });
    },
  });
}

export function useClosePaperOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, ...body }) =>
      apiJson(`/api/paper/orders/${encodeURIComponent(orderId)}/close`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paper-desk'] });
      qc.invalidateQueries({ queryKey: ['live-risk'] });
      qc.invalidateQueries({ queryKey: tradesKeys.all });
    },
  });
}

export function useCancelPaperOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (orderId) =>
      apiJson(`/api/paper/orders/${encodeURIComponent(orderId)}/cancel`, {
        method: 'POST',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['paper-desk'] });
    },
  });
}

// ============================================================================
// Tax Lot Engine & Corporate Actions API
// ============================================================================
export function useTaxReport({ accountId, year, method = 'fifo', baseCurrency = 'USD' }) {
  const params = new URLSearchParams();
  if (accountId) params.set('accountId', accountId);
  if (year && year !== 'all') params.set('year', year);
  if (method) params.set('method', method);
  if (baseCurrency) params.set('baseCurrency', baseCurrency);

  return useQuery({
    queryKey: ['tax-report', accountId || 'all', year || 'all', method, baseCurrency],
    queryFn: () => apiJson(`/api/tax/report?${params.toString()}`),
  });
}

export async function downloadForm8949Csv({ accountId, year, method = 'fifo', baseCurrency = 'USD' }) {
  const params = new URLSearchParams({ format: 'csv', method, baseCurrency });
  if (accountId) params.set('accountId', accountId);
  if (year && year !== 'all') params.set('year', year);

  const res = await apiFetch(`/api/tax/report?${params.toString()}`);
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  const csvText = await res.text();
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mavrix_form8949_${year || 'all'}_${method}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function useCorporateActions() {
  return useQuery({
    queryKey: ['corporate-actions'],
    queryFn: () => apiJson('/api/tax/corporate-actions'),
  });
}

export function useCreateCorporateAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiJson('/api/tax/corporate-actions', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['corporate-actions'] });
      qc.invalidateQueries({ queryKey: ['tax-report'] });
      qc.invalidateQueries({ queryKey: tradesKeys.all });
    },
  });
}

export function useDeleteCorporateAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) =>
      apiJson(`/api/tax/corporate-actions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['corporate-actions'] });
    },
  });
}

// ============================================================================
// Verified Public Trader Profile API
// ============================================================================
export function useMyPublicProfile({ enabled = true } = {}) {
  return useQuery({
    queryKey: ['public-profile'],
    queryFn: () => apiJson('/api/public/profile'),
    enabled,
  });
}

export function useUpsertPublicProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiJson('/api/public/profile', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['public-profile'] });
    },
  });
}

export function usePublicTraderTrackRecord(handle) {
  return useQuery({
    queryKey: ['public-trader', handle],
    enabled: Boolean(handle),
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/public/trader/${encodeURIComponent(handle)}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || 'Trader profile not found');
      return body;
    },
  });
}

// ============================================================================
// Mentor Coach Cohort Hub API
// ============================================================================
export function useCoachCohorts() {
  return useQuery({
    queryKey: ['coach-cohorts'],
    queryFn: () => apiJson('/api/coach/cohorts'),
  });
}

export function useCoachCohortDetail(cohortId) {
  return useQuery({
    queryKey: ['coach-cohort', cohortId],
    enabled: Boolean(cohortId),
    queryFn: () => apiJson(`/api/coach/cohorts/${encodeURIComponent(cohortId)}`),
  });
}

export function useCreateCohort() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiJson('/api/coach/cohorts', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coach-cohorts'] }),
  });
}

export function useJoinCohort() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (inviteCode) =>
      apiJson('/api/coach/cohorts/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coach-cohorts'] }),
  });
}

export function useCreateDrill(cohortId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload) =>
      apiJson(`/api/coach/cohorts/${encodeURIComponent(cohortId)}/drills`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coach-cohort', cohortId] }),
  });
}

export function useSubmitDrill(cohortId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ drillId, studentNotes }) =>
      apiJson(`/api/coach/drills/${encodeURIComponent(drillId)}/submit`, {
        method: 'POST',
        body: JSON.stringify({ studentNotes }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coach-cohort', cohortId] }),
  });
}

export function useGradeDrill(cohortId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ drillId, grade, coachFeedback }) =>
      apiJson(`/api/coach/drills/${encodeURIComponent(drillId)}/grade`, {
        method: 'POST',
        body: JSON.stringify({ grade, coachFeedback }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coach-cohort', cohortId] }),
  });
}

export function useRemoveCohortMember(cohortId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (memberUserId) =>
      apiJson(`/api/coach/cohorts/${encodeURIComponent(cohortId)}/members/${encodeURIComponent(memberUserId)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['coach-cohort', cohortId] }),
  });
}
