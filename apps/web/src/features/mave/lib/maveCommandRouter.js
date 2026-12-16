import { APP_PAGE_REGISTRY } from '@mavrix/shared';

// ============================================================================
// Mave Deterministic Navigation, Alias Resolution & Local Command Router
//  - Resolves any spoken or typed page/modal/tab target deterministically (<10ms)
//  - Handles fast-path commands without waiting on an LLM round-trip
//  - Works even before an AI API key is configured for workspace navigation
// ============================================================================

const PAGE_SYNONYMS = {
  'journal.dashboard': [
    'dashboard',
    'home',
    'journal',
    'journal home',
    'main',
    'overview',
    'equity curve',
  ],
  'journal.logs': [
    'trade logs',
    'logs',
    'trades',
    'trade log',
    'trade ledger',
    'ledger',
    'trade history',
    'report card',
    'share report',
  ],
  'journal.analyse': [
    'analyse',
    'analyze',
    'analytics',
    'analysis',
    'quant lab',
    'quant',
    'statistics',
    'stats',
    'attribution',
    'risk lab',
    'execution lab',
    'performance',
  ],
  'journal.notebook': [
    'notebook',
    'daily notebook',
    'trading notebook',
    'morning plan',
    'pre market plan',
    'premarket plan',
    'eod review',
    'end of day',
    'checklist',
    'diary',
  ],
  'markets.chart': [
    'chart',
    'charts',
    'market chart',
    'live chart',
    'terminal',
    'tradingview',
    'price chart',
    'candlestick',
  ],
  'markets.sessions': [
    'sessions',
    'session clock',
    'market clock',
    'killzones',
    'killzone',
    'market hours',
    'trading hours',
  ],
  'markets.calendar': [
    'calendar',
    'economic calendar',
    'econ calendar',
    'macro calendar',
    'news events',
    'red folder',
    'events',
  ],
  'markets.macro': [
    'macro',
    'currency and macro',
    'currency macro',
    'currency strength',
    'fx strength',
    'correlations',
    'macro correlations',
    'currencies',
  ],
  'markets.news': [
    'news',
    'market news',
    'headlines',
    'breaking news',
    'news feed',
    'financial news',
  ],
  'quant.backtester': [
    'backtester',
    'backtest',
    'backtest sessions',
    'replay',
    'market replay',
    'simulator sessions',
  ],
  'quant.monteCarlo': [
    'monte carlo',
    'montecarlo',
    'risk of ruin',
    'monte carlo simulator',
    'prop odds',
  ],
  'quant.gex': [
    'gex',
    'gex levels',
    'gamma',
    'gamma exposure',
    'gamma levels',
    'dealer levels',
    'zero gamma',
  ],
  'quant.calculators': [
    'calculators',
    'calculator',
    'calc',
    'trading calculators',
    'risk reward calculator',
    'compounding calculator',
    'options calculator',
  ],
  'workspace.accounts': [
    'accounts',
    'account',
    'trading accounts',
    'prop accounts',
    'brokers',
    'broker sync',
    'cash ledger',
    'payouts',
  ],
  'workspace.strategies': [
    'playbooks',
    'playbook',
    'strategies',
    'strategy',
    'setups',
    'auto tags',
    'auto tagging',
  ],
  'workspace.chats': [
    'chats',
    'chat',
    'messages',
    'dms',
    'direct messages',
    'channels',
    'friends',
    'community',
  ],
};

