import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, CloudUpload, WifiOff, CheckCircle2, X } from 'lucide-react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';

import Portal from '@/shared/components/Portal';
import { useOnlineStatus } from '@/shared/hooks/useOnlineStatus';
import { useAccounts } from '@/shared/api/accounts';
import { createTrade, tradesKeys } from '@/shared/api/trades';
import {
  listOfflineTradeDrafts,
  saveOfflineTradeDraft,
  syncOfflineTradeDrafts,
} from './offlineDraftQueue';
import VoiceNoteButton from './VoiceNoteButton';

export default function MobileFieldCompanion({ accountId }) {
  const isOnline = useOnlineStatus();
  const qc = useQueryClient();
  const { data: accounts = [] } = useAccounts();

  const targetAccountId = useMemo(() => {
    if (accountId && !String(accountId).startsWith('__ALL_')) return accountId;
    return accounts.find((a) => a.type !== 'Backtest')?.id || accounts[0]?.id || '';
  }, [accountId, accounts]);

  const [open, setOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const [symbol, setSymbol] = useState('NQ');
  const [direction, setDirection] = useState('Long');
  const [pnl, setPnl] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');

  const refreshQueueCount = useCallback(async () => {
    const drafts = await listOfflineTradeDrafts();
    setPendingCount(drafts.length);
  }, []);

  const handleSyncNow = useCallback(async ({ silent = false } = {}) => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const res = await syncOfflineTradeDrafts(async (draft) => {
        await createTrade(draft.accountId, draft);
      });
      if (res.synced > 0) {
        toast.success(`Synced ${res.synced} offline trade draft${res.synced > 1 ? 's' : ''}`);
        qc.invalidateQueries({ queryKey: tradesKeys.all });
      } else if (!silent && res.failed > 0) {
        toast.error(`${res.failed} offline draft(s) still waiting to sync.`);
      }
      setPendingCount(res.remaining);
    } finally {
      setSyncing(false);
    }
  }, [qc]);

  useEffect(() => {
    void refreshQueueCount();
  }, [refreshQueueCount]);

  useEffect(() => {
    if (isOnline && pendingCount > 0) {
      void handleSyncNow({ silent: true });
    }
  }, [isOnline, pendingCount, handleSyncNow]);

  const handleCapture = async (e) => {
    e.preventDefault();
    const sym = symbol.trim().toUpperCase();
    if (!sym) {
      toast.error('Symbol is required');
      return;
    }
    if (!targetAccountId) {
      toast.error('Create a trading account first');
      return;
    }

    const now = new Date();
    const date = now.toISOString().slice(0, 10);
    const hhmm = now.toISOString().slice(11, 16);

    const payload = {
      accountId: targetAccountId,
      date,
      entryTime: hhmm,
      exitTime: hhmm,
      direction,
      symbol: sym,
      quantity: Math.max(0.0001, Number(quantity) || 1),
      pnl: Number(pnl) || 0,
      notes: notes.trim(),
    };

    if (!isOnline) {
      await saveOfflineTradeDraft(payload);
      await refreshQueueCount();
      toast.success('Saved offline to Pocket Desk queue — will sync automatically when online.');
      setNotes('');
      setPnl('');
      setOpen(false);
      return;
    }

    try {
      await createTrade(targetAccountId, payload);
      qc.invalidateQueries({ queryKey: tradesKeys.byAccount(targetAccountId) });
      toast.success(`Logged ${sym} (${direction}) from Pocket Desk`);
      setNotes('');
      setPnl('');
      setOpen(false);
    } catch {
      await saveOfflineTradeDraft(payload);
      await refreshQueueCount();
      toast.info('Connection interrupted — saved locally to offline queue.');
      setOpen(false);
    }
  };

  return (
    <>
      {/* Thumb-Zone Floating Action Button on Mobile/Tablet (<1024px) */}
      <div className="fixed bottom-16 right-4 z-[900] flex items-center gap-2 lg:hidden">
        {pendingCount > 0 && (
          <button
            type="button"
            onClick={() => handleSyncNow({ silent: false })}
            disabled={!isOnline || syncing}
            className="flex items-center gap-1.5 rounded-full border border-[#E4B45A]/45 bg-[#101217]/95 px-3 py-2 text-[11px] font-semibold text-[#E4B45A] shadow-xl backdrop-blur"
          >
            <CloudUpload size={13} />
            <span>{syncing ? 'Syncing…' : `${pendingCount} Queued`}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Quick Field Capture"
          className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E4B45A] text-[#090B0E] shadow-xl ring-2 ring-[#E4B45A]/30 transition active:scale-95"
        >
          <Plus size={20} strokeWidth={2.5} />
        </button>
      </div>

      {open && (
        <Portal>
          <div
            className="fixed inset-0 z-[1250] flex items-end justify-center bg-black/70 backdrop-blur-xs lg:items-center lg:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <form
              onSubmit={handleCapture}
              className="w-full max-w-md rounded-t-2xl border border-white/10 bg-[#101217] p-5 pb-7 text-[#F2F4F8] shadow-2xl lg:rounded-2xl lg:pb-5"
            >
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white">Pocket Desk Quick Capture</h3>
                  <p className="text-[11px] text-[#9098A9]">
                    {isOnline ? 'Instant journal sync' : 'Offline — queues in IndexedDB until connected'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-[#9098A9] hover:bg-white/5 hover:text-white"
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              {!isOnline && (
                <div className="mb-3 flex items-center gap-2 rounded-lg border border-[#E4B45A]/30 bg-[#E4B45A]/10 px-3 py-1.5 text-[11px] text-[#E4B45A]">
                  <WifiOff size={13} />
                  <span>Offline queue active ({pendingCount} saved locally)</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <label className="text-[11px] text-[#9098A9]">
                  Symbol
                  <input
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value.toUpperCase())}
                    placeholder="NQ / EURUSD"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-[#E4B45A]"
                    required
                  />
                </label>

                <label className="text-[11px] text-[#9098A9]">
                  Side
                  <div className="mt-1 grid grid-cols-2 gap-1 rounded-lg border border-white/10 bg-[#0A0C10] p-0.5">
                    {['Long', 'Short'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setDirection(d)}
                        className={`rounded-md py-1.5 text-xs font-bold transition ${
                          direction === d
                            ? d === 'Long'
                              ? 'bg-[#18D49E]/20 text-[#18D49E]'
                              : 'bg-[#F45866]/20 text-[#F45866]'
                            : 'text-[#9098A9]'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </label>

                <label className="text-[11px] text-[#9098A9]">
                  Qty / Lots
                  <input
                    type="number"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs font-mono text-white outline-none focus:border-[#E4B45A]"
                  />
                </label>

                <label className="text-[11px] text-[#9098A9]">
                  Realized P&L
                  <input
                    type="number"
                    step="any"
                    value={pnl}
                    onChange={(e) => setPnl(e.target.value)}
                    placeholder="0.00"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs font-mono text-white outline-none focus:border-[#E4B45A]"
                  />
                </label>
              </div>

              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] text-[#9098A9]">Field Note</span>
                  <VoiceNoteButton
                    onTranscript={(text) =>
                      setNotes((prev) => (prev ? `${prev} ${text}` : text))
                    }
                  />
                </div>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Setup, execution discipline, mindset..."
                  className="w-full rounded-lg border border-white/10 bg-[#0A0C10] px-3 py-2 text-xs text-white outline-none focus:border-[#E4B45A]"
                />
              </div>

              <button
                type="submit"
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#E4B45A] py-2.5 text-xs font-bold text-[#090B0E] transition hover:brightness-105"
              >
                <CheckCircle2 size={15} />
                <span>{isOnline ? 'Log Trade Now' : 'Save Offline Draft'}</span>
              </button>
            </form>
          </div>
        </Portal>
      )}
    </>
  );
}
