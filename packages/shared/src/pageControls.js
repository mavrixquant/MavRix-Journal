export const PAGE_STATUSES = Object.freeze([
  'live',
  'in_development',
  'maintenance',
  'disabled',
]);

export const PAGE_VISIBILITIES = Object.freeze([
  'all',
  'pro',
  'admin',
  'allowlist',
]);

export const APP_PAGE_REGISTRY = Object.freeze([
  {
    key: 'journal.dashboard',
    label: 'Dashboard',
    category: 'Journal',
    path: '/journal',
    exact: true,
    matchPrefixes: [],
    apiPrefixes: [],
    defaultPro: false,
    description: 'Account equity, performance metrics, and recent trade overview',
    searchTitle: 'Dashboard',
    searchDescription: 'Track open positions, daily P&L and recent performance',
  },
  {
    key: 'journal.logs',
    label: 'Trade Logs',
    category: 'Journal',
    path: '/journal/logs',
    exact: false,
    matchPrefixes: ['/journal/logs', '/journal/report-card'],
    apiPrefixes: [],
    defaultPro: false,
    description: 'Executed trade ledger, custom columns, export, and report sharing',
    searchTitle: 'Trade Logs',
    searchDescription: 'View and manage your trade history',
  },
  {
    key: 'journal.analyse',
    label: 'Analyse',
    category: 'Journal',
    path: '/journal/analyse',
    exact: false,
    matchPrefixes: ['/journal/analyse'],
    apiPrefixes: ['/api/quant'],
    defaultPro: false,
    description: 'Performance attribution, setups, time-of-day, and Quant Lab',
    searchTitle: 'Analyse',
    searchDescription: 'Analyze trading performance with detailed metrics and reports',
  },
  {
    key: 'journal.notebook',
    label: 'Notebook',
    category: 'Journal',
    path: '/journal/notebook',
    exact: false,
    matchPrefixes: ['/journal/notebook'],
    apiPrefixes: ['/api/notebook'],
    defaultPro: false,
    description: 'Daily pre-market plan, checklists, periodic reviews, and EOD notes',
    searchTitle: 'Notebook',
    searchDescription: 'Daily pre-market plan, checklists and EOD review',
  },
  {
    key: 'markets.chart',
    label: 'Chart',
    category: 'Markets',
    path: '/utilities/chart',
    exact: false,
    matchPrefixes: ['/utilities/chart'],
    apiPrefixes: [],
    defaultPro: true,
    description: 'Interactive market chart terminal, indicators, and saved drawings',
    searchTitle: 'Chart',
    searchDescription: 'Real-time market chart with technical analysis',
  },
  {
    key: 'markets.sessions',
    label: 'Sessions',
    category: 'Markets',
    path: '/utilities/sessions',
    exact: false,
    matchPrefixes: ['/utilities/sessions'],
    apiPrefixes: [],
    defaultPro: false,
    description: 'Global session hours, killzones, and market clock',
    searchTitle: 'Sessions',
    searchDescription: 'View market trading hours and session times',
  },
  {
    key: 'markets.calendar',
    label: 'Economic Calendar',
    category: 'Markets',
    path: '/utilities/calendar',
    exact: false,
    matchPrefixes: ['/utilities/calendar'],
    apiPrefixes: ['/api/calendar'],
    defaultPro: false,
    description: 'High-impact macro releases and central bank events',
    searchTitle: 'Economic Calendar',
    searchDescription: 'Economic releases and high-impact news',
  },
  {
    key: 'markets.macro',
    label: 'Currency & Macro',
    category: 'Markets',
    path: '/utilities/macro',
    exact: false,
    matchPrefixes: ['/utilities/macro'],
    apiPrefixes: [],
    defaultPro: false,
    description: '8-currency relative strength and cross-asset correlations',
    searchTitle: 'Currency & Macro',
    searchDescription: 'Automated 8-currency relative strength & cross-asset Pearson correlations',
  },
  {
    key: 'markets.news',
    label: 'Market News',
    category: 'Markets',
    path: '/utilities/news',
    exact: false,
    matchPrefixes: ['/utilities/news'],
    apiPrefixes: ['/api/news'],
    defaultPro: false,
    description: 'Live breaking macro, central-bank, FX, equities, and crypto headlines',
    searchTitle: 'Market News',
    searchDescription: 'Real-time breaking financial, central-bank, FX, equities, and crypto news feed',
  },
  {
    key: 'quant.backtester',
    label: 'Backtester',
    category: 'Quant & Tools',
    path: '/backtester',
    exact: false,
    matchPrefixes: ['/backtester'],
    apiPrefixes: ['/api/backtest-sessions'],
    defaultPro: true,
    description: 'Bar-by-bar market replay, simulated orders, and session analytics',
    searchTitle: 'Backtester',
    searchDescription: 'Replay market history, place simulated trades, and analyze sessions',
  },
  {
    key: 'quant.monteCarlo',
    label: 'Monte Carlo',
    category: 'Quant & Tools',
    path: '/journal/monte-carlo',
    exact: false,
    matchPrefixes: ['/journal/monte-carlo'],
    apiPrefixes: [],
    defaultPro: true,
    description: '1,000+ trade sequence simulations for Risk of Ruin and prop odds',
    searchTitle: 'Monte Carlo',
    searchDescription: 'Simulate 1,000+ trade sequences for Risk of Ruin, drawdowns and prop challenge odds',
  },
  {
    key: 'quant.gex',
    label: 'GEX Levels',
    category: 'Quant & Tools',
    path: '/utilities/gex',
    exact: false,
    matchPrefixes: ['/utilities/gex'],
    apiPrefixes: ['/api/gex'],
    defaultPro: true,
    description: 'Gamma exposure levels, zero-gamma flip, and dealer zones',
    searchTitle: 'GEX Levels',
    searchDescription: 'Gamma exposure levels and market maker positioning',
  },
  {
    key: 'quant.calculators',
    label: 'Calculators',
    category: 'Quant & Tools',
    path: '/utilities/calculators',
    exact: false,
    matchPrefixes: ['/utilities/calculators'],
    apiPrefixes: [],
    defaultPro: false,
    description: 'Position sizing, risk-reward, options strategy, and compounding tools',
    searchTitle: 'Calculators',
    searchDescription: 'Access all trading calculators and tools',
  },
  {
    key: 'workspace.accounts',
    label: 'Accounts',
    category: 'Workspace',
    path: '/manage/accounts',
    exact: false,
    matchPrefixes: ['/manage/accounts'],
    apiPrefixes: ['/api/brokers', '/api/crypto-sync'],
    defaultPro: false,
    description: 'Trading accounts, broker auto-sync connections, and cash ledger',
    searchTitle: 'Accounts',
    searchDescription: 'Manage trading accounts and balances',
  },
  {
    key: 'workspace.strategies',
    label: 'Playbooks',
    category: 'Workspace',
    path: '/manage/strategies',
    exact: false,
    matchPrefixes: ['/manage/strategies', '/journal/strategies'],
    apiPrefixes: ['/api/strategies', '/api/auto-tags'],
    defaultPro: false,
    description: 'Strategy playbooks, rule adherence checklists, and auto-tagging',
    searchTitle: 'Playbooks & Strategies',
    searchDescription: 'Create and manage trading playbooks and rule adherence',
  },
  {
    key: 'workspace.chats',
    label: 'Chats',
    category: 'Workspace',
    path: '/personal/chats',
    exact: false,
    matchPrefixes: ['/personal/chats'],
    apiPrefixes: ['/api/chat', '/api/friends'],
    defaultPro: false,
    description: 'Direct messages, trader channels, and shared trade discussions',
    searchTitle: 'Chats',
    searchDescription: 'Direct messages, channels and discussions',
  },
  {
    key: 'journal.tax',
    label: 'Tax & Splits',
    category: 'Journal',
    path: '/journal/tax',
    exact: false,
    matchPrefixes: ['/journal/tax'],
    apiPrefixes: ['/api/tax'],
    defaultPro: false,
    description: 'FIFO/LIFO/Spec-ID tax lots, 30-day wash sales, Form 8949 CSV & splits',
    searchTitle: 'Tax & Splits',
    searchDescription: 'Compute FIFO/LIFO tax lots, detect wash sales, export Form 8949 CSV',
  },
  {
    key: 'markets.paper',
    label: 'Paper Desk',
    category: 'Markets',
    path: '/utilities/paper',
    exact: false,
    matchPrefixes: ['/utilities/paper'],
    apiPrefixes: ['/api/paper'],
    defaultPro: false,
    description: 'Simulated live forward-testing execution terminal & prop drawdown guard',
    searchTitle: 'Live Paper Desk',
    searchDescription: 'Place simulated live market/limit orders with floating prop risk tracking',
  },
  {
    key: 'workspace.cohorts',
    label: 'Coach Hub',
    category: 'Workspace',
    path: '/mentor/cohorts',
    exact: false,
    matchPrefixes: ['/mentor/cohorts'],
    apiPrefixes: ['/api/coach'],
    defaultPro: false,
    description: 'Mentor cohort management, assigned drills, and student performance grading',
    searchTitle: 'Mentor Coach Hub',
    searchDescription: 'Manage trading cohorts, assign drills, and grade student reviews',
  },
  {
    key: 'public.reports',
    label: 'Shared Reports',
    category: 'Public & Entry',
    path: '/share',
    exact: false,
    matchPrefixes: ['/share/', '/report/', '/u/', '/trader/'],
    apiPrefixes: ['/api/reports/public', '/api/public'],
    defaultPro: false,
    unlistedInNav: true,
    exemptFromSiteMaintenance: true,
    description: 'Unauthenticated public report cards and shared trade breakdowns',
  },
  {
    key: 'public.signup',
    label: 'User Registration',
    category: 'Public & Entry',
    path: '/signup',
    exact: true,
    matchPrefixes: ['/signup'],
    apiPrefixes: ['/api/auth/signup'],
    defaultPro: false,
    unlistedInNav: true,
    description: 'New user signup flow and onboarding gate',
  },
]);

