import {
  Activity,
  BarChart3,
  BookOpen,
  Brain,
  Calculator,
  Calendar,
  Clock,
  Compass,
  Dice5,
  FileSpreadsheet,
  Globe,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Newspaper,
  PlayCircle,
  Search,
  Settings,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';

export const WORKSPACE_TOUR_ID = 'workspace';
export const TOUR_VERSION = 1;

export const WORKSPACE_TOUR = {
  id: WORKSPACE_TOUR_ID,
  pageKey: null,
  label: 'Workspace Overview',
  steps: [
    {
      id: 'welcome',
      target: null,
      icon: Compass,
      title: 'Welcome to Mavrix Journal',
      body: 'Take a quick 30-second tour of your trading command center. Each live page will also show a brief tip guide the first time you open it.',
      shortcut: null,
    },
    {
      id: 'sidebar',
      target: '[data-tour="sidebar-nav"]',
      icon: Layers,
      title: 'Your Trading Modules',
      body: 'Switch between Journal, Markets, Quant Tools (Backtester, Monte Carlo, GEX), and Workspace from the sidebar.',
      shortcut: 'Ctrl/Cmd + B to collapse',
      preferSide: 'right',
    },
    {
      id: 'accounts',
      target: '[data-tour="account-select"]',
      icon: Wallet,
      title: 'Switch Trading Accounts',
      body: 'Filter stats, calendar, and logs by Live, Funded, Evaluation, or Backtest account — or view them combined.',
      shortcut: null,
      preferSide: 'bottom',
    },
    {
      id: 'search',
      target: '[data-tour="global-search"]',
      icon: Search,
      title: 'Jump Anywhere Fast',
      body: 'Search pages, symbols, strategies, or settings instantly from the top bar.',
      shortcut: 'Ctrl/Cmd + K',
      preferSide: 'bottom',
    },
    {
      id: 'tools',
      target: '[data-tour="desk-dock"]',
      icon: Calculator,
      title: 'Built-In Trader Quick Tools',
      body: 'Open the Position Sizer, Cool-Down Timer, Price Alerts, or Mave Copilot from any screen.',
      shortcut: 'Alt + S · Alt + T · Alt + M',
      preferSide: 'bottom',
    },
    {
      id: 'settings',
      target: '[data-tour="header-settings"]',
      icon: Settings,
      title: 'Preferences & Replay Anytime',
      body: 'Customize timezone, date format, theme, and replay tours anytime using the ? button or Settings → Preferences.',
      shortcut: null,
      preferSide: 'bottom',
    },
  ],
};

/**
 * Per-page first-visit tours mapped directly to `pageControls.js` pageKeys.
 * Each page tour ONLY auto-launches when:
 *   access.underneathStatus === 'live' && access.state === 'accessible' && access.canVisit && !access.lockedPro && !access.previewMode
 * Pages marked in_development, maintenance, site_maintenance, disabled, or Pro-locked are strictly skipped.
 */
export const PAGE_TOURS = {
  'journal.dashboard': {
    label: 'Dashboard',
    steps: [
      {
        id: 'dash-overview',
        target: '[data-tour="account-select"]',
        icon: LayoutDashboard,
        title: 'Performance Dashboard',
        body: 'Track equity curve, win rate, profit factor, and daily P&L for the account selected in the top bar. Switch accounts anytime to compare Live vs Funded vs Backtest.',
        preferSide: 'bottom',
      },
      {
        id: 'dash-tips',
        target: null,
        icon: TrendingUp,
        title: 'Drill Deeper in One Click',
        body: 'Use the dashboard filters to slice results by session, playbook, or date range — then open Trade Logs or Analyse to inspect execution patterns.',
      },
    ],
  },
  'journal.logs': {
    label: 'Trade Logs',
    steps: [
      {
        id: 'logs-overview',
        target: null,
        icon: BookOpen,
        title: 'Your Trade Ledger',
        body: 'Add trades manually, import broker CSV/PDF statements, or sync connected brokers. Click any row to attach screenshots, notes, R-multiples, and playbook tags.',
      },
      {
        id: 'logs-share',
        target: null,
        icon: TrendingUp,
        title: 'Filters & Shareable Reports',
        body: 'Filter by ticker, side, strategy, or outcome — and generate verified report cards or CSV exports whenever you need to review a week or share results.',
      },
    ],
  },
  'journal.analyse': {
    label: 'Analyse',
    steps: [
      {
        id: 'analyse-overview',
        target: null,
        icon: BarChart3,
        title: 'Deep Performance Analytics',
        body: 'Spot where your edge actually lives across days of week, trading sessions, durations, R-distribution, and symbols.',
      },
      {
        id: 'analyse-action',
        target: null,
        icon: Activity,
        title: 'Cut Leaks Early',
        body: 'Compare expectancy and drawdown side-by-side so you can size up high-conviction setups and trim low-performing time windows.',
      },
    ],
  },
  'journal.notebook': {
    label: 'Notebook',
    steps: [
      {
        id: 'nb-overview',
        target: null,
        icon: BookOpen,
        title: 'Daily Trading Journal',
        body: 'Write pre-market plans, post-session reviews, and emotional reflections. Keep your checklist consistent across winning and losing streaks.',
      },
    ],
  },
  'journal.tax': {
    label: 'Tax & Splits',
    steps: [
      {
        id: 'tax-overview',
        target: null,
        icon: FileSpreadsheet,
        title: 'Tax Lots, Wash Sales & Splits',
        body: 'Review FIFO/LIFO/specific-lot realized gains, corporate split adjustments, and export clean year-end summaries for your accountant.',
      },
    ],
  },
  'markets.chart': {
    label: 'Live Chart',
    steps: [
      {
        id: 'chart-overview',
        target: null,
        icon: TrendingUp,
        title: 'Multi-Asset Market Charts',
        body: 'Switch symbols and timeframes, apply indicators, inspect orderflow panels, and draw key levels directly on the interactive chart.',
      },
    ],
  },
  'markets.paper': {
    label: 'Paper Desk',
    steps: [
      {
        id: 'paper-overview',
        target: null,
        icon: PlayCircle,
        title: 'Risk-Free Paper Trading',
        body: 'Test ideas, practice execution discipline, and track simulated fills without risking live capital before promoting a setup to your main account.',
      },
    ],
  },
  'markets.sessions': {
    label: 'Market Sessions',
    steps: [
      {
        id: 'sessions-overview',
        target: null,
        icon: Clock,
        title: 'Global Session Overlap Clocks',
        body: 'Track Asia, London, and New York killzones and high-liquidity overlaps in your local timezone so you never miss the open.',
      },
    ],
  },
  'markets.calendar': {
    label: 'Economic Calendar',
    steps: [
      {
        id: 'cal-overview',
        target: null,
        icon: Calendar,
        title: 'High-Impact Macro Catalysts',
        body: 'Filter upcoming CPI, NFP, FOMC, and rate releases by currency and impact level before taking intraday risk.',
      },
    ],
  },
  'markets.macro': {
    label: 'Currency & Macro',
    steps: [
      {
        id: 'macro-overview',
        target: null,
        icon: Globe,
        title: 'Currency Strength & Correlations',
        body: 'Compare cross-asset correlations and relative strength so you avoid accidentally doubling up on the same macro driver.',
      },
    ],
  },
  'markets.news': {
    label: 'Market News',
    steps: [
      {
        id: 'news-overview',
        target: null,
        icon: Newspaper,
        title: 'Live Market News Feed',
        body: 'Auto-synced free RSS headlines covering equities, macro, FX, commodities, and crypto — filter by topic or search breaking stories instantly.',
      },
    ],
  },
  'quant.backtester': {
    label: 'Backtester',
    steps: [
      {
        id: 'bt-overview',
        target: null,
        icon: TrendingUp,
        title: 'Bar-by-Bar Replay Backtester',
        body: 'Create a replay session for any supported symbol, step candle-by-candle, place simulated orders with SL/TP, and log stats separately from live trades.',
      },
    ],
  },
  'quant.monteCarlo': {
    label: 'Monte Carlo',
    steps: [
      {
        id: 'mc-overview',
        target: null,
        icon: Dice5,
        title: 'Monte Carlo Risk Simulator',
        body: 'Run thousands of randomized trade sequences from your real win rate and R-multiples to stress-test drawdown probability and risk of ruin.',
      },
    ],
  },
  'quant.gex': {
    label: 'GEX Levels',
    steps: [
      {
        id: 'gex-controls',
        target: '.gxp-topbar',
        icon: Layers,
        title: 'Dealer Gamma & Options Positioning',
        body: 'Switch between SPX, ES, NDX, NQ, SPY, QQQ, VIX, and single stocks. Use Briefing, TV levels, or Refresh anytime.',
        preferSide: 'bottom',
      },
      {
        id: 'gex-kpis',
        target: '.gxp-kpi-grid',
        icon: Activity,
        title: 'Key Gamma Reference Levels',
        body: 'Check Spot vs the aggregate Zero-Gamma Flip (+GEX pinning vs −GEX trend expansion), Call/Put Walls, Net GEX, 1D Expected Move, and front Max Pain.',
        preferSide: 'bottom',
      },
      {
        id: 'gex-tabs',
        target: '.gxp-tabs',
        icon: BarChart3,
        title: 'Profile, Flow & Export Views',
        body: 'Inspect strike-by-strike exposure and the What-If Flip Curve, switch to Options Flow & 25Δ IV Skew, or export TradingView strings and CSV data.',
        preferSide: 'bottom',
      },
    ],
  },
  'quant.calculators': {
    label: 'Calculators',
    steps: [
      {
        id: 'calc-overview',
        target: null,
        icon: Calculator,
        title: 'Position Sizing & Risk Calculators',
        body: 'Compute lot sizes, pip values, risk-to-reward targets, compounding projections, and prop-firm drawdown limits in seconds.',
      },
    ],
  },
  'workspace.accounts': {
    label: 'Accounts',
    steps: [
      {
        id: 'acct-overview',
        target: null,
        icon: Wallet,
        title: 'Manage Trading Accounts',
        body: 'Create Live, Funded, Evaluation, or Backtest accounts, configure starting balances and risk limits, or link broker auto-sync credentials.',
      },
    ],
  },
  'workspace.strategies': {
    label: 'Playbooks',
    steps: [
      {
        id: 'strat-overview',
        target: null,
        icon: Brain,
        title: 'Playbooks & Setup Rules',
        body: 'Document your exact entry triggers, invalidation rules, and checklists — then tag trades to measure each strategy’s true win rate and expectancy.',
      },
    ],
  },
  'workspace.cohorts': {
    label: 'Coach Hub',
    steps: [
      {
        id: 'coach-overview',
        target: null,
        icon: Users,
        title: 'Mentor & Cohort Reviews',
        body: 'Share structured feedback, track cohort progress, and review trader journals in one workspace.',
      },
    ],
  },
  'workspace.chats': {
    label: 'Chats',
    steps: [
      {
        id: 'chats-overview',
        target: null,
        icon: MessageSquare,
        title: 'Trader Messaging',
        body: 'Discuss market structure, share chart snapshots, and collaborate directly with peers or mentors without leaving the app.',
      },
    ],
  },
};

/**
 * Resolve the canonical `pageKey` for the current router pathname so the tour
 * engine checks live/maintenance/dev status accurately via `usePageAccess()`.
 */
export function resolveTourPageKey(pathname) {
  const path = String(pathname || '').replace(/\/+$/, '') || '/';
  if (path === '/journal') return 'journal.dashboard';
  if (path.startsWith('/journal/logs')) return 'journal.logs';
  if (path.startsWith('/journal/analyse')) return 'journal.analyse';
  if (path.startsWith('/journal/notebook')) return 'journal.notebook';
  if (path.startsWith('/journal/tax')) return 'journal.tax';
  if (path.startsWith('/journal/monte-carlo')) return 'quant.monteCarlo';
  if (path.startsWith('/utilities/chart')) return 'markets.chart';
  if (path.startsWith('/utilities/paper')) return 'markets.paper';
  if (path.startsWith('/utilities/sessions')) return 'markets.sessions';
  if (path.startsWith('/utilities/calendar')) return 'markets.calendar';
  if (path.startsWith('/utilities/macro')) return 'markets.macro';
  if (path.startsWith('/utilities/news')) return 'markets.news';
  if (path.startsWith('/utilities/gex')) return 'quant.gex';
  if (path.startsWith('/utilities/calculators')) return 'quant.calculators';
  if (path.startsWith('/backtester')) return 'quant.backtester';
  if (path.startsWith('/manage/accounts')) return 'workspace.accounts';
  if (path.startsWith('/manage/strategies')) return 'workspace.strategies';
  if (path.startsWith('/mentor/cohorts')) return 'workspace.cohorts';
  if (path.startsWith('/personal/chats')) return 'workspace.chats';
  return null;
}
