import {
  ALERT_CONDITION_TYPES,
  BACKTEST_INTERVAL_MAX_DAYS,
  CUSTOM_TAG_CATEGORY_IDS,
  CUSTOM_TAG_COLORS,
  CUSTOM_TAG_TONES,
  CURRENCIES,
  NOTEBOOK_BIASES,
  STRATEGY_COLORS,
  STRATEGY_SESSIONS,
  normalizeBehaviorTags,
} from '@mavrix/shared';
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
  getBacktestAvailability,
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
  markMaveNavigation,
  performUiAction,
} from './mavePageBridge';
import { resolveDestination } from './maveCommandRouter';

export const DESTRUCTIVE_TOOLS = new Set(['delete_trade']);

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
    return `Delete trade "${args.tradeId || args.tradeIdOrQuery || 'selected'}"${args.reason ? ` (${args.reason})` : ''}? This permanently removes the trade record.`;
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
        'Navigate the trader to any accessible page or tool modal in MavRix Journal by route path OR page name (e.g. "/utilities/gex", "economic calendar", "trade logs", "chart", "replay").',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Target route path starting with / OR natural page name (e.g. /journal/logs or "economic calendar")',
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
        'Dispatch a structured command to the currently mounted page controller (check activePageController.availableActions in snapshot). Supports Dashboard, Trade Logs, Analyse, Charts, Replay, Notebook, Monte Carlo, GEX, Calendar, News, Macro, Accounts, Playbooks, Calculators, and Chats.',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            description: 'Exact action name from activePageController.availableActions',
          },
          params: {
            type: 'object',
            description: 'Parameters object for the page action (e.g. { tab: "quant" }, { symbol: "ES", interval: "5m" })',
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
          tagIds: { type: 'array', items: { type: 'string' }, description: 'Custom tag IDs or tag names' },
          behaviorTags: { type: 'array', items: { type: 'string' }, description: 'Behavior tags e.g. followed_plan, fomo, revenge_trade' },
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
      description: 'Update an existing trade (by ID or natural query like "last", "last NQ loss", "latest win") or bulk-update multiple trades.',
      parameters: {
        type: 'object',
        properties: {
          tradeId: { type: 'string', description: 'Trade ID OR natural target like "last", "last loss", "last NQ"' },
          tradeIds: { type: 'array', items: { type: 'string' }, description: 'Multiple trade IDs for bulk update' },
          notes: { type: 'string' },
          executionScore: { type: 'number' },
          pnl: { type: 'number' },
          symbol: { type: 'string' },
          direction: { type: 'string', enum: ['Long', 'Short'] },
          strategyId: { type: 'string', description: 'Strategy ID or name' },
          tagIds: { type: 'array', items: { type: 'string' }, description: 'Custom tag IDs or tag names' },
          behaviorTags: { type: 'array', items: { type: 'string' }, description: 'Behavior tag IDs or labels (e.g. FOMO, Followed Plan)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_trade',
      description: 'Delete a trade by ID or natural query (e.g. "last", "last NQ"). Requires trader confirmation.',
      parameters: {
        type: 'object',
        properties: {
          tradeId: { type: 'string', description: 'Trade ID or natural query like "last" or "last NQ loss"' },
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
      description: 'Create, update, or delete a trading/demo/backtest account (delete requires confirmation).',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['create', 'update', 'delete'] },
          accountIdOrName: { type: 'string', description: 'Required for update or delete' },
          name: { type: 'string', description: 'Account display name' },
          type: { type: 'string', enum: ['Live', 'Demo', 'Backtest'] },
          balance: { type: 'number', description: 'Balance in currency' },
          currency: { type: 'string', description: '3-letter currency code: USD, EUR, INR, GBP' },
          firmLabel: { type: 'string', description: 'Optional prop firm label' },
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
          direction: { type: 'string', enum: ['Long', 'Short'] },
          timeframe: { type: 'string', description: 'e.g. 1m, 5m, 15m, 1h, 4h, D' },
          symbols: { type: 'array', items: { type: 'string' }, description: 'Instruments e.g. ["NQ", "ES"]' },
          sessions: { type: 'array', items: { type: 'string' }, description: 'Sessions e.g. ["NY AM", "London"]' },
          targetRR: { type: 'number' },
          riskPerTrade: { type: 'number' },
          rules: {
            type: 'string',
            description: 'Playbook rules text (also accepts array of rule strings)',
          },
          color: { type: 'string', description: 'Hex color from #F59E0B, #4C8BF5, #35C4A1, #FF5C5C, #A78BFA, #6C7686' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_tags',
      description: 'List, create, or delete custom trade tags.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'create', 'delete'] },
          tagIdOrName: { type: 'string', description: 'Required for delete' },
          name: { type: 'string', description: 'Tag name when creating' },
          category: { type: 'string', enum: ['setup', 'mistake', 'condition'] },
          tone: { type: 'string', enum: ['positive', 'neutral', 'mistake'] },
          color: { type: 'string', description: 'Hex color (#F59E0B, #4C8BF5, #35C4A1, #FF5C5C, #A78BFA, #6C7686)' },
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
          bias: { type: 'string', enum: ['bullish', 'bearish', 'neutral', 'range', ''], description: 'Market bias' },
          watchlist: { type: 'array', items: { type: 'string' } },
          keyLevels: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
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
          disciplineRating: { type: 'number', description: '1-5 integer rating' },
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
          type: { type: 'string', enum: ['standard', 'prop'] },
          currency: { type: 'string', description: '3-letter currency e.g. USD' },
          instruments: { type: 'array', items: { type: 'string' } },
          interval: { type: 'string', enum: ['1m', '5m', '15m', '1h', '4h', '1d'] },
          fromDate: { type: 'string', description: 'YYYY-MM-DD' },
          toDate: { type: 'string', description: 'YYYY-MM-DD' },
          startingBalance: { type: 'number' },
          status: { type: 'string', enum: ['active', 'completed', 'archived'] },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_alerts',
      description: 'List, create, toggle enabled/disabled, or delete price/indicator/GEX/risk alert rules.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'create', 'toggle', 'delete'] },
          ruleId: { type: 'string', description: 'Rule ID or rule name/symbol for toggle/delete' },
          name: { type: 'string', description: 'Descriptive name for the alert rule' },
          enabled: { type: 'boolean' },
          symbol: { type: 'string' },
          conditionType: {
            type: 'string',
            enum: ALERT_CONDITION_TYPES,
            description: 'Condition type e.g. price_above, price_below, price_cross_above, price_cross_below, gex_touch',
          },
          threshold: { type: 'number' },
          tolerance: { type: 'number' },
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
          notificationId: { type: 'string', description: 'Notification ID or "latest"' },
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

/* ============================================================================
   Entity & Schema Normalization Helpers
   ============================================================================ */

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

export function resolveTradeTarget(trades, query) {
  if (!Array.isArray(trades) || trades.length === 0) return null;
  const raw = String(query || '').trim();
  if (!raw) return null;

  const exact = trades.find((t) => String(t.id).toLowerCase() === raw.toLowerCase());
  if (exact) return exact;

  const q = raw.toLowerCase();
  const sorted = [...trades].sort(
    (a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.entryTime || '').localeCompare(String(a.entryTime || ''))
  );

  let pool = sorted;
  const symMatch = raw.toUpperCase().match(/\b(MNQ|MES|MYM|M2K|NQ|ES|YM|RTY|GC|CL|SI|XAUUSD|XAGUSD|EURUSD|GBPUSD|USDJPY|BTCUSD|ETHUSD|SPY|QQQ|SPX)\b/);
  if (symMatch) {
    pool = pool.filter((t) => String(t.symbol || '').toUpperCase().includes(symMatch[1]));
  }
  if (/\b(win|winner|winning)\b/i.test(q)) {
    pool = pool.filter((t) => Number(t.pnl ?? 0) > 0);
  } else if (/\b(loss|loser|losing)\b/i.test(q)) {
    pool = pool.filter((t) => Number(t.pnl ?? 0) < 0);
  }
  if (/\btoday\b/i.test(q)) {
    const today = new Date().toISOString().slice(0, 10);
    pool = pool.filter((t) => String(t.date) === today);
  }

  if (/\b(last|latest|recent|previous|newest)\b/i.test(q) || symMatch) {
    return pool[0] || null;
  }

  return (
    sorted.find((t) => String(t.notes || '').toLowerCase().includes(q)) ||
    sorted.find((t) => String(t.symbol || '').toLowerCase() === q) ||
    null
  );
}

export function resolveTagInputs({ tagIds = [], behaviorTags = [] } = {}, userTags = []) {
  const customTagIds = [];
  const resolvedBehavior = new Set(normalizeBehaviorTags(behaviorTags));

  const customList = Array.isArray(userTags) ? userTags : [];
  for (const item of Array.isArray(tagIds) ? tagIds : []) {
    const raw = String(item || '').trim();
    if (!raw) continue;
    const customMatch =
      customList.find((t) => String(t.id).toLowerCase() === raw.toLowerCase()) ||
      customList.find((t) => String(t.name || '').toLowerCase() === raw.toLowerCase()) ||
      customList.find((t) => String(t.name || '').toLowerCase().includes(raw.toLowerCase()));
    if (customMatch) {
      if (!customTagIds.includes(customMatch.id)) customTagIds.push(customMatch.id);
      continue;
    }
    const beh = normalizeBehaviorTags([raw]);
    if (beh.length > 0) {
      beh.forEach((b) => resolvedBehavior.add(b));
      continue;
    }
    if (raw.length <= 64 && !customTagIds.includes(raw)) {
      customTagIds.push(raw);
    }
  }

  return {
    customTagIds,
    behaviorTags: [...resolvedBehavior],
  };
}

export function normalizeAlertCondition(conditionOrType, legacyCondition) {
  const raw = String(conditionOrType || legacyCondition || 'price_above').trim().toLowerCase();
  if (ALERT_CONDITION_TYPES.includes(raw)) return raw;
  if (raw === 'above' || raw === 'gt' || raw === '>') return 'price_above';
  if (raw === 'below' || raw === 'lt' || raw === '<') return 'price_below';
  if (raw === 'crosses' || raw === 'cross_above' || raw === 'cross') return 'price_cross_above';
  if (raw === 'cross_below') return 'price_cross_below';
  if (raw === 'gex' || raw === 'gex_touch') return 'gex_touch';
  if (raw === 'vwap_above') return 'vwap_cross_above';
  if (raw === 'vwap_below') return 'vwap_cross_below';
  return 'price_above';
}

function snapColorHex(hex, palette, fallback) {
  const valid = palette.map((c) => c.hex.toUpperCase());
  const candidate = String(hex || '').trim().toUpperCase();
  if (valid.includes(candidate)) return candidate;
  return fallback;
}

function normalizeNotebookBias(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (!val) return '';
  if (NOTEBOOK_BIASES.includes(val)) return val;
  if (val.includes('bull') || val.includes('long')) return 'bullish';
  if (val.includes('bear') || val.includes('short')) return 'bearish';
  if (val.includes('range') || val.includes('chop')) return 'range';
  return 'neutral';
}

function normalizeNotebookKeyLevels(levels) {
  if (!Array.isArray(levels)) return [];
  const now = Date.now().toString(36);
  return levels
    .filter((lvl) => lvl && (lvl.label || lvl.price != null))
    .slice(0, 40)
    .map((lvl, idx) => ({
      id: String(lvl.id || `mave_${now}_${idx}`).trim().slice(0, 64),
      symbol: String(lvl.symbol || '').trim().toUpperCase().slice(0, 20),
      label: String(lvl.label || `Level ${idx + 1}`).trim().slice(0, 80),
      price: String(lvl.price ?? '0').trim().slice(0, 32),
      note: String(lvl.note || '').trim().slice(0, 240),
    }));
}

function normalizeStrategySessions(sessions) {
  if (!Array.isArray(sessions)) return [];
  const out = [];
  for (const s of sessions) {
    const q = String(s || '').trim().toLowerCase();
    const hit = STRATEGY_SESSIONS.find((valid) => valid.toLowerCase() === q || valid.toLowerCase().includes(q));
    if (hit && !out.includes(hit)) out.push(hit);
  }
  return out;
}

function clampBacktestDates(fromDate, toDate, interval, availabilityList = [], instruments = ['NQ']) {
  const maxDays = BACKTEST_INTERVAL_MAX_DAYS[interval] || 186;
  const primarySym = String(instruments?.[0] || 'NQ').toUpperCase();
  const avail = Array.isArray(availabilityList)
    ? availabilityList.find(
        (a) =>
          String(a.symbol || '').toUpperCase() === primarySym &&
          (!a.interval || a.interval === interval)
      ) || availabilityList.find((a) => String(a.symbol || '').toUpperCase() === primarySym)
    : null;

  let to = toDate || avail?.latestDate || new Date().toISOString().slice(0, 10);
  let from =
    fromDate ||
    avail?.earliestDate ||
    new Date(Date.parse(`${to}T00:00:00Z`) - Math.min(30, maxDays - 1) * 86400_000)
      .toISOString()
      .slice(0, 10);

  if (avail?.earliestDate && from < avail.earliestDate) from = avail.earliestDate;
  if (avail?.latestDate && to > avail.latestDate) to = avail.latestDate;
  if (from > to) {
    from = new Date(Date.parse(`${to}T00:00:00Z`) - Math.min(14, maxDays - 1) * 86400_000)
      .toISOString()
      .slice(0, 10);
  }

  const diffDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400_000) + 1;
  if (diffDays > maxDays) {
    from = new Date(Date.parse(`${to}T00:00:00Z`) - (maxDays - 1) * 86400_000)
      .toISOString()
      .slice(0, 10);
  }

  return { fromDate: from, toDate: to };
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
    tags = [],
    backtestSessions = [],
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
      const dest = resolveDestination(args.path, {
        query: args.query || '',
        backtestSessions,
        getPageAccess,
      });

      if (!dest.ok) {
        return { ok: false, error: dest.error };
      }

      if (dest.kind === 'modal') {
        openModal?.(dest.tool, { ...args, ...(dest.params || {}) });
        return {
          ok: true,
          summary: `Opened ${dest.label}`,
        };
      }

      markMaveNavigation();
      navigate(dest.fullPath);

      if (dest.pageAction) {
        await executePageAction(dest.pageAction.action, dest.pageAction.params, null, { waitMs: 1800 }).catch(
          () => {}
        );
      }

      return {
        ok: true,
        summary: `Opened ${dest.label}`,
        navigatedTo: dest.fullPath,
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
            pnl: t.netPnl ?? t.pnl ?? 0,
            score: +Number(t.score || 0).toFixed(2),
            executionScore: t.executionScore ?? null,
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
      const resolvedTags = resolveTagInputs(
        { tagIds: args.tagIds, behaviorTags: args.behaviorTags },
        tags
      );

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
        ...(args.executionScore != null ? { executionScore: Math.min(5, Math.max(1, Math.round(Number(args.executionScore)))) } : {}),
        ...(matchedStrategy ? { strategyId: matchedStrategy.id } : {}),
        ...(resolvedTags.customTagIds.length > 0 ? { customTagIds: resolvedTags.customTagIds } : {}),
        ...(resolvedTags.behaviorTags.length > 0 ? { behaviorTags: resolvedTags.behaviorTags } : {}),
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
      const matchedStrategy = args.strategyId ? resolveByIdOrName(strategies, args.strategyId) : null;
      const resolvedTags = resolveTagInputs(
        { tagIds: args.tagIds, behaviorTags: args.behaviorTags },
        tags
      );

      if (Array.isArray(args.tradeIds) && args.tradeIds.length > 0) {
        const bulkPayload = { tradeIds: args.tradeIds };
        let hasBulkFields = false;
        if (args.strategyId !== undefined) {
          bulkPayload.strategyId = matchedStrategy ? matchedStrategy.id : args.strategyId || null;
          hasBulkFields = true;
        }
        if (args.executionScore !== undefined) {
          bulkPayload.executionScore = Math.min(5, Math.max(1, Math.round(Number(args.executionScore))));
          hasBulkFields = true;
        }
        if (resolvedTags.customTagIds.length > 0) {
          bulkPayload.addCustomTagIds = resolvedTags.customTagIds;
          hasBulkFields = true;
        }
        if (resolvedTags.behaviorTags.length > 0) {
          bulkPayload.addBehaviorTags = resolvedTags.behaviorTags;
          hasBulkFields = true;
        }

        if (hasBulkFields) {
          await bulkUpdateTrades(bulkPayload);
        }

        const directPatch = {};
        if (args.notes !== undefined) directPatch.notes = args.notes;
        if (args.pnl !== undefined) directPatch.pnl = Number(args.pnl);
        if (args.symbol !== undefined) directPatch.symbol = String(args.symbol).toUpperCase();
        if (args.direction !== undefined) directPatch.direction = args.direction;
        if (Object.keys(directPatch).length > 0) {
          await Promise.all(args.tradeIds.map((id) => updateTrade(id, directPatch)));
        }

        await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
        await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
        return {
          ok: true,
          summary: `Updated ${args.tradeIds.length} trades`,
        };
      }

      const targetTrade = resolveTradeTarget(trades, args.tradeId);
      if (!targetTrade) {
        return { ok: false, error: `Could not find a trade matching "${args.tradeId || 'selection'}".` };
      }

      const patch = {};
      if (args.notes !== undefined) patch.notes = args.notes;
      if (args.executionScore !== undefined) {
        patch.executionScore = Math.min(5, Math.max(1, Math.round(Number(args.executionScore))));
      }
      if (args.pnl !== undefined) patch.pnl = Number(args.pnl);
      if (args.symbol !== undefined) patch.symbol = String(args.symbol).toUpperCase();
      if (args.direction !== undefined) patch.direction = args.direction;
      if (args.strategyId !== undefined) patch.strategyId = matchedStrategy ? matchedStrategy.id : args.strategyId;
      if (resolvedTags.customTagIds.length > 0) {
        const prev = Array.isArray(targetTrade.customTagIds) ? targetTrade.customTagIds : [];
        patch.customTagIds = [...new Set([...prev, ...resolvedTags.customTagIds])];
      }
      if (resolvedTags.behaviorTags.length > 0) {
        const prev = Array.isArray(targetTrade.behaviorTags) ? targetTrade.behaviorTags : [];
        patch.behaviorTags = [...new Set([...prev, ...resolvedTags.behaviorTags])];
      }

      const updated = await updateTrade(targetTrade.id, patch);
      await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
      await queryClient.invalidateQueries({ queryKey: strategiesKeys.all });
      return {
        ok: true,
        summary: `Updated ${targetTrade.symbol || 'trade'} (${targetTrade.date || targetTrade.id})`,
        trade: updated,
      };
    }

    case 'delete_trade': {
      const targetTrade = resolveTradeTarget(trades, args.tradeId);
      const idToDelete = targetTrade?.id || args.tradeId;
      if (!idToDelete) {
        return { ok: false, error: 'Could not identify which trade to delete.' };
      }
      await deleteTrade(idToDelete);
      await queryClient.invalidateQueries({ queryKey: tradesKeys.all });
      await queryClient.invalidateQueries({ queryKey: accountsKeys.all });
      return {
        ok: true,
        summary: targetTrade
          ? `Deleted ${targetTrade.symbol} ${targetTrade.direction} (${targetTrade.date})`
          : `Deleted trade ${idToDelete}`,
      };
    }

    case 'manage_account': {
      if (args.action === 'create') {
        const rawCurr = String(args.currency || 'USD').toUpperCase();
        const currency = CURRENCIES.includes(rawCurr) ? rawCurr : 'USD';
        const acc = await createAccount(null, {
          name: String(args.name || 'New Account').trim(),
          type: ['Live', 'Demo', 'Backtest'].includes(args.type) ? args.type : 'Demo',
          balance: Math.max(0, Number(args.balance ?? 50000)),
          currency,
          ...(args.firmLabel ? { riskProfile: { enabled: true, firmLabel: args.firmLabel } } : {}),
        });
        await queryClient.invalidateQueries({ queryKey: accountsKeys.all });
        if (acc?.id) setActiveAccountId(acc.id);
        return {
          ok: true,
          summary: `Created account "${acc?.name || args.name}" ($${Number(args.balance ?? 50000).toLocaleString()})`,
          account: acc,
        };
      }

      const target = resolveAccountMatch(accounts, args.accountIdOrName) || activeAccount;
      if (!target) {
        return { ok: false, error: `Could not find account "${args.accountIdOrName}".` };
      }

      if (args.action === 'update') {
        const patch = {
          name: args.name !== undefined ? String(args.name).trim() : target.name,
          type: ['Live', 'Demo', 'Backtest'].includes(args.type) ? args.type : target.type,
          balance: args.balance !== undefined ? Math.max(0, Number(args.balance)) : Number(target.balance ?? 0),
          currency: args.currency !== undefined
            ? (CURRENCIES.includes(String(args.currency).toUpperCase()) ? String(args.currency).toUpperCase() : target.currency || 'USD')
            : target.currency || 'USD',
        };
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
      const normalizedRules = Array.isArray(args.rules)
        ? args.rules.map((r) => `- ${String(r).trim()}`).join('\n')
        : typeof args.rules === 'string'
          ? args.rules
          : undefined;

      if (args.action === 'create') {
        const payload = {
          name: String(args.name || 'New Playbook').trim().slice(0, 80),
          description: String(args.description || '').slice(0, 2000),
          rules: (normalizedRules || '').slice(0, 5000),
          color: snapColorHex(args.color, STRATEGY_COLORS, '#F59E0B'),
          ...(args.direction === 'Long' || args.direction === 'Short' ? { direction: args.direction } : {}),
          ...(args.timeframe ? { timeframe: String(args.timeframe).trim().slice(0, 20) } : {}),
          ...(Array.isArray(args.symbols) && args.symbols.length
            ? { symbols: args.symbols.map((s) => String(s).trim().toUpperCase()).slice(0, 15) }
            : {}),
          ...(Array.isArray(args.sessions) && args.sessions.length
            ? { sessions: normalizeStrategySessions(args.sessions) }
            : {}),
          ...(args.targetRR != null && Number(args.targetRR) > 0 ? { targetRR: Number(args.targetRR) } : {}),
          ...(args.riskPerTrade != null && Number(args.riskPerTrade) > 0 ? { riskPerTrade: Number(args.riskPerTrade) } : {}),
        };
        const strat = await createStrategy(payload);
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
        if (args.name !== undefined) patch.name = String(args.name).trim().slice(0, 80);
        if (args.description !== undefined) patch.description = String(args.description).slice(0, 2000);
        if (normalizedRules !== undefined) patch.rules = normalizedRules.slice(0, 5000);
        if (args.timeframe !== undefined) patch.timeframe = String(args.timeframe).trim().slice(0, 20);
        if (args.direction === 'Long' || args.direction === 'Short') patch.direction = args.direction;
        if (Array.isArray(args.symbols)) {
          patch.symbols = args.symbols.map((s) => String(s).trim().toUpperCase()).slice(0, 15);
        }
        if (Array.isArray(args.sessions)) patch.sessions = normalizeStrategySessions(args.sessions);
        if (args.targetRR != null && Number(args.targetRR) > 0) patch.targetRR = Number(args.targetRR);
        if (args.riskPerTrade != null && Number(args.riskPerTrade) > 0) patch.riskPerTrade = Number(args.riskPerTrade);
        if (args.color) patch.color = snapColorHex(args.color, STRATEGY_COLORS, '#F59E0B');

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
        const category = CUSTOM_TAG_CATEGORY_IDS.includes(args.category) ? args.category : 'setup';
        const tone = CUSTOM_TAG_TONES.includes(args.tone) ? args.tone : 'neutral';
        const color = snapColorHex(args.color, CUSTOM_TAG_COLORS, '#F59E0B');
        const tag = await createTag({
          name: String(args.name || 'Tag').trim().slice(0, 40),
          category,
          tone,
          color,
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

      const rawWatchlist = args.watchlist !== undefined ? args.watchlist : existing.watchlist || [];
      const watchlist = (Array.isArray(rawWatchlist) ? rawWatchlist : [])
        .map((w) => String(w || '').trim().slice(0, 20))
        .filter(Boolean)
        .slice(0, 20);

      const rawLevels = args.keyLevels !== undefined ? args.keyLevels : existing.keyLevels || [];
      const rawRating =
        args.disciplineRating !== undefined ? Number(args.disciplineRating) : existing.disciplineRating;
      const disciplineRating =
        rawRating != null && Number.isFinite(rawRating)
          ? Math.min(5, Math.max(1, Math.round(rawRating)))
          : null;

      const nextPayload = {
        bias: normalizeNotebookBias(args.bias !== undefined ? args.bias : existing.bias || ''),
        watchlist,
        keyLevels: normalizeNotebookKeyLevels(rawLevels),
        morningPlan: String(args.morningPlan !== undefined ? args.morningPlan : existing.morningPlan || '').slice(0, 10000),
        eodReview: String(args.eodReview !== undefined ? args.eodReview : existing.eodReview || '').slice(0, 10000),
        lessons: String(args.lessons !== undefined ? args.lessons : existing.lessons || '').slice(0, 5000),
        disciplineRating,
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
        const instruments =
          Array.isArray(args.instruments) && args.instruments.length
            ? args.instruments.map((s) => String(s).trim().toUpperCase())
            : ['NQ'];
        const interval = ['1m', '5m', '15m', '1h', '4h', '1d'].includes(args.interval)
          ? args.interval
          : '5m';
        const availability = await getBacktestAvailability().catch(() => []);
        const { fromDate, toDate } = clampBacktestDates(
          args.fromDate,
          args.toDate,
          interval,
          availability,
          instruments
        );
        const sessionType = args.type === 'prop' ? 'prop' : 'standard';
        const startingBalance = Math.max(100, Number(args.startingBalance ?? 50000));
        const rawCurr = String(args.currency || 'USD').trim().toUpperCase().slice(0, 3);
        const currency = rawCurr.length === 3 ? rawCurr : 'USD';

        const payload = {
          name: String(args.name || 'Mave Replay Session').trim().slice(0, 80),
          type: sessionType,
          currency,
          instruments,
          interval,
          fromDate,
          toDate,
          startingBalance,
          ...(sessionType === 'prop'
            ? {
                propFirmConfig: {
                  firmName: 'Topstep',
                  accountSize: startingBalance,
                  profitTargetMode: 'pct',
                  profitTargetPct: 6,
                  maxDailyLossMode: 'pct',
                  maxDailyLossPct: 2.5,
                  maxTotalLossMode: 'pct',
                  maxTotalLossPct: 5,
                  minTradingDays: 5,
                },
              }
            : {}),
        };

        const session = await createBacktestSession(payload);
        await queryClient.invalidateQueries({ queryKey: backtestKeys.all });
        return {
          ok: true,
          summary: `Created backtest session "${session?.name || args.name}" (${fromDate} to ${toDate})`,
          session,
        };
      }

      const target = resolveByIdOrName(sessions, args.sessionIdOrName);
      if (!target) {
        return { ok: false, error: `Could not find backtest session "${args.sessionIdOrName}".` };
      }

      if (args.action === 'open') {
        markMaveNavigation();
        navigate(`/backtester/${target.id}`);
        return { ok: true, summary: `Opened backtest dashboard for "${target.name}"` };
      }
      if (args.action === 'open_replay') {
        markMaveNavigation();
        navigate(`/backtester/${target.id}/replay`);
        return { ok: true, summary: `Launched replay chart for "${target.name}"` };
      }
      if (args.action === 'update') {
        const patch = {};
        if (args.name !== undefined) patch.name = String(args.name).trim().slice(0, 80);
        if (args.status !== undefined) {
          patch.status = args.status === 'concluded' ? 'completed' : args.status;
        }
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
      const data = await apiJson('/api/alerts');
      const rules = Array.isArray(data?.rules) ? data.rules : [];

      if (args.action === 'list') {
        return { ok: true, summary: `Found ${rules.length} alert rules`, rules };
      }
      if (args.action === 'create') {
        const sym = String(args.symbol || 'NQ').trim().toUpperCase().slice(0, 30);
        const conditionType = normalizeAlertCondition(args.conditionType, args.condition);
        const threshold = Number(args.threshold ?? 0);
        const autoName = String(
          args.name || `${sym || 'Desk'} ${conditionType.replace(/_/g, ' ')} ${threshold}`
        )
          .trim()
          .slice(0, 80);

        const res = await apiJson('/api/alerts/rules', {
          method: 'POST',
          body: JSON.stringify({
            name: autoName,
            symbol: sym,
            conditionType,
            threshold,
            ...(args.tolerance != null && Number(args.tolerance) > 0
              ? { tolerance: Number(args.tolerance) }
              : {}),
            enabled: args.enabled ?? true,
          }),
        });
        await queryClient.invalidateQueries({ queryKey: ['alerts'] });
        return {
          ok: true,
          summary: `Alert created: "${autoName}"`,
          alert: res?.rule || res,
        };
      }

      const targetRule =
        resolveByIdOrName(rules, args.ruleId) ||
        (args.symbol
          ? rules.find((r) => String(r.symbol || '').toUpperCase() === String(args.symbol).trim().toUpperCase())
          : null);

      if (args.action === 'toggle') {
        if (!targetRule) {
          return { ok: false, error: `Could not find alert rule matching "${args.ruleId || args.symbol || ''}".` };
        }
        const nextEnabled = typeof args.enabled === 'boolean' ? args.enabled : !targetRule.enabled;
        const updated = await apiJson(`/api/alerts/rules/${encodeURIComponent(targetRule.id)}`, {
          method: 'PATCH',
          body: JSON.stringify({ enabled: nextEnabled }),
        });
        await queryClient.invalidateQueries({ queryKey: ['alerts'] });
        return {
          ok: true,
          summary: `${nextEnabled ? 'Enabled' : 'Paused'} alert "${targetRule.name}"`,
          alert: updated?.rule || updated,
        };
      }
      if (args.action === 'delete') {
        if (!targetRule) {
          return { ok: false, error: `Could not find alert rule matching "${args.ruleId || args.symbol || ''}".` };
        }
        await apiJson(`/api/alerts/rules/${encodeURIComponent(targetRule.id)}`, {
          method: 'DELETE',
        });
        await queryClient.invalidateQueries({ queryKey: ['alerts'] });
        return { ok: true, summary: `Deleted alert "${targetRule.name}"` };
      }
      return { ok: false, error: `Unknown alert action: ${args.action}` };
    }

    case 'manage_notifications': {
      if (args.action === 'list') {
        const list = await fetchNotifications({ unreadOnly: Boolean(args.unreadOnly), limit: 25 });
        return { ok: true, summary: `Loaded ${list.length} notifications`, notifications: list };
      }
      if (args.action === 'mark_read') {
        let targetId = args.notificationId;
        if (!targetId || String(targetId).toLowerCase() === 'latest') {
          const list = await fetchNotifications({ unreadOnly: true, limit: 5 });
          targetId = list[0]?.id;
        }
        if (!targetId) return { ok: false, error: 'No matching unread notification found.' };
        await markRead(targetId);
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
        markMaveNavigation();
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
        if (conv?.id) {
          markMaveNavigation();
          navigate(`/personal/chats?c=${encodeURIComponent(conv.id)}`);
        }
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
