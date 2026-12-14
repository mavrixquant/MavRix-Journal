import { Router } from 'express';
import {
  notebookEntryUpsertSchema,
  checklistItemCreateSchema,
  checklistItemUpdateSchema,
  checklistReorderSchema,
  periodicReviewUpsertSchema,
} from '@mavrix/shared/validators';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import * as ctrl from '../controllers/notebook.controller.js';
import * as proCtrl from '../controllers/proFeatures.controller.js';

export const notebookRoutes = Router();

notebookRoutes.use(requireAuth, requireVerified);

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
};

notebookRoutes.get('/month', ctrl.getMonth);
notebookRoutes.get('/entry', ctrl.getEntry);
notebookRoutes.put('/entry/:date', validate(notebookEntryUpsertSchema), ctrl.upsertEntry);

notebookRoutes.get('/checklist', ctrl.listChecklist);
notebookRoutes.post('/checklist', validate(checklistItemCreateSchema), ctrl.createChecklistItem);
notebookRoutes.put('/checklist/reorder', validate(checklistReorderSchema), ctrl.reorderChecklist);
notebookRoutes.post('/checklist/reset', ctrl.resetChecklist);
notebookRoutes.patch('/checklist/:id', validate(checklistItemUpdateSchema), ctrl.updateChecklistItem);
notebookRoutes.delete('/checklist/:id', ctrl.deleteChecklistItem);

notebookRoutes.get('/reviews/list', proCtrl.listPeriodicReviews);
notebookRoutes.get('/reviews', proCtrl.getPeriodicReview);
notebookRoutes.put('/reviews', validate(periodicReviewUpsertSchema), proCtrl.upsertPeriodicReview);
