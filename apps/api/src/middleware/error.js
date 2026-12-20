import logger from '../lib/logger.js';
import { env } from '../config/env.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (req, res) => {
  res.status(404).json({ error: 'Not found', path: req.originalUrl });
};

export const errorHandler = (err, req, res, _next) => {
  if (err?.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
    });
  }

  const status = err.status || 500;
  const isInternalInProd = status >= 500 && env.isProd;
  const body = {
    error: isInternalInProd ? 'Internal server error' : (err.message || 'Internal error'),
  };
  if (err.details && !isInternalInProd) body.details = err.details;

  if (status >= 500) {
    logger.error({ err, req: { method: req.method, url: req.url, userId: req.userId ?? req.user?.id } }, err.message);
  }

  res.status(status).json(body);
};