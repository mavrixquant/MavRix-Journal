import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import * as taxSvc from '../services/taxAccounting.service.js';

export const taxRoutes = Router();

taxRoutes.use(requireAuth, requireVerified);

const corporateActionSchema = z.object({
  symbol: z.string().trim().min(1).max(24),
  actionType: z.enum(['split', 'reverse_split', 'rollover']),
  ratio: z.number().positive().nullable().optional(),
  rollAdjustment: z.number().nullable().optional(),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  notes: z.string().max(300).optional(),
  applyToExisting: z.boolean().optional().default(true),
});

taxRoutes.get('/report', async (req, res, next) => {
  try {
    const { accountId, year, method = 'fifo', baseCurrency = 'USD', format = 'json' } = req.query;
    const report = await taxSvc.generateTaxReport(req.userId, {
      accountId: accountId || null,
      year: year || null,
      method,
      baseCurrency,
    });

    if (format === 'csv') {
      res.set('Content-Type', 'text/csv; charset=utf-8');
      res.set(
        'Content-Disposition',
        `attachment; filename="mavrix_form8949_${String(year || 'all').replace(/[^a-zA-Z0-9_-]/g, '')}.csv"`
      );
      return res.send(report.csv);
    }

    return res.json(report);
  } catch (e) {
    return next(e);
  }
});

taxRoutes.get('/corporate-actions', async (req, res, next) => {
  try {
    res.json({ actions: await taxSvc.listCorporateActions(req.userId) });
  } catch (e) {
    next(e);
  }
});

taxRoutes.post('/corporate-actions', async (req, res, next) => {
  try {
    const body = corporateActionSchema.parse(req.body);
    res.status(201).json(await taxSvc.createAndApplyCorporateAction(req.userId, body));
  } catch (e) {
    next(e);
  }
});

taxRoutes.delete('/corporate-actions/:id', async (req, res, next) => {
  try {
    res.json(await taxSvc.deleteCorporateAction(req.userId, req.params.id));
  } catch (e) {
    next(e);
  }
});
