import { Router } from 'express';
import { userTagSchema, userTagUpdateSchema } from '@mavrix/shared/validators';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import * as ctrl from '../controllers/tags.controller.js';

export const tagsRoutes = Router();

tagsRoutes.use(requireAuth, requireVerified);

const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
};

tagsRoutes.get('/', ctrl.list);
tagsRoutes.post('/', validate(userTagSchema), ctrl.create);
tagsRoutes.patch('/:id', validate(userTagUpdateSchema), ctrl.update);
tagsRoutes.delete('/:id', ctrl.remove);
