import { Router } from 'express';
import { tradeBatchSchema, bulkTradeUpdateSchema } from '@mavrix/shared/validators';
import { requireAuth } from '../middleware/auth.js';
import * as tradesController from '../controllers/trades.controller.js';

export const tradesRoutes = Router();

tradesRoutes.use(requireAuth);

const validateBatch = (req, _res, next) => {
  try {
    req.body = tradeBatchSchema.parse(req.body);
    next();
  } catch (e) { next(e); }
};

const validateBulkUpdate = (req, _res, next) => {
  try {
    req.body = bulkTradeUpdateSchema.parse(req.body);
    next();
  } catch (e) { next(e); }
};

tradesRoutes.get('/', tradesController.list);
tradesRoutes.post('/', tradesController.create);
tradesRoutes.post('/bulk', validateBatch, tradesController.bulkCreate);
tradesRoutes.patch('/bulk', validateBulkUpdate, tradesController.bulkUpdate);

tradesRoutes.delete('/by-account/:accountId', tradesController.removeByAccount);
tradesRoutes.post('/by-account/:accountId/columns', tradesController.addColumn);
tradesRoutes.delete('/by-account/:accountId/columns/:name', tradesController.deleteColumn);
tradesRoutes.patch('/by-account/:accountId/columns/:name', tradesController.renameColumn);

tradesRoutes.post(
  '/by-account/:accountId/columns/:name/rename-value',
  tradesController.renameColumnValue
);
tradesRoutes.post(
  '/by-account/:accountId/columns/:name/clear-value',
  tradesController.clearColumnValue
);

tradesRoutes.get('/:id', tradesController.get);
tradesRoutes.patch('/:id', tradesController.update);
tradesRoutes.delete('/:id', tradesController.remove);