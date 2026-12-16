import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Save, Check, RefreshCw } from 'lucide-react';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useMavePageController } from '@/features/mave/lib/mavePageBridge';
import { useAuth } from '@/app/providers/AuthProvider';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import { useAccounts } from '@/shared/api/accounts';
import { useTags } from '@/shared/api/tags';
import {
  createChecklistItem,
  deleteChecklistItem,
  notebookKeys,
  useChecklistItems,
  useCreateChecklistItem,
  useDeleteChecklistItem,
  useNotebookEntry,
  useNotebookMonth,
  useReorderChecklistItems,
  useResetChecklistDefaults,
  useUpdateChecklistItem,
  useUpsertNotebookEntry,
} from '@/shared/api/notebook';
import { pendingDeletes, showUndoToast, usePendingDeleteIds } from '@/shared/lib/undo';
import { fmtMoney, fmtPct, longDate, toneColor } from '@/features/dashboard/components/viz/format';
import { dayKey } from '@/shared/format/datetime';
import TradeReviewDrawer from '@/shared/trade-logs/TradeReviewDrawer';
import AddTradeModal from '@/shared/trade-logs/AddTradeModal';
import NotebookCalendarCard from './components/NotebookCalendarCard';
import DayNewsCard from './components/DayNewsCard';
import MorningPlanCard from './components/MorningPlanCard';
import PreTradeChecklistCard from './components/PreTradeChecklistCard';
import DayReviewCard from './components/DayReviewCard';
import PeriodicReviewPanel from './components/PeriodicReviewPanel';
import './notebookStyles.css';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const AUTOSAVE_DELAY_MS = 800;

function shiftIsoDate(dateStr, deltaDays) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function emptyDraft() {
  return {
    bias: '',
    watchlist: [],
    keyLevels: [],
    morningPlan: '',
    eodReview: '',
    lessons: '',
    disciplineRating: null,
    checklistChecks: {},
  };
}

function normalizePayload(draft) {
  const cleanLevels = (draft.keyLevels || [])
    .map((lvl) => ({
      id: String(lvl.id || '').trim() || `lvl_${Math.random().toString(36).slice(2, 8)}`,
      symbol: String(lvl.symbol || '').trim().toUpperCase().slice(0, 20),
      label: String(lvl.label || '').trim().slice(0, 80),
      price: String(lvl.price || '').trim().slice(0, 32),
      note: String(lvl.note || '').trim().slice(0, 240),
    }))
    .filter((lvl) => lvl.label && lvl.price);

  return {
    bias: draft.bias || '',
    watchlist: (draft.watchlist || []).filter(Boolean),
    keyLevels: cleanLevels,
    morningPlan: draft.morningPlan || '',
    eodReview: draft.eodReview || '',
    lessons: draft.lessons || '',
    disciplineRating: draft.disciplineRating ?? null,
    checklistChecks: draft.checklistChecks || {},
  };
}

