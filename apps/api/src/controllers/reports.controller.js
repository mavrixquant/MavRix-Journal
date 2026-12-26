import * as reportsService from '../services/reports.service.js';

export async function preview(req, res, next) {
  try {
    const {
      accountId,
      shareType,
      period,
      dateFrom,
      dateTo,
      tradeIds,
      hideAmounts,
      showAccountName,
      includeTrades,
      includeNotes,
      includeCalendar,
      includeEquityCurve,
      includeBreakdowns,
      snapshotOnly,
      title,
    } = req.query;
    const parsedTradeIds =
      typeof tradeIds === 'string' && tradeIds.trim()
        ? tradeIds.split(',').map((s) => s.trim()).filter(Boolean)
        : Array.isArray(tradeIds)
          ? tradeIds
          : [];
    const report = await reportsService.getPreviewReport(req.userId, {
      accountId: typeof accountId === 'string' && accountId.trim() ? accountId.trim() : null,
      shareType: typeof shareType === 'string' ? shareType : 'performance',
      period: typeof period === 'string' ? period : 'all',
      dateFrom: typeof dateFrom === 'string' ? dateFrom : null,
      dateTo: typeof dateTo === 'string' ? dateTo : null,
      tradeIds: parsedTradeIds,
      hideAmounts: hideAmounts === 'true' || hideAmounts === '1',
      showAccountName: showAccountName !== 'false' && showAccountName !== '0',
      includeTrades: includeTrades === 'true' || includeTrades === '1',
      includeNotes: includeNotes === 'true' || includeNotes === '1',
      includeCalendar: includeCalendar !== 'false' && includeCalendar !== '0',
      includeEquityCurve: includeEquityCurve !== 'false' && includeEquityCurve !== '0',
      includeBreakdowns: includeBreakdowns !== 'false' && includeBreakdowns !== '0',
      snapshotOnly:
        snapshotOnly === 'true' || snapshotOnly === '1'
          ? true
          : snapshotOnly === 'false' || snapshotOnly === '0'
            ? false
            : undefined,
      title: typeof title === 'string' ? title : '',
    });
    res.json({ report });
  } catch (e) {
    next(e);
  }
}

export async function listShares(req, res, next) {
  try {
    const shares = await reportsService.listUserShares(req.userId);
    res.json({ shares });
  } catch (e) {
    next(e);
  }
}

export async function createShare(req, res, next) {
  try {
    const result = await reportsService.createShareLink(req.userId, req.body);
    res.status(201).json(result);
  } catch (e) {
    next(e);
  }
}

export async function revokeShare(req, res, next) {
  try {
    const result = await reportsService.revokeShareLink(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
}

export async function getPublic(req, res, next) {
  try {
    const data = await reportsService.getPublicReportByToken(req.params.token);
    res.json(data);
  } catch (e) {
    next(e);
  }
}

export async function getPublicByHandle(req, res, next) {
  try {
    const data = await reportsService.getPublicTearSheetByHandle(req.params.handle);
    res.json(data);
  } catch (e) {
    next(e);
  }
}

export async function listPublicAnnotations(req, res, next) {
  try {
    const data = await reportsService.listPublicReportAnnotations(req.params.token);
    res.json(data);
  } catch (e) {
    next(e);
  }
}

export async function createPublicAnnotation(req, res, next) {
  try {
    const annotation = await reportsService.createPublicReportAnnotation(req.params.token, req.body);
    res.status(201).json({ annotation });
  } catch (e) {
    next(e);
  }
}

export async function listTradeAnnotations(req, res, next) {
  try {
    const annotations = await reportsService.listTradeAnnotationsForOwner(req.userId, req.params.tradeId);
    res.json({ annotations });
  } catch (e) {
    next(e);
  }
}

export async function createTradeAnnotation(req, res, next) {
  try {
    const annotation = await reportsService.createTradeAnnotationForOwner(req.userId, req.params.tradeId, req.body);
    res.status(201).json({ annotation });
  } catch (e) {
    next(e);
  }
}

export async function deleteTradeAnnotation(req, res, next) {
  try {
    const result = await reportsService.deleteTradeAnnotationForOwner(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
}
