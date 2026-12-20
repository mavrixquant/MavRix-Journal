import { z } from 'zod';
import {
  ACCOUNT_TYPES, CURRENCIES, DIRECTIONS,
  STRATEGY_STATUSES, STRATEGY_DIRECTIONS, STRATEGY_COLORS,
  GROUP_VISIBILITIES, GROUP_ROLES, GROUP_COLORS,
  GROUP_NAME_MAX, GROUP_DESCRIPTION_MAX, GROUP_ICON_EMOJI_MAX,
  GROUP_DISCOVER_DEFAULT_LIMIT, GROUP_DISCOVER_MAX_LIMIT, STRATEGY_SESSIONS, PLAYBOOK_MAX_ITEMS,
  TRADE_BEHAVIOR_TAG_IDS, normalizeBehaviorTags,
  CUSTOM_TAG_CATEGORY_IDS, CUSTOM_TAG_TONES, CUSTOM_TAG_COLORS,
  normalizeCustomTagIds, normalizePlaybookChecks,
} from './constants.js';
import { IMPACT_LEVELS, MAX_CALENDAR_EVENTS_PER_REQUEST } from './calendar.js';
import { GEX_SYMBOLS } from './gex.js';
import {
  DRAWDOWN_TYPES,
  ATTACHMENT_TAGS,
  CASH_EVENT_TYPES,
} from './proRisk.js';


export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3).max(320),
  password: z.string().min(1).max(128),
});

export const setUsernameSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be 30 characters or fewer')
    .regex(/^[a-zA-Z0-9_]+$/, 'Only letters, digits, and underscores')
    .transform(function (s) { return s.toLowerCase(); }),
});

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,30}$/, 'Username must be 3-30 chars: a-z, 0-9, _');


export const DANGEROUS_OBJECT_KEYS = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'valueOf',
  'hasOwnProperty',
]);

export const RESERVED_TRADE_FIELD_KEYS = new Set([
  'id',
  'accountId',
  'tradeId',
  'strategyId',
  'strategy',
  'dynamic',
  'createdAt',
  'updatedAt',
  'date',
  'entryTime',
  'exitTime',
  'direction',
  'symbol',
  'mae',
  'mfe',
  'slPoints',
  'entryPrice',
  'exitPrice',
  'takeProfit',
  'stopLoss',
  'pnl',
  'quantity',
  'commission',
  'notes',
  'behaviorTags',
  'customTagIds',
  'executionScore',
  'playbookChecks',
  'source',
  'externalBrokerId',
  'brokerConnectionId',
  'parentTradeGroupId',
  'initialStopLoss',
  'initialRiskAmount',
  'slippagePoints',
  'mfeSource',
  'maeSource',
  'accountName',
  'accountCurrency',
  'attachmentsCount',
  'executionLegs',
  'optionsDetails',
]);

export function isUnsafeDynamicKey(key) {
  return (
    typeof key !== 'string' ||
    !key.trim() ||
    DANGEROUS_OBJECT_KEYS.has(key) ||
    RESERVED_TRADE_FIELD_KEYS.has(key)
  );
}

export const customColumnNameSchema = z
  .string()
  .trim()
  .min(1, 'Column name is required')
  .max(64, 'Column name must be 64 characters or fewer')
  .refine((k) => !isUnsafeDynamicKey(k), 'Invalid or reserved column name');

const columnTypeEnum = z.enum(['text', 'dropdown', 'number']);

const columnConfigEntrySchema = z.union([
  columnTypeEnum,
  z.object({
    type: columnTypeEnum,
    options: z.array(z.string().trim().min(1)).max(200).optional(),
  }),
]);

const columnConfigsSchema = z
  .record(z.string().trim().min(1).max(64), columnConfigEntrySchema)
  .refine(
    (obj) => Object.keys(obj).every((k) => !DANGEROUS_OBJECT_KEYS.has(k)),
    'Invalid column key'
  )
  .default({});


const decimal = z.number().finite();

export const accountRiskProfileSchema = z.object({
  enabled: z.boolean().default(false),
  firmLabel: z.string().trim().max(80).optional().default(''),
  planName: z.string().trim().max(80).optional().default(''),
  drawdownType: z.enum(DRAWDOWN_TYPES).optional().default('static'),
  maxDrawdownAmount: z.number().finite().positive().nullable().optional(),
  dailyLossLimit: z.number().finite().positive().nullable().optional(),
  profitTarget: z.number().finite().positive().nullable().optional(),
  consistencyMaxDayPct: z.number().finite().min(1).max(100).nullable().optional(),
  maxTradesPerDay: z.number().int().min(1).max(500).nullable().optional(),
  tiltLossStreak: z.number().int().min(1).max(50).nullable().optional(),
  warningThresholdPct: z.number().finite().min(25).max(99).optional().default(75),
});

