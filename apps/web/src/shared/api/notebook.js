import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { apiJson } from './client';
import { useSSEFallback } from '@/shared/api/sse';

export const notebookKeys = {
  all: ['notebook'],
  month: (month) => ['notebook', 'month', month],
  entry: (date, scope = 'live_demo') => ['notebook', 'entry', date, scope],
  checklist: () => ['notebook', 'checklist'],
};

export async function getNotebookMonth(month) {
  return apiJson(`/api/notebook/month?month=${encodeURIComponent(month)}`);
}

export async function getNotebookEntry(date, scope = 'live_demo') {
  return apiJson(
    `/api/notebook/entry?date=${encodeURIComponent(date)}&scope=${encodeURIComponent(scope || 'live_demo')}`
  );
}

export async function upsertNotebookEntry(date, payload) {
  const data = await apiJson(`/api/notebook/entry/${encodeURIComponent(date)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return data.entry;
}

export async function getChecklistItems() {
  const data = await apiJson('/api/notebook/checklist');
  return Array.isArray(data?.items) ? data.items : [];
}

export async function createChecklistItem(payload) {
  const data = await apiJson('/api/notebook/checklist', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.item;
}

export async function updateChecklistItem(id, patch) {
  const data = await apiJson(`/api/notebook/checklist/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.item;
}

export async function deleteChecklistItem(id) {
  return apiJson(`/api/notebook/checklist/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function reorderChecklistItems(orderedIds) {
  const data = await apiJson('/api/notebook/checklist/reorder', {
    method: 'PUT',
    body: JSON.stringify({ orderedIds }),
  });
  return data.items;
}

export async function resetChecklistDefaults() {
  const data = await apiJson('/api/notebook/checklist/reset', {
    method: 'POST',
  });
  return data.items;
}

export function useNotebookMonth(month, { enabled = true } = {}) {
  const sseFallback = useSSEFallback();
  return useQuery({
    queryKey: notebookKeys.month(month),
    queryFn: () => getNotebookMonth(month),
    enabled: enabled && /^\d{4}-\d{2}$/.test(month || ''),
    staleTime: 20_000,
    placeholderData: keepPreviousData,
    refetchInterval: sseFallback ? 45_000 : false,
  });
}

export function useNotebookEntry(date, scope = 'live_demo') {
  const sseFallback = useSSEFallback();
  const normalizedScope = scope || 'live_demo';
  return useQuery({
    queryKey: notebookKeys.entry(date, normalizedScope),
    queryFn: () => getNotebookEntry(date, normalizedScope),
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(date || ''),
    staleTime: 15_000,
    placeholderData: keepPreviousData,
    refetchInterval: sseFallback ? 45_000 : false,
  });
}

export function useUpsertNotebookEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ date, data }) => upsertNotebookEntry(date, data),
    onSuccess: (entry, { date }) => {
      qc.setQueriesData({ queryKey: ['notebook', 'entry', date] }, (prev) => ({
        dayTrades: prev?.dayTrades ?? [],
        avgTradeScore: prev?.avgTradeScore ?? null,
        scope: prev?.scope ?? 'live_demo',
        entry,
      }));
      const month = date.slice(0, 7);
      qc.invalidateQueries({ queryKey: notebookKeys.month(month) });
    },
  });
}

export function useChecklistItems() {
  const sseFallback = useSSEFallback();
  return useQuery({
    queryKey: notebookKeys.checklist(),
    queryFn: getChecklistItems,
    staleTime: 30_000,
    refetchInterval: sseFallback ? 60_000 : false,
  });
}

function useInvalidateNotebook() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: notebookKeys.all });
}

export function useCreateChecklistItem() {
  const invalidate = useInvalidateNotebook();
  return useMutation({
    mutationFn: createChecklistItem,
    onSuccess: invalidate,
  });
}

export function useUpdateChecklistItem() {
  const invalidate = useInvalidateNotebook();
  return useMutation({
    mutationFn: ({ id, patch }) => updateChecklistItem(id, patch),
    onSuccess: invalidate,
  });
}

export function useDeleteChecklistItem() {
  const invalidate = useInvalidateNotebook();
  return useMutation({
    mutationFn: deleteChecklistItem,
    onSuccess: invalidate,
  });
}

export function useReorderChecklistItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: reorderChecklistItems,
    onSuccess: (items) => {
      qc.setQueryData(notebookKeys.checklist(), items);
      qc.invalidateQueries({ queryKey: notebookKeys.all });
    },
  });
}

export function useResetChecklistDefaults() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: resetChecklistDefaults,
    onSuccess: (items) => {
      qc.setQueryData(notebookKeys.checklist(), items);
      qc.invalidateQueries({ queryKey: notebookKeys.all });
    },
  });
}
