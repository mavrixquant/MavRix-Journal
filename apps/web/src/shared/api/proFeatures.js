import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { apiFetch, apiJson } from './client';
import { tradesKeys } from './trades';
import { accountsKeys } from './accounts';

export const proKeys = {
  attachments: (tradeId) => ['trades', 'attachments', tradeId],
  chartBars: (tradeId, interval) => ['trades', 'chart-bars', tradeId, interval],
  cashEvents: (accountId) => ['accounts', 'cash-events', accountId],
  taxSummary: (accountId, year) => ['accounts', 'tax-summary', accountId, year],
  reviewsList: (periodType) => ['notebook', 'reviews', 'list', periodType || 'all'],
  review: (periodType, periodKey, accountId) => ['notebook', 'reviews', periodType, periodKey, accountId || 'all'],
  journalSearch: (q) => ['journal', 'search', q],
  chartDrawings: (symbol) => ['users', 'chart-drawings', symbol],
};

// ---------------------------------------------------------------------------
// 1. Trade Screenshots / Attachments
// ---------------------------------------------------------------------------
export async function getTradeAttachments(tradeId) {
  const data = await apiJson(`/api/trades/${encodeURIComponent(tradeId)}/attachments`);
  return data.attachments || [];
}

export async function addTradeAttachment(tradeId, payload) {
  const data = await apiJson(`/api/trades/${encodeURIComponent(tradeId)}/attachments`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.attachment;
}

export async function deleteTradeAttachment(tradeId, attachmentId) {
  return apiJson(
    `/api/trades/${encodeURIComponent(tradeId)}/attachments/${encodeURIComponent(attachmentId)}`,
    { method: 'DELETE' }
  );
}

export function useTradeAttachments(tradeId, { enabled = true } = {}) {
  return useQuery({
    queryKey: proKeys.attachments(tradeId),
    queryFn: () => getTradeAttachments(tradeId),
    enabled: Boolean(enabled && tradeId),
  });
}

export function useAddTradeAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tradeId, payload }) => addTradeAttachment(tradeId, payload),
    onSuccess: (_res, { tradeId }) => {
      qc.invalidateQueries({ queryKey: proKeys.attachments(tradeId) });
      qc.invalidateQueries({ queryKey: tradesKeys.all });
    },
  });
}

export function useDeleteTradeAttachment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tradeId, attachmentId }) => deleteTradeAttachment(tradeId, attachmentId),
    onSuccess: (_res, { tradeId }) => {
      qc.invalidateQueries({ queryKey: proKeys.attachments(tradeId) });
      qc.invalidateQueries({ queryKey: tradesKeys.all });
    },
  });
}

// ---------------------------------------------------------------------------
// 2. Trade OHLC Replay Bars
// ---------------------------------------------------------------------------
export async function getTradeChartBars(tradeId, interval = '5m') {
  return apiJson(
    `/api/trades/${encodeURIComponent(tradeId)}/chart-bars?interval=${encodeURIComponent(interval)}`
  );
}

export function useTradeChartBars(tradeId, interval = '5m', { enabled = true } = {}) {
  return useQuery({
    queryKey: proKeys.chartBars(tradeId, interval),
    queryFn: () => getTradeChartBars(tradeId, interval),
    enabled: Boolean(enabled && tradeId),
    staleTime: 60_000,
  });
}

// ---------------------------------------------------------------------------
// 3. Auto MFE/MAE Enrichment + Multi-Leg Grouping
// ---------------------------------------------------------------------------
export async function enrichMfeMae(payload) {
  return apiJson('/api/trades/enrich-mfe', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function useEnrichMfeMae() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: enrichMfeMae,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tradesKeys.all });
    },
  });
}

export async function groupTradeLegs(payload) {
  return apiJson('/api/trades/group-legs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function useGroupTradeLegs() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: groupTradeLegs,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tradesKeys.all });
    },
  });
}

// ---------------------------------------------------------------------------
// 4. Prop-Firm Cash Ledger & Tax CSV Export
// ---------------------------------------------------------------------------
export async function getAccountCashEvents(accountId) {
  return apiJson(`/api/accounts/${encodeURIComponent(accountId)}/cash-events`);
}