export const accountSchema = z.object({
  name: z.string().trim().min(1).max(120),
  balance: decimal.nonnegative(),
  currency: z.enum(CURRENCIES),
  type: z.enum(ACCOUNT_TYPES),
  columnConfigs: columnConfigsSchema,
  riskProfile: accountRiskProfileSchema.nullable().optional(),
});


const strategyColorEnum = z.enum(
  STRATEGY_COLORS.map((c) => c.hex)
);

const playbookItem = z.object({
  id: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(240),
});
const playbookList = z.array(playbookItem).max(PLAYBOOK_MAX_ITEMS).optional().default([]);

export const strategyPlaybookSchema = z.object({
  entry: playbookList, exit: playbookList, risk: playbookList, management: playbookList,
});

export const strategySchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(2000).optional().default(''),
  rules: z.string().max(5000).optional().default(''),
  status: z.enum(STRATEGY_STATUSES).optional().default('active'),
  color: strategyColorEnum.optional().default('#F59E0B'),
  direction: z.enum(STRATEGY_DIRECTIONS).nullable().optional(),
  timeframe: z.string().trim().max(20).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  playbook: strategyPlaybookSchema.optional().default({}),
  sessions: z.array(z.enum(STRATEGY_SESSIONS)).max(STRATEGY_SESSIONS.length).optional().default([]),
  symbols: z.array(z.string().trim().min(1).max(20)).max(15).optional().default([]),
  targetRR: z.number().positive().max(100).nullable().optional(),
  riskPerTrade: z.number().positive().max(100).nullable().optional(),
  maxTradesPerDay: z.number().int().min(1).max(500).nullable().optional(),
  pinned: z.boolean().optional().default(false),
});

export const strategyFilterSchema = z.object({
  accountType: z.enum(ACCOUNT_TYPES).optional(),
  accountId: z.string().min(1).max(64).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const strategyUpdateSchema = strategySchema.partial();


const groupColorEnum = z.enum(GROUP_COLORS.map((c) => c.hex));

export const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(GROUP_NAME_MAX),
  description: z.string().trim().max(GROUP_DESCRIPTION_MAX).optional().default(''),
  visibility: z.enum(GROUP_VISIBILITIES).optional().default('public'),
  color: groupColorEnum.optional().default('#F59E0B'),
  iconEmoji: z.string().trim().max(GROUP_ICON_EMOJI_MAX).nullable().optional(),
  initialMemberIds: z.array(z.string().min(1).max(64)).max(500).optional().default([]),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(1).max(GROUP_NAME_MAX).optional(),
  description: z.string().trim().max(GROUP_DESCRIPTION_MAX).optional(),
  visibility: z.enum(GROUP_VISIBILITIES).optional(),
  color: groupColorEnum.optional(),
  iconEmoji: z.string().trim().max(GROUP_ICON_EMOJI_MAX).nullable().optional(),
});

export const groupMemberAddSchema = z.object({
  userId: z.string().min(1).max(64),
});

export const groupMemberRoleSchema = z.object({
  role: z.enum(GROUP_ROLES),
});

export const groupDiscoverQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  limit: z.preprocess(
    (v) =>
      v === undefined || v === null || v === ''
        ? GROUP_DISCOVER_DEFAULT_LIMIT
        : Number(v),
    z.number().int().min(1).max(GROUP_DISCOVER_MAX_LIMIT)
  ),
});


const nullableFiniteNumber = z.preprocess(
  (v) => (v === 'null' || v === '' || v === undefined ? null : v),
  z.number().finite().nullable()
);

const nullableNonNegNumber = z.preprocess(
  (v) => (v === 'null' || v === '' || v === undefined ? null : v),
  z.number().finite().nonnegative().nullable()
);

const nullablePositiveNumber = z.preprocess(
  (v) => (v === 'null' || v === '' || v === undefined ? null : v),
  z.number().finite().positive().nullable()
);

const executionScoreField = z.preprocess(
  (v) => (v === '' || v === null || v === undefined || v === 'null' ? null : Number(v)),
  z.number().int().min(1).max(5).nullable()
);

