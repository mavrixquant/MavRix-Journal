import { Router } from 'express';
import { Readable } from 'node:stream';

export const nvidiaNimRoutes = Router();

const NVIDIA_UPSTREAM = 'https://integrate.api.nvidia.com/v1';

function resolveBearer(req) {
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.trim()) return auth.trim();
  const alt = req.headers['x-nvidia-api-key'];
  if (typeof alt === 'string' && alt.trim()) return `Bearer ${alt.trim()}`;
  return '';
}

function attachAbortController(req, res, timeoutMs = 45_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const cleanup = () => {
    clearTimeout(timer);
  };
  req.on('close', () => {
    if (!res.writableEnded) controller.abort();
    cleanup();
  });
  res.on('close', cleanup);
  res.on('finish', cleanup);
  return { controller, cleanup };
}

nvidiaNimRoutes.get('/v1/models', async (req, res, next) => {
  const { controller, cleanup } = attachAbortController(req, res, 15_000);
  try {
    const auth = resolveBearer(req);
    if (!auth) {
      cleanup();
      return res.status(401).json({ error: 'Missing NVIDIA NIM API key.' });
    }
    const upstream = await fetch(`${NVIDIA_UPSTREAM}/models`, {
      method: 'GET',
      headers: { Authorization: auth },
      signal: controller.signal,
    });
    const body = await upstream.text();
    cleanup();
    res.status(upstream.status);
    res.set('Content-Type', upstream.headers.get('content-type') || 'application/json');
    return res.send(body);
  } catch (err) {
    cleanup();
    if (err?.name === 'AbortError' && res.writableEnded) return undefined;
    return next(err);
  }
});

nvidiaNimRoutes.post('/v1/chat/completions', async (req, res, next) => {
  const { controller, cleanup } = attachAbortController(req, res, 60_000);
  try {
    const auth = resolveBearer(req);
    if (!auth) {
      cleanup();
      return res.status(401).json({ error: 'Missing NVIDIA NIM API key.' });
    }
    const upstream = await fetch(`${NVIDIA_UPSTREAM}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: auth,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(req.body || {}),
      signal: controller.signal,
    });

    res.status(upstream.status);
    const ct = upstream.headers.get('content-type');
    if (ct) res.set('Content-Type', ct);

    if (!upstream.body) {
      cleanup();
      return res.end();
    }
    if (ct && ct.includes('text/event-stream')) {
      res.set('Cache-Control', 'no-cache, no-transform');
      res.flushHeaders?.();
    }
    const nodeStream = Readable.fromWeb(upstream.body);
    nodeStream.on('error', (streamErr) => {
      cleanup();
      if (!res.writableEnded) res.end();
      void streamErr;
    });
    nodeStream.on('end', cleanup);
    nodeStream.pipe(res);
    return undefined;
  } catch (err) {
    cleanup();
    if (err?.name === 'AbortError' && (req.aborted || res.writableEnded)) return undefined;
    return next(err);
  }
});
