import { APP_PAGE_REGISTRY } from '@mavrix/shared';

const PREVIEW_FLAG_KEY = 'mavrix:offline-preview:v1';
const DESK_DATA_KEY = 'mavrix:offline-desk:data:v1';

export const PREVIEW_USER = Object.freeze({
  id: 'preview-trader-01',
  email: 'desk@mavrix.trade',
  username: 'mavrix_desk',
  firstName: 'Alex',
  lastName: 'Mercer',
  displayName: 'Alex Mercer',
  emailVerified: true,
  role: 'user',
  plan: 'pro',
  hasGoogle: false,
  hasPassword: true,
  twoFactorEnabled: false,
});

function isoDateDaysAgo(daysAgo) {
  const d = new Date(Date.now() - daysAgo * 86400_000);
  return d.toISOString().slice(0, 10);
}

function createSeedData() {
  const accTopstep = 'acc_topstep_50k';
  const accLive = 'acc_live_futures';
  const accBt = 'acc_bt_nq_orb';

  const stratOrb = 'strat_ny_orb';
  const stratSweep = 'strat_liq_sweep';
  const stratTrend = 'strat_vwap_cont';

  const accounts = [
    {
      id: accTopstep,
      name: 'Topstep 50K Funded',
      type: 'Demo',
      propFirm: 'Topstep',
      balance: 54280,
      initialBalance: 50000,
      currency: 'USD',
      dailyLossLimit: 1000,
      maxDrawdown: 2000,
      columnConfigs: {},
    },
    {
      id: accLive,
      name: 'Personal Live Futures',
      type: 'Live',
      balance: 28640,
      initialBalance: 25000,
      currency: 'USD',
      columnConfigs: {},
    },
    {
      id: accBt,
      name: 'NQ NY Open Backtest',
      type: 'Backtest',
      balance: 108400,
      initialBalance: 100000,
      currency: 'USD',
      columnConfigs: {},
    },
  ];

  const strategies = [
    {
      id: stratOrb,
      name: 'NY Open 15m ORB Reclaim',
      status: 'active',
      market: 'Futures',
      timeframe: '5m',
      description: 'Wait for 09:30–09:45 opening range sweep, reclaim inside range with delta divergence.',
      rules: [
        'No trades 5 min before Red Folder USD news',
        '15m ORB high/low must be swept cleanly',
        'Risk capped at 0.5R–1R ($250–$400)',
      ],
    },
    {
      id: stratSweep,
      name: 'London High/Low Liquidity Sweep',
      status: 'active',
      market: 'Indices',
      timeframe: '15m',
      description: 'Fade failed breakout above London session extreme back toward VWAP.',
      rules: [
        'Confirm displacement MSS on 1m or 3m',
        'Target opposing session liquidity or VWAP',
      ],
    },
    {
      id: stratTrend,
      name: 'VWAP Pullback Continuation',
      status: 'active',
      market: 'Futures / Crypto',
      timeframe: '5m',
      description: 'Trend continuation on first clean retest of anchored session VWAP.',
      rules: [
        'Higher timeframe trend aligned',
        'Volume expands in direction of impulse',
      ],
    },
  ];

  const rawTrades = [
    { symbol: 'NQ', direction: 'Long', daysAgo: 0, entryTime: '09:42', exitTime: '10:18', entryPrice: 21420, exitPrice: 21468, stopLoss: 21398, quantity: 2, pnl: 960, risk: 440, strategyId: stratOrb, score: 5, notes: 'Clean 15m ORB sweep & reclaim off 09:30 low.' },
    { symbol: 'ES', direction: 'Short', daysAgo: 0, entryTime: '11:05', exitTime: '11:29', entryPrice: 6048.5, exitPrice: 6041.0, stopLoss: 6053.0, quantity: 2, pnl: 750, risk: 450, strategyId: stratSweep, score: 4, notes: 'London high sweep rejection near 6050 figure.' },
    { symbol: 'NQ', direction: 'Short', daysAgo: 1, entryTime: '10:12', exitTime: '10:25', entryPrice: 21395, exitPrice: 21412, stopLoss: 21410, quantity: 1, pnl: -340, risk: 300, strategyId: stratSweep, score: 3, notes: 'Stopped on sharp CPI headline wick; respected hard SL.' },
    { symbol: 'NQ', direction: 'Long', daysAgo: 1, entryTime: '13:45', exitTime: '14:32', entryPrice: 21350, exitPrice: 21415, stopLoss: 21325, quantity: 2, pnl: 1300, risk: 500, strategyId: stratTrend, score: 5, notes: 'Afternoon VWAP reclaim trend leg into close.' },
    { symbol: 'XAUUSD', direction: 'Long', daysAgo: 2, entryTime: '08:25', exitTime: '09:10', entryPrice: 2662.4, exitPrice: 2671.8, stopLoss: 2657.8, quantity: 1, pnl: 940, risk: 460, strategyId: stratOrb, score: 5, notes: 'Pre-NY gold breakout retest held cleanly.' },
    { symbol: 'NQ', direction: 'Short', daysAgo: 3, entryTime: '12:18', exitTime: '12:41', entryPrice: 21288, exitPrice: 21306, stopLoss: 21305, quantity: 1, pnl: -360, risk: 340, strategyId: stratOrb, score: 2, notes: 'Forced entry during NY Lunch chop — avoid midday.' },
    { symbol: 'ES', direction: 'Long', daysAgo: 4, entryTime: '09:50', exitTime: '10:44', entryPrice: 6012, exitPrice: 6024.5, stopLoss: 6005, quantity: 2, pnl: 1250, risk: 700, strategyId: stratTrend, score: 5, notes: 'Held full 2R target without early scaling.' },
    { symbol: 'NQ', direction: 'Long', daysAgo: 5, entryTime: '09:38', exitTime: '09:54', entryPrice: 21190, exitPrice: 21172, stopLoss: 21172, quantity: 1, pnl: -360, risk: 360, strategyId: stratOrb, score: 4, notes: 'A+ setup, clean stop hit; stayed flat after.' },
    { symbol: 'BTCUSD', direction: 'Long', daysAgo: 6, entryTime: '15:10', exitTime: '16:20', entryPrice: 98400, exitPrice: 99350, stopLoss: 97950, quantity: 0.5, pnl: 475, risk: 225, strategyId: stratTrend, score: 4, notes: 'Weekend spot ETF flow momentum continuation.' },
    { symbol: 'NQ', direction: 'Short', daysAgo: 7, entryTime: '10:04', exitTime: '10:52', entryPrice: 21240, exitPrice: 21195, stopLoss: 21262, quantity: 1, pnl: 900, risk: 440, strategyId: stratSweep, score: 5, notes: 'Rejected Prior Day High + GEX Call Wall.' },
    { symbol: 'ES', direction: 'Long', daysAgo: 8, entryTime: '14:08', exitTime: '14:55', entryPrice: 5988, exitPrice: 5995.5, stopLoss: 5983, quantity: 2, pnl: 750, risk: 500, strategyId: stratTrend, score: 4, notes: 'PM session institutional bid above zero-gamma.' },
    { symbol: 'NQ', direction: 'Long', daysAgo: 9, entryTime: '12:35', exitTime: '12:52', entryPrice: 21110, exitPrice: 21091, stopLoss: 21092, quantity: 1, pnl: -380, risk: 360, strategyId: stratSweep, score: 2, notes: 'Overtraded midday fade against trend.' },
    { symbol: 'NQ', direction: 'Short', daysAgo: 10, entryTime: '09:47', exitTime: '10:30', entryPrice: 21180, exitPrice: 21125, stopLoss: 21205, quantity: 1, pnl: 1100, risk: 500, strategyId: stratOrb, score: 5, notes: 'Textbook ORB breakdown + 2.2R exit at PDLow.' },
  ];

  const trades = rawTrades.map((t, idx) => ({
    id: `tr_preview_${idx + 1}`,
    accountId: accTopstep,
    symbol: t.symbol,
    direction: t.direction,
    date: isoDateDaysAgo(t.daysAgo),
    entryTime: t.entryTime,
    exitTime: t.exitTime,
    entryPrice: t.entryPrice,
    exitPrice: t.exitPrice,
    stopLoss: t.stopLoss,
    quantity: t.quantity,
    pnl: t.pnl,
    netPnl: t.pnl,
    commission: 4.8,
    initialRiskAmount: t.risk,
    strategyId: t.strategyId,
    executionScore: t.score,
    notes: t.notes,
    tags: t.score >= 5 ? ['A+ Setup'] : t.score <= 2 ? ['Midday Chop'] : [],
  }));

  trades.push(
    {
      id: 'tr_live_1',
      accountId: accLive,
      symbol: 'ES',
      direction: 'Long',
      date: isoDateDaysAgo(1),
      entryTime: '09:45',
      exitTime: '10:35',
      entryPrice: 6018,
      exitPrice: 6034,
      stopLoss: 6010,
      quantity: 2,
      pnl: 1600,
      netPnl: 1600,
      commission: 8.2,
      initialRiskAmount: 800,
      strategyId: stratOrb,
      executionScore: 5,
      notes: 'Live ES opening range reclaim.',
      tags: ['A+ Setup'],
    },
    {
      id: 'tr_live_2',
      accountId: accLive,
      symbol: 'XAUUSD',
      direction: 'Short',
      date: isoDateDaysAgo(3),
      entryTime: '08:40',
      exitTime: '09:20',
      entryPrice: 2678,
      exitPrice: 2669,
      stopLoss: 2683,
      quantity: 1,
      pnl: 900,
      netPnl: 900,
      commission: 6.0,
      initialRiskAmount: 500,
      strategyId: stratSweep,
      executionScore: 4,
      notes: 'Clean NY premarket rejection.',
      tags: [],
    },
    {
      id: 'tr_bt_1',
      accountId: accBt,
      symbol: 'NQ',
      direction: 'Long',
      date: isoDateDaysAgo(2),
      entryTime: '09:35',
      exitTime: '10:10',
      entryPrice: 21300,
      exitPrice: 21380,
      stopLoss: 21265,
      quantity: 3,
      pnl: 4800,
      netPnl: 4800,
      commission: 14,
      initialRiskAmount: 2100,
      strategyId: stratOrb,
      executionScore: 5,
      notes: 'Backtest replay validation.',
      tags: ['Replay'],
    }
  );

  const today = isoDateDaysAgo(0);
  const notebookEntries = {
    [today]: {
      date: today,
      bias: 'Bullish above VWAP',
      watchlist: ['NQ', 'ES', 'XAUUSD'],
      keyLevels: [
        { id: 'lvl_1', symbol: 'NQ', label: 'Call Wall', price: '21520', note: 'Heavy 0DTE dealer resistance' },
        { id: 'lvl_2', symbol: 'NQ', label: 'Zero Gamma Flip', price: '21390', note: 'Trend regime pivot' },
      ],
      morningPlan: 'Focus strictly on NY AM 09:30–11:30 window. Size 0.5%–0.8% max risk. Zero trades during NY Lunch.',
      eodReview: 'Executed morning ORB & London sweep setups cleanly; skipped afternoon noise.',
      lessons: 'NY AM win rate significantly outperforms Lunch window.',
      disciplineRating: 5,
      checklistChecks: { chk_1: true, chk_2: true, chk_3: false },
    },
  };

  const checklistItems = [
    { id: 'chk_1', label: 'Checked Red Folder Economic Calendar', sortOrder: 1, active: true },
    { id: 'chk_2', label: 'Marked Prior Day High / Low & GEX Flip', sortOrder: 2, active: true },
    { id: 'chk_3', label: 'Defined Hard Daily Loss Limit before 09:30', sortOrder: 3, active: true },
  ];

  const alerts = {
    rules: [
      {
        id: 'al_1',
        symbol: 'NQ',
        condition: 'above',
        threshold: 21520,
        note: 'SPX/NDX Call Wall test',
        active: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'al_2',
        symbol: 'ES',
        condition: 'below',
        threshold: 6015,
        note: 'Zero Gamma Support Watch',
        active: true,
        createdAt: new Date().toISOString(),
      },
    ],
    webhooks: [],
  };

  const tags = [
    { id: 'tag_1', name: 'A+ Setup', color: '#18D49E', category: 'setup' },
    { id: 'tag_2', name: 'Midday Chop', color: '#F45866', category: 'mistake' },
    { id: 'tag_3', name: 'News Catalyst', color: '#E4B45A', category: 'context' },
  ];

  return {
    accounts,
    strategies,
    trades,
    notebookEntries,
    checklistItems,
    alerts,
    tags,
    preferences: null,
    notifications: [
      {
        id: 'notif_1',
        type: 'system',
        title: 'MavRix Local Desk Active',
        body: 'Sample prop firm, live, and backtest accounts loaded for Mave AI preview.',
        readAt: null,
        createdAt: new Date().toISOString(),
      },
    ],
    killzones: [
      { id: 'kz_1', name: 'NY AM Open', startTime: '09:30', endTime: '11:30', timezone: 'America/New_York' },
      { id: 'kz_2', name: 'London Open', startTime: '03:00', endTime: '05:30', timezone: 'America/New_York' },
    ],
  };
}

