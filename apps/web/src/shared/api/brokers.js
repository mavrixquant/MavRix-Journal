import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiJson } from './client';
import { accountsKeys } from './accounts';

export const brokerKeys = {
  all: ['broker'],
  providers: ['broker', 'providers'],
  connections: ['broker', 'connections'],
  runs: (linkId) => ['broker', 'runs', linkId],
};

export async function getBrokerCatalog() {
  return apiJson('/api/brokers/providers');
}

export async function getBridgeTemplates({ webhookUrl, token } = {}) {
  const qs = new URLSearchParams();
  if (webhookUrl) qs.set('webhookUrl', webhookUrl);
  if (token) qs.set('token', token);
  const query = qs.toString();
  return apiJson(`/api/brokers/bridge-templates${query ? `?${query}` : ''}`);
}

export async function startBrokerOAuth(provider) {
  return apiJson(`/api/brokers/oauth/${encodeURIComponent(provider)}/start`, {
    method: 'POST',
    body: JSON.stringify({ openerOrigin: window.location.origin }),
  });
}

export async function redeemBrokerOAuth(resultKey) {
  return apiJson('/api/brokers/oauth/exchange', {
    method: 'POST',
    body: JSON.stringify({ resultKey }),
  });
}

export async function getBrokerConnections() {
  const data = await apiJson('/api/brokers/connections');
  return data.connections || [];
}

export async function testBrokerConnection(payload) {
  return apiJson('/api/brokers/test', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createBrokerConnection(payload) {
  return apiJson('/api/brokers/connections', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reconnectBrokerConnection(connectionId, payload) {
  return apiJson(`/api/brokers/connections/${encodeURIComponent(connectionId)}/reconnect`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteBrokerConnection(connectionId) {
  return apiJson(`/api/brokers/connections/${encodeURIComponent(connectionId)}`, {
    method: 'DELETE',
  });
}

export async function syncBrokerLink(linkId) {
  return apiJson(`/api/brokers/links/${encodeURIComponent(linkId)}/sync`, {
    method: 'POST',
  });
}

export async function updateBrokerLink(linkId, patch) {
  const data = await apiJson(`/api/brokers/links/${encodeURIComponent(linkId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return data.link;
}

export async function rotateBrokerWebhook(linkId) {
  return apiJson(`/api/brokers/links/${encodeURIComponent(linkId)}/rotate-webhook`, {
    method: 'POST',
  });
}

export async function unlinkBrokerAccount(linkId) {
  return apiJson(`/api/brokers/links/${encodeURIComponent(linkId)}`, {
    method: 'DELETE',
  });
}

export async function getBrokerSyncRuns(linkId, limit = 30) {
  const data = await apiJson(
    `/api/brokers/links/${encodeURIComponent(linkId)}/runs?limit=${encodeURIComponent(limit)}`
  );
  return data.runs || [];
}

export function useBrokerCatalog() {
  return useQuery({
    queryKey: brokerKeys.providers,
    queryFn: getBrokerCatalog,
    staleTime: 300_000,
  });
}

export function useBrokerConnections(enabled = true) {
  return useQuery({
    queryKey: brokerKeys.connections,
    queryFn: getBrokerConnections,
    enabled,
  });
}

export function useBrokerSyncRuns(linkId, enabled = true) {
  return useQuery({
    queryKey: brokerKeys.runs(linkId),
    queryFn: () => getBrokerSyncRuns(linkId),
    enabled: !!linkId && enabled,
  });
}

export function useTestBrokerConnection() {
  return useMutation({
    mutationFn: testBrokerConnection,
  });
}

export function useCreateBrokerConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: createBrokerConnection,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brokerKeys.connections });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
      qc.invalidateQueries({ queryKey: ['trades'] });
    },
  });
}

export function useReconnectBrokerConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ connectionId, payload }) => reconnectBrokerConnection(connectionId, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brokerKeys.connections });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

export function useSyncBrokerLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId) => syncBrokerLink(linkId),
    onSuccess: (_data, linkId) => {
      qc.invalidateQueries({ queryKey: brokerKeys.connections });
      qc.invalidateQueries({ queryKey: brokerKeys.runs(linkId) });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
      qc.invalidateQueries({ queryKey: ['trades'] });
    },
  });
}

export function useUpdateBrokerLink() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ linkId, patch }) => updateBrokerLink(linkId, patch),
    onSuccess: (_data, { linkId }) => {
      qc.invalidateQueries({ queryKey: brokerKeys.connections });
      qc.invalidateQueries({ queryKey: brokerKeys.runs(linkId) });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

export function useRotateBrokerWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId) => rotateBrokerWebhook(linkId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brokerKeys.connections });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}

export function useUnlinkBrokerAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId) => unlinkBrokerAccount(linkId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: brokerKeys.connections });
      qc.invalidateQueries({ queryKey: accountsKeys.all });
    },
  });
}
