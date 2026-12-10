

export const SESSION_RANGES = [
  { name: 'Asia',          start: 1080, end: 120  },
  { name: 'London',        start: 120,  end: 300  },
  { name: 'NY Pre-Market', start: 300,  end: 510  },
  { name: 'NY AM',         start: 510,  end: 660  },
  { name: 'NY Lunch',      start: 660,  end: 810  },
  { name: 'NY PM',         start: 810,  end: 960  },
  { name: 'After Hours',   start: 960,  end: 1080 },
];

export const DOW_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];


export const RR_LEVELS = [1, 2, 3, 4];
export const TICKS_PER_POINT = 4;


export const ACCOUNT_TYPES = ['Backtest', 'Live', 'Demo'];
export const CURRENCIES = ['USD', 'EUR', 'INR', 'GBP'];
export const RISK_TYPES = ['fixed', 'variable'];
export const RISK_UNITS = ['percent', 'amount'];
export const SL_UNITS = ['ticks', 'points'];
export const COMMISSION_MODES = ['none', 'flat', 'per_contract'];
export const DIRECTIONS = ['Long', 'Short'];


export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;
export const MAX_LAYOUTS = 3;
export const MAX_DROPDOWN_UNIQUES = 10;


export const STRATEGY_STATUSES = ['active', 'paused', 'archived'];

export const STRATEGY_DIRECTIONS = ['Long', 'Short'];

export const STRATEGY_COLORS = [
  { hex: '#F59E0B', label: 'Amber'  },
  { hex: '#4C8BF5', label: 'Blue'   },
  { hex: '#35C4A1', label: 'Green'  },
  { hex: '#FF5C5C', label: 'Red'    },
  { hex: '#A78BFA', label: 'Violet' },
  { hex: '#6C7686', label: 'Grey'   },
];

export const STRATEGY_DEFAULT_COLOR = '#F59E0B';


export const GROUP_VISIBILITIES = ['public', 'private'];
export const GROUP_ROLES = ['owner', 'moderator', 'member'];

export const GROUP_COLORS = STRATEGY_COLORS;
export const GROUP_DEFAULT_COLOR = '#F59E0B';

export const GROUP_NAME_MAX = 60;
export const GROUP_DESCRIPTION_MAX = 500;
export const GROUP_ICON_EMOJI_MAX = 8;

export const GROUP_DISCOVER_DEFAULT_LIMIT = 50;
export const GROUP_DISCOVER_MAX_LIMIT = 100;

export const STRATEGY_SESSIONS = SESSION_RANGES.map((s) => s.name);
export const STRATEGY_TIMEFRAMES = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', 'D', 'W'];
export const PLAYBOOK_MAX_ITEMS = 15;
export const PLAYBOOK_SECTIONS = [
  { key: 'entry',      label: 'Entry',      hint: 'What must be true before you click',      placeholder: 'e.g. 5m candle closes above the range high' },
  { key: 'exit',       label: 'Exit',       hint: 'Targets and invalidation',                placeholder: 'e.g. Take profit at 2R' },
  { key: 'risk',       label: 'Risk',       hint: 'Stops, size and limits',                  placeholder: 'e.g. Stop below the retest low' },
  { key: 'management', label: 'Management', hint: 'What you do while the trade is open',     placeholder: 'e.g. Move to breakeven at 1R' },
];

export function normalizeColumnConfig(raw) {
  if (typeof raw === 'string') {
    if (raw === 'text' || raw === 'dropdown' || raw === 'number') {
      return raw === 'dropdown'
        ? { type: 'dropdown', options: [] }
        : { type: raw };
    }
    return { type: 'text' };
  }

  if (raw && typeof raw === 'object') {
    const type =
      raw.type === 'text' || raw.type === 'dropdown' || raw.type === 'number'
        ? raw.type
        : 'text';

    if (type === 'dropdown') {
      const options = Array.isArray(raw.options)
        ? raw.options
            .map((o) => (o == null ? '' : String(o).trim()))
            .filter(Boolean)
        : [];
      const seen = new Set();
      const unique = [];
      for (const o of options) {
        if (!seen.has(o)) {
          seen.add(o);
          unique.push(o);
        }
      }
      return { type: 'dropdown', options: unique };
    }

    return { type };
  }

  return { type: 'text' };
}

export function normalizeColumnConfigs(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    const name = String(key).trim();
    if (!name) continue;
    out[name] = normalizeColumnConfig(value);
  }
  return out;
}

export function getColumnType(raw) {
  return normalizeColumnConfig(raw).type;
}


export const EXECUTION_SCORES = [1, 2, 3, 4, 5];

export const EXECUTION_SCORE_LABELS = {
  1: 'Impulsive',
  2: 'Loose',
  3: 'Mixed',
  4: 'Solid',
  5: 'A+ Discipline',
};

export const TRADE_BEHAVIOR_TAGS = [
  { id: 'followed_plan', label: 'Followed Plan', tone: 'positive' },
  { id: 'patient_entry', label: 'Patient Entry', tone: 'positive' },
  { id: 'good_risk_sizing', label: 'Good Risk Sizing', tone: 'positive' },
  { id: 'let_winner_run', label: 'Let Winner Run', tone: 'positive' },
  { id: 'fomo', label: 'FOMO', tone: 'mistake' },
  { id: 'revenge_trade', label: 'Revenge Trade', tone: 'mistake' },
  { id: 'overtraded', label: 'Overtraded', tone: 'mistake' },
  { id: 'early_exit', label: 'Early Exit', tone: 'mistake' },
  { id: 'moved_stop', label: 'Moved Stop', tone: 'mistake' },
  { id: 'oversized', label: 'Oversized', tone: 'mistake' },
  { id: 'hesitated', label: 'Hesitated', tone: 'mistake' },
  { id: 'chased_price', label: 'Chased Price', tone: 'mistake' },
  { id: 'ignored_news', label: 'Ignored News', tone: 'mistake' },
  { id: 'counter_trend', label: 'Fought Trend', tone: 'mistake' },
];

export const TRADE_BEHAVIOR_TAG_IDS = TRADE_BEHAVIOR_TAGS.map((t) => t.id);

const BEHAVIOR_BY_ID = new Map(TRADE_BEHAVIOR_TAGS.map((t) => [t.id, t]));
const BEHAVIOR_BY_LABEL = new Map(
  TRADE_BEHAVIOR_TAGS.map((t) => [t.label.toLowerCase(), t])
);

export function getBehaviorTagMeta(idOrLabel) {
  if (!idOrLabel) return null;
  const raw = String(idOrLabel).trim();
  if (!raw) return null;
  return (
    BEHAVIOR_BY_ID.get(raw) ||
    BEHAVIOR_BY_ID.get(raw.toLowerCase()) ||
    BEHAVIOR_BY_LABEL.get(raw.toLowerCase()) ||
    null
  );
}

export function normalizeBehaviorTags(raw) {
  if (raw == null || raw === '') return [];
  const list = Array.isArray(raw)
    ? raw
    : String(raw).split(/[,;|]/);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const meta = getBehaviorTagMeta(item);
    if (meta && !seen.has(meta.id)) {
      seen.add(meta.id);
      out.push(meta.id);
    }
  }
  return out;
}

export function normalizeExecutionScore(raw) {
  if (raw === '' || raw === null || raw === undefined || raw === 'null') return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 5) return null;
  return n;
}

export function formatExecutionScoreLabel(score) {
  const n = normalizeExecutionScore(score);
  return n ? EXECUTION_SCORE_LABELS[n] || '' : '';
}


export * from './calendar.js';