import * as svc from '../services/billing.service.js';
import { buildActor } from '../lib/buildActor.js';

export async function plans(_req, res, next) {
  try {
    res.json(svc.getPlansCatalog());
  } catch (e) { next(e); }
}

export async function me(req, res, next) {
  try {
    res.json(await svc.getBillingMe(req.userId));
  } catch (e) { next(e); }
}

export async function redeemPromo(req, res, next) {
  try {
    res.json(await svc.redeemPromoCode(req.userId, req.body.code));
  } catch (e) { next(e); }
}

export async function checkoutIntent(req, res, next) {
  try {
    res.json(await svc.submitCheckoutIntent(req.userId, req.body));
  } catch (e) { next(e); }
}

export async function adminListPromos(_req, res, next) {
  try {
    res.json({ promos: await svc.listPromos() });
  } catch (e) { next(e); }
}

export async function adminCreatePromo(req, res, next) {
  try {
    const actor = await buildActor(req);
    res.status(201).json({ promo: await svc.createPromo(actor, req.body) });
  } catch (e) { next(e); }
}

export async function adminUpdatePromo(req, res, next) {
  try {
    const actor = await buildActor(req);
    res.json({ promo: await svc.updatePromo(actor, req.params.id, req.body) });
  } catch (e) { next(e); }
}

export async function adminDeletePromo(req, res, next) {
  try {
    const actor = await buildActor(req);
    res.json(await svc.deletePromo(actor, req.params.id));
  } catch (e) { next(e); }
}

export async function adminUpgradeRequests(_req, res, next) {
  try {
    res.json({ requests: await svc.listUpgradeRequests() });
  } catch (e) { next(e); }
}

export async function adminApproveUpgrade(req, res, next) {
  try {
    const actor = await buildActor(req);
    res.json(await svc.approveUpgradeRequest(actor, req.params.userId));
  } catch (e) { next(e); }
}