const sanitizePassthroughKeys = (obj) =>
  Object.keys(obj).every((k) => !DANGEROUS_OBJECT_KEYS.has(k));

const tradeBaseFields = {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entryTime: z.string().regex(/^\d{2}:\d{2}$/),
  exitTime: z.string().regex(/^\d{2}:\d{2}$/),
  direction: z.enum(DIRECTIONS),
  symbol: z.string().trim().max(30).optional().default(''),

  strategyId: z.string().min(1).max(64).nullable().optional(),

  mae: nullableNonNegNumber.optional(),
  mfe: nullableNonNegNumber.optional(),
  slPoints: nullableNonNegNumber.optional(),

  entryPrice: nullableFiniteNumber.optional(),
  exitPrice: nullableFiniteNumber.optional(),
  takeProfit: nullableFiniteNumber.optional(),
  stopLoss: nullableFiniteNumber.optional(),
  parentTradeGroupId: z.string().trim().min(1).max(64).nullable().optional(),
  initialStopLoss: nullableFiniteNumber.optional(),
  initialRiskAmount: nullableNonNegNumber.optional(),
  slippagePoints: nullableFiniteNumber.optional(),

  pnl: z.number().finite().default(0),
  quantity: nullablePositiveNumber.optional(),
  commission: nullableNonNegNumber.optional(),
  notes: z.string().max(2000).optional().default(''),
  behaviorTags: z.preprocess(
    (v) => (v === undefined ? [] : normalizeBehaviorTags(v)),
    z.array(z.enum(TRADE_BEHAVIOR_TAG_IDS)).max(TRADE_BEHAVIOR_TAG_IDS.length)
  ).optional().default([]),
  customTagIds: z.preprocess(
    (v) => (v === undefined ? [] : normalizeCustomTagIds(v)),
    z.array(z.string().min(1).max(64)).max(30)
  ).optional().default([]),
  executionScore: executionScoreField.optional().default(null),
  playbookChecks: z.preprocess(
    (v) => (v === undefined ? {} : normalizePlaybookChecks(v)),
    z.record(z.string().min(1).max(64), z.boolean())
  ).optional().default({}),
};

export const EXECUTION_LEG_TYPES = ['entry', 'scale_in', 'scale_out', 'exit'];
export const EXECUTION_LEG_SIDES = ['buy', 'sell'];
export const OPTIONS_STRATEGY_TYPES = [
  'single',
  'vertical',
  'iron_condor',
  'straddle',
  'strangle',
  'calendar',
  'butterfly',
  'covered',
  'custom',
];
export const OPTIONS_TYPES = ['call', 'put'];
export const OPTIONS_SIDES = ['long', 'short'];
export const OPTIONS_STATUSES = ['open', 'closed', 'expired', 'assigned', 'exercised'];

export const tradeExecutionLegSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  legType: z.enum(EXECUTION_LEG_TYPES).default('entry'),
  side: z.enum(EXECUTION_LEG_SIDES).default('buy'),
  quantity: z.number().finite().positive(),
  price: z.number().finite().nonnegative(),
  fee: z.number().finite().nonnegative().optional().default(0),
  executedAt: z.string().trim().max(40).optional().default(''),
  externalFillId: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(240).optional().default(''),
});

export const optionsTradeDetailSchema = z.object({
  id: z.string().trim().min(1).max(64).optional(),
  legIndex: z.number().int().min(0).max(16).optional().default(0),
  strategyType: z.enum(OPTIONS_STRATEGY_TYPES).default('single'),
  optionType: z.enum(OPTIONS_TYPES).default('call'),
  side: z.enum(OPTIONS_SIDES).default('long'),
  strike: z.number().finite().positive(),
  expiration: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expiration must be YYYY-MM-DD'),
  contracts: z.number().finite().positive().optional().default(1),
  entryPremium: nullableNonNegNumber.optional(),
  exitPremium: nullableNonNegNumber.optional(),
  iv: nullableNonNegNumber.optional(),
  delta: nullableFiniteNumber.optional(),
  gamma: nullableFiniteNumber.optional(),
  theta: nullableFiniteNumber.optional(),
  vega: nullableFiniteNumber.optional(),
  status: z.enum(OPTIONS_STATUSES).optional().default('open'),
  assignmentTradeId: z.string().trim().max(64).nullable().optional(),
});

