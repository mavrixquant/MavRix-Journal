import { APP_PAGE_REGISTRY } from '@mavrix/shared';
import { actions } from '@/app/providers/AppProvider';
import { accountsKeys, createAccount } from '@/shared/api/accounts';
import {
  createTrade,
  deleteTrade,
  tradesKeys,
  updateTrade,
} from '@/shared/api/trades';
import { createStrategy, strategiesKeys } from '@/shared/api/strategies';
import {
  getNotebookEntry,
  notebookKeys,
  upsertNotebookEntry,
} from '@/shared/api/notebook';
import { getCalendarEvents } from '@/shared/api/calendar';
import { getMarketNews } from '@/shared/api/news';
import { getGexDays } from '@/shared/api/gex';
import { apiJson } from '@/shared/api/client';
import { enrichTradesFromDB } from '@/shared/trading/enrich';
import { computeStats, groupAgg } from '@/shared/trading/stats';
import { resolveActiveAccount } from '@/shared/trading/portfolio';

export const DESTRUCTIVE_TOOLS = new Set(['delete_trade']);

export const MAVE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'navigate_to_page',
      description:
        'Navigate the trader to any page in MavRix Journal (e.g. /journal, /journal/logs, /journal/analyse, /journal/notebook, /journal/monte-carlo, /utilities/chart, /utilities/sessions, /utilities/calendar, /utilities/macro, /utilities/news, /utilities/gex, /utilities/calculators, /backtester, /manage/accounts, /manage/strategies, /personal/chats).',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Target route path starting with /',
          },
          query: {
            type: 'string',
            description: 'Optional query string without leading ? (e.g. date=2026-12-15 or symbol=NQ)',
          },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'select_account',
      description: 'Switch the active trading account by account ID or partial account name.',
      parameters: {
        type: 'object',
        properties: {
          accountIdOrName: {
            type: 'string',
            description: 'Account ID or name (e.g. "Topstep 50K" or "Live")',
          },
        },
        required: ['accountIdOrName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_dashboard_filters',
      description:
        'Apply or reset dashboard and analytics filters (R-multiple, sessions, strategies, execution scores).',
      parameters: {
        type: 'object',
        properties: {
          reset: {
            type: 'boolean',
            description: 'If true, clears all active filters',
          },
          currentR: {
            type: 'number',
            description: 'R-multiple target (1, 2, 3, or 4)',
          },
          sessions: {
            type: 'array',
            items: { type: 'string' },
            description: 'Sessions to filter: Asia, London, NY Pre-Market, NY AM, NY Lunch, NY PM, After Hours',
          },
          strategyIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Strategy IDs to filter',
          },
          executionScores: {
            type: 'array',
            items: { type: 'number' },
            description: 'Execution scores 1-5 to filter',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_trades_analytics',
      description:
        'Run exact quantitative analytics over the active account trades with optional filters (symbol, direction, session, dateFrom, dateTo, strategyName, outcome). Use this before answering detailed edge or attribution questions.',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string', description: 'Filter by symbol (e.g. NQ, ES, EURUSD)' },
          direction: { type: 'string', enum: ['Long', 'Short'] },
          session: { type: 'string', description: 'Filter by session name (e.g. NY AM, London)' },
          dateFrom: { type: 'string', description: 'YYYY-MM-DD' },
          dateTo: { type: 'string', description: 'YYYY-MM-DD' },
          outcome: { type: 'string', enum: ['win', 'loss', 'all'] },
          limitRecent: { type: 'number', description: 'Only inspect the most recent N matching trades' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'log_trade',
      description: 'Log a new trade into the active (or specified) account.',
      parameters: {
        type: 'object',
        properties: {
          accountId: { type: 'string', description: 'Optional target account ID' },
          symbol: { type: 'string', description: 'Instrument ticker e.g. NQ, ES, XAUUSD, BTCUSD' },
          direction: { type: 'string', enum: ['Long', 'Short'] },
          date: { type: 'string', description: 'Trade date YYYY-MM-DD (defaults to today)' },
          entryTime: { type: 'string', description: 'HH:MM 24h format (e.g. 09:35)' },
          exitTime: { type: 'string', description: 'HH:MM 24h format (e.g. 10:12)' },
          entryPrice: { type: 'number' },
          exitPrice: { type: 'number' },
          stopLoss: { type: 'number' },
          takeProfit: { type: 'number' },
          quantity: { type: 'number', description: 'Contracts, lots, or shares' },
          pnl: { type: 'number', description: 'Net P&L in account currency' },
          initialRiskAmount: { type: 'number', description: 'Initial dollar risk (1R)' },
          commission: { type: 'number' },
          strategyNameOrId: { type: 'string', description: 'Optional playbook/strategy name or ID' },
          executionScore: { type: 'number', description: 'Execution discipline score 1 to 5' },
          notes: { type: 'string', description: 'Trade thesis, execution notes, or lessons' },
        },
        required: ['symbol', 'direction', 'pnl'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_trade',
      description: 'Update an existing trade (notes, executionScore, pnl, symbol, direction, strategyId).',
      parameters: {
        type: 'object',
        properties: {
          tradeId: { type: 'string', description: 'The trade ID to update' },
          notes: { type: 'string' },
          executionScore: { type: 'number' },
          pnl: { type: 'number' },
          symbol: { type: 'string' },
          direction: { type: 'string', enum: ['Long', 'Short'] },
          strategyId: { type: 'string' },
        },
        required: ['tradeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_trade',
      description: 'Delete a trade by ID. Requires trader confirmation in the HUD.',
      parameters: {
        type: 'object',
        properties: {
          tradeId: { type: 'string' },
          reason: { type: 'string' },
        },
        required: ['tradeId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_account',
      description: 'Create a new trading, prop firm, demo, or backtest account.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Account display name' },
          type: { type: 'string', enum: ['Live', 'Demo', 'Backtest'] },
          balance: { type: 'number', description: 'Starting balance in currency' },
          currency: { type: 'string', description: '3-letter currency code, default USD' },
          propFirm: { type: 'string', description: 'Optional prop firm name' },
        },
        required: ['name', 'type', 'balance'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_strategy',
      description: 'Create a new trading playbook / strategy.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          market: { type: 'string', description: 'e.g. Futures, FX, Indices, Crypto' },
          timeframe: { type: 'string', description: 'e.g. 1m, 5m, 15m, 1H' },
          rules: {
            type: 'array',
            items: { type: 'string' },
            description: 'Checklist rules for the playbook',
          },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_notebook_entry',
      description: 'Read or update a Daily Notebook entry (bias, watchlist, morningPlan, eodReview, lessons, disciplineRating, keyLevels).',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'YYYY-MM-DD (defaults to today)' },
          bias: { type: 'string', description: 'Market bias e.g. Bullish, Bearish, Neutral' },
          watchlist: { type: 'array', items: { type: 'string' } },
          morningPlan: { type: 'string' },
          eodReview: { type: 'string' },
          lessons: { type: 'string' },
          disciplineRating: { type: 'number', description: '1-5 rating' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_price_alert',
      description: 'Create a price or indicator alert rule.',
      parameters: {
        type: 'object',
        properties: {
          symbol: { type: 'string' },
          condition: { type: 'string', enum: ['above', 'below', 'crosses'] },
          threshold: { type: 'number' },
          note: { type: 'string' },
        },
        required: ['symbol', 'condition', 'threshold'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_ui_tool',
      description:
        'Open a workspace modal or desk drawer for the trader: quick_sizer, cooldown_timer, alerts_center, notifications, settings, global_search, or bug_report.',
      parameters: {
        type: 'object',
        properties: {
          tool: {
            type: 'string',
            enum: [
              'quick_sizer',
              'cooldown_timer',
              'alerts_center',
              'notifications',
              'settings',
              'global_search',
              'bug_report',
            ],
          },
          settingsTab: {
            type: 'string',
            description: 'Optional settings tab: account, security, appearance, preferences, notifications, chats, data, about',
          },
          symbol: { type: 'string', description: 'Optional symbol for alerts_center' },
          threshold: { type: 'number', description: 'Optional threshold for alerts_center' },
        },
        required: ['tool'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_user_settings',
      description:
        'Update user appearance or workspace preferences (accentColor, density, fontSize, reduceMotion, timeFormat, defaultLanding, timezone).',
      parameters: {
        type: 'object',
        properties: {
          accentColor: { type: 'string', description: 'Hex color e.g. #E4B45A, #2ED8E6, #18D49E, #4DA6FF, #B388FF, #F45866' },
          density: { type: 'string', enum: ['comfortable', 'compact'] },
          fontSize: { type: 'string', enum: ['small', 'medium', 'large'] },
          reduceMotion: { type: 'string', enum: ['auto', 'reduced', 'off'] },
          timeFormat: { type: 'string', enum: ['12h', '24h'] },
          defaultLanding: { type: 'string', enum: ['journal', 'backtester', 'last'] },
          timezone: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'calculate_position_size',
      description:
        'Compute exact position sizing (contracts/lots/shares), dollar risk, and 1R/2R/3R target prices for a setup.',
      parameters: {
        type: 'object',
        properties: {
          accountBalance: { type: 'number', description: 'Defaults to active account balance if omitted' },
          riskPercent: { type: 'number', description: 'Percent of account to risk, e.g. 0.5 or 1.0' },
          riskUsd: { type: 'number', description: 'Fixed dollar risk override' },
          entryPrice: { type: 'number' },
          stopLoss: { type: 'number' },
          pointValue: { type: 'number', description: 'Dollar value per 1 point move per unit (e.g. NQ=20, MNQ=2, ES=50, MES=5, FX lot=100000, stock=1)' },
        },
        required: ['entryPrice', 'stopLoss'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'fetch_market_intelligence',
      description:
        'Fetch live Economic Calendar events, Market News headlines, or GEX Gamma Levels to brief the trader.',
      parameters: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: ['calendar', 'news', 'gex'],
          },
          symbol: { type: 'string', description: 'Optional symbol for news or GEX (e.g. SPX, QQQ, NQ)' },
          impact: { type: 'string', description: 'Optional impact filter for calendar/news (High, Medium, Low)' },
        },
        required: ['kind'],
      },
    },
  },
];

function resolveAccountMatch(accounts, query) {
  if (!query || !Array.isArray(accounts)) return null;
  const q = String(query).trim().toLowerCase();
  return (
    accounts.find((a) => String(a.id).toLowerCase() === q) ||
    accounts.find((a) => String(a.name || '').toLowerCase() === q) ||
    accounts.find((a) => String(a.name || '').toLowerCase().includes(q)) ||
    null
  );
}

export function describeConfirmation(name, args) {
  if (name === 'delete_trade') {
    return `Delete trade ${args?.tradeId || ''}${args?.reason ? ` (${args.reason})` : ''}? This permanently removes the trade record.`;
  }
  return `Confirm executing ${name}?`;
}

export async function executeMaveTool(name, args = {}, runtime) {
  const {
    navigate,
    dispatch,
    queryClient,
    accounts = [],
    activeAccountId,
    setActiveAccountId,
    trades = [],
    strategies = [],
    appState,
    updateSettings,
    openModal,
  } = runtime;

  const activeAccount =
    resolveActiveAccount(accounts, activeAccountId) || accounts[0] || null;

  switch (name) {
    case 'navigate_to_page': {
      const rawPath = String(args.path || '/journal').trim();
      const normalized = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      const match =
        APP_PAGE_REGISTRY.find((p) => p.path === normalized) ||
        APP_PAGE_REGISTRY.find((p) => normalized.startsWith(p.path));
      const fullPath = args.query
        ? `${normalized}?${String(args.query).replace(/^\?/, '')}`
        : normalized;
      navigate(fullPath);
      return {
        ok: true,
        summary: `Opened ${match?.label || normalized}`,
        navigatedTo: fullPath,
      };
    }

    case 'select_account': {
      const target = resolveAccountMatch(accounts, args.accountIdOrName);
      if (!target) {
        return {
          ok: false,
          error: `Could not find an account matching "${args.accountIdOrName}".`,
          availableAccounts: accounts.map((a) => ({ id: a.id, name: a.name, type: a.type })),
        };
      }
      setActiveAccountId(target.id);
      return {
        ok: true,
        summary: `Switched account to ${target.name} (${target.type})`,
        account: { id: target.id, name: target.name, balance: target.balance, type: target.type },
      };
    }

    case 'set_dashboard_filters': {
      if (args.reset) {
        dispatch({ type: actions.RESET_FILTERS });
        return { ok: true, summary: 'Reset all dashboard filters' };
      }
      const applied = [];
      if (typeof args.currentR === 'number' && args.currentR >= 1 && args.currentR <= 4) {
        dispatch({ type: actions.SET_CURRENT_R, payload: Math.round(args.currentR) });
        applied.push(`${Math.round(args.currentR)}R`);
      }
      if (Array.isArray(args.sessions)) {
        dispatch({ type: actions.SET_SELECTED_SESSIONS, payload: args.sessions });
        applied.push(`Sessions: ${args.sessions.join(', ') || 'All'}`);
      }
      if (Array.isArray(args.strategyIds)) {
        dispatch({ type: actions.SET_STRATEGY_IDS, payload: args.strategyIds });
        applied.push(`Strategies: ${args.strategyIds.length}`);
      }
      if (Array.isArray(args.executionScores)) {
        dispatch({ type: actions.SET_EXECUTION_SCORES, payload: args.executionScores });
        applied.push(`Scores: ${args.executionScores.join(', ')}`);
      }
      return {
        ok: true,
        summary: applied.length ? `Applied filters (${applied.join(' · ')})` : 'No filter changes specified',
      };
    }

    case 'query_trades_analytics': {
      const { enrichedTrades } = enrichTradesFromDB(trades || []);
      let filtered = [...enrichedTrades];
      if (args.symbol) {
        const sym = String(args.symbol).trim().toUpperCase();
        filtered = filtered.filter((t) => String(t.symbol || '').toUpperCase().includes(sym));
      }
      if (args.direction) {
        filtered = filtered.filter(
          (t) => String(t.direction || '').toLowerCase() === String(args.direction).toLowerCase()
        );
      }
      if (args.session) {
        const s = String(args.session).trim().toLowerCase();
        filtered = filtered.filter((t) => String(t.session || '').toLowerCase().includes(s));
      }
      if (args.dateFrom) {
        filtered = filtered.filter((t) => String(t.date) >= args.dateFrom);
      }
      if (args.dateTo) {
        filtered = filtered.filter((t) => String(t.date) <= args.dateTo);
      }
      if (args.limitRecent && Number(args.limitRecent) > 0) {
        filtered = filtered
          .sort((a, b) => String(b.date).localeCompare(String(a.date)))
          .slice(0, Number(args.limitRecent));
      }

      const currentR = appState?.currentR || 1;
      const stats = computeStats(filtered, currentR, activeAccount);
      let outcomes = stats.outcomes;
      if (args.outcome === 'win') outcomes = outcomes.filter((o) => o.result === 'win');
      if (args.outcome === 'loss') outcomes = outcomes.filter((o) => o.result === 'loss');

      return {
        ok: true,
        summary: `Analyzed ${stats.n} matching trades`,
        metrics: {
          tradeCount: stats.n,
          wins: stats.wins.length,
          losses: stats.losses.length,
          winRatePct: +stats.winRate.toFixed(1),
          netPerformance: +stats.total.toFixed(2),
          unit: stats.metric === 'usd' ? 'USD' : 'R',
          expectancy: +stats.expectancy.toFixed(3),
          profitFactor: Number.isFinite(stats.profitFactor)
            ? +stats.profitFactor.toFixed(2)
            : 'Infinity',
          maxDrawdown: +stats.maxDD.toFixed(2),
          avgWin: +stats.avgWin.toFixed(2),
          avgLoss: +stats.avgLoss.toFixed(2),
          sharpe: +stats.sharpe.toFixed(2),
          sortino: +stats.sortino.toFixed(2),
          bestWinStreak: stats.bestWinStreak,
          worstLossStreak: stats.worstLossStreak,
          bySymbol: groupAgg(outcomes, (o) => o.symbol || 'Unknown'),
          bySession: groupAgg(outcomes, (o) => o.session || 'Unknown'),
          sampleTrades: outcomes.slice(-10).map((t) => ({
            id: t.id,
            date: t.date,
            symbol: t.symbol,
            direction: t.direction,
            score: +Number(t.score || 0).toFixed(2),
            session: t.session,
            notes: t.notes || '',
          })),
        },
      };
    }

    case 'log_trade': {
      const targetAccountId = args.accountId || activeAccount?.id;
      if (!targetAccountId) {
        return { ok: false, error: 'No trading account selected. Create or select an account first.' };
      }
      const matchedStrategy = args.strategyNameOrId
        ? strategies.find(
            (s) =>
              s.id === args.strategyNameOrId ||
              String(s.name || '').toLowerCase().includes(String(args.strategyNameOrId).toLowerCase())
          )
        : null;

      const today = new Date().toISOString().slice(0, 10);
      const nowTime = new Date().toTimeString().slice(0, 5);
      const payload = {
        symbol: String(args.symbol || 'NQ').trim().toUpperCase(),
        direction: args.direction === 'Short' ? 'Short' : 'Long',
        date: args.date || today,
        entryTime: args.entryTime || nowTime,
        exitTime: args.exitTime || args.entryTime || nowTime,
        pnl: Number(args.pnl ?? 0),
        quantity: args.quantity != null ? Number(args.quantity) : 1,
        ...(args.entryPrice != null ? { entryPrice: Number(args.entryPrice) } : {}),
        ...(args.exitPrice != null ? { exitPrice: Number(args.exitPrice) } : {}),
        ...(args.stopLoss != null ? { stopLoss: Number(args.stopLoss) } : {}),
        ...(args.takeProfit != null ? { takeProfit: Number(args.takeProfit) } : {}),
        ...(args.initialRiskAmount != null ? { initialRiskAmount: Number(args.initialRiskAmount) } : {}),
        ...(args.commission != null ? { commission: Number(args.commission) } : {}),
        ...(args.executionScore != null ? { executionScore: Number(args.executionScore) } : {}),
        ...(matchedStrategy ? { strategyId: matchedStrategy.id } : {}),
        notes: args.notes || '',
      };

      const created = await createTrade(targetAccountId, payload);
      await queryClient.invalidateQueries({ queryKey: tradesKeys.byAccount(targetAccountId) });
      await queryClient.invalidateQueries({ queryKey: accountsKeys.all });
      await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
      return {
        ok: true,
        summary: `Logged ${payload.symbol} ${payload.direction} (${payload.pnl >= 0 ? '+' : ''}$${payload.pnl})`,
        trade: created,
      };
    }

    case 'update_trade': {
      const patch = {};
      if (args.notes !== undefined) patch.notes = args.notes;
      if (args.executionScore !== undefined) patch.executionScore = Number(args.executionScore);
      if (args.pnl !== undefined) patch.pnl = Number(args.pnl);
      if (args.symbol !== undefined) patch.symbol = String(args.symbol).toUpperCase();
      if (args.direction !== undefined) patch.direction = args.direction;
      if (args.strategyId !== undefined) patch.strategyId = args.strategyId;

      const updated = await updateTrade(args.tradeId, patch);
      await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
      return {
        ok: true,
        summary: `Updated trade ${args.tradeId}`,
        trade: updated,
      };
    }

    case 'delete_trade': {
      await deleteTrade(args.tradeId);
      await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
      await queryClient.invalidateQueries({ queryKey: accountsKeys.all });
      return {
        ok: true,
        summary: `Deleted trade ${args.tradeId}`,
      };
    }

    case 'create_account': {
      const acc = await createAccount(null, {
        name: String(args.name || 'New Account').trim(),
        type: args.type || 'Demo',
        balance: Number(args.balance ?? 50000),
        initialBalance: Number(args.balance ?? 50000),
        currency: String(args.currency || 'USD').toUpperCase(),
        ...(args.propFirm ? { propFirm: args.propFirm } : {}),
      });
      await queryClient.invalidateQueries({ queryKey: accountsKeys.all });
      if (acc?.id) setActiveAccountId(acc.id);
      return {
        ok: true,
        summary: `Created account "${acc?.name || args.name}" ($${Number(args.balance ?? 0).toLocaleString()})`,
        account: acc,
      };
    }

    case 'create_strategy': {
      const strat = await createStrategy({
        name: String(args.name || 'New Playbook').trim(),
        description: args.description || '',
        market: args.market || 'Futures',
        timeframe: args.timeframe || '5m',
        rules: Array.isArray(args.rules) ? args.rules : [],
      });
      await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
      return {
        ok: true,
        summary: `Created playbook "${strat?.name || args.name}"`,
        strategy: strat,
      };
    }

    case 'update_notebook_entry': {
      const date = args.date || new Date().toISOString().slice(0, 10);
      let existing;
      try {
        const res = await getNotebookEntry(date, 'live_demo');
        existing = res?.entry || {};
      } catch {
        existing = {};
      }
      const nextPayload = {
        bias: args.bias !== undefined ? args.bias : existing.bias || '',
        watchlist: args.watchlist !== undefined ? args.watchlist : existing.watchlist || [],
        keyLevels: existing.keyLevels || [],
        morningPlan: args.morningPlan !== undefined ? args.morningPlan : existing.morningPlan || '',
        eodReview: args.eodReview !== undefined ? args.eodReview : existing.eodReview || '',
        lessons: args.lessons !== undefined ? args.lessons : existing.lessons || '',
        disciplineRating:
          args.disciplineRating !== undefined
            ? Number(args.disciplineRating)
            : existing.disciplineRating ?? null,
        checklistChecks: existing.checklistChecks || {},
      };
      const entry = await upsertNotebookEntry(date, nextPayload);
      await queryClient.invalidateQueries({ queryKey: notebookKeys.all });
      return {
        ok: true,
        summary: `Updated Daily Notebook for ${date}`,
        entry,
      };
    }

    case 'create_price_alert': {
      const created = await apiJson('/api/alerts/rules', {
        method: 'POST',
        body: JSON.stringify({
          symbol: String(args.symbol || 'NQ').toUpperCase(),
          condition: args.condition || 'above',
          threshold: Number(args.threshold),
          note: args.note || '',
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['alerts'] });
      return {
        ok: true,
        summary: `Alert set: ${String(args.symbol).toUpperCase()} ${args.condition} ${args.threshold}`,
        alert: created,
      };
    }

    case 'open_ui_tool': {
      openModal?.(args.tool, args);
      return {
        ok: true,
        summary: `Opened ${String(args.tool).replace(/_/g, ' ')}`,
      };
    }

    case 'update_user_settings': {
      const changed = [];
      const appearancePatch = {};
      const prefPatch = {};
      if (args.accentColor) {
        appearancePatch.accentColor = args.accentColor;
        changed.push(`accent ${args.accentColor}`);
      }
      if (args.density) {
        appearancePatch.density = args.density;
        changed.push(`density ${args.density}`);
      }
      if (args.fontSize) {
        appearancePatch.fontSize = args.fontSize;
        changed.push(`font ${args.fontSize}`);
      }
      if (args.reduceMotion) {
        appearancePatch.reduceMotion = args.reduceMotion;
        changed.push(`motion ${args.reduceMotion}`);
      }
      if (args.timeFormat) {
        prefPatch.timeFormat = args.timeFormat;
        changed.push(`time ${args.timeFormat}`);
      }
      if (args.defaultLanding) {
        prefPatch.defaultLanding = args.defaultLanding;
        changed.push(`landing ${args.defaultLanding}`);
      }
      if (args.timezone) {
        prefPatch.timezone = args.timezone;
        changed.push(`timezone ${args.timezone}`);
      }
      if (Object.keys(appearancePatch).length > 0) {
        updateSettings('appearance', appearancePatch);
      }
      if (Object.keys(prefPatch).length > 0) {
        updateSettings('preferences', prefPatch);
      }
      return {
        ok: true,
        summary: changed.length ? `Updated settings (${changed.join(', ')})` : 'No settings changed',
      };
    }

    case 'calculate_position_size': {
      const balance = Number(args.accountBalance ?? activeAccount?.balance ?? 50000);
      const entry = Number(args.entryPrice);
      const stop = Number(args.stopLoss);
      const pointValue = Number(args.pointValue ?? 1);
      const riskUsd =
        args.riskUsd != null
          ? Number(args.riskUsd)
          : balance * ((Number(args.riskPercent ?? 1) || 1) / 100);
      const stopDistance = Math.abs(entry - stop);
      if (!Number.isFinite(stopDistance) || stopDistance <= 0) {
        return { ok: false, error: 'Entry price and stop loss must differ.' };
      }
      const riskPerUnit = stopDistance * pointValue;
      const units = riskUsd / riskPerUnit;
      const dir = entry > stop ? 'Long' : 'Short';
      const sign = dir === 'Long' ? 1 : -1;
      return {
        ok: true,
        summary: `Sized ${dir}: ${units.toFixed(2)} units ($${riskUsd.toFixed(2)} risk)`,
        calculation: {
          direction: dir,
          accountBalance: balance,
          riskUsd: +riskUsd.toFixed(2),
          riskPct: +((riskUsd / balance) * 100).toFixed(2),
          stopDistance: +stopDistance.toFixed(4),
          pointValue,
          recommendedUnits: +units.toFixed(2),
          wholeUnits: Math.max(1, Math.floor(units)),
          target1R: +(entry + sign * stopDistance).toFixed(4),
          target2R: +(entry + sign * stopDistance * 2).toFixed(4),
          target3R: +(entry + sign * stopDistance * 3).toFixed(4),
        },
      };
    }

    case 'fetch_market_intelligence': {
      if (args.kind === 'calendar') {
        const from = new Date().toISOString().slice(0, 10);
        const toDate = new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10);
        const events = await getCalendarEvents({
          from,
          to: toDate,
          impacts: args.impact ? [args.impact] : [],
          limit: 15,
        });
        return {
          ok: true,
          summary: `Fetched ${Array.isArray(events) ? events.length : 0} upcoming calendar events`,
          events: (events || []).slice(0, 15),
        };
      }
      if (args.kind === 'news') {
        const news = await getMarketNews({
          symbol: args.symbol,
          impact: args.impact || 'all',
          limit: 12,
        });
        const items = news?.items || news?.articles || news || [];
        return {
          ok: true,
          summary: `Fetched ${Array.isArray(items) ? items.length : 0} market headlines`,
          headlines: Array.isArray(items) ? items.slice(0, 12) : [],
        };
      }
      if (args.kind === 'gex') {
        const sym = String(args.symbol || 'SPX').toUpperCase();
        const days = await getGexDays(sym);
        return {
          ok: true,
          summary: `Fetched GEX snapshots for ${sym}`,
          gexDays: Array.isArray(days) ? days.slice(0, 3) : [],
        };
      }
      return { ok: false, error: `Unknown intelligence kind: ${args.kind}` };
    }

    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}
