export const BROKER_PROVIDERS = [
  {
    id: 'projectx',
    name: 'ProjectX / TopstepX',
    shortName: 'TopstepX',
    category: 'Futures & Prop',
    authMethod: 'api_key',
    availability: 'ready',
    syncModes: ['scheduled', 'manual'],
    defaultIntervalSec: 300,
    summary: 'Direct Gateway API sync for TopstepX and ProjectX prop-firm sub-accounts.',
    setupSteps: [
      'Open TopstepX (or your ProjectX prop portal) and go to Settings -> API.',
      'Generate a personal API Key and copy your exact portal Username.',
      'Select your ProjectX gateway host (TopstepX by default) and test the connection.',
    ],
    fields: [
      {
        key: 'userName',
        label: 'Platform Username',
        type: 'text',
        placeholder: 'e.g. trader_alex',
        required: true,
      },
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        placeholder: 'Paste your ProjectX API key',
        required: true,
      },
      {
        key: 'baseUrl',
        label: 'Gateway Endpoint',
        type: 'select',
        defaultValue: 'https://api.topstepx.com',
        options: [
          { value: 'https://api.topstepx.com', label: 'TopstepX (api.topstepx.com)' },
          { value: 'https://gateway-api-demo.s2f.projectx.com', label: 'ProjectX Demo Gateway' },
        ],
        required: true,
      },
    ],
  },
  {
    id: 'ibkr_flex',
    name: 'Interactive Brokers',
    shortName: 'IBKR Flex',
    category: 'Stocks, Options & Futures',
    authMethod: 'flex_token',
    availability: 'ready',
    syncModes: ['scheduled', 'manual'],
    defaultIntervalSec: 900,
    summary: 'Official Activity Flex Web Service sync for Equities, Options, Futures, and FX.',
    setupSteps: [
      'Log into IBKR Client Portal -> Performance & Reports -> Flex Queries.',
      'Create an Activity Flex Query containing Trades / Executions in XML format.',
      'Enable Flex Web Service under Settings -> Reporting and paste your Token & Query ID.',
    ],
    fields: [
      {
        key: 'flexToken',
        label: 'Flex Web Service Token',
        type: 'password',
        placeholder: 'Paste your IBKR Flex token',
        required: true,
      },
      {
        key: 'queryId',
        label: 'Activity Flex Query ID',
        type: 'text',
        placeholder: 'e.g. 984125',
        required: true,
      },
    ],
  },
  {
    id: 'webhook_bridge',
    name: 'MT4 / MT5 & NinjaTrader Bridge',
    shortName: 'EA / Bridge',
    category: 'Forex, CFD & Desktop Futures',
    authMethod: 'webhook',
    availability: 'ready',
    syncModes: ['webhook', 'manual'],
    defaultIntervalSec: 0,
    summary: 'Zero-fee live trade push from MT4/MT5 Expert Advisors, NinjaTrader 8, or cTrader.',
    setupSteps: [
      'Create a Bridge link here to generate your unique per-account Webhook URL and Bearer Secret.',
      'Select or auto-create the MavRix Journal account for that terminal login.',
      'Paste the URL & Bearer token into your MT4/MT5 EA or NinjaTrader script — closed trades stream in automatically.',
    ],
    fields: [
      {
        key: 'platformLabel',
        label: 'Platform / Firm Name',
        type: 'text',
        placeholder: 'e.g. FTMO MT5 #88412 or NinjaTrader Apex',
        required: true,
      },
      {
        key: 'accountType',
        label: 'Account Environment',
        type: 'select',
        defaultValue: 'Live',
        options: [
          { value: 'Live', label: 'Live / Funded' },
          { value: 'Demo', label: 'Demo / Evaluation' },
        ],
        required: true,
      },
      {
        key: 'balance',
        label: 'Starting Balance',
        type: 'number',
        placeholder: '50000',
        required: true,
      },
      {
        key: 'currency',
        label: 'Base Currency',
        type: 'select',
        defaultValue: 'USD',
        options: [
          { value: 'USD', label: 'USD' },
          { value: 'EUR', label: 'EUR' },
          { value: 'GBP', label: 'GBP' },
          { value: 'INR', label: 'INR' },
        ],
        required: true,
      },
    ],
  },
  {
    id: 'tradovate',
    name: 'Tradovate',
    shortName: 'Tradovate',
    category: 'Futures',
    authMethod: 'api_key',
    availability: 'ready',
    syncModes: ['scheduled', 'manual'],
    defaultIntervalSec: 300,
    summary: 'Direct REST sync for personal Tradovate accounts with the API Access add-on enabled.',
    setupSteps: [
      'Note: Tradovate requires a personal live Tradovate login with API Access enabled (prop firms block personal API keys).',
      'Enter your Tradovate username, password, and API App ID / CID / Secret (or use Demo mode for sim testing).',
      'Tradovate REST returns current-session fills; export historical CSVs once for older history.',
    ],
    fields: [
      {
        key: 'username',
        label: 'Tradovate Username',
        type: 'text',
        placeholder: 'Your Tradovate username',
        required: true,
      },
      {
        key: 'password',
        label: 'Tradovate Password',
        type: 'password',
        placeholder: 'Account password',
        required: true,
      },
      {
        key: 'environment',
        label: 'Environment',
        type: 'select',
        defaultValue: 'live',
        options: [
          { value: 'live', label: 'Live' },
          { value: 'demo', label: 'Demo / Simulation' },
        ],
        required: true,
      },
      {
        key: 'appId',
        label: 'API App ID (Optional)',
        type: 'text',
        placeholder: 'Default: MavrixJournal',
        required: false,
      },
      {
        key: 'cid',
        label: 'CID (Optional)',
        type: 'text',
        placeholder: 'API Client ID if configured',
        required: false,
      },
      {
        key: 'sec',
        label: 'API Secret (Optional)',
        type: 'password',
        placeholder: 'API Secret if configured',
        required: false,
      },
    ],
  },
];

export const BROKER_PROVIDER_IDS = BROKER_PROVIDERS.map((p) => p.id);

export const BROKER_PROVIDER_MAP = Object.freeze(
  Object.fromEntries(BROKER_PROVIDERS.map((p) => [p.id, p]))
);

export const BROKER_CONNECTION_STATUSES = ['active', 'auth_error', 'paused', 'disconnected'];
export const BROKER_SYNC_TRIGGERS = ['initial_backfill', 'scheduled', 'manual', 'webhook'];
export const BROKER_SYNC_STATUSES = ['idle', 'running', 'completed', 'partial', 'failed'];

export const BROKER_LOOKBACK_OPTIONS = [
  { id: '7d', label: 'Last 7 days', days: 7 },
  { id: '30d', label: 'Last 30 days', days: 30 },
  { id: '90d', label: 'Last 90 days', days: 90 },
  { id: 'all', label: 'All available history', days: 365 },
];

export const BROKER_INTERVAL_OPTIONS = [
  { value: 60, label: 'Every 1 min' },
  { value: 300, label: 'Every 5 min (Recommended)' },
  { value: 900, label: 'Every 15 min' },
  { value: 3600, label: 'Hourly' },
  { value: 0, label: 'Manual / Webhook only' },
];

export function getBrokerProviderMeta(providerId) {
  return BROKER_PROVIDER_MAP[providerId] || null;
}