const MODAL_DESTINATIONS = [
  {
    tool: 'quick_sizer',
    label: 'Quick Position Sizer',
    aliases: ['quick sizer', 'position sizer', 'sizer', 'lot sizer', 'contract sizer'],
  },
  {
    tool: 'cooldown_timer',
    label: 'Cooldown Timer',
    aliases: ['cooldown', 'cooldown timer', 'tilt timer', 'break timer', 'timer'],
  },
  {
    tool: 'alerts_center',
    label: 'Alerts Center',
    aliases: ['alerts', 'alert center', 'alerts center', 'price alerts', 'price alert', 'webhooks'],
  },
  {
    tool: 'notifications',
    label: 'Notifications',
    aliases: ['notifications', 'notification drawer', 'inbox', 'unread notifications'],
  },
  {
    tool: 'settings',
    label: 'Settings',
    aliases: [
      'settings',
      'preferences',
      'appearance',
      'theme',
      'security',
      'two factor',
      '2fa',
      'account settings',
      'notification settings',
      'chat settings',
      'data settings',
      'export data',
      'about',
    ],
  },
  {
    tool: 'global_search',
    label: 'Global Journal Search',
    aliases: ['global search', 'journal search', 'search journal', 'find trades'],
  },
  {
    tool: 'bug_report',
    label: 'Bug Report',
    aliases: ['bug report', 'report bug', 'report issue', 'feedback'],
  },
];

const SETTINGS_TAB_MAP = {
  appearance: 'appearance',
  theme: 'appearance',
  security: 'security',
  'two factor': 'security',
  '2fa': 'security',
  preferences: 'preferences',
  'notification settings': 'notifications',
  'chat settings': 'chats',
  'data settings': 'data',
  'export data': 'data',
  about: 'about',
  'account settings': 'account',
};

const KNOWN_MARKET_SYMBOLS = [
  'SPX',
  'SPY',
  'NDX',
  'QQQ',
  'IWM',
  'NQ',
  'MNQ',
  'ES',
  'MES',
  'YM',
  'MYM',
  'RTY',
  'GC',
  'CL',
  'SI',
  'XAUUSD',
  'XAGUSD',
  'EURUSD',
  'GBPUSD',
  'USDJPY',
  'AUDUSD',
  'USDCAD',
  'BTCUSD',
  'ETHUSD',
  'SOLUSD',
  'BTC',
  'ETH',
  'SOL',
  'DXY',
  'VIX',
  'AAPL',
  'NVDA',
  'TSLA',
  'MSFT',
];

const NOISE_WORDS_RE =
  /\b(page|screen|view|panel|window|modal|section|please|now|right now|for me|the|my|app)\b/gi;

