import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueries } from '@tanstack/react-query';
import { FaChartBar, FaDiceD20, FaSearch } from 'react-icons/fa';

import { useAuth } from '@/app/providers/AuthProvider';
import { actions, useAppContext } from '@/app/providers/AppProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';
import { isProUser } from '@/features/plan/PlanGate';
import { useEnrichedTrades } from '@/features/dashboard/hooks/useEnrichedTrades';
import { useStats } from '@/features/dashboard/hooks/useStats';
import { useFilterUrlSync } from '@/features/dashboard/hooks/useFilterUrlSync';
import { makeFmt } from '@/features/dashboard/components/viz/format';
import { useStrategies } from '@/shared/api/strategies';
import { useTags } from '@/shared/api/tags';
import { getNotebookMonth, notebookKeys } from '@/shared/api/notebook';
import { PageSkeleton } from '@/shared/ui/page-skeleton';
import EmptyState from '@/shared/components/EmptyState';

// Chart styles (.vz-*, .sg, .pc-empty) and the --d-* tokens live here.
import '@/features/dashboard/dashboardShell.css';
import './analyse.css';

import AnalyseFilters from './AnalyseFilters';
import { Seg } from './components/Card';
import { InsightGrid, KpiStrip } from './components/Summary';
import { ExecutionTab, ExplorerTab, OverviewTab, RiskTab, TimeTab, TradesTab } from './components/Tabs';
import QuantLabTab from './components/QuantLabTab';
import { buildBehavior, buildDimensions, buildInsights } from './lib/analysis';

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'time', label: 'Time' },
  { value: 'explorer', label: 'Edge explorer' },
  { value: 'risk', label: 'Risk and behavior' },
  { value: 'execution', label: 'Execution' },
  { value: 'quant', label: 'Quant Lab' },
  { value: 'trades', label: 'Trades' },
];

const R_TARGETS = [1, 2, 3, 4].map((v) => ({ value: v, label: `${v}R` }));
const LOW_SAMPLE = 30;