export const tradeLegsUpsertSchema = z.object({
  legs: z.array(tradeExecutionLegSchema).max(100),
  recalculateTrade: z.boolean().optional().default(true),
});

export const tradeOptionsUpsertSchema = z.object({
  optionsDetails: z.array(optionsTradeDetailSchema).max(16),
});

export const pdfImportRequestSchema = z.object({
  fileName: z.string().trim().min(1).max(200).optional().default('statement.pdf'),
  base64Data: z.string().min(16).max(15_000_000, 'PDF exceeds 10MB upload limit'),
});

export const tradeSchema = z
  .object(tradeBaseFields)
  .passthrough()
  .refine(sanitizePassthroughKeys, { message: 'Invalid field name in payload' });

export const tradeCreateSchema = z
  .object({
    accountId: z.string().min(1).max(64),
    ...tradeBaseFields,
  })
  .passthrough()
  .refine(sanitizePassthroughKeys, { message: 'Invalid field name in payload' });

export const tradeUpdateSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    entryTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    exitTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
    direction: z.enum(DIRECTIONS).optional(),
    symbol: z.string().trim().max(30).optional(),
    strategyId: z.string().min(1).max(64).nullable().optional(),
    mae: nullableNonNegNumber.optional(),
    mfe: nullableNonNegNumber.optional(),
    slPoints: nullableNonNegNumber.optional(),
    entryPrice: nullableFiniteNumber.optional(),
    exitPrice: nullableFiniteNumber.optional(),
    takeProfit: nullableFiniteNumber.optional(),
    stopLoss: nullableFiniteNumber.optional(),
    parentTradeGroupId: z.string().trim().min(1).max(64).nullable().optional(),
    initialStopLoss: nullableFiniteNumber.optional(),
    initialRiskAmount: nullableNonNegNumber.optional(),
    slippagePoints: nullableFiniteNumber.optional(),
    pnl: z.number().finite().optional(),
    quantity: nullablePositiveNumber.optional(),
    commission: nullableNonNegNumber.optional(),
    notes: z.string().max(2000).optional(),
    behaviorTags: z.preprocess(
      (v) => normalizeBehaviorTags(v),
      z.array(z.enum(TRADE_BEHAVIOR_TAG_IDS)).max(TRADE_BEHAVIOR_TAG_IDS.length)
    ).optional(),
    customTagIds: z.preprocess(
      (v) => normalizeCustomTagIds(v),
      z.array(z.string().min(1).max(64)).max(30)
    ).optional(),
    executionScore: executionScoreField.optional(),
    playbookChecks: z.preprocess(
      (v) => normalizePlaybookChecks(v),
      z.record(z.string().min(1).max(64), z.boolean())
    ).optional(),
  })
  .passthrough()
  .refine(sanitizePassthroughKeys, { message: 'Invalid field name in payload' });

export const addCustomColumnSchema = z.object({
  name: customColumnNameSchema,
});

export const renameCustomColumnSchema = z.object({
  newName: customColumnNameSchema,
});

export const renameColumnValueSchema = z.object({
  oldValue: z.string().trim().min(1, 'oldValue is required').max(240),
  newValue: z.string().trim().min(1, 'newValue is required').max(240),
});

export const clearColumnValueSchema = z.object({
  value: z.string().trim().min(1, 'value is required').max(240),
});

const tagColorEnum = z.enum(CUSTOM_TAG_COLORS.map((c) => c.hex));

export const userTagSchema = z.object({
  name: z.string().trim().min(1, 'Tag name is required').max(40),
  category: z.enum(CUSTOM_TAG_CATEGORY_IDS).optional().default('setup'),
  tone: z.enum(CUSTOM_TAG_TONES).optional().default('neutral'),
  color: tagColorEnum.optional().default('#F59E0B'),
});

export const userTagUpdateSchema = userTagSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

