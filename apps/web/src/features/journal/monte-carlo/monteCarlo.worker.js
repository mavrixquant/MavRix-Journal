import { runMonteCarloSweep } from '@/shared/trading/monteCarlo';

self.onmessage = (event) => {
  const { jobId, trades, config } = event.data || {};
  try {
    const result = runMonteCarloSweep({
      trades,
      config,
      onProgress: (progress) => {
        self.postMessage({ type: 'progress', jobId, progress });
      },
    });
    self.postMessage({ type: 'result', jobId, result });
  } catch (err) {
    self.postMessage({
      type: 'error',
      jobId,
      error: err?.message || 'Monte Carlo simulation failed',
    });
  }
};