export default function AnalysePage() {
  const { user } = useAuth();
  const { state, dispatch } = useAppContext();
  const { accountId } = useDashboardAccount();

  const enriched = useEnrichedTrades(accountId);
  useFilterUrlSync();
  const { stats, account } = useStats();
  const { data: strategies = [] } = useStrategies();
  const { data: userTags = [] } = useTags();

  const [tab, setTab] = useState('overview');

  const months = useMemo(() => {
    const set = new Set();
    for (const t of enriched.enrichedTrades) {
      if (typeof t.date === 'string' && /^\d{4}-\d{2}/.test(t.date)) {
        set.add(t.date.slice(0, 7));
      }
    }
    return [...set].sort().slice(-24);
  }, [enriched.enrichedTrades]);

  const monthQueries = useQueries({
    queries: months.map((m) => ({
      queryKey: notebookKeys.month(m),
      queryFn: () => getNotebookMonth(m),
      staleTime: 60_000,
    })),
  });

  const checklistByDate = useMemo(() => {
    const map = new Map();
    for (const q of monthQueries) {
      const entries = q.data?.entries;
      if (!entries) continue;
      for (const [date, info] of Object.entries(entries)) {
        if (info.totalActive > 0 && info.checkedCount >= info.totalActive) {
          map.set(date, '100% Complete');
        } else if (info.checkedCount > 0) {
          map.set(date, 'Partial');
        } else {
          map.set(date, 'No Checklist');
        }
      }
    }
    return map;
  }, [monthQueries]);

  const outcomes = stats.outcomes;
  const isMoney = stats.metric === '$';
  const fmt = useMemo(() => makeFmt(isMoney), [isMoney]);

  const strategyById = useMemo(
    () => new Map(strategies.map((s) => [s.id, s])),
    [strategies]
  );
  const strategyNameById = useMemo(
    () => new Map(strategies.map((s) => [s.id, s.name])),
    [strategies]
  );
  const customTagById = useMemo(
    () => new Map(userTags.map((t) => [t.id, t])),
    [userTags]
  );
  const strategyName = useMemo(
    () => (o) =>
      (o.strategyId != null && strategyNameById.get(o.strategyId)) ||
      (typeof o.strategy === 'string' ? o.strategy : o.strategy?.name) ||
      '',
    [strategyNameById]
  );

  const dims = useMemo(
    () =>
      buildDimensions({
        dynamicKeys: enriched.dynamicKeys,
        strategyNameById,
        strategyById,
        customTagById,
        checklistByDate,
      }),
    [enriched.dynamicKeys, strategyNameById, strategyById, customTagById, checklistByDate]
  );
  const insights = useMemo(
    () => buildInsights({ outcomes, stats, dims, fmt }),
    [outcomes, stats, dims, fmt]
  );
  const behavior = useMemo(
    () => buildBehavior(outcomes, { customTagById, checklistByDate }),
    [outcomes, customTagById, checklistByDate]
  );

  const totalCount = enriched.enrichedTrades.length;
  const filteredCount = stats?.n ?? 0;
  const isHydrating = totalCount > 0 && state.trades.length === 0;
  const isFiltered = totalCount > 0 && filteredCount !== totalCount;

  let subText;
  if (totalCount === 0) subText = account?.isPortfolio ? 'No trades recorded across this portfolio yet' : 'No trades recorded for this account yet';
  else if (isFiltered) subText = `${filteredCount} of ${totalCount} trades match your filters`;
  else if (account?.isPortfolio) subText = `${totalCount} ${totalCount === 1 ? 'trade' : 'trades'} across ${account.memberCount} accounts`;
  else subText = `${totalCount} ${totalCount === 1 ? 'trade' : 'trades'} across this account`;

  const badgeVariant =
    account?.type === 'Demo' ? 'is-demo' : account?.type === 'Backtest' ? 'is-backtest' : 'is-live';

  usePageHeader({
    title: 'Analyse',
    badge: account?.isPortfolio ? `Portfolio · ${account.type}` : account?.type,
    badgeVariant,
    subtitle: subText,
  });

  useMavePageController('analyse', {
    label: 'Analyse',
    getState: () => ({
      tab,
      currentR: state.currentR,
      availableTabs: TABS.map((t) => t.value),
      isBacktest: account?.type === 'Backtest',
    }),
    actions: {
      set_tab: ({ tab: nextTab } = {}) => {
        const match = TABS.find(
          (t) =>
            t.value.toLowerCase() === String(nextTab || '').toLowerCase() ||
            t.label.toLowerCase() === String(nextTab || '').toLowerCase()
        );
        if (!match) {
          return {
            ok: false,
            error: `Unknown tab "${nextTab}". Choose one of: ${TABS.map((t) => t.value).join(', ')}.`,
          };
        }
        setTab(match.value);
        return { ok: true, summary: `Switched Analyse view to ${match.label}` };
      },
      set_target_r: ({ targetR } = {}) => {
        const num = Number(targetR);
        if (![1, 2, 3, 4].includes(num)) {
          return { ok: false, error: 'Target R must be 1, 2, 3, or 4.' };
        }
        dispatch({ type: actions.SET_CURRENT_R, payload: num });
        return { ok: true, summary: `Set Analyse target to ${num}R` };
      },
    },
  });

  if (!user || isHydrating) return <PageSkeleton />;

  const hasAnyTrades = totalCount > 0;
  const isBacktest = account?.type === 'Backtest';

  return (
    <div className="dash-root analyse-root page-fade-in">
      <AnalyseFilters />

      {!hasAnyTrades ? (
        <EmptyState
          size="lg"
          icon={FaChartBar}
          eyebrow="No data"
          title="No trades to analyse"
          description="Add or upload trades to this account. Once there is data, this page shows where you make money, where you lose it, and what to change."
          actions={[{ label: 'Open trade logs', variant: 'primary', to: '/journal/logs' }]}
        />
      ) : filteredCount === 0 ? (
        <EmptyState
          size="lg"
          icon={FaSearch}
          eyebrow="No matches"
          title="No trades match your filters"
          description="Remove a filter chip above, or press Reset to see every trade for this account."
        />
      ) : (
        <>
          {filteredCount < LOW_SAMPLE && (
            <p className="ax-sample" role="note">
              Only {filteredCount} {filteredCount === 1 ? 'trade' : 'trades'} in view. Treat the findings below as
              directional, not proof.
            </p>
          )}

          <InsightGrid insights={insights} />
          <KpiStrip stats={stats} fmt={fmt} />

          <div className="ax-tabbar">
            <div className="ax-tabs" role="tablist" aria-label="Analysis views">
              {TABS.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.value}
                  className={`ax-tab ${tab === t.value ? 'on' : ''}`}
                  onClick={() => setTab(t.value)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Link
                to={
                  state.strategyIds?.length === 1
                    ? `/journal/monte-carlo?strategy=${encodeURIComponent(state.strategyIds[0])}`
                    : '/journal/monte-carlo'
                }
                className="af-btn"
                style={{ textDecoration: 'none', height: 30, marginBottom: 4 }}
              >
                <FaDiceD20 size={12} />
                <span>Simulate in Monte Carlo</span>
              </Link>
              {isBacktest && (
                <div className="ax-target">
                  <span>Target</span>
                  <Seg
                    value={state.currentR}
                    options={R_TARGETS}
                    label="Target R"
                    onChange={(v) => dispatch({ type: actions.SET_CURRENT_R, payload: v })}
                  />
                </div>
              )}
            </div>
          </div>

          <div role="tabpanel">
            {tab === 'overview' && <OverviewTab stats={stats} outcomes={outcomes} isMoney={isMoney} />}
            {tab === 'time' && <TimeTab outcomes={outcomes} isMoney={isMoney} fmt={fmt} />}
            {tab === 'explorer' && <ExplorerTab outcomes={outcomes} dims={dims} fmt={fmt} />}
            {tab === 'risk' && <RiskTab stats={stats} behavior={behavior} fmt={fmt} />}
            {tab === 'execution' && <ExecutionTab outcomes={outcomes} fmt={fmt} />}
            {tab === 'quant' && (
              <QuantLabTab accountId={accountId} isPro={isProUser(user)} fmt={fmt} />
            )}
            {tab === 'trades' && (
              <TradesTab
                outcomes={outcomes}
                fmt={fmt}
                strategyName={strategyName}
                strategyById={strategyById}
                customTagById={customTagById}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}
