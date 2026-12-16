import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Pencil, Plus, Wallet, TrendingUp, Share2 } from 'lucide-react';

import { useAuth } from '@/app/providers/AuthProvider';
import { useAppContext, actions } from '@/app/providers/AppProvider';
import { useDashboardAccount } from '@/app/providers/useDashboardAccount';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useAccounts } from '@/shared/api/accounts';
import { useTags } from '@/shared/api/tags';
import EmptyState from '@/shared/components/EmptyState';
import Portal from '@/shared/components/Portal';
import ShareModal from '@/shared/reports/ShareModal';
import RiskGuardianStrip from '@/shared/components/RiskGuardianStrip';
import { resolveActiveAccount } from '@/shared/trading/portfolio';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';

import { useEnrichedTrades } from '@/features/dashboard/hooks/useEnrichedTrades';
import { useUserLayouts } from '@/features/dashboard/hooks/useUserLayouts';
import { useResponsiveGridMetrics } from '@/features/dashboard/hooks/useResponsiveGridMetrics';
import { useDashboardEditor } from '@/features/dashboard/hooks/useDashboardEditor';
import { reconcileLayouts } from '@/features/dashboard/layout/dashboardLayout';
import DashboardGrid from '@/features/dashboard/components/DashboardGrid';

import '@/features/dashboard/dashboardShell.css';



function Skeleton() {
  return (
    <div className="dash-root">
<div className="dsk">
        <i className="a" /><i className="b" /><i className="c" />
        <i className="d" /><i className="d" /><i className="d" />
      </div>
    </div>
  );
}

/**
 * Shared page body for /journal and /backtester.
 * kind: 'journal' (Live/Demo accounts) | 'backtest' (Backtest accounts)
 * `header` is optional extra UI rendered above the grid (Backtester toolbar).
 */
