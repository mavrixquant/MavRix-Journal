import { createContext, useContext, useReducer, useMemo } from 'react';

const initialState = {
  trades: [],
  currentR: 1,
  filterSelections: {},
  dynamicFilterKeys: [],
  strategyIds: [],
  tagIds: [],
  executionScores: [],
  stMode: 'session',
  selectedSessions: [],
  selectedTimeBlocks: [],
  activeFilterType: 'none',
  filterParams: {
    sessionLimit: 2,
    dayLimit: 2,
    winLimit: 2,
    lossLimit: 2,
  },
  isUploadGateVisible: true,
  fileStatus: 'no file loaded',
  subtitleText: 'Waiting for a trade log to be loaded…',

  accounts: [],

  selectedAccountId: null,

  journalAccountId: null,
  backtesterAccountId: null,

  optimize: {
    columnEnabled: {},
    columnValues: {},
    rrSelected: [1, 2, 3, 4],
    results: [],
    currentPage: 1,
    isRunning: false,
    progress: 0,
    status: 'Idle',
    sortKey: 'totalR',
    sortDir: -1,
  },
};

const ACTION_TYPES = {
  SET_TRADES: 'SET_TRADES',
  SET_CURRENT_R: 'SET_CURRENT_R',
  SET_FILTER_SELECTIONS: 'SET_FILTER_SELECTIONS',
  SET_DYNAMIC_FILTER_KEYS: 'SET_DYNAMIC_FILTER_KEYS',
  SET_STRATEGY_IDS: 'SET_STRATEGY_IDS',
  SET_TAG_IDS: 'SET_TAG_IDS',
  SET_EXECUTION_SCORES: 'SET_EXECUTION_SCORES',
  SET_ST_MODE: 'SET_ST_MODE',
  SET_SELECTED_SESSIONS: 'SET_SELECTED_SESSIONS',
  SET_SELECTED_TIME_BLOCKS: 'SET_SELECTED_TIME_BLOCKS',
  SET_ACTIVE_FILTER_TYPE: 'SET_ACTIVE_FILTER_TYPE',
  SET_FILTER_PARAMS: 'SET_FILTER_PARAMS',
  SET_UI: 'SET_UI',
  RESET_FILTERS: 'RESET_FILTERS',
  RESTORE_FILTERS: 'RESTORE_FILTERS',
  SET_OPTIMIZE: 'SET_OPTIMIZE',
  RESET_OPTIMIZE: 'RESET_OPTIMIZE',
  SET_ACCOUNTS: 'SET_ACCOUNTS',

  SET_SELECTED_ACCOUNT_ID: 'SET_SELECTED_ACCOUNT_ID',

  SET_DASHBOARD_ACCOUNT_ID: 'SET_DASHBOARD_ACCOUNT_ID',
};

function appReducer(state, action) {
  switch (action.type) {
    case ACTION_TYPES.SET_TRADES:
      return { ...state, trades: action.payload };
    case ACTION_TYPES.SET_CURRENT_R:
      return { ...state, currentR: action.payload };
    case ACTION_TYPES.SET_FILTER_SELECTIONS:
      return { ...state, filterSelections: action.payload };
    case ACTION_TYPES.SET_DYNAMIC_FILTER_KEYS:
      return { ...state, dynamicFilterKeys: action.payload };
    case ACTION_TYPES.SET_STRATEGY_IDS:
      return { ...state, strategyIds: action.payload };
    case ACTION_TYPES.SET_TAG_IDS:
      return { ...state, tagIds: action.payload };
    case ACTION_TYPES.SET_EXECUTION_SCORES:
      return { ...state, executionScores: action.payload };
    case ACTION_TYPES.SET_ST_MODE:
      return { ...state, stMode: action.payload };
    case ACTION_TYPES.SET_SELECTED_SESSIONS:
      return { ...state, selectedSessions: action.payload };
    case ACTION_TYPES.SET_SELECTED_TIME_BLOCKS:
      return { ...state, selectedTimeBlocks: action.payload };
    case ACTION_TYPES.SET_ACTIVE_FILTER_TYPE:
      return { ...state, activeFilterType: action.payload };
    case ACTION_TYPES.SET_FILTER_PARAMS:
      return { ...state, filterParams: { ...state.filterParams, ...action.payload } };
    case ACTION_TYPES.SET_UI:
      return { ...state, ...action.payload };
    case ACTION_TYPES.RESET_FILTERS:
      return {
        ...state,
        filterSelections: {},
        strategyIds: [],
        tagIds: [],
        executionScores: [],
        stMode: 'session',
        selectedSessions: [],
        selectedTimeBlocks: [],
        activeFilterType: 'none',
        filterParams: { sessionLimit: 2, dayLimit: 2, winLimit: 2, lossLimit: 2 },
      };
    case ACTION_TYPES.RESTORE_FILTERS: {
      const snap = action.payload || {};
      return {
        ...state,
        filterSelections: snap.filterSelections ?? {},
        strategyIds: snap.strategyIds ?? [],
        tagIds: snap.tagIds ?? [],
        executionScores: snap.executionScores ?? [],
        stMode: snap.stMode ?? 'session',
        selectedSessions: snap.selectedSessions ?? [],
        selectedTimeBlocks: snap.selectedTimeBlocks ?? [],
        activeFilterType: snap.activeFilterType ?? 'none',
        filterParams: snap.filterParams ?? { sessionLimit: 2, dayLimit: 2, winLimit: 2, lossLimit: 2 },
      };
    }
    case ACTION_TYPES.SET_OPTIMIZE:
      return {
        ...state,
        optimize: { ...state.optimize, ...action.payload },
      };
    case ACTION_TYPES.RESET_OPTIMIZE:
      return {
        ...state,
        optimize: {
          columnEnabled: {},
          columnValues: {},
          rrSelected: [1, 2, 3, 4],
          results: [],
          currentPage: 1,
          isRunning: false,
          progress: 0,
          status: 'Idle',
          sortKey: 'totalR',
          sortDir: -1,
        },
      };
    case ACTION_TYPES.SET_ACCOUNTS:
      return { ...state, accounts: action.payload };
    case ACTION_TYPES.SET_SELECTED_ACCOUNT_ID:
      return { ...state, selectedAccountId: action.payload };
    case ACTION_TYPES.SET_DASHBOARD_ACCOUNT_ID: {
      const { dashboardType, accountId } = action.payload;
      return {
        ...state,
        ...(dashboardType === 'journal' && { journalAccountId: accountId }),
        ...(dashboardType === 'backtester' && { backtesterAccountId: accountId }),
        selectedAccountId: accountId,
      };
    }
    default:
      return state;
  }
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(appReducer, initialState);

  const value = useMemo(() => ({ state, dispatch }), [state]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useAppContext must be used within an AppProvider');
  }
  return context;
}

export const actions = ACTION_TYPES;