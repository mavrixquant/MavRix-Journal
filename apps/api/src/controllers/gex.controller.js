import * as gexService from '../services/gex.service.js';

export async function list(req, res, next) {
  try {
    const days = await gexService.listGexDays(req.query.symbol);
    res.json({ days });
  } catch (e) { next(e); }
}

export async function get(req, res, next) {
  try {
    const day = await gexService.getGexDay(req.params.date, req.query.symbol);
    res.json({ day });
  } catch (e) { next(e); }
}

export async function status(_req, res, next) {
  try {
    const data = await gexService.getPublicGexStatus();
    res.json({ status: data });
  } catch (e) { next(e); }
}

export async function refresh(req, res, next) {
  try {
    const sym = req.query.symbol || req.body?.symbol;
    const result = await gexService.refreshGexForUser(sym);
    res.json(result);
  } catch (e) { next(e); }
}