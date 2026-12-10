import {
  notebookDateParamSchema,
  notebookMonthQuerySchema,
} from '@mavrix/shared/validators';
import * as svc from '../services/notebook.service.js';
import { HttpError } from '../middleware/error.js';

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

function parseDate(raw) {
  const parsed = notebookDateParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid date');
  }
  return parsed.data;
}

function parseMonth(raw) {
  const parsed = notebookMonthQuerySchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message || 'Invalid month');
  }
  return parsed.data;
}

export const getMonth = wrap(async (req, res) => {
  const month = parseMonth(req.query.month);
  res.json(await svc.getMonthSummary(req.userId, month));
});

export const getEntry = wrap(async (req, res) => {
  const date = parseDate(req.query.date);
  const scope = typeof req.query.scope === 'string' && req.query.scope.trim() ? req.query.scope.trim() : 'live_demo';
  res.json(await svc.getEntry(req.userId, date, { scope }));
});

export const upsertEntry = wrap(async (req, res) => {
  const date = parseDate(req.params.date);
  res.json({ entry: await svc.upsertEntry(req.userId, date, req.body) });
});

export const listChecklist = wrap(async (req, res) => {
  res.json({ items: await svc.listChecklist(req.userId) });
});

export const createChecklistItem = wrap(async (req, res) => {
  res.status(201).json({ item: await svc.createChecklistItem(req.userId, req.body) });
});

export const updateChecklistItem = wrap(async (req, res) => {
  res.json({ item: await svc.updateChecklistItem(req.userId, req.params.id, req.body) });
});

export const deleteChecklistItem = wrap(async (req, res) => {
  res.json(await svc.deleteChecklistItem(req.userId, req.params.id));
});

export const reorderChecklist = wrap(async (req, res) => {
  res.json({ items: await svc.reorderChecklist(req.userId, req.body.orderedIds) });
});

export const resetChecklist = wrap(async (req, res) => {
  res.json({ items: await svc.resetChecklistDefaults(req.userId) });
});
