import { Router } from 'express';
import { requireAuth, requireAuthSSE, requireVerified } from '../middleware/auth.js';
import { addClient, removeClient, getClientCount } from '../lib/broadcaster.js';
import { issueSseTicket } from '../lib/sseTickets.js';
import { rateLimit } from '../lib/rateLimit.js';

export const eventsRoutes = Router();

const KEEP_ALIVE_MS = 25_000;

const ticketLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many event stream ticket requests. Slow down.',
});

eventsRoutes.post('/ticket', requireAuth, requireVerified, ticketLimiter, async (req, res, next) => {
  try {
    const ticket = await issueSseTicket({
      userId: req.userId,
      sv: req.userSv,
      role: req.userRole,
    });
    res.json({ ticket });
  } catch (e) {
    next(e);
  }
});

eventsRoutes.get('/', requireAuthSSE, requireVerified, (req, res) => {
  const userId = req.userId;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  req.socket.setNoDelay(true);
  req.socket.setKeepAlive(true);

  res.flushHeaders();

  res.write(`event: hello\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);

  addClient(userId, res);

  console.log(
    `[sse] connect  user=${userId.slice(0, 8)}… clients=${getClientCount(userId)}`
  );

  const keepAlive = setInterval(() => {
    try {
      res.write(`: ping ${Date.now()}\n\n`);
    } catch {
    }
  }, KEEP_ALIVE_MS);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(keepAlive);
    removeClient(userId, res);
    console.log(
      `[sse] disconnect user=${userId.slice(0, 8)}… clients=${getClientCount(userId)}`
    );
  };

  res.on('close', cleanup);
  res.on('error', cleanup);
});