export const bulkTradeUpdateSchema = z.object({
  tradeIds: z.array(z.string().min(1).max(64)).min(1).max(500),
  strategyId: z.string().min(1).max(64).nullable().optional(),
  executionScore: z.preprocess(
    (v) => (v === '' || v === null || v === undefined || v === 'null' ? null : Number(v)),
    z.number().int().min(1).max(5).nullable()
  ).optional(),
  addBehaviorTags: z.array(z.enum(TRADE_BEHAVIOR_TAG_IDS)).max(TRADE_BEHAVIOR_TAG_IDS.length).optional(),
  removeBehaviorTags: z.array(z.enum(TRADE_BEHAVIOR_TAG_IDS)).max(TRADE_BEHAVIOR_TAG_IDS.length).optional(),
  addCustomTagIds: z.array(z.string().min(1).max(64)).max(30).optional(),
  removeCustomTagIds: z.array(z.string().min(1).max(64)).max(30).optional(),
}).refine(
  (d) =>
    d.strategyId !== undefined ||
    d.executionScore !== undefined ||
    (d.addBehaviorTags && d.addBehaviorTags.length > 0) ||
    (d.removeBehaviorTags && d.removeBehaviorTags.length > 0) ||
    (d.addCustomTagIds && d.addCustomTagIds.length > 0) ||
    (d.removeCustomTagIds && d.removeCustomTagIds.length > 0),
  { message: 'At least one update action is required' }
);

export const tradeBatchSchema = z.object({
  accountId: z.string().min(1),
  trades: z.array(tradeSchema).min(1).max(5000),
  columnConfigs: columnConfigsSchema.optional(),
});


export const layoutItemSchema = z.object({
  i: z.string(),
  x: z.number().int(),
  y: z.number().int(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
  minW: z.number().int().positive().optional(),
  minH: z.number().int().positive().optional(),
  visible: z.boolean().optional(),
});

export const layoutSchema = z.object({
  id: z.string(),
  name: z.string().trim().min(1).max(24),
  layout: z.array(layoutItemSchema),
});


const csvToArray = (v) => {
  if (v === undefined || v === null || v === '') return [];
  if (Array.isArray(v)) return v.map((s) => String(s).trim()).filter(Boolean);
  return String(v).split(',').map((s) => s.trim()).filter(Boolean);
};

export const calendarQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'from must be YYYY-MM-DD'),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'to must be YYYY-MM-DD'),
  currency: z.preprocess(csvToArray, z.array(z.string().min(1).max(8))),
  impact: z.preprocess(csvToArray, z.array(z.enum(IMPACT_LEVELS))),
  limit: z.preprocess(
    (v) =>
      v === undefined || v === null || v === ''
        ? MAX_CALENDAR_EVENTS_PER_REQUEST
        : Number(v),
    z.number().int().positive().max(MAX_CALENDAR_EVENTS_PER_REQUEST)
  ),
});


// ---------------------------------------------------------------------------
// GEX — levels + day payload.
//
// `gexDaySchema.symbol` defaults to 'NQ' so pre-refactor clients keep working;
// the frontend always sends the symbol explicitly.
// ---------------------------------------------------------------------------
const gexSymbolEnum = z.enum(GEX_SYMBOLS);

export const gexLevelSchema = z.object({
  type: z.string().trim().min(1).max(20),
  price: z.number().finite(),
  label: z.string().trim().min(1).max(500),
});

export const gexDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  symbol: gexSymbolEnum.optional().default('NQ'),
  levels: z.array(gexLevelSchema).min(1).max(500),
  converted: z.string().min(1).max(20000),
  sourceTimezone: z.string().trim().min(1).max(64).optional(),
  isLocked: z.boolean().optional(),
});

export const gexConfigSchema = z.object({
  syncEnabled: z.boolean().optional(),
  intervalMinutes: z.number().int().min(5).max(120).optional(),
  marketHoursOnly: z.boolean().optional(),
  maxDteDays: z.number().int().min(7).max(90).optional(),
  strikeBandPct: z.number().int().min(5).max(30).optional(),
  retentionDays: z.number().int().min(0).max(3650).optional(),
  enabledSymbols: z.array(gexSymbolEnum).min(1).max(GEX_SYMBOLS.length).optional(),
});


export const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  replyToId: z.string().min(1).nullable().optional(),
});

export const editMessageSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

export const typingSchema = z.object({
  isTyping: z.boolean(),
});

export const createDmSchema = z.object({
  peerId: z.string().min(1).max(64),
});

export const userSearchSchema = z.object({
  q: z.string().trim().min(2).max(100),
});

export const updateConversationSchema = z.object({
  isPinned: z.boolean().optional(),
  isMuted: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});


// Password management schemas
export const setPasswordSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, 'Current password is required').max(128),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, 'Token required').max(256),
});

export const googleOAuthSchema = z.object({
  accessToken: z.string().trim().min(1, 'accessToken required').max(4096),
});

export const requestPasswordResetSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
});

export const twoFactorVerifySchema = z.object({
  sessionToken: z.string().trim().min(1, 'sessionToken is required').max(2048),
  method: z.enum(['totp', 'email']),
  code: z.string().trim().min(1, 'code is required').max(32),
});