export const APP_PAGE_MAP = Object.freeze(
  Object.fromEntries(APP_PAGE_REGISTRY.map((p) => [p.key, p]))
);

export const VALID_PAGE_KEYS = new Set(APP_PAGE_REGISTRY.map((p) => p.key));

export const DEFAULT_SITE_MAINTENANCE = Object.freeze({
  enabled: false,
  message: 'We are performing scheduled maintenance. Back shortly.',
  eta: null,
  allowUserIds: [],
});

export function defaultPageRule(pageDefOrKey) {
  const def =
    typeof pageDefOrKey === 'string' ? APP_PAGE_MAP[pageDefOrKey] : pageDefOrKey;
  return {
    status: 'live',
    visibility: def?.defaultPro ? 'pro' : 'all',
    allowUserIds: [],
    blockUserIds: [],
    message: '',
    eta: null,
    showTeaserInNav: false,
  };
}

function cleanUserIdList(list, max = 500) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 64 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= max) break;
  }
  return out;
}

function cleanEta(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed);
  if (Number.isNaN(ts)) return null;
  return new Date(ts).toISOString();
}

export function normalizePageRule(raw, pageDefOrKey) {
  const base = defaultPageRule(pageDefOrKey);
  if (!raw || typeof raw !== 'object') return base;

  const status = PAGE_STATUSES.includes(raw.status) ? raw.status : base.status;
  const visibility = PAGE_VISIBILITIES.includes(raw.visibility)
    ? raw.visibility
    : base.visibility;
  const allowUserIds = cleanUserIdList(raw.allowUserIds);
  const blockSet = new Set(cleanUserIdList(raw.blockUserIds));
  const blockUserIds = [...blockSet];
  // Blocklist takes precedence if a user ID was placed in both
  const filteredAllow = allowUserIds.filter((id) => !blockSet.has(id));
  const message =
    typeof raw.message === 'string' ? raw.message.trim().slice(0, 500) : '';
  const eta = cleanEta(raw.eta);
  const showTeaserInNav = Boolean(raw.showTeaserInNav);

  return {
    status,
    visibility,
    allowUserIds: filteredAllow,
    blockUserIds,
    message,
    eta,
    showTeaserInNav,
  };
}

