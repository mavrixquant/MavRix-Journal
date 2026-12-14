import { useMemo } from 'react';
import { useAppContext, actions } from '@/app/providers/AppProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { applyFilters } from '@/shared/trading/filters';
import { resolveSL } from '@/shared/trading/sl';
import { resolveActiveAccount } from '@/shared/trading/portfolio';

export function useFilters() {
  const { state, dispatch } = useAppContext();
  const { accountId } = useDashboardAccount();

  const selectedAccount = useMemo(
    () => resolveActiveAccount(state.accounts, accountId),
    [state.accounts, accountId]
  );

  const setFilterSelection = (key, selectedValues) => {
    const newSelections = { ...state.filterSelections, [key]: selectedValues };
    dispatch({ type: actions.SET_FILTER_SELECTIONS, payload: newSelections });
  };

  const resetAllFilters = () => dispatch({ type: actions.RESET_FILTERS });
  const restoreFilters = (snapshot) => dispatch({ type: actions.RESTORE_FILTERS, payload: snapshot });
  const setSTMode = (mode) => dispatch({ type: actions.SET_ST_MODE, payload: mode });
  const setSelectedSessions = (s) => dispatch({ type: actions.SET_SELECTED_SESSIONS, payload: s });
  const setSelectedTimeBlocks = (b) => dispatch({ type: actions.SET_SELECTED_TIME_BLOCKS, payload: b });
  const setActiveFilterType = (t) => dispatch({ type: actions.SET_ACTIVE_FILTER_TYPE, payload: t });
  const setFilterParams = (p) => dispatch({ type: actions.SET_FILTER_PARAMS, payload: p });
  const setStrategyIds = (ids) => dispatch({ type: actions.SET_STRATEGY_IDS, payload: ids });
  const setTagIds = (ids) => dispatch({ type: actions.SET_TAG_IDS, payload: ids });
  const setExecutionScores = (scores) => dispatch({ type: actions.SET_EXECUTION_SCORES, payload: scores });

  const getFilteredTrades = () => {
    if (!selectedAccount) return [];
    return applyFilters(state.trades, state, selectedAccount);
  };

  return {
    filterSelections: state.filterSelections,
    strategyIds: state.strategyIds || [],
    tagIds: state.tagIds || [],
    executionScores: state.executionScores || [],
    stMode: state.stMode,
    selectedSessions: state.selectedSessions,
    selectedTimeBlocks: state.selectedTimeBlocks,
    activeFilterType: state.activeFilterType,
    filterParams: state.filterParams,
    SL: resolveSL(selectedAccount),
    setFilterSelection,
    setStrategyIds,
    setTagIds,
    setExecutionScores,
    resetAllFilters,
    restoreFilters,
    setSTMode,
    setSelectedSessions,
    setSelectedTimeBlocks,
    setActiveFilterType,
    setFilterParams,
    getFilteredTrades,
  };
}