export async function createAccountCashEvent(accountId, payload) {
  const data = await apiJson(`/api/accounts/${encodeURIComponent(accountId)}/cash-events`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function updateAccountCashEvent(accountId, eventId, payload) {
  const data = await apiJson(
    `/api/accounts/${encodeURIComponent(accountId)}/cash-events/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.event;
}

export async function deleteAccountCashEvent(accountId, eventId) {
  return apiJson(
    `/api/accounts/${encodeURIComponent(accountId)}/cash-events/${encodeURIComponent(eventId)}`,
    { method: 'DELETE' }
  );
}

export async function getAccountTaxSummary(accountId, year) {
  const qs = year ? `?year=${encodeURIComponent(year)}` : '';
  return apiJson(`/api/accounts/${encodeURIComponent(accountId)}/tax-summary${qs}`);
}

export async function downloadAccountTaxCsv(accountId, year) {
  const params = new URLSearchParams({ format: 'csv' });
  if (year) params.set('year', String(year));
  const res = await apiFetch(
    `/api/accounts/${encodeURIComponent(accountId)}/tax-summary?${params.toString()}`
  );
  if (!res.ok) {
    throw new Error(`Could not export tax summary (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `mavrix-tax-summary-${year || 'all'}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function useAccountCashEvents(accountId, { enabled = true } = {}) {
  return useQuery({
    queryKey: proKeys.cashEvents(accountId),
    queryFn: () => getAccountCashEvents(accountId),
    enabled: Boolean(enabled && accountId),
  });
}

export function useCreateCashEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, payload }) => createAccountCashEvent(accountId, payload),
    onSuccess: (_res, { accountId }) => {
      qc.invalidateQueries({ queryKey: proKeys.cashEvents(accountId) });
      qc.invalidateQueries({ queryKey: ['accounts', 'cash-events'] });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

export function useUpdateCashEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, eventId, payload }) =>
      updateAccountCashEvent(accountId, eventId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts', 'cash-events'] });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

export function useDeleteCashEvent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, eventId }) => deleteAccountCashEvent(accountId, eventId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['accounts', 'cash-events'] });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

// ---------------------------------------------------------------------------
// 5. Weekly / Monthly Periodic Reviews
// ---------------------------------------------------------------------------
export async function listPeriodicReviews(periodType = '') {
  const qs = periodType ? `?periodType=${encodeURIComponent(periodType)}` : '';
  const data = await apiJson(`/api/notebook/reviews/list${qs}`);
  return data.reviews || [];
}

export async function getPeriodicReview({ periodType, periodKey, accountId }) {
  const params = new URLSearchParams({ periodType, periodKey });
  if (accountId) params.set('accountId', accountId);
  return apiJson(`/api/notebook/reviews?${params.toString()}`);
}

export async function upsertPeriodicReview(payload) {
  return apiJson('/api/notebook/reviews', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function usePeriodicReviewsList(periodType = '') {
  return useQuery({
    queryKey: proKeys.reviewsList(periodType),
    queryFn: () => listPeriodicReviews(periodType),
    staleTime: 30_000,
  });
}

export function usePeriodicReview({ periodType, periodKey, accountId, enabled = true }) {
  return useQuery({
    queryKey: proKeys.review(periodType, periodKey, accountId),
    queryFn: () => getPeriodicReview({ periodType, periodKey, accountId }),
    enabled: Boolean(enabled && periodType && periodKey),
    placeholderData: keepPreviousData,
  });
}

export function useUpsertPeriodicReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: upsertPeriodicReview,
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['notebook', 'reviews'] });
      qc.invalidateQueries({
        queryKey: proKeys.review(vars.periodType, vars.periodKey, vars.accountId),
      });
    },
  });
}

// ---------------------------------------------------------------------------
// 6. Global Journal Search & Cross-Device Chart Drawings
// ---------------------------------------------------------------------------
export async function searchJournal(q) {
  const trimmed = String(q || '').trim();
  if (trimmed.length < 2) {
    return {
      trades: [],
      notebookEntries: [],
      strategies: [],
      periodicReviews: [],
      accounts: [],
    };
  }
  return apiJson(`/api/users/search-journal?q=${encodeURIComponent(trimmed)}`);
}

export function useJournalSearch(q) {
  const trimmed = String(q || '').trim();
  return useQuery({
    queryKey: proKeys.journalSearch(trimmed),
    queryFn: () => searchJournal(trimmed),
    enabled: trimmed.length >= 2,
    staleTime: 20_000,
  });
}

export async function getUserChartDrawings(symbol) {
  return apiJson(`/api/users/chart-drawings/${encodeURIComponent(symbol)}`);
}

export async function saveUserChartDrawings(symbol, drawings) {
  return apiJson(`/api/users/chart-drawings/${encodeURIComponent(symbol)}`, {
    method: 'PUT',
    body: JSON.stringify({ drawings }),
  });
}