export const twoFactorSendEmailSchema = z.object({
  sessionToken: z.string().trim().min(1, 'sessionToken is required').max(2048),
});

export const twoFactorConfirmCodeSchema = z.object({
  code: z.string().trim().min(1, 'code is required').max(32),
});

export const twoFactorDisableTotpSchema = z.object({
  password: z.string().max(128).optional().default(''),
  code: z.string().trim().min(1, 'code is required').max(32),
});

export const twoFactorDisableEmailSchema = z.object({
  password: z.string().max(128).optional().default(''),
});

export const twoFactorRegenerateBackupSchema = z.object({
  password: z.string().max(128).optional().default(''),
  code: z.string().trim().min(1, 'code is required').max(32),
});


// ---------------------------------------------------------------------------
// OTP-based password reset
// ---------------------------------------------------------------------------
export const verifyResetOtpSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const confirmPasswordResetSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code'),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

// ---------------------------------------------------------------------------
// Profile update (Settings → Account). All fields optional; at least one
// required. Username cooldown is enforced server-side, not here.
// ---------------------------------------------------------------------------
export const updateProfileSchema = z
  .object({
    firstName: z.string().trim().min(1).max(60).optional(),
    lastName:  z.string().trim().min(1).max(60).optional(),
    username:  z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9_]{3,30}$/, 'Username must be 3-30 chars: a-z, 0-9, _')
      .optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'At least one field is required',
  });

// ---------------------------------------------------------------------------
// Daily Trading Notebook & Customizable Pre-Trade Checklist
// ---------------------------------------------------------------------------
export const NOTEBOOK_BIASES = ['bullish', 'bearish', 'neutral', 'range'];
export const CHECKLIST_CATEGORIES = ['Pre-Market', 'Risk', 'Execution', 'Psychology'];

export const notebookDateParamSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const notebookMonthQuerySchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, 'Month must be YYYY-MM');

export const notebookKeyLevelSchema = z.object({
  id: z.string().trim().min(1).max(64),
  symbol: z.string().trim().max(20).optional().default(''),
  label: z.string().trim().min(1).max(80),
  price: z.string().trim().min(1).max(32),
  note: z.string().trim().max(240).optional().default(''),
});

export const notebookEntryUpsertSchema = z.object({
  bias: z.enum(['', ...NOTEBOOK_BIASES]).optional().default(''),
  watchlist: z.array(z.string().trim().min(1).max(20)).max(20).optional().default([]),
  keyLevels: z.array(notebookKeyLevelSchema).max(40).optional().default([]),
  morningPlan: z.string().max(10000).optional().default(''),
  eodReview: z.string().max(10000).optional().default(''),
  lessons: z.string().max(5000).optional().default(''),
  disciplineRating: z.number().int().min(1).max(5).nullable().optional(),
  checklistChecks: z.record(z.string(), z.boolean()).optional().default({}),
});

export const checklistItemCreateSchema = z.object({
  text: z.string().trim().min(1, 'Checklist item text is required').max(200),
  category: z.enum(CHECKLIST_CATEGORIES).optional().default('Pre-Market'),
  isActive: z.boolean().optional().default(true),
});

