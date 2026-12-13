// ============================================================================
// Background scheduler for due BrokerAccountLink periodic syncs.
// ============================================================================

import { env } from '../config/env.js';
import { runDueBrokerSyncs, resetStaleBrokerSyncLocks } from '../services/brokerSync.service.js';

let running = false;
let timer = null;
let ticking = false;

async function tick() {
  if (!running || ticking) return;
  ticking = true;
  try {
    await runDueBrokerSyncs({ maxBatch: 5 });
  } catch (err) {
    console.error('[broker-sync] scheduler tick error:', err?.message || err);
  } finally {
    ticking = false;
    if (running) {
      timer = setTimeout(tick, Math.max(10_000, Number(env.brokerSync?.pollMs || 30_000)));
    }
  }
}

export async function startBrokerSyncScheduler() {
  if (!env.brokerSync?.enabled) {
    console.log('[broker-sync] scheduler disabled via BROKER_SYNC_ENABLED=false');
    return;
  }
  if (running) return;
  running = true;
  await resetStaleBrokerSyncLocks();
  console.log(`[broker-sync] scheduler started (poll ${env.brokerSync.pollMs}ms)`);
  timer = setTimeout(tick, 5_000);
}

export function stopBrokerSyncScheduler() {
  running = false;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}
