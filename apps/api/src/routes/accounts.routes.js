import { Router } from 'express';
import { z } from 'zod';
import {
  DANGEROUS_OBJECT_KEYS,
  accountSchema,
  cashEventCreateSchema,
  cashEventUpdateSchema,
} from '@mavrix/shared/validators';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import * as accountsController from '../controllers/accounts.controller.js';
import * as proController from '../controllers/proFeatures.controller.js';

export const accountsRoutes = Router();

accountsRoutes.use(requireAuth, requireVerified);

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) { next(e); }
};

const columnTypeEnum = z.enum(['text', 'dropdown', 'number']);

const columnConfigEntrySchema = z.union([
  columnTypeEnum,
  z.object({
    type: columnTypeEnum,
    options: z.array(z.string().trim().min(1)).max(200).optional(),
  }),
]);

const columnConfigsSchema = z.object({
  columnConfigs: z
    .record(z.string().trim().min(1).max(64), columnConfigEntrySchema)
    .refine(
      (obj) => Object.keys(obj).every((k) => !DANGEROUS_OBJECT_KEYS.has(k)),
      'Invalid column key'
    )
    .default({}),
});

accountsRoutes.get('/', accountsController.list);
accountsRoutes.post('/', validate(accountSchema), accountsController.create);
accountsRoutes.get('/:id', accountsController.get);
accountsRoutes.patch('/:id', validate(accountSchema.partial()), accountsController.update);
accountsRoutes.patch('/:id/column-configs', validate(columnConfigsSchema), accountsController.updateColumnConfigs);
accountsRoutes.get('/:id/cash-events', proController.listCashEvents);
accountsRoutes.post('/:id/cash-events', validate(cashEventCreateSchema), proController.createCashEvent);
accountsRoutes.patch('/:id/cash-events/:eventId', validate(cashEventUpdateSchema), proController.updateCashEvent);
accountsRoutes.delete('/:id/cash-events/:eventId', proController.deleteCashEvent);
accountsRoutes.get('/:id/tax-summary', proController.getTaxSummary);
accountsRoutes.delete('/:id', accountsController.remove);