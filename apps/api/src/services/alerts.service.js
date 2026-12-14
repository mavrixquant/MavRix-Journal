import net from 'node:net';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { encryptCredentials, decryptCredentials } from '../lib/brokerCrypto.js';
import { pushNotification } from './notifications.service.js';
import { broadcastToUser } from '../lib/broadcaster.js';
import { evaluatePriceIndicatorAlert } from '@mavrix/shared';

export const FREE_ALERT_CAP = 5;
export const FREE_ALERT_CONDITIONS = new Set([
  'price_above',
  'price_below',
  'price_cross_above',
  'price_cross_below',
  'daily_loss_pct_gte',
]);

const isPro = (userPlan, userRole) =>
  userPlan === 'pro' || userRole === 'admin' || userRole === 'superadmin';

function isPrivateIpOrHost(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '169.254.169.254'
  ) {
    return true;
  }

  const ipType = net.isIP(host);
  if (ipType === 4) {
    const parts = host.split('.').map(Number);
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  } else if (ipType === 6) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

export function validateSafeWebhookUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    throw new HttpError(400, 'Invalid webhook URL');
  }
  if (parsed.protocol !== 'https:') {
    throw new HttpError(400, 'Webhook URL must use HTTPS');
  }
  if (parsed.username || parsed.password) {
    throw new HttpError(400, 'Webhook URL cannot embed credentials');
  }
  if (isPrivateIpOrHost(parsed.hostname)) {
    throw new HttpError(400, 'Webhook host is blocked for security reasons');
  }
  return parsed.toString();
}

function maskUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    const tail = u.pathname.length > 10 ? `${u.pathname.slice(0, 8)}••••${u.pathname.slice(-4)}` : '••••';
    return `${u.origin}${tail}`;
  } catch {
    return 'https://••••';
  }
}

function serializeRule(r) {
  return {
    id: r.id,
    name: r.name,
    symbol: r.symbol,
    conditionType: r.conditionType,
    threshold: r.threshold,
    tolerance: r.tolerance,
    channelInApp: r.channelInApp,
    channelPush: r.channelPush,
    channelWebhook: r.channelWebhook,
    enabled: r.enabled,
    lastTriggeredAt: r.lastTriggeredAt,
    triggerCount: r.triggerCount,
    createdAt: r.createdAt,
  };
}

function serializeWebhook(w) {
  return {
    id: w.id,
    provider: w.provider,
    label: w.label,
    urlMask: w.urlMask,
    enabled: w.enabled,
    lastSentAt: w.lastSentAt,
    lastError: w.lastError,
    createdAt: w.createdAt,
  };
}

export async function listAlertsAndWebhooks(userId) {
  const [rules, webhooks] = await Promise.all([
    prisma.alertRule.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
    prisma.userWebhookEndpoint.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } }),
  ]);
  return {
    rules: rules.map(serializeRule),
    webhooks: webhooks.map(serializeWebhook),
  };
}

export async function createAlertRule(userId, userPlan, userRole, payload) {
  const pro = isPro(userPlan, userRole);
  if (!pro) {
    const count = await prisma.alertRule.count({ where: { userId } });
    if (count >= FREE_ALERT_CAP) {
      throw new HttpError(403, `Free plan supports up to ${FREE_ALERT_CAP} alerts. Upgrade to Pro for unlimited alerts.`);
    }
    if (!FREE_ALERT_CONDITIONS.has(payload.conditionType)) {
      throw new HttpError(403, 'Indicator, VWAP, GEX & News alerts require MavRix Pro');
    }
    if (payload.channelPush || payload.channelWebhook) {
      throw new HttpError(403, 'Web Push and Webhook delivery require MavRix Pro');
    }
  }

  const row = await prisma.alertRule.create({
    data: {
      userId,
      name: payload.name,
      symbol: String(payload.symbol || '').toUpperCase().trim(),
      conditionType: payload.conditionType,
      threshold: payload.threshold,
      tolerance: payload.tolerance ?? null,
      channelInApp: payload.channelInApp !== false,
      channelPush: pro ? Boolean(payload.channelPush) : false,
      channelWebhook: pro ? Boolean(payload.channelWebhook) : false,
      enabled: payload.enabled !== false,
    },
  });
  broadcastToUser(userId, 'invalidate', { keys: [['alerts']] });
  return serializeRule(row);
}

export async function updateAlertRule(userId, userPlan, userRole, ruleId, payload) {
  const existing = await prisma.alertRule.findFirst({ where: { id: ruleId, userId } });
  if (!existing) throw new HttpError(404, 'Alert rule not found');
  const pro = isPro(userPlan, userRole);
  if (!pro) {
    if (payload.conditionType && !FREE_ALERT_CONDITIONS.has(payload.conditionType)) {
      throw new HttpError(403, 'Indicator, VWAP, GEX & News alerts require MavRix Pro');
    }
    if (payload.channelPush || payload.channelWebhook) {
      throw new HttpError(403, 'Web Push and Webhook delivery require MavRix Pro');
    }
  }

  const updated = await prisma.alertRule.update({
    where: { id: ruleId },
    data: {
      ...payload,
      ...(payload.symbol !== undefined ? { symbol: String(payload.symbol).toUpperCase().trim() } : {}),
    },
  });
  broadcastToUser(userId, 'invalidate', { keys: [['alerts']] });
  return serializeRule(updated);
}

