import { useCallback, useEffect, useRef, useState } from 'react';
import { runMonteCarloSweep } from '@/shared/trading/monteCarlo';

export function useMonteCarloSimulation() {
  const [result, setResult] = useState(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ pct: 0, completedTiers: 0, totalTiers: 0 });
  const [error, setError] = useState(null);

  const workerRef = useRef(null);
  const activeJobRef = useRef(0);

  const initWorker = useCallback(() => {
    if (typeof Worker === 'undefined') return null;
    if (workerRef.current) return workerRef.current;

    const w = new Worker(new URL('./monteCarlo.worker.js', import.meta.url), {
      type: 'module',
    });

    w.onmessage = (event) => {
      const { type, jobId, progress: prog, result: res, error: errMsg } = event.data || {};
      if (jobId !== activeJobRef.current) return;

      if (type === 'progress') {
        setProgress(prog || { pct: 0, completedTiers: 0, totalTiers: 0 });
      } else if (type === 'result') {
        setResult(res);
        setRunning(false);
        setProgress({ pct: 100, completedTiers: res?.tiers?.length || 0, totalTiers: res?.tiers?.length || 0 });
        setError(null);
      } else if (type === 'error') {
        setError(errMsg || 'Simulation failed');
        setRunning(false);
      }
    };

    w.onerror = (err) => {
      setError(err?.message || 'Simulation worker crashed');
      setRunning(false);
      workerRef.current?.terminate();
      workerRef.current = null;
    };

    workerRef.current = w;
    return w;
  }, []);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  const runSimulation = useCallback(
    (trades, config) => {
      const jobId = activeJobRef.current + 1;
      activeJobRef.current = jobId;
      setError(null);
      setRunning(true);
      setProgress({ pct: 0, completedTiers: 0, totalTiers: config?.sweepTiers?.length || 6 });

      // Strip bulky non-numeric fields before posting across Worker boundary
      const lightweightTrades = (trades || []).map((t) => ({
        id: t.id,
        date: t.date,
        entry: t.entry,
        entryTime: t.entryTime,
        entryMinutes: t.entryMinutes,
        strategyId: t.strategyId,
        strategy: typeof t.strategy === 'string' ? t.strategy : t.strategy?.id ?? t.strategy?.name ?? null,
        symbol: t.symbol,
        session: t.session,
        dir: t.dir,
        direction: t.direction,
        realizedR: t.realizedR,
        slPoints: t.slPoints,
        mae: t.mae,
        mfe: t.mfe,
        entryPrice: t.entryPrice,
        stopLoss: t.stopLoss,
        exitPrice: t.exitPrice,
        pnl: t.pnl,
        netPnl: t.netPnl,
        commission: t.commission,
      }));

      const worker = initWorker();
      if (worker) {
        worker.postMessage({ jobId, trades: lightweightTrades, config });
        return;
      }

      // Synchronous fallback (unit test / non-worker browser environment)
      try {
        const res = runMonteCarloSweep({
          trades: lightweightTrades,
          config,
          onProgress: (p) => {
            if (activeJobRef.current === jobId) setProgress(p);
          },
        });
        if (activeJobRef.current === jobId) {
          setResult(res);
          setRunning(false);
        }
      } catch (err) {
        if (activeJobRef.current === jobId) {
          setError(err?.message || 'Simulation failed');
          setRunning(false);
        }
      }
    },
    [initWorker]
  );

  return { result, running, progress, error, runSimulation };
}