export function normalizePageControls(raw) {
  const out = {};
  const input = raw && typeof raw === 'object' ? raw : {};
  for (const def of APP_PAGE_REGISTRY) {
    out[def.key] = normalizePageRule(input[def.key], def);
  }
  return out;
}

export function normalizeSiteMaintenance(raw, legacy = {}) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const enabled =
    typeof src.enabled === 'boolean'
      ? src.enabled
      : Boolean(legacy.maintenanceMode);
  const messageRaw =
    typeof src.message === 'string' && src.message.trim()
      ? src.message
      : typeof legacy.maintenanceMessage === 'string' &&
          legacy.maintenanceMessage.trim()
        ? legacy.maintenanceMessage
        : DEFAULT_SITE_MAINTENANCE.message;

  return {
    enabled,
    message: messageRaw.trim().slice(0, 500),
    eta: cleanEta(src.eta),
    allowUserIds: cleanUserIdList(src.allowUserIds),
  };
}

export function findPageKeyByPath(pathname) {
  if (typeof pathname !== 'string' || !pathname) return null;
  const clean = pathname.split('?')[0].split('#')[0];

  for (const def of APP_PAGE_REGISTRY) {
    if (def.exact && clean === def.path) return def.key;
  }

  let bestKey = null;
  let bestLen = -1;
  for (const def of APP_PAGE_REGISTRY) {
    const prefixes = def.matchPrefixes?.length ? def.matchPrefixes : [def.path];
    for (const prefix of prefixes) {
      if (!prefix || prefix === '/') continue;
      const matches =
        prefix.endsWith('/')
          ? clean.startsWith(prefix)
          : clean === prefix || clean.startsWith(`${prefix}/`);
      if (matches && prefix.length > bestLen) {
        bestLen = prefix.length;
        bestKey = def.key;
      }
    }
  }
  return bestKey;
}