function normalizePhrase(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[?.!,;:'"`]+/g, ' ')
    .replace(/\s*&\s*/g, ' and ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripNoise(phrase) {
  return normalizePhrase(phrase)
    .replace(NOISE_WORDS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function extractSymbolToken(raw) {
  const upperWords = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9/\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  for (const w of upperWords) {
    const clean = w.replace('/', '');
    if (KNOWN_MARKET_SYMBOLS.includes(clean)) return clean;
  }
  return '';
}

/**
 * Resolves any path, page name, spoken alias, or modal name to a structured
 * destination object:
 *  - { ok: true, kind: 'route', path, fullPath, query, pageKey, label, pageAction? }
 *  - { ok: true, kind: 'modal', tool, label, params }
 *  - { ok: false, blocked: true, label, error }
 *  - { ok: false, error, suggestions }
 */
export function resolveDestination(rawInput, { backtestSessions = [], getPageAccess = null, query = '' } = {}) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'No destination specified.',
      suggestions: APP_PAGE_REGISTRY.filter((p) => !p.unlistedInNav).map((p) => p.label),
    };
  }

  // 1. Direct URL path (including optional ?query embedded in path)
  if (trimmed.startsWith('/')) {
    const [rawPath, inlineQuery] = trimmed.split('?');
    const cleanPath = rawPath.replace(/\/+$/, '') || '/';
    const effectiveQuery = query || inlineQuery || '';

    const pageMatch =
      APP_PAGE_REGISTRY.find((p) => (p.exact ? p.path === cleanPath : cleanPath === p.path)) ||
      APP_PAGE_REGISTRY.find((p) =>
        (p.matchPrefixes || []).some((pre) =>
          pre.endsWith('/') ? cleanPath.startsWith(pre) : cleanPath === pre || cleanPath.startsWith(`${pre}/`)
        )
      ) ||
      APP_PAGE_REGISTRY.find((p) => !p.exact && cleanPath.startsWith(`${p.path}/`));

    if (!pageMatch && cleanPath !== '/journal') {
      // Allow known subroutes like /backtester/:id, /backtester/:id/replay, /manage/strategies/:id, /utilities/calculators/:id
      const isKnownDynamic =
        /^\/backtester\/[^/]+(\/replay)?$/i.test(cleanPath) ||
        /^\/manage\/strategies\/[^/]+$/i.test(cleanPath) ||
        /^\/utilities\/calculators\/.+$/i.test(cleanPath) ||
        cleanPath === '/journal/report-card';

      if (!isKnownDynamic) {
        return {
          ok: false,
          error: `Unknown page path "${cleanPath}". Valid pages: ${APP_PAGE_REGISTRY.filter((p) => !p.unlistedInNav)
            .map((p) => `${p.label} (${p.path})`)
            .join(', ')}`,
          suggestions: APP_PAGE_REGISTRY.filter((p) => !p.unlistedInNav).map((p) => p.path),
        };
      }
    }

    if (pageMatch && typeof getPageAccess === 'function') {
      const access = getPageAccess(pageMatch.key);
      if (access && access.canVisit === false) {
        return {
          ok: false,
          blocked: true,
          pageKey: pageMatch.key,
          label: pageMatch.label,
          error: `${pageMatch.label} is currently unavailable (${access.message || access.state || 'restricted'}).`,
        };
      }
    }

    const fullPath = effectiveQuery
      ? `${cleanPath}?${String(effectiveQuery).replace(/^\?/, '')}`
      : cleanPath;
    return {
      ok: true,
      kind: 'route',
      path: cleanPath,
      fullPath,
      query: effectiveQuery,
      pageKey: pageMatch?.key || null,
      label: pageMatch?.label || cleanPath,
    };
  }

  // 2. Spoken / typed natural destination resolution
  const normRaw = normalizePhrase(trimmed);
  const symbolHint = extractSymbolToken(trimmed);
  const withoutSymbol = symbolHint
    ? stripNoise(normRaw.replace(new RegExp(`\\b${symbolHint.toLowerCase()}\\b`, 'g'), ' '))
    : stripNoise(normRaw);
  const candidatePhrases = [...new Set([normRaw, stripNoise(normRaw), withoutSymbol].filter(Boolean))];

  // Check modals first if exact or strong alias match
  for (const modal of MODAL_DESTINATIONS) {
    for (const phrase of candidatePhrases) {
      if (modal.aliases.includes(phrase)) {
        const params = {};
        if (modal.tool === 'settings' && SETTINGS_TAB_MAP[phrase]) {
          params.settingsTab = SETTINGS_TAB_MAP[phrase];
        }
        if (modal.tool === 'alerts_center' && symbolHint) {
          params.symbol = symbolHint;
        }
        return {
          ok: true,
          kind: 'modal',
          tool: modal.tool,
          label: modal.label,
          params,
        };
      }
    }
  }

  // Check settings sub-tabs like "settings appearance" or "appearance tab"
  for (const [tabPhrase, tabKey] of Object.entries(SETTINGS_TAB_MAP)) {
    if (normRaw.includes('setting') && normRaw.includes(tabPhrase.split(' ')[0])) {
      return {
        ok: true,
        kind: 'modal',
        tool: 'settings',
        label: `Settings (${tabKey})`,
        params: { settingsTab: tabKey },
      };
    }
  }

  // Build scored list over visible APP_PAGE_REGISTRY entries
  const navPages = APP_PAGE_REGISTRY.filter((p) => !p.unlistedInNav);
  let best = null;

  for (const page of navPages) {
    const aliases = [
      normalizePhrase(page.label),
      normalizePhrase(page.searchTitle || ''),
      ...(PAGE_SYNONYMS[page.key] || []),
    ].filter(Boolean);

    for (const phrase of candidatePhrases) {
      for (const alias of aliases) {
        let score = 0;
        if (phrase === alias) {
          score = 100;
        } else if (alias.startsWith(phrase) && phrase.length >= 4) {
          score = 84;
        } else if (phrase.includes(alias) && alias.length >= 4) {
          score = 78 + Math.min(12, alias.length);
        } else if (alias.includes(phrase) && phrase.length >= 4) {
          score = 70;
        } else if (phrase.length >= 4 && alias.length >= 4 && editDistance(phrase, alias) <= 1) {
          score = 74;
        }
        if (score > (best?.score || 0)) {
          best = { page, score, matchedAlias: alias };
        }
      }
    }
  }

  if (best && best.score >= 68) {
    const { page, matchedAlias } = best;
    if (typeof getPageAccess === 'function') {
      const access = getPageAccess(page.key);
      if (access && access.canVisit === false) {
        return {
          ok: false,
          blocked: true,
          pageKey: page.key,
          label: page.label,
          error: `${page.label} is currently unavailable (${access.message || access.state || 'restricted'}).`,
        };
      }
    }

    let path = page.path;
    let effectiveQuery = query || '';
    let pageAction = null;

    if (page.key === 'journal.logs' && matchedAlias === 'report card') {
      effectiveQuery = effectiveQuery || 'share=1';
    }
    if (page.key === 'journal.analyse') {
      if (matchedAlias.includes('quant')) pageAction = { action: 'set_tab', params: { tab: 'quant' } };
      else if (matchedAlias.includes('risk')) pageAction = { action: 'set_tab', params: { tab: 'risk' } };
      else if (matchedAlias.includes('execution')) pageAction = { action: 'set_tab', params: { tab: 'execution' } };
    }
    if (page.key === 'markets.chart' && symbolHint) {
      pageAction = { action: 'set_symbol', params: { symbol: symbolHint } };
    }
    if (page.key === 'quant.gex' && symbolHint) {
      pageAction = { action: 'set_symbol', params: { symbol: symbolHint } };
    }
    if (page.key === 'quant.backtester' && matchedAlias.includes('replay') && backtestSessions.length > 0) {
      const activeSess = backtestSessions.find((s) => s.status === 'active') || backtestSessions[0];
      if (activeSess?.id) {
        path = `/backtester/${activeSess.id}/replay`;
      }
    }

    const fullPath = effectiveQuery
      ? `${path}?${String(effectiveQuery).replace(/^\?/, '')}`
      : path;

    return {
      ok: true,
      kind: 'route',
      path,
      fullPath,
      query: effectiveQuery,
      pageKey: page.key,
      label: symbolHint && pageAction ? `${page.label} (${symbolHint})` : page.label,
      pageAction,
    };
  }

  // Fuzzy modal fallback if partial match was missed
  for (const modal of MODAL_DESTINATIONS) {
    for (const phrase of candidatePhrases) {
      if (modal.aliases.some((a) => phrase.includes(a) || (phrase.length >= 4 && a.includes(phrase)))) {
        return {
          ok: true,
          kind: 'modal',
          tool: modal.tool,
          label: modal.label,
          params: modal.tool === 'alerts_center' && symbolHint ? { symbol: symbolHint } : {},
        };
      }
    }
  }

  return {
    ok: false,
    error: `I couldn't find a page or tool matching "${trimmed}".`,
    suggestions: navPages.map((p) => p.label),
  };
}

// Complex trailing clauses ("open chart and switch to 5m and set ema") should go to the LLM
const COMPOUND_ACTION_RE = /\b(and then|and also|and set|and switch|and add|and log|and filter|and turn|and show|and tell|and analyze|and explain|then )\b/i;

/**
 * Instant local router for deterministic voice & text commands.
 * Returns null if the message needs AI reasoning or multi-step planning.
 */
export function matchLocalMaveIntent(rawText, ctx = {}) {
  const text = String(rawText || '').trim();
  if (!text || text.length > 160) return null;
  if (COMPOUND_ACTION_RE.test(text) || text.includes('?')) return null;

  const lower = normalizePhrase(text);

  // 1. Voice & HUD Controls
  if (/^(mute|mute voice|mute yourself|be quiet|silence|voice off|stop talking)$/i.test(lower)) {
    return {
      kind: 'voice_control',
      operation: 'set_auto_speak',
      value: false,
      reply: 'Voice muted.',
    };
  }
  if (/^(unmute|unmute voice|voice on|speak again|turn on voice)$/i.test(lower)) {
    return {
      kind: 'voice_control',
      operation: 'set_auto_speak',
      value: true,
      reply: 'Voice unmuted.',
    };
  }
  if (/^(clear chat|clear history|reset chat|new conversation)$/i.test(lower)) {
    return {
      kind: 'hud_control',
      operation: 'clear_history',
      reply: 'Cleared Mave conversation history.',
    };
  }
  if (/^(theater mode|open theater|jarvis theater|fullscreen jarvis|full screen jarvis)$/i.test(lower)) {
    return {
      kind: 'hud_control',
      operation: 'set_hud_mode',
      value: 'theater',
      reply: 'Switched to Jarvis Theater.',
    };
  }
  if (/^(drawer mode|compact mode|compact jarvis|exit theater)$/i.test(lower)) {
    return {
      kind: 'hud_control',
      operation: 'set_hud_mode',
      value: 'drawer',
      reply: 'Switched to compact drawer.',
    };
  }
  if (/^(open|show|run)\s+(mave\s+)?(diagnostics|health check|voice test|system test)$/i.test(lower)) {
    return {
      kind: 'hud_control',
      operation: 'open_setup',
      tab: 'diagnostics',
      reply: 'Opened Mave voice and AI diagnostics.',
    };
  }
  if (/^(open|show)\s+mave\s+(setup|settings|api keys?)$/i.test(lower)) {
    return {
      kind: 'hud_control',
      operation: 'open_setup',
      tab: 'providers',
      reply: 'Opened Mave provider setup.',
    };
  }

  const personaMatch = lower.match(
    /^(?:switch|set|change)?\s*(?:mave\s*)?(?:persona|mode)\s*(?:to\s+)?(copilot|jarvis|risk officer|risk|quant|researcher)$/i
  );
  if (personaMatch) {
    const rawP = personaMatch[1].toLowerCase();
    const persona =
      rawP.includes('risk') ? 'risk_officer' : rawP.includes('quant') || rawP.includes('research') ? 'quant' : 'copilot';
    const labels = { copilot: 'Co-Pilot', risk_officer: 'Risk Officer', quant: 'Quant' };
    return {
      kind: 'hud_control',
      operation: 'set_persona',
      value: persona,
      reply: `Switched Mave persona to ${labels[persona]}.`,
    };
  }

  // 2. Guided Workflows (Pre-Market Briefing / Post-Trade Review)
  if (/^(?:run|start|give me(?: a| my)?)\s*(?:pre\s*market|morning|desk)\s*briefing$/i.test(lower)) {
    return {
      kind: 'workflow',
      workflowId: 'pre_market_briefing',
      prompt:
        'Run a concise, high-signal Pre-Market Desk Briefing right now: fetch upcoming High-impact Economic Calendar events, latest Market News headlines, SPX/QQQ GEX levels if available, and read my Today Notebook entry. Summarize key levels, event blackout windows, and risk posture.',
    };
  }
  if (/^(?:run|start|review)\s*(?:my|the)?\s*(?:last trade|latest trade|post\s*trade review)$/i.test(lower)) {
    return {
      kind: 'workflow',
      workflowId: 'post_trade_review',
      prompt:
        'Review my most recent executed trade from the live workspace snapshot (or query_trades_analytics with limitRecent=5): evaluate entry/exit execution, realized R, session fit, notes/behavior tags, and give 2 crisp actionable takeaways.',
    };
  }

  // 3. Dashboard Filter Reset / R-Multiple
  if (/^(?:reset|clear)(?: all)?(?: dashboard)? filters?$/i.test(lower)) {
    return {
      kind: 'tool',
      toolName: 'set_dashboard_filters',
      args: { reset: true },
      reply: 'Reset all dashboard filters.',
    };
  }
  const rMatch = lower.match(/^(?:set|switch)\s+r(?:\s*multiple)?\s*(?:to|=)?\s*([1-4])\s*r?$/i);
  if (rMatch) {
    const r = Number(rMatch[1]);
    return {
      kind: 'tool',
      toolName: 'set_dashboard_filters',
      args: { currentR: r },
      reply: `Set R-multiple view to ${r}R.`,
    };
  }

  // 4. Account Switching
  const accMatch = text.match(/^(?:switch|change|select)(?:\s+active)?\s+account(?:\s+to)?\s+(.+)$/i);
  if (accMatch && accMatch[1]) {
    const targetQuery = accMatch[1].trim();
    const accounts = Array.isArray(ctx.accounts) ? ctx.accounts : [];
    const q = targetQuery.toLowerCase();
    const hit =
      accounts.find((a) => String(a.id).toLowerCase() === q) ||
      accounts.find((a) => String(a.name || '').toLowerCase() === q) ||
      accounts.find((a) => String(a.name || '').toLowerCase().includes(q));
    if (hit) {
      return {
        kind: 'tool',
        toolName: 'select_account',
        args: { accountIdOrName: hit.id },
        reply: `Switched account to ${hit.name}.`,
      };
    }
  }

  // 5. Replay playback shortcuts when controller is mounted
  if (/^(pause|stop)\s+(?:replay|playback)$/i.test(lower)) {
    return {
      kind: 'page_action',
      action: 'pause',
      params: {},
      reply: 'Paused replay.',
    };
  }
  if (/^(play|resume|start)\s+(?:replay|playback)$/i.test(lower)) {
    return {
      kind: 'page_action',
      action: 'play',
      params: {},
      reply: 'Started replay.',
    };
  }

  // 6. Direct Navigation & Modal Opening ("open <page>", "go to <page>", "show <modal>")
  const navMatch = text.match(
    /^(?:open|go\s+to|navigate\s+to|show(?:\s+me)?|take\s+me\s+to|pull\s+up|launch|visit|switch\s+to)\s+(.+)$/i
  );
  if (navMatch && navMatch[1]) {
    const dest = resolveDestination(navMatch[1], {
      backtestSessions: ctx.backtestSessions || [],
      getPageAccess: ctx.getPageAccess || null,
    });
    if (dest.ok && dest.kind === 'route') {
      return {
        kind: 'navigate',
        dest,
        reply: `Opened ${dest.label}.`,
      };
    }
    if (dest.ok && dest.kind === 'modal') {
      return {
        kind: 'tool',
        toolName: 'open_ui_tool',
        args: { tool: dest.tool, ...(dest.params || {}) },
        reply: `Opened ${dest.label}.`,
      };
    }
    if (dest.blocked) {
      return {
        kind: 'blocked',
        reply: dest.error,
      };
    }
  }

  return null;
}

export const MAVE_COMMAND_CATALOG = [
  {
    id: 'briefing',
    group: 'Workflows',
    label: 'Pre-Market Desk Briefing',
    hint: 'Calendar + News + GEX + Notebook',
    command: 'Run pre-market briefing',
  },
  {
    id: 'review-last',
    group: 'Workflows',
    label: 'Post-Trade Review (Last Trade)',
    hint: 'Execution, R-multiple & discipline audit',
    command: 'Review my last trade',
  },
  {
    id: 'analyze-edge',
    group: 'Workflows',
    label: 'Audit Trading Edge & Expectancy',
    hint: 'By symbol, session & win/loss asymmetry',
    command: 'Audit my trading edge across symbols and sessions',
  },
  ...APP_PAGE_REGISTRY.filter((p) => !p.unlistedInNav).map((p) => ({
    id: `nav:${p.key}`,
    group: 'Navigation',
    label: `Open ${p.label}`,
    hint: p.path,
    command: `Open ${p.label}`,
    pageKey: p.key,
  })),
  ...MODAL_DESTINATIONS.map((m) => ({
    id: `modal:${m.tool}`,
    group: 'Desk Tools',
    label: `Open ${m.label}`,
    hint: m.tool.replace(/_/g, ' '),
    command: `Open ${m.label}`,
  })),
  {
    id: 'reset-filters',
    group: 'Workspace',
    label: 'Reset Dashboard Filters',
    hint: 'Clear sessions, tags & R filters',
    command: 'Reset all filters',
  },
  {
    id: 'diagnostics',
    group: 'System',
    label: 'Open Voice & AI Diagnostics',
    hint: 'Test mic, TTS speech & live LLM health',
    command: 'Open Mave diagnostics',
  },
];
