import { describe, it, expect, beforeEach } from 'vitest';
import {
  listOfflineTradeDrafts,
  saveOfflineTradeDraft,
  removeOfflineTradeDraft,
  syncOfflineTradeDrafts,
} from './offlineDraftQueue.js';

describe('offlineDraftQueue (Wave 3 PWA Mobile Companion)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('queues offline trade drafts and syncs successful ones while keeping failed drafts', async () => {
    const d1 = await saveOfflineTradeDraft({ accountId: 'acc-1', symbol: 'NQ', pnl: 150 });
    const d2 = await saveOfflineTradeDraft({ accountId: 'acc-1', symbol: 'ES', pnl: -75 });

    const queued = await listOfflineTradeDrafts();
    expect(queued).toHaveLength(2);

    const syncedSymbols = [];
    const result = await syncOfflineTradeDrafts(async (payload) => {
      if (payload.symbol === 'ES') throw new Error('Simulated timeout');
      syncedSymbols.push(payload.symbol);
    });

    expect(syncedSymbols).toEqual(['NQ']);
    expect(result).toEqual({ synced: 1, failed: 1, remaining: 1 });

    const after = await listOfflineTradeDrafts();
    expect(after).toHaveLength(1);
    expect(after[0].localId).toBe(d2.localId);

    await removeOfflineTradeDraft(d1.localId);
    await removeOfflineTradeDraft(d2.localId);
    expect(await listOfflineTradeDrafts()).toHaveLength(0);
  });
});
