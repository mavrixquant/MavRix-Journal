import {
  useQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { apiJson } from './client';
import { accountsKeys } from './accounts';
import { useSSEFallback } from '@/shared/api/sse';

export { generateTradeId } from '@/shared/trading/tradeId';

export const tradesKeys = {
  all: ['trades'],
  byAccount: (accountId) => ['trades', accountId],
};

export async function getTrades(accountId) {
  const data = await apiJson(
    `/api/trades?accountId=${encodeURIComponent(accountId)}`
  );
  return Array.isArray(data?.trades) ? data.trades : [];
}

export async function createTrade(accountId, tradeData) {
  const data = await apiJson('/api/trades', {
    method: 'POST',
    body: JSON.stringify({ ...tradeData, accountId }),
  });
  return data.trade;
}

export async function createTrades(accountId, tradesArray) {
  return apiJson('/api/trades/bulk', {
    method: 'POST',
    body: JSON.stringify({ accountId, trades: tradesArray }),
  });
}

export async function updateTrade(tradeId, tradeData) {
  const data = await apiJson(`/api/trades/${tradeId}`, {
    method: 'PATCH',
    body: JSON.stringify(tradeData),
  });
  return data.trade;
}

export async function bulkUpdateTrades(payload) {
  return apiJson('/api/trades/bulk', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteTrade(tradeId) {
  return apiJson(`/api/trades/${tradeId}`, { method: 'DELETE' });
}

export async function deleteTradesByAccountId(accountId) {
  return apiJson(`/api/trades/by-account/${accountId}`, { method: 'DELETE' });
}

export async function addCustomColumn(accountId, columnName) {
  return apiJson(`/api/trades/by-account/${accountId}/columns`, {
    method: 'POST',
    body: JSON.stringify({ name: columnName }),
  });
}

export async function deleteCustomColumn(accountId, columnName) {
  return apiJson(
    `/api/trades/by-account/${accountId}/columns/${encodeURIComponent(columnName)}`,
    { method: 'DELETE' }
  );
}

export async function renameCustomColumn(accountId, oldName, newName) {
  return apiJson(
    `/api/trades/by-account/${accountId}/columns/${encodeURIComponent(oldName)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ newName }),
    }
  );
}


export async function renameColumnValue(accountId, columnName, { oldValue, newValue }) {
  return apiJson(
    `/api/trades/by-account/${accountId}/columns/${encodeURIComponent(columnName)}/rename-value`,
    {
      method: 'POST',
      body: JSON.stringify({ oldValue, newValue }),
    }
  );
}

export async function clearColumnValue(accountId, columnName, { value }) {
  return apiJson(
    `/api/trades/by-account/${accountId}/columns/${encodeURIComponent(columnName)}/clear-value`,
    {
      method: 'POST',
      body: JSON.stringify({ value }),
    }
  );
}

export async function upsertTradeLegs(tradeId, { legs, recalculateTrade = true }) {
  const data = await apiJson(`/api/trades/${encodeURIComponent(tradeId)}/legs`, {
    method: 'PUT',
    body: JSON.stringify({ legs, recalculateTrade }),
  });
  return data.trade;
}

export async function upsertTradeOptions(tradeId, { optionsDetails }) {
  const data = await apiJson(`/api/trades/${encodeURIComponent(tradeId)}/options`, {
    method: 'PUT',
    body: JSON.stringify({ optionsDetails }),
  });
  return data.trade;
}

export async function parsePdfStatement({ fileName, base64Data }) {
  return apiJson('/api/imports/pdf', {
    method: 'POST',
    body: JSON.stringify({ fileName, base64Data }),
  });
}


export function useTrades(accountId, { refetchInterval } = {}) {
  const sseFallback = useSSEFallback();

  const interval =
    refetchInterval !== undefined
      ? refetchInterval
      : sseFallback
        ? 10_000
        : false;

  return useQuery({
    queryKey: tradesKeys.byAccount(accountId),
    queryFn: () => getTrades(accountId),
    enabled: !!accountId,
    refetchInterval: accountId ? interval : false,
  });
}

export function useBulkCreateTrades() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, trades }) => createTrades(accountId, trades),
    onSuccess: (_result, { accountId }) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
      qc.invalidateQueries({ queryKey: ['strategies'] });
      qc.invalidateQueries({ queryKey: ['notebook'] });
    },
  });
}

export function useCreateTrade() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, data }) => createTrade(accountId, data),
    onSuccess: (_result, { accountId }) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
      qc.invalidateQueries({ queryKey: ['strategies'] });
      qc.invalidateQueries({ queryKey: ['notebook'] });
    },
  });
}

export function useUpdateTrade() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ tradeId, data }) => updateTrade(tradeId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tradesKeys.all });
      qc.invalidateQueries({ queryKey: ['strategies'] });
      qc.invalidateQueries({ queryKey: ['notebook'] });
    },
  });
}

export function useBulkUpdateTrades() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: bulkUpdateTrades,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tradesKeys.all });
      qc.invalidateQueries({ queryKey: ['strategies'] });
      qc.invalidateQueries({ queryKey: ['notebook'] });
    },
  });
}

export function useDeleteTrade() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tradeId) => deleteTrade(tradeId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: tradesKeys.all });
      qc.invalidateQueries({ queryKey: ['strategies'] });
      qc.invalidateQueries({ queryKey: ['notebook'] });
    },
  });
}

export function useDeleteTradesByAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (accountId) => deleteTradesByAccountId(accountId),
    onSuccess: (_result, accountId) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
      qc.invalidateQueries({ queryKey: ['strategies'] });
      qc.invalidateQueries({ queryKey: ['notebook'] });
    },
  });
}

export function useAddCustomColumn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, name }) => addCustomColumn(accountId, name),
    onSuccess: (_r, { accountId }) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
    },
  });
}

export function useDeleteCustomColumn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, name }) => deleteCustomColumn(accountId, name),
    onSuccess: (_r, { accountId }) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
    },
  });
}

export function useRenameCustomColumn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, oldName, newName }) =>
      renameCustomColumn(accountId, oldName, newName),
    onSuccess: (_r, { accountId }) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
    },
  });
}

export function useRenameColumnValue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, columnName, oldValue, newValue }) =>
      renameColumnValue(accountId, columnName, { oldValue, newValue }),
    onSuccess: (_r, { accountId }) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

export function useClearColumnValue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ accountId, columnName, value }) =>
      clearColumnValue(accountId, columnName, { value }),
    onSuccess: (_r, { accountId }) => {
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(accountId) });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

export function subscribeToTrades(accountId, callback) {
  let cancelled = false;
  let timer = null;

  const tick = async () => {
    if (cancelled) return;
    try {
      const trades = await getTrades(accountId);
      if (!cancelled) callback(trades);
    } catch (err) {
      console.error('[trades] poll error:', err);
    }
    if (!cancelled) timer = setTimeout(tick, 10_000);
  };

  tick();
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
  };
}