export const checklistItemUpdateSchema = z
  .object({
    text: z.string().trim().min(1).max(200).optional(),
    category: z.enum(CHECKLIST_CATEGORIES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'At least one field is required',
  });

export const checklistReorderSchema = z.object({
  orderedIds: z.array(z.string().min(1).max(64)).min(1).max(100),
});

// ---------------------------------------------------------------------------
// Direct Broker Auto Sync
// ---------------------------------------------------------------------------
export const BROKER_PROVIDER_ENUM = z.enum([
  'projectx',
  'ibkr_flex',
  'webhook_bridge',
  'tradovate',
  'oanda',
  'ctrader',
  'schwab',
  'tastytrade',
  'rithmic',
  'tradovate_prop',
]);

export const brokerCredentialsSchema = z.record(
  z.string().trim().min(1).max(64),
  z.union([z.string(), z.number(), z.boolean()])
);

export const brokerTestConnectionSchema = z.object({
  provider: BROKER_PROVIDER_ENUM,
  displayName: z.string().trim().max(120).optional(),
  credentials: brokerCredentialsSchema,
});

export const brokerMappingItemSchema = z.object({
  externalAccountId: z.string().trim().min(1).max(120),
  externalAccountName: z.string().trim().max(120).optional().default(''),
  externalAccountType: z.enum(['Live', 'Demo']).optional().default('Live'),
  mode: z.enum(['create', 'link']),
  existingAccountId: z.string().trim().min(1).max(64).nullable().optional(),
  accountName: z.string().trim().min(1).max(120).optional(),
  balance: z.number().finite().nonnegative().optional(),
  currency: z.enum(CURRENCIES).optional().default('USD'),
  accountType: z.enum(['Live', 'Demo']).optional().default('Live'),
  timezone: z.string().trim().min(1).max(64).optional().default('UTC'),
  syncIntervalSec: z.number().int().min(0).max(86400).optional().default(300),
});

export const brokerCreateConnectionSchema = z.object({
  provider: BROKER_PROVIDER_ENUM,
  displayName: z.string().trim().min(1).max(120),
  credentials: brokerCredentialsSchema,
  lookbackDays: z.number().int().min(1).max(730).optional().default(30),
  runInitialSync: z.boolean().optional().default(true),
  mappings: z.array(brokerMappingItemSchema).min(1, 'Select at least one sub-account to sync').max(25),
});

export const brokerUpdateLinkSchema = z
  .object({
    syncEnabled: z.boolean().optional(),
    syncIntervalSec: z.number().int().min(0).max(86400).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    clearDismissed: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, {
    message: 'At least one field is required',
  });

export const brokerReconnectSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  credentials: brokerCredentialsSchema,
});

export const brokerWebhookTradeSchema = z.object({
  externalTradeId: z.string().trim().min(1).max(160),
  symbol: z.string().trim().min(1).max(40),
  direction: z.enum(['Long', 'Short', 'long', 'short', 'BUY', 'SELL', 'buy', 'sell']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  entryTime: z.string().trim().max(32).optional(),
  exitTime: z.string().trim().max(32).optional(),
  openedAt: z.string().trim().max(64).optional(),
  closedAt: z.string().trim().max(64).optional(),
  entryPrice: z.number().finite().optional(),
  exitPrice: z.number().finite().optional(),
  stopLoss: z.number().finite().nullable().optional(),
  takeProfit: z.number().finite().nullable().optional(),
  quantity: z.number().finite().positive().optional(),
  pnl: z.number().finite(),
  commission: z.number().finite().nullable().optional(),
  notes: z.string().max(4000).optional(),
});

export const brokerWebhookPayloadSchema = z.object({
  trades: z.array(brokerWebhookTradeSchema).min(1).max(500).optional(),
  trade: brokerWebhookTradeSchema.optional(),
}).refine((d) => (Array.isArray(d.trades) && d.trades.length > 0) || !!d.trade, {
  message: 'Provide either "trade" or a non-empty "trades" array',
});

// ---------------------------------------------------------------------------
// Pro Trader Suite Validators
// ---------------------------------------------------------------------------
export const tradeAttachmentCreateSchema = z.object({
  tag: z.enum(ATTACHMENT_TAGS).optional().default('setup'),
  caption: z.string().trim().max(300).optional().default(''),
  mimeType: z.enum(['image/webp', 'image/png', 'image/jpeg']).optional().default('image/webp'),
  width: z.number().int().positive().max(8000).nullable().optional(),
  height: z.number().int().positive().max(8000).nullable().optional(),
  dataUrl: z
    .string()
    .min(20)
    .max(2_200_000, 'Screenshot exceeds 2MB encoded size')
    .refine(
      (s) => /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s),
      'Must be a valid base64 WebP, PNG, or JPEG image data URL'
    ),
});

