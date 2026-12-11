import * as reportsService from '../services/reports.service.js';

export async function preview(req, res, next) {
  try {
    const { accountId, period, dateFrom, dateTo, hideAmounts, showAccountName, includeTrades, title } = req.query;
    const report = await reportsService.getPreviewReport(req.userId, {
      accountId: typeof accountId === 'string' && accountId.trim() ? accountId.trim() : null,
      period: typeof period === 'string' ? period : 'all',
      dateFrom: typeof dateFrom === 'string' ? dateFrom : null,
      dateTo: typeof dateTo === 'string' ? dateTo : null,
      hideAmounts: hideAmounts === 'true' || hideAmounts === '1',
      showAccountName: showAccountName !== 'false' && showAccountName !== '0',
      includeTrades: includeTrades === 'true' || includeTrades === '1',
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