export async function deleteAlertRule(userId, ruleId) {
  const existing = await prisma.alertRule.findFirst({ where: { id: ruleId, userId } });
  if (!existing) throw new HttpError(404, 'Alert rule not found');
  await prisma.alertRule.delete({ where: { id: ruleId } });
  broadcastToUser(userId, 'invalidate', { keys: [['alerts']] });
  return { ok: true };
}

export async function createWebhookEndpoint(userId, payload) {
  const safeUrl = validateSafeWebhookUrl(payload.url);
  const enc = encryptCredentials({ url: safeUrl });

  const row = await prisma.userWebhookEndpoint.create({
    data: {
      userId,
      provider: payload.provider,
      label: payload.label,
      encryptedUrl: enc.encrypted,
      urlIv: enc.iv,
      urlTag: enc.tag,
      urlMask: maskUrl(safeUrl),
      enabled: payload.enabled !== false,
    },
  });
  broadcastToUser(userId, 'invalidate', { keys: [['alerts']] });
  return serializeWebhook(row);
}

export async function deleteWebhookEndpoint(userId, webhookId) {
  const existing = await prisma.userWebhookEndpoint.findFirst({ where: { id: webhookId, userId } });
  if (!existing) throw new HttpError(404, 'Webhook not found');
  await prisma.userWebhookEndpoint.delete({ where: { id: webhookId } });
  broadcastToUser(userId, 'invalidate', { keys: [['alerts']] });
  return { ok: true };
}

async function dispatchWebhookPayload(endpoint, title, body, rule) {
  try {
    const dec = decryptCredentials({
      encrypted: endpoint.encryptedUrl,
      iv: endpoint.urlIv,
      tag: endpoint.urlTag,
    });
    const safeUrl = validateSafeWebhookUrl(dec.url);
    const bodyObj =
      endpoint.provider === 'discord'
        ? { content: `**${title}**\n${body}` }
        : endpoint.provider === 'slack'
        ? { text: `*${title}*\n${body}` }
        : { title, body, symbol: rule?.symbol || '', conditionType: rule?.conditionType, threshold: rule?.threshold, ts: new Date().toISOString() };

    const res = await fetch(safeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    await prisma.userWebhookEndpoint.update({
      where: { id: endpoint.id },
      data: { lastSentAt: new Date(), lastError: null },
    });
    return { ok: true };
  } catch (err) {
    await prisma.userWebhookEndpoint.update({
      where: { id: endpoint.id },
      data: { lastError: String(err?.message || 'Delivery failed').slice(0, 200) },
    });
    return { ok: false, error: err?.message };
  }
}

export async function testWebhookEndpoint(userId, webhookId) {
  const endpoint = await prisma.userWebhookEndpoint.findFirst({ where: { id: webhookId, userId } });
  if (!endpoint) throw new HttpError(404, 'Webhook not found');
  const result = await dispatchWebhookPayload(
    endpoint,
    'MavRix Journal Test Alert',
    'Your webhook integration is configured and live.',
    { symbol: 'NQ', conditionType: 'test', threshold: 0 }
  );
  broadcastToUser(userId, 'invalidate', { keys: [['alerts']] });
  return result;
}

export async function evaluateUserAlerts(userId, marketStates = []) {
  const rules = await prisma.alertRule.findMany({
    where: { userId, enabled: true },
  });
  if (rules.length === 0) return { triggered: [] };

  const webhooks = await prisma.userWebhookEndpoint.findMany({
    where: { userId, enabled: true },
  });

  const now = Date.now();
  const cooldownMs = 5 * 60_000;
  const triggered = [];

  for (const rule of rules) {
    if (rule.lastTriggeredAt && now - new Date(rule.lastTriggeredAt).getTime() < cooldownMs) {
      continue;
    }
    const candidates = (Array.isArray(marketStates) ? marketStates : []).filter(
      (ms) => !rule.symbol || String(ms?.symbol || '').toUpperCase() === rule.symbol
    );
    const hitState = candidates.find((ms) => evaluatePriceIndicatorAlert(rule, ms));
    if (!hitState) continue;

    await prisma.alertRule.update({
      where: { id: rule.id },
      data: { lastTriggeredAt: new Date(), triggerCount: { increment: 1 } },
    });

    const title = `Alert Triggered · ${rule.symbol || rule.name}`;
    const body = `${rule.name} (${rule.conditionType} @ ${rule.threshold}${hitState.price != null ? `, last ${hitState.price}` : ''})`;

    if (rule.channelInApp || rule.channelPush) {
      await pushNotification(userId, {
        type: 'price_alert',
        section: 'common',
        title,
        body,
        data: {
          ruleId: rule.id,
          symbol: rule.symbol,
          conditionType: rule.conditionType,
          threshold: rule.threshold,
          pushBrowser: rule.channelPush,
        },
      });
    }

    if (rule.channelWebhook && webhooks.length > 0) {
      for (const wh of webhooks) {
        await dispatchWebhookPayload(wh, title, body, rule);
      }
    }

    triggered.push({ id: rule.id, name: rule.name, symbol: rule.symbol });
  }

  if (triggered.length > 0) {
    broadcastToUser(userId, 'invalidate', { keys: [['alerts']] });
  }
  return { triggered };
}
