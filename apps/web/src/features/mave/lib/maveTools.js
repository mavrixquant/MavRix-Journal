import { APP_PAGE_REGISTRY } from '@mavrix/shared';
import { actions } from '@/app/providers/AppProvider';
import {
  accountsKeys,
  createAccount,
  deleteAccount,
  updateAccount,
} from '@/shared/api/accounts';
import {
  bulkUpdateTrades,
  createTrade,
  deleteTrade,
  tradesKeys,
  updateTrade,
} from '@/shared/api/trades';
import {
  archiveStrategy,
  createStrategy,
  deleteStrategy,
  duplicateStrategy,
  strategiesKeys,
  updateStrategy,
} from '@/shared/api/strategies';
import {
  getNotebookEntry,
  notebookKeys,
  upsertNotebookEntry,
} from '@/shared/api/notebook';
import {
  backtestKeys,
  createBacktestSession,
  deleteBacktestSession,
  getBacktestSessions,
  updateBacktestSession,
} from '@/shared/api/backtestSessions';
import { createTag, deleteTag, getTags, tagsKeys } from '@/shared/api/tags';
import {
  clearReadNotifications,
  fetchNotifications,
  markAllRead,
  markRead,
  notificationKeys,
} from '@/shared/api/notifications';
import {
  chatKeys,
  clearChat,
  createConversation,
  fetchConversations,
  leaveGroup,
  sendMessage as sendChatMessage,
} from '@/shared/api/chat';
import {
  acceptFriendRequest,
  declineFriendRequest,
  fetchFriendRequests,
  fetchFriends,
  friendsKeys,
  removeFriend,
  sendFriendRequest,
} from '@/shared/api/friends';
import { getCalendarEvents } from '@/shared/api/calendar';
import { getMarketNews } from '@/shared/api/news';
import { getGexDays } from '@/shared/api/gex';
import { apiJson } from '@/shared/api/client';
import { enrichTradesFromDB } from '@/shared/trading/enrich';
import { computeStats, groupAgg } from '@/shared/trading/stats';
import { resolveActiveAccount } from '@/shared/trading/portfolio';
import {
  executePageAction,
  inspectCurrentScreen,
  performUiAction,
} from './mavePageBridge';

export const DESTRUCTIVE_TOOLS = new Set(['delete_trade']);

// Tools that visibly change the active screen so Jarvis HUD should auto-compact when run
export const VISUAL_PAGE_TOOLS = new Set([
  'navigate_to_page',
  'open_ui_tool',
  'inspect_current_screen',
  'interact_with_page_ui',
  'control_active_page',
  'set_dashboard_filters',
  'select_account',
  'update_user_settings',
]);

export function requiresConfirmation(name, args = {}) {
  if (DESTRUCTIVE_TOOLS.has(name)) return true;
  if (name === 'manage_account' && args.action === 'delete') return true;
  if (name === 'manage_strategy' && args.action === 'delete') return true;
  if (name === 'manage_backtest_session' && args.action === 'delete') return true;
  if (name === 'manage_tags' && args.action === 'delete') return true;
  if (
    name === 'manage_chats_and_friends' &&
    ['send_message', 'send_friend_request', 'remove_friend', 'clear_chat', 'leave_group'].includes(
      args.action
    )
  ) {
    return true;
  }
  if (name === 'control_active_page' && ['reset_replay', 'conclude_session'].includes(args.action)) {
    return true;
  }
  if (name === 'update_user_settings' && args.resetToDefaults === true) return true;
  return false;
}