export default function NotebookPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { settings } = useSettings();
  const tz = settings?.preferences?.timezone || 'auto';
  const today = useMemo(() => dayKey(new Date().toISOString(), tz), [tz]);

  const rawDate = searchParams.get('date');
  const selectedDate = ISO_DATE_RE.test(rawDate || '') ? rawDate : today;
  const viewParam = searchParams.get('view') === 'reviews' ? 'reviews' : 'daily';
  const paramPeriodType = searchParams.get('periodType');
  const paramPeriodKey = searchParams.get('periodKey');

  const [calendarMonth, setCalendarMonth] = useState(() => selectedDate.slice(0, 7));
  const [scope, setScope] = useState('live_demo');
  const [reviewingTrade, setReviewingTrade] = useState(null);
  const [editingTrade, setEditingTrade] = useState(null);

  const setViewMode = (mode) => {
    if (mode === 'reviews') {
      setSearchParams({ view: 'reviews' }, { replace: false });
    } else {
      setSearchParams({ date: selectedDate }, { replace: false });
    }
  };

  useEffect(() => {
    setCalendarMonth(selectedDate.slice(0, 7));
  }, [selectedDate]);

  usePageHeader({
    title: 'Daily Notebook',
    subtitle: 'Account-independent morning plan, high-impact news, and pre-trade checklist',
  });

  const accountsQuery = useAccounts();
  const tagsQuery = useTags();
  const entryQuery = useNotebookEntry(selectedDate, scope);
  const monthQuery = useNotebookMonth(calendarMonth);
  const checklistQuery = useChecklistItems();

  const qc = useQueryClient();
  const upsertMutation = useUpsertNotebookEntry();
  const createRule = useCreateChecklistItem();
  const updateRule = useUpdateChecklistItem();
  const deleteRule = useDeleteChecklistItem();
  const reorderRules = useReorderChecklistItems();
  const resetRules = useResetChecklistDefaults();
  const pendingChecklistIds = usePendingDeleteIds('checklist:');

  const [draft, setDraft] = useState(emptyDraft);
  const [dirty, setDirty] = useState(false);
  const [draftVersion, setDraftVersion] = useState(0);
  const [saveError, setSaveError] = useState('');
  const [justSaved, setJustSaved] = useState(false);

  const hydratedDateRef = useRef(null);
  const selectedDateRef = useRef(selectedDate);
  const draftRef = useRef(draft);
  const saveSeqRef = useRef(0);
  const activeSaveCountRef = useRef(0);

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  useEffect(() => {
    hydratedDateRef.current = null;
    saveSeqRef.current += 1;
    setDirty(false);
    setSaveError('');
    setJustSaved(false);
    const empty = emptyDraft();
    draftRef.current = empty;
    setDraft(empty);
  }, [selectedDate]);

  useEffect(() => {
    const entry = entryQuery.data?.entry;
    if (!entry) return;
    if (entry.date !== selectedDate) return;
    if (dirty || activeSaveCountRef.current > 0) return;
    if (hydratedDateRef.current === selectedDate) return;

    hydratedDateRef.current = selectedDate;
    const next = {
      bias: entry.bias || '',
      watchlist: Array.isArray(entry.watchlist) ? entry.watchlist : [],
      keyLevels: Array.isArray(entry.keyLevels) ? entry.keyLevels : [],
      morningPlan: entry.morningPlan || '',
      eodReview: entry.eodReview || '',
      lessons: entry.lessons || '',
      disciplineRating: entry.disciplineRating ?? null,
      checklistChecks:
        entry.checklistChecks && typeof entry.checklistChecks === 'object'
          ? entry.checklistChecks
          : {},
    };
    draftRef.current = next;
    setDraft(next);
    setDirty(false);
  }, [entryQuery.data, selectedDate, dirty]);

  const handleSave = useCallback(
    async (overrideDraft, explicitDate) => {
      const source = overrideDraft || draftRef.current;
      const targetDate = explicitDate || selectedDateRef.current;
      const seq = ++saveSeqRef.current;
      activeSaveCountRef.current += 1;
      setSaveError('');
      try {
        const payload = normalizePayload(source);
        await upsertMutation.mutateAsync({ date: targetDate, data: payload });
        if (seq === saveSeqRef.current && targetDate === selectedDateRef.current) {
          setDirty(false);
          setJustSaved(true);
        }
      } catch (err) {
        if (seq === saveSeqRef.current && targetDate === selectedDateRef.current) {
          setSaveError(err?.message || 'Save failed');
        }
      } finally {
        activeSaveCountRef.current = Math.max(0, activeSaveCountRef.current - 1);
      }
    },
    [upsertMutation]
  );

  const selectDate = useCallback(
    (nextDate) => {
      if (!ISO_DATE_RE.test(nextDate)) return;
      if (dirty && !saveError && hydratedDateRef.current === selectedDate) {
        upsertMutation.mutate({
          date: selectedDate,
          data: normalizePayload(draftRef.current),
        });
      }
      setSearchParams({ date: nextDate }, { replace: false });
    },
    [dirty, saveError, selectedDate, setSearchParams, upsertMutation]
  );

  const patchDraft = useCallback((patch) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      draftRef.current = next;
      return next;
    });
    setDirty(true);
    setDraftVersion((v) => v + 1);
    setJustSaved(false);
    setSaveError('');
  }, []);

  // Debounced auto-save after edits pause
  useEffect(() => {
    if (!dirty || entryQuery.isLoading || saveError) return undefined;
    const timer = setTimeout(() => {
      if (activeSaveCountRef.current === 0) {
        handleSave();
      } else {
        setDraftVersion((v) => v + 1);
      }
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [dirty, draftVersion, entryQuery.isLoading, saveError, handleSave]);

  // Warn before closing tab only if unsaved or mid-save
  useEffect(() => {
    if (!dirty && !upsertMutation.isPending) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty, upsertMutation.isPending]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave]);

  const handleToggleCheck = useCallback(
    (itemId) => {
      const cur = draftRef.current;
      const nextChecks = {
        ...(cur.checklistChecks || {}),
        [itemId]: !cur.checklistChecks?.[itemId],
      };
      const nextDraft = { ...cur, checklistChecks: nextChecks };
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      setDirty(true);
      setSaveError('');
      handleSave(nextDraft);
    },
    [handleSave]
  );

  const dayTrades = useMemo(
    () => entryQuery.data?.dayTrades || [],
    [entryQuery.data?.dayTrades]
  );

  const userTagMap = useMemo(
    () => new Map((tagsQuery.data || []).map((t) => [t.id, t])),
    [tagsQuery.data]
  );

  const daySummary = useMemo(() => {
    const count = dayTrades.length;
    const net = dayTrades.reduce((sum, t) => sum + (Number(t.netPnl) || 0), 0);
    const wins = dayTrades.filter((t) => t.result === 'win').length;
    const winRate = count > 0 ? (wins / count) * 100 : null;
    return { count, net, winRate };
  }, [dayTrades]);

  const visibleChecklistItems = useMemo(
    () => (checklistQuery.data || []).filter((item) => !pendingChecklistIds.has(item.id)),
    [checklistQuery.data, pendingChecklistIds]
  );

  useMavePageController('notebook', {
    label: 'Daily Notebook',
    getState: () => ({
      selectedDate,
      viewMode: viewParam,
      scope,
      dirty,
      draft,
    }),
    actions: {
      set_date: ({ date } = {}) => {
        if (!ISO_DATE_RE.test(String(date || ''))) {
          return { ok: false, error: 'date must be YYYY-MM-DD.' };
        }
        selectDate(date);
        return { ok: true, summary: `Opened notebook for ${date}` };
      },
      shift_date: ({ days = 1 } = {}) => {
        const next = shiftIsoDate(selectedDate, Number(days) || 1);
        selectDate(next);
        return { ok: true, summary: `Moved notebook to ${next}` };
      },
      set_view_mode: ({ mode } = {}) => {
        if (!['daily', 'reviews'].includes(mode)) {
          return { ok: false, error: 'mode must be daily or reviews.' };
        }
        setViewMode(mode);
        return { ok: true, summary: `Switched notebook view to ${mode}` };
      },
      patch_draft: (patch = {}) => {
        const allowed = {};
        if (typeof patch.bias === 'string') allowed.bias = patch.bias;
        if (Array.isArray(patch.watchlist)) allowed.watchlist = patch.watchlist;
        if (Array.isArray(patch.keyLevels)) allowed.keyLevels = patch.keyLevels;
        if (typeof patch.morningPlan === 'string') allowed.morningPlan = patch.morningPlan;
        if (typeof patch.eodReview === 'string') allowed.eodReview = patch.eodReview;
        if (typeof patch.lessons === 'string') allowed.lessons = patch.lessons;
        if (patch.disciplineRating !== undefined) allowed.disciplineRating = patch.disciplineRating;
        if (patch.checklistChecks && typeof patch.checklistChecks === 'object') {
          allowed.checklistChecks = {
            ...(draftRef.current.checklistChecks || {}),
            ...patch.checklistChecks,
          };
        }
        patchDraft(allowed);
        return { ok: true, summary: `Updated notebook draft for ${selectedDate}` };
      },
      save: async () => {
        await handleSave();
        return { ok: true, summary: `Saved notebook entry for ${selectedDate}` };
      },
    },
  });

  const handleDeleteChecklistRule = useCallback(
    (id) => {
      const target = (checklistQuery.data || []).find((i) => i.id === id);
      const key = `checklist:${id}`;
      pendingDeletes.schedule({
        key,
        commit: () => deleteRule.mutateAsync(id),
        keepaliveRequest: {
          path: `/api/notebook/checklist/${encodeURIComponent(id)}`,
          options: { method: 'DELETE' },
        },
        onError: (err) => toast.error(err?.message || 'Unable to delete checklist rule.'),
      });
      showUndoToast({
        message: 'Checklist rule deleted',
        description: target?.text || undefined,
        onUndo: () => pendingDeletes.cancel(key),
      });
    },
    [checklistQuery.data, deleteRule]
  );

  const handleResetChecklistDefaults = useCallback(async () => {
    const previousItems = visibleChecklistItems.map(({ text, category, isActive }) => ({
      text,
      category,
      isActive,
    }));
    for (const item of checklistQuery.data || []) {
      pendingDeletes.cancel(`checklist:${item.id}`);
    }
    const nextDefaults = await resetRules.mutateAsync();
    showUndoToast({
      message: 'Checklist reset to defaults',
      onErrorMessage: 'Could not restore previous checklist rules',
      onUndo: async () => {
        const currentIds = (nextDefaults || []).map((i) => i.id);
        await Promise.all(currentIds.map((rid) => deleteChecklistItem(rid)));
        for (const prev of previousItems) {
          await createChecklistItem(prev);
        }
        await qc.invalidateQueries({ queryKey: notebookKeys.all });
      },
    });
  }, [visibleChecklistItems, checklistQuery.data, resetRules, qc]);

  const isChecklistMutating =
    createRule.isPending ||
    updateRule.isPending ||
    deleteRule.isPending ||
    reorderRules.isPending ||
    resetRules.isPending;

  const editingAccount = useMemo(
    () => (accountsQuery.data || []).find((a) => a.id === editingTrade?.accountId) || null,
    [accountsQuery.data, editingTrade]
  );

  const normalizedEditTrade = useMemo(() => {
    if (!editingTrade) return null;
    return {
      ...editingTrade,
      dir: editingTrade.direction || editingTrade.dir || 'Long',
      entry: editingTrade.entryTime || editingTrade.entry || '',
      exit: editingTrade.exitTime || editingTrade.exit || '',
    };
  }, [editingTrade]);

  return (
    <div className="nb-root">
      <div className="nb-mode-row">
        <div className="nb-seg" role="tablist" aria-label="Notebook mode">
          <button
            type="button"
            role="tab"
            aria-selected={viewParam === 'daily'}
            className={`nb-seg-btn${viewParam === 'daily' ? ' is-active' : ''}`}
            onClick={() => setViewMode('daily')}
          >
            Daily Plan &amp; Review
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewParam === 'reviews'}
            className={`nb-seg-btn${viewParam === 'reviews' ? ' is-active' : ''}`}
            onClick={() => setViewMode('reviews')}
          >
            Weekly &amp; Monthly Reviews
          </button>
        </div>
      </div>

      {viewParam === 'reviews' ? (
        <PeriodicReviewPanel
          accounts={accountsQuery.data || []}
          initialPeriodType={paramPeriodType}
          initialPeriodKey={paramPeriodKey}
        />
      ) : (
        <>
          <div className="nb-bar">
        <div className="nb-date-nav">
          <button
            type="button"
            className="nb-nav-btn is-icon"
            onClick={() => selectDate(shiftIsoDate(selectedDate, -1))}
            aria-label="Previous day"
          >
            <ChevronLeft size={15} />
          </button>

          <input
            type="date"
            className="nb-date-input"
            value={selectedDate}
            onChange={(e) => selectDate(e.target.value)}
            aria-label="Select notebook date"
          />

          <button
            type="button"
            className={`nb-nav-btn${selectedDate === today ? ' is-active' : ''}`}
            onClick={() => selectDate(today)}
          >
            Today
          </button>

          <button
            type="button"
            className="nb-nav-btn is-icon"
            onClick={() => selectDate(shiftIsoDate(selectedDate, 1))}
            aria-label="Next day"
          >
            <ChevronRight size={15} />
          </button>

          <span className="nb-date-label">{longDate(selectedDate)}</span>
        </div>

        <div className="nb-bar-right">
          <div className="nb-day-metrics">
            <div className="nb-metric">
              <span className="nb-metric-k">Day P&amp;L</span>
              <span
                className="nb-metric-v"
                style={{
                  color:
                    daySummary.count > 0 ? toneColor(daySummary.net) : 'var(--nb-ink-3)',
                }}
              >
                {daySummary.count > 0 ? fmtMoney(daySummary.net) : '—'}
              </span>
            </div>

            <div className="nb-metric">
              <span className="nb-metric-k">Trades</span>
              <span className="nb-metric-v">{daySummary.count}</span>
            </div>

            <div className="nb-metric">
              <span className="nb-metric-k">Win Rate</span>
              <span className="nb-metric-v">
                {daySummary.winRate != null ? fmtPct(daySummary.winRate, 0) : '—'}
              </span>
            </div>
          </div>

          <div className="nb-save-wrap">
            {saveError ? (
              <span className="nb-save-state is-error">{saveError}</span>
            ) : upsertMutation.isPending ? (
              <span className="nb-save-state">Auto-saving...</span>
            ) : dirty ? (
              <span className="nb-save-state is-dirty">Unsaved · auto-saving</span>
            ) : justSaved ? (
              <span
                className="nb-save-state"
                style={{
                  color: 'var(--nb-win)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Check size={12} />
                <span>Saved</span>
              </span>
            ) : (
              <span className="nb-save-state">Auto-save on · Ctrl+S</span>
            )}

            <button
              type="button"
              className="nb-save-btn"
              onClick={() => handleSave()}
              disabled={upsertMutation.isPending || (!dirty && !saveError)}
            >
              <Save size={13} />
              <span>{saveError ? 'Retry Save' : 'Save Entry'}</span>
            </button>
          </div>
        </div>
      </div>

      {entryQuery.isError && (
        <div className="nb-card nb-error-banner">
          <span>
            {entryQuery.error?.message ||
              `Failed to load saved notebook data for ${selectedDate}.`}
          </span>
          <button
            type="button"
            className="nb-ghost-btn"
            onClick={() => entryQuery.refetch()}
          >
            <RefreshCw size={12} />
            <span>Retry</span>
          </button>
        </div>
      )}

      <div className="nb-grid">
        <aside className="nb-rail">
          <NotebookCalendarCard
            month={calendarMonth}
            selectedDate={selectedDate}
            today={today}
            pnlByDate={monthQuery.data?.pnlByDate || {}}
            notebookEntries={monthQuery.data?.entries || {}}
            onSelectDate={selectDate}
            onChangeMonth={setCalendarMonth}
          />

          <DayNewsCard date={selectedDate} />
        </aside>

        <div className="nb-main">
          {entryQuery.isLoading ? (
            <div className="nb-card">
              <div className="nb-state-msg">Loading notebook for {selectedDate}...</div>
            </div>
          ) : (
            <>
              <MorningPlanCard
                bias={draft.bias}
                watchlist={draft.watchlist}
                keyLevels={draft.keyLevels}
                morningPlan={draft.morningPlan}
                onChange={patchDraft}
              />

              <PreTradeChecklistCard
                items={visibleChecklistItems}
                isLoading={checklistQuery.isLoading}
                isError={checklistQuery.isError}
                errorMessage={checklistQuery.error?.message}
                onRetry={() => checklistQuery.refetch()}
                checks={draft.checklistChecks}
                onToggleCheck={handleToggleCheck}
                onCreateItem={(payload) => createRule.mutateAsync(payload)}
                onUpdateItem={(args) => updateRule.mutateAsync(args)}
                onDeleteItem={handleDeleteChecklistRule}
                onReorderItems={(ids) => reorderRules.mutateAsync(ids)}
                onResetDefaults={handleResetChecklistDefaults}
                isMutating={isChecklistMutating}
              />

              <DayReviewCard
                date={selectedDate}
                dayTrades={dayTrades}
                scope={scope}
                onScopeChange={setScope}
                accounts={accountsQuery.data || []}
                avgTradeScore={entryQuery.data?.avgTradeScore ?? null}
                userTagMap={userTagMap}
                onSelectTrade={setReviewingTrade}
                eodReview={draft.eodReview}
                lessons={draft.lessons}
                disciplineRating={draft.disciplineRating}
                onChange={patchDraft}
              />
            </>
          )}
        </div>
      </div>

      <TradeReviewDrawer
        isOpen={!!reviewingTrade}
        trade={reviewingTrade}
        user={user}
        onClose={() => setReviewingTrade(null)}
        onOpenFullEdit={(t) => setEditingTrade(t)}
      />

      {editingTrade && editingAccount && (
        <AddTradeModal
          isOpen={!!editingTrade}
          account={editingAccount}
          trade={normalizedEditTrade}
          onClose={() => setEditingTrade(null)}
        />
      )}
        </>
      )}
    </div>
  );
}
