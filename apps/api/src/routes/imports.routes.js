import { Router } from 'express';
import { pdfImportRequestSchema } from '@mavrix/shared/validators';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import { parsePdfStatementBuffer } from '../lib/imports/pdfParser.js';

export const importsRoutes = Router();

importsRoutes.use(requireAuth, requireVerified);

const pdfLimiter = rateLimit({
  windowMs: 60_000,
  max: 20,
  message: 'Too many PDF statement parse requests. Slow down.',
});

importsRoutes.post('/pdf', pdfLimiter, async (req, res, next) => {
  try {
    const payload = pdfImportRequestSchema.parse(req.body);
    const result = await parsePdfStatementBuffer(payload);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