export function describeConfirmation(name, args = {}) {
  if (name === 'delete_trade') {
    return `Delete trade ${args.tradeId || ''}${args.reason ? ` (${args.reason})` : ''}? This permanently removes the trade record.`;
  }
  if (name === 'manage_account' && args.action === 'delete') {
    return `Delete trading account "${args.accountIdOrName || ''}" and its trade records?`;
  }
  if (name === 'manage_strategy' && args.action === 'delete') {
    return `Delete playbook "${args.strategyIdOrName || ''}" permanently?`;
  }
  if (name === 'manage_backtest_session' && args.action === 'delete') {
    return `Delete backtest session "${args.sessionIdOrName || ''}"?`;
  }
  if (name === 'manage_tags' && args.action === 'delete') {
    return `Delete tag "${args.tagIdOrName || ''}"?`;
  }
  if (name === 'manage_chats_and_friends') {
    if (args.action === 'send_message') {
      const preview = String(args.messageBody || '').slice(0, 80);
      return `Send chat message to "${args.targetNameOrId || 'conversation'}": "${preview}"?`;
    }
    if (args.action === 'send_friend_request') {
      return `Send friend request to "${args.targetNameOrId || ''}"?`;
    }
    if (args.action === 'remove_friend') {
      return `Remove "${args.targetNameOrId || 'friend'}" from your friends list?`;
    }
    if (args.action === 'clear_chat') {
      return `Clear chat history for "${args.targetNameOrId || 'conversation'}"?`;
    }
    if (args.action === 'leave_group') {
      return `Leave channel "${args.targetNameOrId || 'group'}"?`;
    }
  }
  if (name === 'control_active_page') {
    return `Execute "${args.action}" on the active page?`;
  }
  if (name === 'update_user_settings' && args.resetToDefaults) {
    return 'Reset all workspace settings back to defaults?';
  }
  return `Confirm executing ${name.replace(/_/g, ' ')}?`;
}

