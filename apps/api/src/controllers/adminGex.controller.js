import * as svc from '../services/adminGex.service.js';
import { buildActor } from '../lib/buildActor.js';
import { writeAudit } from '../lib/audit.js';
import { getSetting, updateSettings } from '../lib/settings.js';
import {
  syncCboeGexNow,
  syncSingleSymbolNow,
  getCboeGexStatus,
  rescheduleCboeGexSync,
  runGexFeedDiagnostics,
  purgeOldAutoGexDays,
} from '../services/cboeGexSync.service.js';

export async function list(req, res, next) {
  try {
    const days = await svc.listAdminGexDays(req.query.symbol);
    res.json({ days });
  } catch (e) { next(e); }
}

export async function archive(req, res, next) {
  try {
    const result = await svc.listAdminGexArchive({
      symbol: req.query.symbol || 'ALL',
      search: req.query.search || '',
      locked: req.query.locked || 'all',
      limit: req.query.limit,
    });
    res.json(result);
  } catch (e) { next(e); }
}

export async function get(req, res, next) {
  try {
    const day = await svc.getAdminGexDay(req.params.date, req.query.symbol);
    res.json({ day });
  } catch (e) { next(e); }
}

export async function status(_req, res, next) {
  try {
    const config = await getSetting('gexConfig');
    res.json({ status: getCboeGexStatus(), config });
  } catch (e) { next(e); }
}

export async function getConfig(_req, res, next) {
  try {
    const config = await getSetting('gexConfig');
    res.json({ config });
  } catch (e) { next(e); }
}

export async function updateConfig(req, res, next) {
  try {
    const actor = await buildActor(req);
    const updated = await updateSettings({ gexConfig: req.body }, actor.id);
    const statusData = await rescheduleCboeGexSync(updated.gexConfig);
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'gex.config.update',
      targetType: 'site_setting',
      targetId: 'gexConfig',
      metadata: updated.gexConfig,
      req: actor.req,
    });
    res.json({ config: updated.gexConfig, status: statusData });
  } catch (e) { next(e); }
}

export async function diagnostics(_req, res, next) {
  try {
    const report = await runGexFeedDiagnostics();
    res.json({ diagnostics: report });
  } catch (e) { next(e); }
}

export async function syncNow(req, res, next) {
  try {
    const actor = await buildActor(req);
    const symbol = req.body?.symbol || req.query?.symbol;
    const result = symbol
      ? await syncSingleSymbolNow(symbol)
      : await syncCboeGexNow({ manual: true });
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'gex.cboe-sync',
      targetType: 'gex_day',
      targetId: symbol ? `${symbol}:${result?.date || ''}` : result?.date || null,
      metadata: {
        symbol: symbol || 'ALL',
        results: result?.results || [],
      },
      req: actor.req,
    });
    res.json({
      ...result,
      status: getCboeGexStatus(),
    });
  } catch (e) { next(e); }
}

export async function toggleLock(req, res, next) {
  try {
    const actor = await buildActor(req);
    const day = await svc.toggleGexDayLock(
      actor,
      req.params.date,
      req.query.symbol,
      req.body?.isLocked
    );
    res.json({ day });
  } catch (e) { next(e); }
}

export async function purge(req, res, next) {
  try {
    const actor = await buildActor(req);
    const cfg = await getSetting('gexConfig');
    const days = Number(req.body?.retentionDays ?? cfg?.retentionDays ?? 365);
    const result = await purgeOldAutoGexDays(days);
    await writeAudit({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'gex.purge',
      targetType: 'gex_day',
      targetId: null,
      metadata: { retentionDays: days, deleted: result.deleted, cutoffDate: result.cutoffDate },
      req: actor.req,
    });
    res.json(result);
  } catch (e) { next(e); }
}

export async function download(req, res, next) {
  try {
    const symbol = req.query.symbol;
    const scope = req.query.scope === 'all' ? 'all' : 'symbol';
    const format = req.query.format || 'json';

    const result = await svc.exportAdminGex(symbol, { scope, format });

    const safeFormat = result.filename.split('.').pop() || 'json';
    const safeSymbol = String(symbol || 'all').toUpperCase();
    res.setHeader('Content-Type', result.mime);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeSymbol}-gex-${safeFormat}"`
    );
    res.setHeader('X-Suggested-Filename', result.filename);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(result.content);
  } catch (e) { next(e); }
}

export async function upsert(req, res, next) {
  try {
    const actor = await buildActor(req);
    const overwrite =
      req.query.overwrite === 'true' || req.query.overwrite === true;
    const day = await svc.upsertGexDay(actor, req.body, { overwrite });
    res.json({ day });
  } catch (e) { next(e); }
}

export async function remove(req, res, next) {
  try {
    const actor = await buildActor(req);
    const result = await svc.deleteGexDay(
      actor,
      req.params.date,
      req.query.symbol
    );
    res.json(result);
  } catch (e) { next(e); }
}