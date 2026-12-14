import { describe, it, expect } from 'vitest';
import {
  APP_PAGE_REGISTRY,
  normalizePageControls,
  normalizeSiteMaintenance,
  resolveEffectivePageAccess,
  findPageKeyByPath,
  findPageKeyByApiPath,
} from './pageControls.js';

describe('pageControls shared engine', () => {
  it('normalizes default PRO flags and registry completeness', () => {
    const controls = normalizePageControls({});
    expect(APP_PAGE_REGISTRY.length).toBeGreaterThanOrEqual(15);
    expect(controls['quant.backtester'].visibility).toBe('pro');
    expect(controls['journal.dashboard'].visibility).toBe('all');
    expect(controls['journal.dashboard'].status).toBe('live');
  });

  it('matches routes and API prefixes deterministically', () => {
    expect(findPageKeyByPath('/journal')).toBe('journal.dashboard');
    expect(findPageKeyByPath('/journal/logs')).toBe('journal.logs');
    expect(findPageKeyByPath('/journal/monte-carlo')).toBe('quant.monteCarlo');
    expect(findPageKeyByPath('/backtester/abc/replay')).toBe('quant.backtester');
    expect(findPageKeyByPath('/share/token123')).toBe('public.reports');
    expect(findPageKeyByApiPath('/api/backtest-sessions/123')).toBe('quant.backtester');
    expect(findPageKeyByApiPath('/api/gex/latest')).toBe('quant.gex');
  });

  it('enforces precedence: admin bypass, blocklist > allowlist > siteMaint > status > audience', () => {
    const controls = normalizePageControls({
      'quant.backtester': {
        status: 'in_development',
        visibility: 'pro',
        allowUserIds: ['u-beta', 'u-blocked'],
        blockUserIds: ['u-blocked'],
        showTeaserInNav: true,
        message: 'Rebuilding replay engine',
      },
      'journal.notebook': {
        status: 'disabled',
        allowUserIds: ['u-beta'],
      },
    });
    const siteMaintenance = normalizeSiteMaintenance({ enabled: false });

    // Admin sees bypass + preview metadata
    const adminRes = resolveEffectivePageAccess({
      pageKey: 'quant.backtester',
      pageControls: controls,
      siteMaintenance,
      user: { id: 'adm-1', role: 'superadmin', plan: 'free' },
    });
    expect(adminRes.canVisit).toBe(true);
    expect(adminRes.adminBypass).toBe(true);
    expect(adminRes.previewMode).toBe(true);

    // Blocklist beats allowlist even when simulated
    const blockedRes = resolveEffectivePageAccess({
      pageKey: 'quant.backtester',
      pageControls: controls,
      siteMaintenance,
      user: { id: 'u-blocked', role: 'user', plan: 'pro' },
    });
    expect(blockedRes.state).toBe('hidden');
    expect(blockedRes.showInNav).toBe(false);

    // Allowlisted user previews In Development page even with free plan
    const betaRes = resolveEffectivePageAccess({
      pageKey: 'quant.backtester',
      pageControls: controls,
      siteMaintenance,
      user: { id: 'u-beta', role: 'user', plan: 'free' },
    });
    expect(betaRes.state).toBe('accessible');
    expect(betaRes.canVisit).toBe(true);
    expect(betaRes.previewMode).toBe(true);

    // Regular user gets in_development screen & teaser in nav because showTeaserInNav=true
    const regRes = resolveEffectivePageAccess({
      pageKey: 'quant.backtester',
      pageControls: controls,
      siteMaintenance,
      user: { id: 'u-other', role: 'user', plan: 'pro' },
    });
    expect(regRes.state).toBe('in_development');
    expect(regRes.canVisit).toBe(false);
    expect(regRes.showInNav).toBe(true);
    expect(regRes.navTag).toBe('In Dev');

    // Disabled blocks even allowlisted users
    const disabledBeta = resolveEffectivePageAccess({
      pageKey: 'journal.notebook',
      pageControls: controls,
      siteMaintenance,
      user: { id: 'u-beta', role: 'user', plan: 'pro' },
    });
    expect(disabledBeta.state).toBe('hidden');
    expect(disabledBeta.showInNav).toBe(false);
  });

  it('respects emergency QA allowlist during global site maintenance while preserving public reports', () => {
    const controls = normalizePageControls({});
    const siteMaint = normalizeSiteMaintenance({
      enabled: true,
      message: 'DB upgrade',
      allowUserIds: ['u-qa'],
    });

    const regular = resolveEffectivePageAccess({
      pageKey: 'journal.dashboard',
      pageControls: controls,
      siteMaintenance: siteMaint,
      user: { id: 'u-1', role: 'user', plan: 'pro' },
    });
    expect(regular.state).toBe('maintenance');
    expect(regular.reason).toBe('site_maintenance');

    const qa = resolveEffectivePageAccess({
      pageKey: 'journal.dashboard',
      pageControls: controls,
      siteMaintenance: siteMaint,
      user: { id: 'u-qa', role: 'user', plan: 'free' },
    });
    expect(qa.state).toBe('accessible');

    const publicReport = resolveEffectivePageAccess({
      pageKey: 'public.reports',
      pageControls: controls,
      siteMaintenance: siteMaint,
      user: null,
    });
    expect(publicReport.state).toBe('accessible');
  });
});