export function findPageKeyByApiPath(apiPath) {
  if (typeof apiPath !== 'string' || !apiPath) return null;
  const clean = apiPath.split('?')[0];

  let bestKey = null;
  let bestLen = -1;
  for (const def of APP_PAGE_REGISTRY) {
    for (const prefix of def.apiPrefixes || []) {
      if (
        prefix &&
        (clean === prefix || clean.startsWith(`${prefix}/`)) &&
        prefix.length > bestLen
      ) {
        bestLen = prefix.length;
        bestKey = def.key;
      }
    }
  }
  return bestKey;
}

/**
 * Resolves effective runtime access for one user on one page.
 * Returns a compact, privacy-safe descriptor suitable for sending to the browser.
 */
export function resolveEffectivePageAccess({
  pageKey,
  pageControls,
  siteMaintenance,
  user = null,
  ignoreAdminBypass = false,
}) {
  const def = APP_PAGE_MAP[pageKey];
  if (!def) {
    return {
      pageKey,
      state: 'accessible',
      canVisit: true,
      showInNav: false,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'live',
      navTag: null,
      reason: 'unknown',
      message: '',
      eta: null,
    };
  }

  const controls = normalizePageControls(pageControls);
  const rule = controls[pageKey];
  const siteMaint = normalizeSiteMaintenance(siteMaintenance);

  const userId = user?.id || null;
  const isAdmin =
    !ignoreAdminBypass &&
    (user?.role === 'admin' || user?.role === 'superadmin');
  const isPro =
    user?.plan === 'pro' ||
    user?.role === 'admin' ||
    user?.role === 'superadmin';

  const blockSet = new Set(rule.blockUserIds);
  const allowSet = new Set(rule.allowUserIds);
  const siteAllowSet = new Set(siteMaint.allowUserIds);

  if (isAdmin) {
    const locked =
      rule.status !== 'live' ||
      (!def.exemptFromSiteMaintenance && siteMaint.enabled);
    return {
      pageKey,
      state: 'accessible',
      canVisit: true,
      showInNav: !def.unlistedInNav,
      lockedPro: false,
      previewMode: rule.status === 'in_development',
      adminBypass: locked,
      underneathStatus:
        !def.exemptFromSiteMaintenance && siteMaint.enabled
          ? 'site_maintenance'
          : rule.status,
      navTag:
        rule.status === 'in_development'
          ? 'In Dev'
          : rule.status === 'maintenance'
            ? 'Maint'
            : rule.status === 'disabled'
              ? 'Off'
              : null,
      reason: locked ? 'admin_bypass' : 'ok',
      message: rule.message || '',
      eta: rule.eta || null,
    };
  }

  // Explicit blocklist overrides everything for non-admins
  if (userId && blockSet.has(userId)) {
    return {
      pageKey,
      state: 'hidden',
      canVisit: false,
      showInNav: false,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: rule.status,
      navTag: null,
      reason: 'blocked_user',
      message: rule.message || '',
      eta: null,
    };
  }

  // Global site maintenance blocks standard users unless on exempt page or emergency allowlist
  if (
    !def.exemptFromSiteMaintenance &&
    siteMaint.enabled &&
    !(userId && siteAllowSet.has(userId))
  ) {
    return {
      pageKey,
      state: 'maintenance',
      canVisit: false,
      showInNav: false,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'site_maintenance',
      navTag: 'Maint',
      reason: 'site_maintenance',
      message: siteMaint.message,
      eta: siteMaint.eta,
    };
  }

  // Hard disabled closes the page completely (even for allowlist)
  if (rule.status === 'disabled') {
    return {
      pageKey,
      state: 'hidden',
      canVisit: false,
      showInNav: false,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'disabled',
      navTag: null,
      reason: 'disabled',
      message: rule.message || '',
      eta: rule.eta || null,
    };
  }

  // Per-user allowlist grants access across In Dev, Maintenance, PRO, and Allowlist-only
  if (userId && allowSet.has(userId)) {
    return {
      pageKey,
      state: 'accessible',
      canVisit: true,
      showInNav: !def.unlistedInNav,
      lockedPro: false,
      previewMode: rule.status === 'in_development',
      adminBypass: false,
      underneathStatus: rule.status,
      navTag: rule.status === 'in_development' ? 'Beta' : null,
      reason: 'allowlisted_user',
      message: rule.message || '',
      eta: rule.eta || null,
    };
  }

  if (rule.status === 'maintenance') {
    return {
      pageKey,
      state: 'maintenance',
      canVisit: false,
      showInNav: !def.unlistedInNav && rule.showTeaserInNav,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'maintenance',
      navTag: 'Maint',
      reason: 'page_maintenance',
      message:
        rule.message ||
        `${def.label} is temporarily offline for maintenance. Check back shortly.`,
      eta: rule.eta || null,
    };
  }

  if (rule.status === 'in_development') {
    return {
      pageKey,
      state: 'in_development',
      canVisit: false,
      showInNav: !def.unlistedInNav && rule.showTeaserInNav,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'in_development',
      navTag: 'In Dev',
      reason: 'in_development',
      message:
        rule.message ||
        `${def.label} is currently in active development and will unlock soon.`,
      eta: rule.eta || null,
    };
  }

  if (rule.visibility === 'admin') {
    return {
      pageKey,
      state: 'hidden',
      canVisit: false,
      showInNav: false,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'live',
      navTag: null,
      reason: 'admin_only',
      message: rule.message || '',
      eta: null,
    };
  }

  if (rule.visibility === 'allowlist') {
    return {
      pageKey,
      state: 'hidden',
      canVisit: false,
      showInNav: false,
      lockedPro: false,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'live',
      navTag: null,
      reason: 'allowlist_only',
      message: rule.message || '',
      eta: null,
    };
  }

  if (rule.visibility === 'pro' && !isPro) {
    return {
      pageKey,
      state: 'plan_required',
      canVisit: false,
      showInNav: !def.unlistedInNav,
      lockedPro: true,
      previewMode: false,
      adminBypass: false,
      underneathStatus: 'live',
      navTag: null,
      reason: 'pro_required',
      message: rule.message || '',
      eta: null,
    };
  }

  return {
    pageKey,
    state: 'accessible',
    canVisit: true,
    showInNav: !def.unlistedInNav,
    lockedPro: false,
    previewMode: false,
    adminBypass: false,
    underneathStatus: 'live',
    navTag: null,
    reason: 'ok',
    message: '',
    eta: null,
  };
}

export function resolveAllPageAccess({
  pageControls,
  siteMaintenance,
  user = null,
  ignoreAdminBypass = false,
}) {
  const controls = normalizePageControls(pageControls);
  const siteMaint = normalizeSiteMaintenance(siteMaintenance);
  const result = {};
  for (const def of APP_PAGE_REGISTRY) {
    result[def.key] = resolveEffectivePageAccess({
      pageKey: def.key,
      pageControls: controls,
      siteMaintenance: siteMaint,
      user,
      ignoreAdminBypass,
    });
  }
  return result;
}