export const MAVE_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'navigate_to_page',
      description:
        'Navigate the trader to any accessible page in MavRix Journal (e.g. /journal, /journal/logs, /journal/analyse, /journal/notebook, /journal/monte-carlo, /utilities/chart, /utilities/sessions, /utilities/calendar, /utilities/macro, /utilities/news, /utilities/gex, /utilities/calculators, /backtester, /manage/accounts, /manage/strategies, /personal/chats).',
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
      name: 'inspect_current_screen',
      description:
        'Inspect the live visible UI on the active screen or open modal: heading, active tabs, buttons, inputs, selects, switches, tables, and alerts. Use before interact_with_page_ui when you need to click, fill, toggle, or read any UI control.',
      parameters: {
        type: 'object',
        properties: {
          maxControls: {
            type: 'number',
            description: 'Maximum interactive controls to list (default 65)',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'interact_with_page_ui',
      description:
        'Operate any visible UI control on the active page or open modal just like a user: click a button/tab/link, fill an input/textarea, select a dropdown option, toggle a switch/checkbox, or scroll.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['click', 'fill', 'select', 'toggle', 'scroll'],
          },
          target: {
            type: 'string',
            description:
              'Control label, placeholder, aria-label, or handle from inspect_current_screen (e.g. "#4" or "New Trade")',
          },
          value: {
            type: 'string',
            description: 'Value to type for fill, option label/value for select, or "true"/"false" for toggle',
          },
          direction: {
            type: 'string',
            enum: ['down', 'up', 'top', 'bottom'],
            description: 'Scroll direction when action is scroll',
          },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'control_active_page',
      description:
        'Dispatch a structured command to the currently mounted page controller (check activePageController.availableActions in snapshot). Supports Analyse tabs, Market Chart (symbol, interval, chartType, indicators, toggles, undo, clearDrawings, resetZoom), Replay (play, pause, toggle, step, setSpeed, setSymbol, setViewInterval, placeOrder, closePosition, cancelOrder), Notebook (setDate, setViewMode, patchDraft, save), Monte Carlo (patchConfig, rerollSeed), and Chats (setTab, selectConversation, openModal).',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            description: 'Exact action name from activePageController.availableActions',
          },
          params: {
            type: 'object',
            description: 'Parameters object for the page action (e.g. { tab: "quant" }, { symbol: "ES", interval: "5m" }, { steps: 5 }, { speed: 10 })',
          },
        },
        required: ['action'],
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
        'Apply or reset dashboard and analytics filters (R-multiple, sessions, time blocks, strategies, tags, execution scores, session/time mode).',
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
          stMode: {
            type: 'string',
            enum: ['session', 'time'],
            description: 'Session vs Time-block breakdown mode',
          },
          sessions: {
            type: 'array',
            items: { type: 'string' },
            description: 'Sessions to filter: Asia, London, NY Pre-Market, NY AM, NY Lunch, NY PM, After Hours',
          },
          timeBlocks: {
            type: 'array',
            items: { type: 'string' },
            description: 'Time blocks to filter',
          },
          strategyIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Strategy IDs to filter',
          },
          tagIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Tag IDs to filter',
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
        'Run exact quantitative analytics over the active account trades with optional filters (symbol, direction, session, dateFrom, dateTo, strategyName, outcome). Use before answering detailed edge or attribution questions.',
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
          tagIds: { type: 'array', items: { type: 'string' }, description: 'Optional tag IDs' },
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
      description: 'Update an existing trade or bulk-update multiple trades (notes, executionScore, pnl, symbol, direction, strategyId, tagIds).',
      parameters: {
        type: 'object',
        properties: {
          tradeId: { type: 'string', description: 'Single trade ID to update' },
          tradeIds: { type: 'array', items: { type: 'string' }, description: 'Multiple trade IDs for bulk update' },
          notes: { type: 'string' },
          executionScore: { type: 'number' },
          pnl: { type: 'number' },
          symbol: { type: 'string' },
          direction: { type: 'string', enum: ['Long', 'Short'] },
          strategyId: { type: 'string' },
          tagIds: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_trade',
      description: 'Delete a trade by ID. Requires trader confirmation.',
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
      name: 'manage_account',
      description: 'Create, update, or delete a trading/prop/demo/backtest account (delete requires confirmation).',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['create', 'update', 'delete'] },
          accountIdOrName: { type: 'string', description: 'Required for update or delete' },
          name: { type: 'string', description: 'Account display name' },
          type: { type: 'string', enum: ['Live', 'Demo', 'Backtest'] },
          balance: { type: 'number', description: 'Starting or current balance in currency' },
          currency: { type: 'string', description: '3-letter currency code, default USD' },
          propFirm: { type: 'string', description: 'Optional prop firm name' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_strategy',
      description: 'Create, update, archive, duplicate, or delete a trading playbook / strategy (delete requires confirmation).',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['create', 'update', 'archive', 'duplicate', 'delete'] },
          strategyIdOrName: { type: 'string', description: 'Required for update, archive, duplicate, delete' },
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
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_tags',
      description: 'List, create, or delete trade tags.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'create', 'delete'] },
          tagIdOrName: { type: 'string', description: 'Required for delete' },
          name: { type: 'string', description: 'Tag name when creating' },
          color: { type: 'string', description: 'Optional hex color when creating' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_notebook_entry',
      description: 'Read or update a Daily Notebook entry (bias, watchlist, morningPlan, eodReview, lessons, disciplineRating, keyLevels, checklistChecks).',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'YYYY-MM-DD (defaults to today)' },
          readOnly: { type: 'boolean', description: 'If true, reads the date entry without modifying it' },
          bias: { type: 'string', description: 'Market bias e.g. Bullish, Bearish, Neutral' },
          watchlist: { type: 'array', items: { type: 'string' } },
          keyLevels: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                symbol: { type: 'string' },
                label: { type: 'string' },
                price: { type: 'string' },
                note: { type: 'string' },
              },
            },
          },
          morningPlan: { type: 'string' },
          eodReview: { type: 'string' },
          lessons: { type: 'string' },
          disciplineRating: { type: 'number', description: '1-5 rating' },
          checklistChecks: { type: 'object', description: 'Map of checklistItemId -> boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_backtest_session',
      description: 'List, create, open/launch, update, or delete backtester replay sessions (delete requires confirmation).',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'create', 'open', 'open_replay', 'update', 'delete'] },
          sessionIdOrName: { type: 'string', description: 'Session ID or partial name' },
          name: { type: 'string' },
          type: { type: 'string', enum: ['personal', 'prop'] },
          instruments: { type: 'array', items: { type: 'string' } },
          interval: { type: 'string', description: 'e.g. 1m, 5m, 15m, 1h' },
          fromDate: { type: 'string', description: 'YYYY-MM-DD' },
          toDate: { type: 'string', description: 'YYYY-MM-DD' },
          startingBalance: { type: 'number' },
          status: { type: 'string', enum: ['active', 'concluded'] },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_alerts',
      description: 'List, create, toggle enabled/disabled, or delete price/indicator alert rules.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'create', 'toggle', 'delete'] },
          ruleId: { type: 'string' },
          enabled: { type: 'boolean' },
          symbol: { type: 'string' },
          condition: { type: 'string', enum: ['above', 'below', 'crosses'] },
          threshold: { type: 'number' },
          note: { type: 'string' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_notifications',
      description: 'List notifications, mark one or all as read, or clear read notifications.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'mark_read', 'mark_all_read', 'clear_read'] },
          notificationId: { type: 'string' },
          unreadOnly: { type: 'boolean' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_chats_and_friends',
      description:
        'List conversations or friends/requests, open a chat thread, start a DM, send a message (confirmation required), or send/accept/decline/remove friends.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'list',
              'open_chat',
              'start_dm',
              'send_message',
              'clear_chat',
              'leave_group',
              'send_friend_request',
              'accept_friend_request',
              'decline_friend_request',
              'remove_friend',
            ],
          },
          targetNameOrId: {
            type: 'string',
            description: 'Conversation ID, peer name/username/email, or friend request ID',
          },
          messageBody: {
            type: 'string',
            description: 'Message text for send_message or optional invite note',
          },
        },
        required: ['action'],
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
        'Update user appearance, preferences, notification, or chat settings (or reset all settings to defaults with confirmation).',
      parameters: {
        type: 'object',
        properties: {
          resetToDefaults: { type: 'boolean' },
          accentColor: { type: 'string', description: 'Hex color e.g. #E4B45A, #2ED8E6, #18D49E, #4DA6FF, #B388FF, #F45866' },
          density: { type: 'string', enum: ['comfortable', 'compact'] },
          fontSize: { type: 'string', enum: ['small', 'medium', 'large'] },
          reduceMotion: { type: 'string', enum: ['auto', 'reduced', 'off'] },
          timeFormat: { type: 'string', enum: ['12h', '24h'] },
          dateFormat: { type: 'string', enum: ['iso', 'us', 'eu'] },
          defaultLanding: { type: 'string', enum: ['journal', 'backtester', 'last'] },
          confirmDestructive: { type: 'boolean' },
          timezone: { type: 'string' },
          chatSound: { type: 'boolean' },
          broadcastBanner: { type: 'boolean' },
          enterToSend: { type: 'boolean' },
          sendReadReceipts: { type: 'boolean' },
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

function resolveByIdOrName(items, query) {
  if (!query || !Array.isArray(items)) return null;
  const q = String(query).trim().toLowerCase();
  return (
    items.find((x) => String(x.id).toLowerCase() === q) ||
    items.find((x) => String(x.name || x.title || '').toLowerCase() === q) ||
    items.find((x) => String(x.name || x.title || '').toLowerCase().includes(q)) ||
    null
  );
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
    resetSettings,
    openModal,
    getPageAccess,
  } = runtime;

  const activeAccount =
    resolveActiveAccount(accounts, activeAccountId) || accounts[0] || null;

  switch (name) {
    case 'navigate_to_page': {
      const rawPath = String(args.path || '/journal').trim();
      const normalized = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
      const match =
        APP_PAGE_REGISTRY.find((p) => (p.exact ? p.path === normalized : normalized === p.path)) ||
        APP_PAGE_REGISTRY.find((p) => !p.exact && normalized.startsWith(p.path));

      if (match && typeof getPageAccess === 'function') {
        const access = getPageAccess(match.key);
        if (access && access.canVisit === false) {
          return {
            ok: false,
            error: `${match.label} is currently unavailable (${access.message || access.state || 'restricted'}).`,
          };
        }
      }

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

    case 'inspect_current_screen': {
      return inspectCurrentScreen({ maxControls: args.maxControls || 65 });
    }

    case 'interact_with_page_ui': {
      return performUiAction(args);
    }

    case 'control_active_page': {
      return executePageAction(args.action, args.params || {});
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
      if (args.stMode === 'session' || args.stMode === 'time') {
        dispatch({ type: actions.SET_ST_MODE, payload: args.stMode });
        applied.push(`Mode: ${args.stMode}`);
      }
      if (Array.isArray(args.sessions)) {
        dispatch({ type: actions.SET_SELECTED_SESSIONS, payload: args.sessions });
        applied.push(`Sessions: ${args.sessions.join(', ') || 'All'}`);
      }
      if (Array.isArray(args.timeBlocks)) {
        dispatch({ type: actions.SET_SELECTED_TIME_BLOCKS, payload: args.timeBlocks });
        applied.push(`Time blocks: ${args.timeBlocks.join(', ') || 'All'}`);
      }
      if (Array.isArray(args.strategyIds)) {
        dispatch({ type: actions.SET_STRATEGY_IDS, payload: args.strategyIds });
        applied.push(`Strategies: ${args.strategyIds.length}`);
      }
      if (Array.isArray(args.tagIds)) {
        dispatch({ type: actions.SET_TAG_IDS, payload: args.tagIds });
        applied.push(`Tags: ${args.tagIds.length}`);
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
        ? resolveByIdOrName(strategies, args.strategyNameOrId)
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
        ...(Array.isArray(args.tagIds) ? { tagIds: args.tagIds } : {}),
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
      if (Array.isArray(args.tagIds)) patch.tagIds = args.tagIds;

      if (Array.isArray(args.tradeIds) && args.tradeIds.length > 0) {
        const res = await bulkUpdateTrades({ tradeIds: args.tradeIds, patch });
        await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
        await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
        return {
          ok: true,
          summary: `Updated ${args.tradeIds.length} trades`,
          result: res,
        };
      }

      if (!args.tradeId) {
        return { ok: false, error: 'Provide tradeId or tradeIds to update.' };
      }

      const updated = await updateTrade(args.tradeId, patch);
      await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
      await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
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

    case 'manage_account': {
      if (args.action === 'create') {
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

      const target = resolveAccountMatch(accounts, args.accountIdOrName) || activeAccount;
      if (!target) {
        return { ok: false, error: `Could not find account "${args.accountIdOrName}".` };
      }

      if (args.action === 'update') {
        const patch = {};
        if (args.name !== undefined) patch.name = String(args.name).trim();
        if (args.type !== undefined) patch.type = args.type;
        if (args.balance !== undefined) patch.balance = Number(args.balance);
        if (args.currency !== undefined) patch.currency = String(args.currency).toUpperCase();
        if (args.propFirm !== undefined) patch.propFirm = args.propFirm;
        const updated = await updateAccount(target.id, patch);
        await queryClient.invalidateQueries({ queryKey: accountsKeys.all });
        return {
          ok: true,
          summary: `Updated account "${updated?.name || target.name}"`,
          account: updated,
        };
      }

      if (args.action === 'delete') {
        await deleteAccount(target.id);
        await queryClient.invalidateQueries({ queryKey: accountsKeys.all });
        await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
        return {
          ok: true,
          summary: `Deleted account "${target.name}"`,
        };
      }

      return { ok: false, error: `Unknown account action: ${args.action}` };
    }

    case 'manage_strategy': {
      if (args.action === 'create') {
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

      const target = resolveByIdOrName(strategies, args.strategyIdOrName);
      if (!target) {
        return { ok: false, error: `Could not find playbook "${args.strategyIdOrName}".` };
      }

      if (args.action === 'update') {
        const patch = {};
        if (args.name !== undefined) patch.name = args.name;
        if (args.description !== undefined) patch.description = args.description;
        if (args.market !== undefined) patch.market = args.market;
        if (args.timeframe !== undefined) patch.timeframe = args.timeframe;
        if (Array.isArray(args.rules)) patch.rules = args.rules;
        const updated = await updateStrategy(target.id, patch);
        await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
        return { ok: true, summary: `Updated playbook "${updated?.name || target.name}"`, strategy: updated };
      }

      if (args.action === 'archive') {
        const archived = await archiveStrategy(target.id);
        await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
        return { ok: true, summary: `Archived playbook "${target.name}"`, strategy: archived };
      }

      if (args.action === 'duplicate') {
        const dup = await duplicateStrategy(target.id);
        await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
        return { ok: true, summary: `Duplicated playbook "${target.name}"`, strategy: dup };
      }

      if (args.action === 'delete') {
        await deleteStrategy(target.id);
        await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
        return { ok: true, summary: `Deleted playbook "${target.name}"` };
      }

      return { ok: false, error: `Unknown strategy action: ${args.action}` };
    }

    case 'manage_tags': {
      const currentTags = await getTags();
      if (args.action === 'list') {
        return { ok: true, summary: `Found ${currentTags.length} tags`, tags: currentTags };
      }
      if (args.action === 'create') {
        const tag = await createTag({
          name: String(args.name || 'Tag').trim(),
          ...(args.color ? { color: args.color } : {}),
        });
        await queryClient.invalidateQueries({ queryKey: tagsKeys.all });
        return { ok: true, summary: `Created tag "${tag?.name || args.name}"`, tag };
      }
      if (args.action === 'delete') {
        const target = resolveByIdOrName(currentTags, args.tagIdOrName);
        if (!target) return { ok: false, error: `Tag "${args.tagIdOrName}" not found.` };
        await deleteTag(target.id);
        await queryClient.invalidateQueries({ queryKey: tagsKeys.all });
        return { ok: true, summary: `Deleted tag "${target.name}"` };
      }
      return { ok: false, error: `Unknown tag action: ${args.action}` };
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
      if (args.readOnly) {
        return { ok: true, summary: `Read notebook entry for ${date}`, entry: existing };
      }
      const nextPayload = {
        bias: args.bias !== undefined ? args.bias : existing.bias || '',
        watchlist: args.watchlist !== undefined ? args.watchlist : existing.watchlist || [],
        keyLevels: args.keyLevels !== undefined ? args.keyLevels : existing.keyLevels || [],
        morningPlan: args.morningPlan !== undefined ? args.morningPlan : existing.morningPlan || '',
        eodReview: args.eodReview !== undefined ? args.eodReview : existing.eodReview || '',
        lessons: args.lessons !== undefined ? args.lessons : existing.lessons || '',
        disciplineRating:
          args.disciplineRating !== undefined
            ? Number(args.disciplineRating)
            : existing.disciplineRating ?? null,
        checklistChecks:
          args.checklistChecks !== undefined
            ? { ...(existing.checklistChecks || {}), ...args.checklistChecks }
            : existing.checklistChecks || {},
      };
      const entry = await upsertNotebookEntry(date, nextPayload);
      await queryClient.invalidateQueries({ queryKey: notebookKeys.all });
      return {
        ok: true,
        summary: `Updated Daily Notebook for ${date}`,
        entry,
      };
    }

    case 'manage_backtest_session': {
      const sessions = await getBacktestSessions();
      if (args.action === 'list') {
        return { ok: true, summary: `Loaded ${sessions.length} backtest sessions`, sessions };
      }
      if (args.action === 'create') {
        const session = await createBacktestSession({
          name: String(args.name || 'Mave Replay Session').trim(),
          type: args.type || 'personal',
          instruments: Array.isArray(args.instruments) && args.instruments.length ? args.instruments : ['NQ'],
          interval: args.interval || '5m',
          fromDate: args.fromDate || new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10),
          toDate: args.toDate || new Date().toISOString().slice(0, 10),
          startingBalance: Number(args.startingBalance ?? 50000),
        });
        await queryClient.invalidateQueries({ queryKey: backtestKeys.all });
        return {
          ok: true,
          summary: `Created backtest session "${session?.name || args.name}"`,
          session,
        };
      }

      const target = resolveByIdOrName(sessions, args.sessionIdOrName);
      if (!target) {
        return { ok: false, error: `Could not find backtest session "${args.sessionIdOrName}".` };
      }

      if (args.action === 'open') {
        navigate(`/backtester/${target.id}`);
        return { ok: true, summary: `Opened backtest dashboard for "${target.name}"` };
      }
      if (args.action === 'open_replay') {
        navigate(`/backtester/${target.id}/replay`);
        return { ok: true, summary: `Launched replay chart for "${target.name}"` };
      }
      if (args.action === 'update') {
        const patch = {};
        if (args.name !== undefined) patch.name = args.name;
        if (args.status !== undefined) patch.status = args.status;
        const updated = await updateBacktestSession(target.id, patch);
        await queryClient.invalidateQueries({ queryKey: backtestKeys.all });
        return { ok: true, summary: `Updated session "${target.name}"`, session: updated };
      }
      if (args.action === 'delete') {
        await deleteBacktestSession(target.id);
        await queryClient.invalidateQueries({ queryKey: backtestKeys.all });
        return { ok: true, summary: `Deleted backtest session "${target.name}"` };
      }
      return { ok: false, error: `Unknown backtest action: ${args.action}` };
    }

    case 'manage_alerts': {
      if (args.action === 'list') {
        const data = await apiJson('/api/alerts');
        const rules = Array.isArray(data?.rules) ? data.rules : [];
        return { ok: true, summary: `Found ${rules.length} alert rules`, rules };
      }
      if (args.action === 'create') {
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
      if (args.action === 'toggle') {
        if (!args.ruleId) return { ok: false, error: 'Provide ruleId to toggle.' };
        const updated = await apiJson(`/api/alerts/rules/${encodeURIComponent(args.ruleId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ enabled: args.enabled ?? true }),
        });
        await queryClient.invalidateQueries({ queryKey: ['alerts'] });
        return { ok: true, summary: `Updated alert ${args.ruleId}`, alert: updated };
      }
      if (args.action === 'delete') {
        if (!args.ruleId) return { ok: false, error: 'Provide ruleId to delete.' };
        await apiJson(`/api/alerts/rules/${encodeURIComponent(args.ruleId)}`, {
          method: 'DELETE',
        });
        await queryClient.invalidateQueries({ queryKey: ['alerts'] });
        return { ok: true, summary: `Deleted alert ${args.ruleId}` };
      }
      return { ok: false, error: `Unknown alert action: ${args.action}` };
    }

    case 'manage_notifications': {
      if (args.action === 'list') {
        const list = await fetchNotifications({ unreadOnly: Boolean(args.unreadOnly), limit: 25 });
        return { ok: true, summary: `Loaded ${list.length} notifications`, notifications: list };
      }
      if (args.action === 'mark_read') {
        if (!args.notificationId) return { ok: false, error: 'Provide notificationId.' };
        await markRead(args.notificationId);
        await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
        return { ok: true, summary: 'Marked notification as read' };
      }
      if (args.action === 'mark_all_read') {
        await markAllRead();
        await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
        return { ok: true, summary: 'Marked all notifications as read' };
      }
      if (args.action === 'clear_read') {
        await clearReadNotifications();
        await queryClient.invalidateQueries({ queryKey: notificationKeys.all });
        return { ok: true, summary: 'Cleared read notifications' };
      }
      return { ok: false, error: `Unknown notification action: ${args.action}` };
    }

    case 'manage_chats_and_friends': {
      if (args.action === 'list') {
        const [conversations, friends, requests] = await Promise.all([
          fetchConversations().catch(() => []),
          fetchFriends().catch(() => []),
          fetchFriendRequests().catch(() => ({ incoming: [], outgoing: [] })),
        ]);
        return {
          ok: true,
          summary: `Loaded ${conversations.length} chats and ${friends.length} friends`,
          conversations: conversations.slice(0, 20).map((c) => ({
            id: c.id,
            title: c.title || c.peer?.displayName || c.peer?.username || 'Chat',
            isGroup: Boolean(c.isGroup),
            unreadCount: c.unreadCount || 0,
          })),
          friends: friends.slice(0, 20).map((f) => ({
            id: f.id,
            username: f.username,
            displayName: f.displayName,
          })),
          incomingRequests: requests.incoming || [],
          outgoingRequests: requests.outgoing || [],
        };
      }

      if (args.action === 'open_chat') {
        const conversations = await fetchConversations();
        const q = String(args.targetNameOrId || '').trim().toLowerCase();
        const match = conversations.find(
          (c) =>
            String(c.id).toLowerCase() === q ||
            String(c.title || c.peer?.displayName || c.peer?.username || '')
              .toLowerCase()
              .includes(q)
        );
        if (!match) return { ok: false, error: `Conversation "${args.targetNameOrId}" not found.` };
        navigate(`/personal/chats?c=${encodeURIComponent(match.id)}`);
        return { ok: true, summary: `Opened chat with ${match.title || match.peer?.username || match.id}` };
      }

      if (args.action === 'start_dm') {
        const friends = await fetchFriends();
        const q = String(args.targetNameOrId || '').trim().toLowerCase();
        const friend = friends.find(
          (f) =>
            String(f.id).toLowerCase() === q ||
            String(f.username || '').toLowerCase().includes(q) ||
            String(f.displayName || '').toLowerCase().includes(q)
        );
        if (!friend) return { ok: false, error: `Friend "${args.targetNameOrId}" not found.` };
        const conv = await createConversation(friend.id);
        await queryClient.invalidateQueries({ queryKey: chatKeys.conversations() });
        if (conv?.id) navigate(`/personal/chats?c=${encodeURIComponent(conv.id)}`);
        return { ok: true, summary: `Opened DM with ${friend.displayName || friend.username}`, conversation: conv };
      }

      if (args.action === 'send_message') {
        const conversations = await fetchConversations();
        const q = String(args.targetNameOrId || '').trim().toLowerCase();
        const match = conversations.find(
          (c) =>
            String(c.id).toLowerCase() === q ||
            String(c.title || c.peer?.displayName || c.peer?.username || '')
              .toLowerCase()
              .includes(q)
        );
        if (!match) return { ok: false, error: `Conversation "${args.targetNameOrId}" not found.` };
        const sent = await sendChatMessage(match.id, { body: String(args.messageBody || '').trim() });
        await queryClient.invalidateQueries({ queryKey: chatKeys.messages(match.id) });
        await queryClient.invalidateQueries({ queryKey: chatKeys.conversations() });
        return { ok: true, summary: `Sent message to ${match.title || match.peer?.username || 'chat'}`, message: sent };
      }

      if (args.action === 'clear_chat') {
        await clearChat(args.targetNameOrId);
        await queryClient.invalidateQueries({ queryKey: chatKeys.conversations() });
        return { ok: true, summary: `Cleared chat history` };
      }

      if (args.action === 'leave_group') {
        await leaveGroup(args.targetNameOrId);
        await queryClient.invalidateQueries({ queryKey: chatKeys.conversations() });
        return { ok: true, summary: `Left channel` };
      }

      if (args.action === 'send_friend_request') {
        const target = String(args.targetNameOrId || '').trim();
        const req = await sendFriendRequest({
          ...(target.includes('@') ? { email: target } : { username: target }),
          ...(args.messageBody ? { message: args.messageBody } : {}),
        });
        await queryClient.invalidateQueries({ queryKey: friendsKeys.all });
        return { ok: true, summary: `Sent friend request to ${target}`, request: req };
      }

      if (args.action === 'accept_friend_request') {
        await acceptFriendRequest(args.targetNameOrId);
        await queryClient.invalidateQueries({ queryKey: friendsKeys.all });
        await queryClient.invalidateQueries({ queryKey: chatKeys.conversations() });
        return { ok: true, summary: `Accepted friend request` };
      }

      if (args.action === 'decline_friend_request') {
        await declineFriendRequest(args.targetNameOrId);
        await queryClient.invalidateQueries({ queryKey: friendsKeys.requests() });
        return { ok: true, summary: `Declined friend request` };
      }

      if (args.action === 'remove_friend') {
        await removeFriend(args.targetNameOrId);
        await queryClient.invalidateQueries({ queryKey: friendsKeys.all });
        return { ok: true, summary: `Removed friend` };
      }

      return { ok: false, error: `Unknown chat/friend action: ${args.action}` };
    }

    case 'open_ui_tool': {
      openModal?.(args.tool, args);
      return {
        ok: true,
        summary: `Opened ${String(args.tool).replace(/_/g, ' ')}`,
      };
    }

    case 'update_user_settings': {
      if (args.resetToDefaults) {
        resetSettings?.();
        return { ok: true, summary: 'Reset workspace settings to defaults' };
      }
      const changed = [];
      const appearancePatch = {};
      const prefPatch = {};
      const notifPatch = {};
      const chatsPatch = {};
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
      if (args.dateFormat) {
        prefPatch.dateFormat = args.dateFormat;
        changed.push(`date ${args.dateFormat}`);
      }
      if (args.defaultLanding) {
        prefPatch.defaultLanding = args.defaultLanding;
        changed.push(`landing ${args.defaultLanding}`);
      }
      if (typeof args.confirmDestructive === 'boolean') {
        prefPatch.confirmDestructive = args.confirmDestructive;
        changed.push(`confirmDestructive ${args.confirmDestructive}`);
      }
      if (args.timezone) {
        prefPatch.timezone = args.timezone;
        changed.push(`timezone ${args.timezone}`);
      }
      if (typeof args.chatSound === 'boolean') {
        notifPatch.chatSound = args.chatSound;
        changed.push(`chatSound ${args.chatSound}`);
      }
      if (typeof args.broadcastBanner === 'boolean') {
        notifPatch.broadcastBanner = args.broadcastBanner;
        changed.push(`broadcastBanner ${args.broadcastBanner}`);
      }
      if (typeof args.enterToSend === 'boolean') {
        chatsPatch.enterToSend = args.enterToSend;
        changed.push(`enterToSend ${args.enterToSend}`);
      }
      if (typeof args.sendReadReceipts === 'boolean') {
        chatsPatch.sendReadReceipts = args.sendReadReceipts;
        changed.push(`sendReadReceipts ${args.sendReadReceipts}`);
      }

      if (Object.keys(appearancePatch).length > 0) updateSettings('appearance', appearancePatch);
      if (Object.keys(prefPatch).length > 0) updateSettings('preferences', prefPatch);
      if (Object.keys(notifPatch).length > 0) updateSettings('notifications', notifPatch);
      if (Object.keys(chatsPatch).length > 0) updateSettings('chats', chatsPatch);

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
