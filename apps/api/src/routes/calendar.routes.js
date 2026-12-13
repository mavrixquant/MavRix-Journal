import { Router } from 'express';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import { requireAdmin } from '../middleware/admin.js';
import * as calendarController from '../controllers/calendar.controller.js';

export const calendarRoutes = Router();

calendarRoutes.use(requireAuth, requireVerified);

calendarRoutes.get('/', calendarController.list);
calendarRoutes.get('/currencies', calendarController.currencies);
calendarRoutes.get('/meta', calendarController.meta);
calendarRoutes.post('/sync', requireAdmin, calendarController.sync);
calendarRoutes.get('/:id', calendarController.get);