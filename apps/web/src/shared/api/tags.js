import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiJson } from './client';
import { useSSEFallback } from '@/shared/api/sse';

export const tagsKeys = {
  all: ['tags'],
  list: () => ['tags', 'list'],
};

export async function getTags() {
  const data = await apiJson('/api/tags');
  return data.tags || [];
}

export async function createTag(payload) {
  const data = await apiJson('/api/tags', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.tag;
}

export async function updateTag(id, patch) {
  const data = await apiJson(`/api/tags/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.tag;
}

export async function deleteTag(id) {
  return apiJson(`/api/tags/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function useTags({ enabled = true } = {}) {
  const sseFallback = useSSEFallback();
  return useQuery({
    queryKey: tagsKeys.list(),
    queryFn: getTags,
    enabled,
    staleTime: 30_000,
    refetchInterval: sseFallback ? 60_000 : false,
  });
}

function useInvalidateTags() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: tagsKeys.all });
    qc.invalidateQueries({ queryKey: ['trades'] });
    qc.invalidateQueries({ queryKey: ['notebook'] });
    qc.invalidateQueries({ queryKey: ['strategies'] });
  };
}

export function useCreateTag() {
  const invalidate = useInvalidateTags();
  return useMutation({
    mutationFn: createTag,
    onSuccess: invalidate,
  });
}

export function useUpdateTag() {
  const invalidate = useInvalidateTags();
  return useMutation({
    mutationFn: ({ id, patch }) => updateTag(id, patch),
    onSuccess: invalidate,
  });
}

export function useDeleteTag() {
  const invalidate = useInvalidateTags();
  return useMutation({
    mutationFn: deleteTag,
    onSuccess: invalidate,
  });
}