export const cashEventCreateSchema = z.object({
  type: z.enum(CASH_EVENT_TYPES),
  amount: z.number().finite().positive().max(10_000_000),
  currency: z.enum(CURRENCIES).optional().default('USD'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  firmName: z.string().trim().max(80).optional().default(''),
  splitPct: z.number().finite().min(1).max(100).nullable().optional(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const cashEventUpdateSchema = cashEventCreateSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

export const periodicReviewActionItemSchema = z.object({
  id: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(240),
  done: z.boolean().default(false),
});

export const periodicReviewUpsertSchema = z.object({
  periodType: z.enum(['weekly', 'monthly']),
  periodKey: z.string().regex(/^(\d{4}-W\d{2}|\d{4}-\d{2})$/, 'Use YYYY-Www or YYYY-MM'),
  accountId: z.string().trim().min(1).max(64).nullable().optional(),
  summary: z.string().max(10000).optional().default(''),
  winsHighlights: z.string().max(5000).optional().default(''),
  mistakesToFix: z.string().max(5000).optional().default(''),
  actionItems: z.array(periodicReviewActionItemSchema).max(30).optional().default([]),
  processGrade: z.enum(['', 'A+', 'A', 'B', 'C', 'D']).optional().default(''),
});

export const tradeEnrichMfeSchema = z.object({
  accountId: z.string().min(1).max(64),
  tradeIds: z.array(z.string().min(1).max(64)).max(500).optional(),
  overwriteManual: z.boolean().optional().default(false),
});

export const tradeGroupLegsSchema = z.object({
  tradeIds: z.array(z.string().min(1).max(64)).min(1).max(50),
  action: z.enum(['group', 'ungroup']).optional().default('group'),
});

export const chartDrawingsUpsertSchema = z.object({
  drawings: z.array(z.record(z.any())).max(500),
});

// ---------------------------------------------------------------------------
// Trader Tools Expansion Schemas (Alerts, Auto-Tags, Killzones, Crypto, Mentor)
// ---------------------------------------------------------------------------
export const ALERT_CONDITION_TYPES = [
  'price_above',
  'price_below',
  'price_cross_above',
  'price_cross_below',
  'rsi_above',
  'rsi_below',
  'vwap_cross_above',
  'vwap_cross_below',
  'gex_touch',
  'daily_loss_pct_gte',
  'news_blackout_mins_lte',
];

export const alertRuleCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  symbol: z.string().trim().max(30).optional().default(''),
  conditionType: z.enum(ALERT_CONDITION_TYPES),
  threshold: z.number().finite(),
  tolerance: z.number().finite().positive().max(1000).nullable().optional(),
  channelInApp: z.boolean().optional().default(true),
  channelPush: z.boolean().optional().default(false),
  channelWebhook: z.boolean().optional().default(false),
  enabled: z.boolean().optional().default(true),
});

export const alertRuleUpdateSchema = alertRuleCreateSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

export const webhookEndpointCreateSchema = z.object({
  provider: z.enum(['discord', 'slack', 'telegram', 'custom']),
  label: z.string().trim().min(1).max(80),
  url: z.string().trim().url().max(600),
  enabled: z.boolean().optional().default(true),
});

export const autoTagConditionEnum = z.enum([
  'loss_streak_gte',
  'reentry_within_min',
  'qty_gt_median_mult',
  'entry_after_hhmm',
  'entry_before_hhmm',
  'hold_minutes_lt',
  'mae_gt_mfe',
  'symbol_equals',
]);

export const autoTagRuleCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  conditionType: autoTagConditionEnum,
  thresholdValue: z.string().trim().min(1).max(40),
  assignBehaviorTag: z.enum(TRADE_BEHAVIOR_TAG_IDS).nullable().optional(),
  assignCustomTagId: z.string().trim().min(1).max(64).nullable().optional(),
  assignStrategyId: z.string().trim().min(1).max(64).nullable().optional(),
  enabled: z.boolean().optional().default(true),
});

export const autoTagRuleUpdateSchema = autoTagRuleCreateSchema.partial().refine(
  (d) => Object.keys(d).length > 0,
  { message: 'At least one field is required' }
);

export const userKillzoneCreateSchema = z.object({
  name: z.string().trim().min(1).max(60),
  startMin: z.number().int().min(0).max(1439),
  endMin: z.number().int().min(1).max(1440),
  category: z.enum(['killzone', 'caution', 'power', 'custom']).optional().default('custom'),
  note: z.string().trim().max(160).optional().default(''),
});

export const cryptoExchangeCreateSchema = z.object({
  exchange: z.enum(['bybit', 'binance', 'kraken', 'coinbase']),
  label: z.string().trim().min(1).max(80),
  apiKey: z.string().trim().min(8).max(256),
  apiSecret: z.string().trim().min(8).max(512),
  passphrase: z.string().trim().max(128).optional().default(''),
  accountId: z.string().trim().min(1).max(64).nullable().optional(),
});

export const tradeAnnotationCreateSchema = z.object({
  tradeId: z.string().trim().min(1).max(64),
  authorName: z.string().trim().min(1).max(60),
  comment: z.string().trim().min(1).max(1000),
  pinTimestamp: z.string().trim().max(32).nullable().optional(),
});