function loadDesk() {
  try {
    const raw = localStorage.getItem(DESK_DATA_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.trades)) {
        return parsed;
      }
    }
  } catch {}
  const seeded = createSeedData();
  saveDesk(seeded);
  return seeded;
}

function saveDesk(data) {
  try {
    localStorage.setItem(DESK_DATA_KEY, JSON.stringify(data));
  } catch {}
}

export function isOfflinePreviewActive() {
  if (typeof window === 'undefined') return false;
  try {
    return sessionStorage.getItem(PREVIEW_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

export function enableOfflinePreview() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(PREVIEW_FLAG_KEY, '1');
    loadDesk();
  } catch {}
}

export function disableOfflinePreview() {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.removeItem(PREVIEW_FLAG_KEY);
  } catch {}
}

function buildEffectivePages() {
  const map = {};
  for (const page of APP_PAGE_REGISTRY) {
    map[page.key] = {
      pageKey: page.key,
      state: 'accessible',
      canVisit: true,
      showInNav: !page.unlistedInNav,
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
  return map;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function parseBody(options) {
  if (!options?.body) return {};
  try {
    return typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
  } catch {
    return {};
  }
}

export async function handleOfflinePreviewFetch(rawPath, options = {}) {
  if (!isOfflinePreviewActive()) return null;

  const method = String(options.method || 'GET').toUpperCase();
  const url = new URL(rawPath, 'https://mavrix.local');
  const pathname = url.pathname;
  const desk = loadDesk();

  if (pathname === '/api/system/status') {
    return jsonResponse({
      maintenanceMode: false,
      siteMaintenanceActiveForUser: false,
      evaluatedForUserId: PREVIEW_USER.id,
      effectivePages: buildEffectivePages(),
      announcementBanner: null,
      ts: Date.now(),
    });
  }

  if (pathname === '/api/auth/refresh' || pathname === '/api/auth/me') {
    return jsonResponse({
      accessToken: 'preview-local-token',
      user: PREVIEW_USER,
    });
  }
  if (pathname === '/api/auth/logout') {
    disableOfflinePreview();
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/users/preferences') {
    if (method === 'PUT') {
      const body = parseBody(options);
      desk.preferences = body.preferences || null;
      saveDesk(desk);
      return jsonResponse({ preferences: desk.preferences });
    }
    return jsonResponse({ preferences: desk.preferences });
  }

  if (pathname === '/api/users/search-journal') {
    const q = (url.searchParams.get('q') || '').toLowerCase();
    return jsonResponse({
      trades: desk.trades
        .filter(
          (t) =>
            t.symbol.toLowerCase().includes(q) ||
            (t.notes || '').toLowerCase().includes(q)
        )
        .slice(0, 8),
      notebookEntries: Object.values(desk.notebookEntries).filter(
        (n) =>
          (n.morningPlan || '').toLowerCase().includes(q) ||
          (n.bias || '').toLowerCase().includes(q)
      ),
      strategies: desk.strategies.filter((s) => s.name.toLowerCase().includes(q)),
      periodicReviews: [],
      accounts: desk.accounts.filter((a) => a.name.toLowerCase().includes(q)),
    });
  }

  if (pathname === '/api/accounts') {
    if (method === 'GET') {
      return jsonResponse({ accounts: desk.accounts });
    }
    if (method === 'POST') {
      const body = parseBody(options);
      const account = {
        id: `acc_${Date.now().toString(36)}`,
        name: body.name || 'New Account',
        type: body.type || 'Demo',
        balance: Number(body.balance ?? 50000),
        initialBalance: Number(body.initialBalance ?? body.balance ?? 50000),
        currency: body.currency || 'USD',
        propFirm: body.propFirm || '',
        columnConfigs: {},
      };
      desk.accounts.push(account);
      saveDesk(desk);
      return jsonResponse({ account }, 201);
    }
  }
  const accMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
  if (accMatch) {
    const id = decodeURIComponent(accMatch[1]);
    if (method === 'PATCH') {
      const patch = parseBody(options);
      desk.accounts = desk.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a));
      saveDesk(desk);
      return jsonResponse({ account: desk.accounts.find((a) => a.id === id) });
    }
    if (method === 'DELETE') {
      desk.accounts = desk.accounts.filter((a) => a.id !== id);
      desk.trades = desk.trades.filter((t) => t.accountId !== id);
      saveDesk(desk);
      return jsonResponse({ ok: true });
    }
  }

  if (pathname === '/api/trades') {
    if (method === 'GET') {
      const accountId = url.searchParams.get('accountId');
      const strategyId = url.searchParams.get('strategyId');
      let list = [...desk.trades];
      if (accountId) list = list.filter((t) => t.accountId === accountId);
      if (strategyId) list = list.filter((t) => t.strategyId === strategyId);
      return jsonResponse({ trades: list });
    }
    if (method === 'POST') {
      const body = parseBody(options);
      const trade = {
        id: `tr_${Date.now().toString(36)}`,
        ...body,
        netPnl: Number(body.pnl ?? 0),
        pnl: Number(body.pnl ?? 0),
      };
      desk.trades.unshift(trade);
      desk.accounts = desk.accounts.map((a) =>
        a.id === trade.accountId
          ? { ...a, balance: Number(a.balance || 0) + Number(trade.pnl || 0) }
          : a
      );
      saveDesk(desk);
      return jsonResponse({ trade }, 201);
    }
  }
  if (pathname === '/api/trades/bulk' && method === 'POST') {
    const body = parseBody(options);
    const created = (body.trades || []).map((t, i) => ({
      id: `tr_${Date.now().toString(36)}_${i}`,
      accountId: body.accountId,
      ...t,
      netPnl: Number(t.pnl ?? 0),
    }));
    desk.trades = [...created, ...desk.trades];
    saveDesk(desk);
    return jsonResponse({ trades: created }, 201);
  }
  const tradeMatch = pathname.match(/^\/api\/trades\/([^/]+)$/);
  if (tradeMatch) {
    const id = decodeURIComponent(tradeMatch[1]);
    if (method === 'PATCH') {
      const patch = parseBody(options);
      desk.trades = desk.trades.map((t) =>
        t.id === id
          ? {
              ...t,
              ...patch,
              ...(patch.pnl !== undefined ? { netPnl: Number(patch.pnl) } : {}),
            }
          : t
      );
      saveDesk(desk);
      return jsonResponse({ trade: desk.trades.find((t) => t.id === id) });
    }
    if (method === 'DELETE') {
      desk.trades = desk.trades.filter((t) => t.id !== id);
      saveDesk(desk);
      return jsonResponse({ ok: true });
    }
  }

  if (pathname === '/api/strategies') {
    if (method === 'GET') return jsonResponse({ strategies: desk.strategies });
    if (method === 'POST') {
      const body = parseBody(options);
      const strategy = {
        id: `strat_${Date.now().toString(36)}`,
        status: 'active',
        ...body,
      };
      desk.strategies.push(strategy);
      saveDesk(desk);
      return jsonResponse({ strategy }, 201);
    }
  }
  if (pathname === '/api/strategies/overview') {
    return jsonResponse({
      strategies: desk.strategies.map((s) => {
        const linked = desk.trades.filter((t) => t.strategyId === s.id);
        const totalPnl = linked.reduce((acc, t) => acc + Number(t.pnl || 0), 0);
        const wins = linked.filter((t) => Number(t.pnl || 0) > 0).length;
        return {
          ...s,
          tradeCount: linked.length,
          totalPnl,
          winRate: linked.length ? (wins / linked.length) * 100 : 0,
        };
      }),
    });
  }
  const stratMatch = pathname.match(/^\/api\/strategies\/([^/]+)$/);
  if (stratMatch) {
    const id = decodeURIComponent(stratMatch[1]);
    if (method === 'GET') {
      return jsonResponse({ strategy: desk.strategies.find((s) => s.id === id) || null });
    }
    if (method === 'PATCH') {
      const patch = parseBody(options);
      desk.strategies = desk.strategies.map((s) => (s.id === id ? { ...s, ...patch } : s));
      saveDesk(desk);
      return jsonResponse({ strategy: desk.strategies.find((s) => s.id === id) });
    }
    if (method === 'DELETE') {
      desk.strategies = desk.strategies.filter((s) => s.id !== id);
      saveDesk(desk);
      return jsonResponse({ ok: true });
    }
  }

  if (pathname === '/api/notebook/month') {
    const month = url.searchParams.get('month') || isoDateDaysAgo(0).slice(0, 7);
    const days = Object.values(desk.notebookEntries).filter((e) =>
      String(e.date).startsWith(month)
    );
    return jsonResponse({ month, days, entries: days });
  }
  if (pathname === '/api/notebook/entry') {
    const date = url.searchParams.get('date') || isoDateDaysAgo(0);
    const dayTrades = desk.trades.filter((t) => t.date === date);
    return jsonResponse({
      date,
      scope: url.searchParams.get('scope') || 'live_demo',
      entry: desk.notebookEntries[date] || null,
      dayTrades,
      avgTradeScore: dayTrades.length
        ? dayTrades.reduce((s, t) => s + Number(t.executionScore || 0), 0) / dayTrades.length
        : null,
    });
  }
  const nbEntryPut = pathname.match(/^\/api\/notebook\/entry\/([^/]+)$/);
  if (nbEntryPut && method === 'PUT') {
    const date = decodeURIComponent(nbEntryPut[1]);
    const body = parseBody(options);
    const entry = { ...(desk.notebookEntries[date] || {}), date, ...body };
    desk.notebookEntries[date] = entry;
    saveDesk(desk);
    return jsonResponse({ entry });
  }
  if (pathname === '/api/notebook/checklist') {
    return jsonResponse({ items: desk.checklistItems });
  }
  if (pathname === '/api/notebook/reviews/list') {
    return jsonResponse({ reviews: [] });
  }

  if (pathname === '/api/calendar') {
    return jsonResponse({
      events: [
        {
          id: 'ev_1',
          date: isoDateDaysAgo(0),
          time: '08:30',
          currency: 'USD',
          impact: 'High',
          title: 'Core Retail Sales m/m',
          forecast: '0.4%',
          previous: '0.2%',
        },
        {
          id: 'ev_2',
          date: isoDateDaysAgo(-1),
          time: '14:00',
          currency: 'USD',
          impact: 'High',
          title: 'FOMC Statement & Rate Decision',
          forecast: '4.25%',
          previous: '4.50%',
        },
        {
          id: 'ev_3',
          date: isoDateDaysAgo(-2),
          time: '08:30',
          currency: 'USD',
          impact: 'Medium',
          title: 'Unemployment Claims',
          forecast: '218K',
          previous: '214K',
        },
      ],
    });
  }
  if (pathname === '/api/calendar/currencies') {
    return jsonResponse({ currencies: ['USD', 'EUR', 'GBP', 'JPY'] });
  }
  if (pathname === '/api/calendar/meta') {
    return jsonResponse({ lastSyncedAt: new Date().toISOString() });
  }
  if (pathname === '/api/news') {
    return jsonResponse({
      items: [
        {
          id: 'news_1',
          title: 'Nasdaq 100 futures hold opening range support ahead of US macro prints',
          source: 'MavRix Wire',
          impact: 'High',
          symbol: 'NQ',
          publishedAt: new Date(Date.now() - 25 * 60_000).toISOString(),
        },
        {
          id: 'news_2',
          title: '0DTE SPX gamma remains net positive above 6,015 flip level',
          source: 'Options Flow Desk',
          impact: 'Medium',
          symbol: 'SPX',
          publishedAt: new Date(Date.now() - 75 * 60_000).toISOString(),
        },
      ],
      hasMore: false,
      nextCursor: null,
    });
  }
  if (pathname === '/api/news/status') {
    return jsonResponse({ ok: true, count: 2 });
  }
  if (pathname === '/api/gex' || pathname.startsWith('/api/gex/')) {
    if (pathname === '/api/gex/status') {
      return jsonResponse({ status: { enabled: true, lastUpdatedAt: new Date().toISOString() } });
    }
    const today = isoDateDaysAgo(0);
    const sampleDay = {
      date: today,
      symbol: url.searchParams.get('symbol') || 'SPX',
      spotPrice: 6042.5,
      zeroGamma: 6015,
      callWall: 6075,
      putWall: 5985,
      netGex: 2.45,
      regime: 'Positive Gamma',
    };
    if (pathname === '/api/gex') return jsonResponse({ days: [sampleDay] });
    return jsonResponse({ day: sampleDay });
  }

  if (pathname === '/api/alerts') {
    return jsonResponse(desk.alerts);
  }
  if (pathname === '/api/alerts/rules' && method === 'POST') {
    const body = parseBody(options);
    const rule = {
      id: `al_${Date.now().toString(36)}`,
      active: true,
      createdAt: new Date().toISOString(),
      ...body,
    };
    desk.alerts.rules.unshift(rule);
    saveDesk(desk);
    return jsonResponse({ rule }, 201);
  }
  const alertDel = pathname.match(/^\/api\/alerts\/rules\/([^/]+)$/);
  if (alertDel && method === 'DELETE') {
    const id = decodeURIComponent(alertDel[1]);
    desk.alerts.rules = desk.alerts.rules.filter((r) => r.id !== id);
    saveDesk(desk);
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/tags') {
    return jsonResponse({ tags: desk.tags });
  }

  if (pathname === '/api/notifications') {
    return jsonResponse({ notifications: desk.notifications });
  }
  if (pathname === '/api/notifications/unread-count') {
    return jsonResponse({
      count: desk.notifications.filter((n) => !n.readAt).length,
    });
  }
  if (pathname.startsWith('/api/notifications/') && method === 'POST') {
    return jsonResponse({ ok: true });
  }

  if (pathname === '/api/quant/killzones') {
    return jsonResponse({ killzones: desk.killzones });
  }

  if (method === 'GET') {
    return jsonResponse({ ok: true, items: [], data: [] });
  }

  return jsonResponse({ ok: true });
}
