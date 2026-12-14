import * as svc from '../services/proFeatures.service.js';
import { HttpError } from '../middleware/error.js';

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

// Trade Attachments
export const listAttachments = wrap(async (req, res) => {
  const attachments = await svc.listTradeAttachments(req.userId, req.params.id);
  res.json({ attachments });
});

export const createAttachment = wrap(async (req, res) => {
  const attachment = await svc.createTradeAttachment(req.userId, req.params.id, req.body);
  res.status(201).json({ attachment });
});

export const deleteAttachment = wrap(async (req, res) => {
  res.json(await svc.deleteTradeAttachment(req.userId, req.params.attachmentId));
});

// Trade Chart Replay & OHLC Enrichment & Leg Grouping
export const getTradeChartBars = wrap(async (req, res) => {
  const interval = typeof req.query.interval === 'string' ? req.query.interval : '5m';
  res.json(await svc.getTradeChartBars(req.userId, req.params.id, { interval }));
});

export const enrichMfeMae = wrap(async (req, res) => {
  res.json(await svc.enrichTradesMfeMae(req.userId, req.body));
});

export const groupLegs = wrap(async (req, res) => {
  res.json(await svc.groupOrUngroupTradeLegs(req.userId, req.body));
});

// Account Cash Events & Tax Summary
export const listCashEvents = wrap(async (req, res) => {
  res.json(await svc.listAccountCashEvents(req.userId, req.params.id));
});

export const createCashEvent = wrap(async (req, res) => {
  const event = await svc.createAccountCashEvent(req.userId, req.params.id, req.body);
  res.status(201).json({ event });
});

export const updateCashEvent = wrap(async (req, res) => {
  const event = await svc.updateAccountCashEvent(req.userId, req.params.id, req.params.eventId, req.body);
  res.json({ event });
});

export const deleteCashEvent = wrap(async (req, res) => {
  res.json(await svc.deleteAccountCashEvent(req.userId, req.params.id, req.params.eventId));
});

export const getTaxSummary = wrap(async (req, res) => {
  const summary = await svc.getAccountTaxSummary(req.userId, req.params.id, {
    year: req.query.year,
  });
  if (req.query.format === 'csv') {
    const filename = `mavrix-tax-summary-${req.params.id}-${summary.year}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('X-Suggested-Filename', filename);
    res.send(summary.csv);
    return;
  }
  res.json(summary);
});

// Periodic Reviews
export const listPeriodicReviews = wrap(async (req, res) => {
  const periodType = typeof req.query.periodType === 'string' ? req.query.periodType : undefined;
  const reviews = await svc.listPeriodicReviews(req.userId, { periodType });
  res.json({ reviews });
});

export const getPeriodicReview = wrap(async (req, res) => {
  const periodType = req.query.periodType === 'monthly' ? 'monthly' : 'weekly';
  const periodKey = typeof req.query.periodKey === 'string' ? req.query.periodKey : '';
  if (!periodKey) throw new HttpError(400, 'periodKey query param required');
  const accountId = typeof req.query.accountId === 'string' ? req.query.accountId : null;
  res.json(await svc.getPeriodicReview(req.userId, { periodType, periodKey, accountId }));
});

export const upsertPeriodicReview = wrap(async (req, res) => {
  res.json(await svc.upsertPeriodicReview(req.userId, req.body));
});

// Global Search
export const searchJournal = wrap(async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json(await svc.searchJournal(req.userId, q));
});

// Cross-Device Chart Drawings
export const getChartDrawings = wrap(async (req, res) => {
  res.json(await svc.getChartDrawings(req.userId, req.params.symbol));
});

export const upsertChartDrawings = wrap(async (req, res) => {
  res.json(await svc.upsertChartDrawings(req.userId, req.params.symbol, req.body.drawings));
});