export default function DashboardView({ kind, header = null }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { state, dispatch } = useAppContext();
  const { accountId } = useDashboardAccount();
  const { isLoading: accountsLoading } = useAccounts();
  const isBacktest = kind === 'backtest';

  const [fabOpen, setFabOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const fabRef = useRef(null);
  const { data: userTags = [] } = useTags();
  const userTagMap = useMemo(
    () => Object.fromEntries(userTags.map((t) => [t.id, t])),
    [userTags]
  );

  const compatibleAccounts = useMemo(
    () =>
      (state.accounts || []).filter((a) =>
        isBacktest ? a.type === 'Backtest' : a.type !== 'Backtest'
      ),
    [state.accounts, isBacktest]
  );
  const account = useMemo(
    () => resolveActiveAccount(compatibleAccounts, accountId),
    [compatibleAccounts, accountId]
  );
  const accountIdValid = !!account;

  const enriched = useEnrichedTrades(accountIdValid ? accountId : null);
  const editor = useDashboardEditor({ userId: user?.id });
  const layoutsApi = useUserLayouts({
    userId: user?.id,
    suppressRemotePush: editor.editMode,
  });
  const { layouts: rawLayouts, setLayouts, activeId, setActiveId, layoutsReady } = layoutsApi;
  const gridMetrics = useResponsiveGridMetrics();

  // Old saved layouts (previous panel set) are migrated in memory; persisted on the next explicit Save.
  const layouts = useMemo(() => reconcileLayouts(rawLayouts || []), [rawLayouts]);
  editor.bind({ layouts, activeId, setLayouts, setActiveId });

  usePageHeader(
    isBacktest
      ? { title: 'Backtester Dashboard', badge: account?.type, badgeVariant: 'is-backtest' }
      : {
          title: 'Journal Dashboard',
          badge: account?.isPortfolio ? `Portfolio · ${account?.type}` : account?.type,
        }
  );

  useEffect(() => {
    if (editor.editMode) setFabOpen(false);
  }, [editor.editMode]);

  useEffect(() => {
    if (!fabOpen) return undefined;
    const handlePointerDown = (e) => {
      if (fabRef.current && !fabRef.current.contains(e.target)) {
        setFabOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setFabOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [fabOpen]);

  useMavePageController(isBacktest ? 'backtest_dashboard' : 'journal_dashboard', {
    label: isBacktest ? 'Backtester Dashboard' : 'Journal Dashboard',
    getState: () => ({
      kind,
      accountName: account?.name || null,
      activeLayoutId: activeId,
      availableLayouts: layouts.map((l) => ({ id: l.id, name: l.name })),
      editMode: editor.editMode,
      currentR: state.currentR,
      tradesCount: enriched.enrichedTrades?.length || 0,
    }),
    actions: {
      switch_layout: ({ layout } = {}) => {
        const q = String(layout || '').trim().toLowerCase();
        if (!q) {
          return { ok: false, error: `layout name or id required. Available: ${layouts.map((l) => l.name).join(', ')}.` };
        }
        const hit =
          layouts.find((l) => String(l.id).toLowerCase() === q) ||
          layouts.find((l) => String(l.name || '').toLowerCase() === q) ||
          layouts.find((l) => String(l.name || '').toLowerCase().includes(q));
        if (!hit) {
          return { ok: false, error: `Layout "${layout}" not found. Available: ${layouts.map((l) => l.name).join(', ')}.` };
        }
        setActiveId(hit.id);
        return { ok: true, summary: `Switched dashboard layout to ${hit.name}` };
      },
      enter_edit_mode: () => {
        editor.enterEdit();
        return { ok: true, summary: 'Entered dashboard layout customization mode' };
      },
      open_share: () => {
        if (isBacktest) return { ok: false, error: 'Share performance is only available on the Journal Dashboard.' };
        setShareOpen(true);
        return { ok: true, summary: 'Opened Share Performance modal' };
      },
      open_add_trade: () => {
        if (isBacktest) return { ok: false, error: 'Use a backtest session replay to place test trades.' };
        navigate('/journal/logs?addTrade=1');
        return { ok: true, summary: 'Opened Add Trade dialog' };
      },
      set_r_multiple: ({ targetR } = {}) => {
        const n = Number(targetR);
        if (![1, 2, 3, 4].includes(n)) {
          return { ok: false, error: 'targetR must be 1, 2, 3, or 4.' };
        }
        dispatch({ type: actions.SET_CURRENT_R, payload: n });
        return { ok: true, summary: `Set dashboard R-multiple to ${n}R` };
      },
    },
  });

  const bootstrapping =
    !user ||
    accountsLoading ||
    (compatibleAccounts.length > 0 && !accountIdValid) ||
    (accountIdValid && (enriched.isLoading || !enriched.isSynced)) ||
    !layoutsReady;

  if (bootstrapping) return <Skeleton />;

  if (compatibleAccounts.length === 0) {
    return (
      <div className="dash-root">
        <EmptyState
          size="lg"
          icon={isBacktest ? TrendingUp : Wallet}
          eyebrow="No accounts"
          title={isBacktest ? 'No Backtest accounts' : 'No Live or Demo accounts'}
          description={
            isBacktest
              ? 'The Backtester only tracks Backtest accounts. Create one in Manage → Accounts to get started.'
              : 'The Journal only tracks Live and Demo accounts. Create one in Manage → Accounts to get started.'
          }
          actions={[{ label: 'Manage accounts', variant: 'primary', to: '/manage/accounts' }]}
        />
      </div>
    );
  }

  return (
    <div className="dash-root">
      {header}
      {!isBacktest && (
        <RiskGuardianStrip
          account={account}
          trades={enriched.enrichedTrades}
          accounts={compatibleAccounts}
        />
      )}
      <DashboardGrid editor={editor} layouts={layouts} activeId={activeId} gridMetrics={gridMetrics} />

      {!editor.editMode && (
        <Portal>
          <div ref={fabRef} className={`dfab${fabOpen ? ' is-open' : ''}`}>
            <div
              id="dashboard-fab-menu"
              className="dfab-menu"
              role="menu"
              aria-hidden={!fabOpen}
            >
              {!isBacktest && (
                <button
                  type="button"
                  role="menuitem"
                  className="dfab-item ghost"
                  tabIndex={fabOpen ? 0 : -1}
                  onClick={() => {
                    setFabOpen(false);
                    setShareOpen(true);
                  }}
                >
                  <Share2 size={14} />
                  <span>Share performance</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="dfab-item ghost"
                tabIndex={fabOpen ? 0 : -1}
                onClick={() => {
                  setFabOpen(false);
                  editor.enterEdit();
                }}
              >
                <Pencil size={14} />
                <span>Customize</span>
              </button>
              {!isBacktest && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="dfab-item solid"
                    tabIndex={fabOpen ? 0 : -1}
                    onClick={() => {
                      setFabOpen(false);
                      navigate('/journal/logs?addTrade=1');
                    }}
                  >
                    <Plus size={15} />
                    <span>Add trade</span>
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              className="dfab-trigger"
              aria-expanded={fabOpen}
              aria-controls="dashboard-fab-menu"
              aria-label={fabOpen ? 'Close quick actions' : 'Open quick actions'}
              onClick={() => setFabOpen((v) => !v)}
            >
              <Plus size={20} className="dfab-trigger-icon" />
            </button>
          </div>
        </Portal>
      )}

      {!isBacktest && (
        <ShareModal
          isOpen={shareOpen}
          onClose={() => setShareOpen(false)}
          initialMode="performance"
          account={account}
          accounts={compatibleAccounts}
          trades={enriched.enrichedTrades}
          user={user}
          userTagMap={userTagMap}
        />
      )}
    </div>
  );
}
