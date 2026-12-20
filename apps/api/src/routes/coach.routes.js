import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireVerified } from '../middleware/auth.js';
import * as svc from '../services/publicAndCoach.service.js';

export const coachRoutes = Router();

coachRoutes.use(requireAuth, requireVerified);

const createCohortSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional().default(''),
  maxMembers: z.number().int().min(2).max(50).optional().default(50),
});

const joinCohortSchema = z.object({
  inviteCode: z.string().trim().min(4).max(32),
});

const createDrillSchema = z.object({
  targetUserId: z.string().trim().max(64).nullable().optional(),
  title: z.string().trim().min(1).max(120),
  instructions: z.string().trim().max(1000).optional().default(''),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  symbol: z.string().trim().max(24).nullable().optional(),
  minScore: z.number().int().min(1).max(5).nullable().optional(),
});

const submitDrillSchema = z.object({
  studentNotes: z.string().trim().min(1).max(2000),
});

const gradeDrillSchema = z.object({
  grade: z.string().trim().min(1).max(16),
  coachFeedback: z.string().trim().max(1500).optional().default(''),
});

coachRoutes.get('/cohorts', async (req, res, next) => {
  try {
    res.json(await svc.listUserCohorts(req.userId));
  } catch (e) {
    next(e);
  }
});

coachRoutes.post('/cohorts', async (req, res, next) => {
  try {
    const body = createCohortSchema.parse(req.body);
    res.status(201).json(await svc.createCohort(req.userId, body));
  } catch (e) {
    next(e);
  }
});

coachRoutes.post('/cohorts/join', async (req, res, next) => {
  try {
    const body = joinCohortSchema.parse(req.body);
    res.json(await svc.joinCohortByCode(req.userId, body));
  } catch (e) {
    next(e);
  }
});

coachRoutes.get('/cohorts/:id', async (req, res, next) => {
  try {
    res.json(await svc.getCohortDetail(req.userId, req.params.id));
  } catch (e) {
    next(e);
  }
});

coachRoutes.post('/cohorts/:id/drills', async (req, res, next) => {
  try {
    const body = createDrillSchema.parse(req.body);
    res.status(201).json(await svc.createCohortDrill(req.userId, req.params.id, body));
  } catch (e) {
    next(e);
  }
});

coachRoutes.delete('/cohorts/:id/members/:memberUserId', async (req, res, next) => {
  try {
    res.json(await svc.removeCohortMember(req.userId, req.params.id, req.params.memberUserId));
  } catch (e) {
    next(e);
  }
});

coachRoutes.post('/drills/:drillId/submit', async (req, res, next) => {
  try {
    const body = submitDrillSchema.parse(req.body);
    res.json(await svc.submitCohortDrill(req.userId, req.params.drillId, body));
  } catch (e) {
    next(e);
  }
});

coachRoutes.post('/drills/:drillId/grade', async (req, res, next) => {
  try {
    const body = gradeDrillSchema.parse(req.body);
    res.json(await svc.gradeCohortDrill(req.userId, req.params.drillId, body));
  } catch (e) {
    next(e);
  }
});
