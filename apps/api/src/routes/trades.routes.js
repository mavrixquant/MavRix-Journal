import { Router } from 'express';
import {
  tradeCreateSchema,
  tradeUpdateSchema,
  tradeBatchSchema,
  bulkTradeUpdateSchema,
  addCustomColumnSchema,
  renameCustomColumnSchema,
  renameColumnValueSchema,
  clearColumnValueSchema,
  tradeAttachmentCreateSchema,
  tradeEnrichMfeSchema,
  tradeGroupLegsSchema,
} from '@mavrix/shared/validators';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import * as tradesController from '../controllers/trades.controller.js';
import * as proController from '../controllers/proFeatures.controller.js';

export const tradesRoutes = Router();

tradesRoutes.use(requireAuth, requireVerified);

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) { next(e); }
};

tradesRoutes.get('/', tradesController.list);
tradesRoutes.post('/', validate(tradeCreateSchema), tradesController.create);
tradesRoutes.post('/bulk', validate(tradeBatchSchema), tradesController.bulkCreate);
tradesRoutes.patch('/bulk', validate(bulkTradeUpdateSchema), tradesController.bulkUpdate);
tradesRoutes.post('/enrich-mfe', validate(tradeEnrichMfeSchema), proController.enrichMfeMae);
tradesRoutes.post('/group-legs', validate(tradeGroupLegsSchema), proController.groupLegs);

tradesRoutes.delete('/by-account/:accountId', tradesController.removeByAccount);
tradesRoutes.post('/by-account/:accountId/columns', validate(addCustomColumnSchema), tradesController.addColumn);
tradesRoutes.delete('/by-account/:accountId/columns/:name', tradesController.deleteColumn);
tradesRoutes.patch('/by-account/:accountId/columns/:name', validate(renameCustomColumnSchema), tradesController.renameColumn);

tradesRoutes.post(
  '/by-account/:accountId/columns/:name/rename-value',
  validate(renameColumnValueSchema),
  tradesController.renameColumnValue
);
tradesRoutes.post(
  '/by-account/:accountId/columns/:name/clear-value',
  validate(clearColumnValueSchema),
  tradesController.clearColumnValue
);

tradesRoutes.get('/:id/chart-bars', proController.getTradeChartBars);
tradesRoutes.get('/:id/attachments', proController.listAttachments);
tradesRoutes.post('/:id/attachments', validate(tradeAttachmentCreateSchema), proController.createAttachment);
tradesRoutes.delete('/:id/attachments/:attachmentId', proController.deleteAttachment);

tradesRoutes.get('/:id', tradesController.get);
tradesRoutes.patch('/:id', validate(tradeUpdateSchema), tradesController.update);
tradesRoutes.delete('/:id', tradesController.remove);