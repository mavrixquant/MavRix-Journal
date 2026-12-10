import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Save, Check, RefreshCw } from 'lucide-react';
import { usePageHeader } from '@/app/layout/PageHeaderProvider';
import { useSettings } from '@/app/layout/Settings/SettingsProvider';
import {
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
import { fmtMoney, fmtPct, longDate, toneColor } from '@/features/dashboard/components/viz/format';
import { dayKey } from '@/shared/format/datetime';
import NotebookCalendarCard from './components/NotebookCalendarCard';
import DayNewsCard from './components/DayNewsCard';
import MorningPlanCard from './components/MorningPlanCard';
import PreTradeChecklistCard from './components/PreTradeChecklistCard';
import DayReviewCard from './components/DayReviewCard';
import './notebookStyles.css';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  const { settings } = useSettings();
  const tz = settings?.preferences?.timezone || 'auto';
  const today = useMemo(() => dayKey(new Date().toISOString(), tz), [tz]);

  const rawDate = searchParams.get('date');
  const selectedDate = ISO_DATE_RE.test(rawDate || '') ? rawDate : today;

  const [calendarMonth, setCalendarMonth] = useState(() => selectedDate.slice(0, 7));

  useEffect(() => {
    setCalendarMonth(selectedDate.slice(0, 7));
  }, [selectedDate]);

  usePageHeader({
    title: 'Daily Notebook',
    subtitle: 'Account-independent morning plan, high-impact news, and pre-trade checklist',
  });

  const entryQuery = useNotebookEntry(selectedDate);
  const monthQuery = useNotebookMonth(calendarMonth);
  const checklistQuery = useChecklistItems();

  const upsertMutation = useUpsertNotebookEntry();
  const createRule = useCreateChecklistItem();
  const updateRule = useUpdateChecklistItem();
  const deleteRule = useDeleteChecklistItem();
  const reorderRules = useReorderChecklistItems();
  const resetRules = useResetChecklistDefaults();

  const [draft, setDraft] = useState(emptyDraft);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [justSaved, setJustSaved] = useState(false);

  const hydratedDateRef = useRef(null);
  const draftRef = useRef(draft);
  const saveSeqRef = useRef(0);
  const activeSaveCountRef = useRef(0);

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

  const selectDate = useCallback(
    (nextDate) => {
      if (!ISO_DATE_RE.test(nextDate)) return;
      setSearchParams({ date: nextDate }, { replace: false });
    },
    [setSearchParams]
  );

  const patchDraft = useCallback((patch) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      draftRef.current = next;
      return next;
    });
    setDirty(true);
    setJustSaved(false);
    setSaveError('');
  }, []);

  const handleSave = useCallback(
    async (overrideDraft) => {
      const source = overrideDraft || draftRef.current;
      const targetDate = selectedDate;
      const seq = ++saveSeqRef.current;
      activeSaveCountRef.current += 1;
      setSaveError('');
      try {
        const payload = normalizePayload(source);
        await upsertMutation.mutateAsync({ date: targetDate, data: payload });
        if (seq === saveSeqRef.current) {
          setDirty(false);
          setJustSaved(true);
        }
      } catch (err) {
        if (seq === saveSeqRef.current) {
          setSaveError(err?.message || 'Save failed');
        }
      } finally {
        activeSaveCountRef.current = Math.max(0, activeSaveCountRef.current - 1);
      }
    },
    [selectedDate, upsertMutation]
  );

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
      setSaveError('');
      handleSave(nextDraft);
    },
    [handleSave]
  );

  const dayTrades = useMemo(
    () => entryQuery.data?.dayTrades || [],
    [entryQuery.data?.dayTrades]
  );

  const daySummary = useMemo(() => {
    const count = dayTrades.length;
    const net = dayTrades.reduce((sum, t) => sum + (Number(t.netPnl) || 0), 0);
    const wins = dayTrades.filter((t) => t.result === 'win').length;
    const winRate = count > 0 ? (wins / count) * 100 : null;
    return { count, net, winRate };
  }, [dayTrades]);

  const isChecklistMutating =
    createRule.isPending ||
    updateRule.isPending ||
    deleteRule.isPending ||
    reorderRules.isPending ||
    resetRules.isPending;

  return (
    <div className="nb-root">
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
              <span className="nb-save-state">Saving...</span>
            ) : dirty ? (
              <span className="nb-save-state is-dirty">Unsaved changes</span>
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
              <span className="nb-save-state">Ctrl+S to save</span>
            )}

            <button
              type="button"
              className="nb-save-btn"
              onClick={() => handleSave()}
              disabled={upsertMutation.isPending || (!dirty && !saveError)}
            >
              <Save size={13} />
              <span>Save Entry</span>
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
                items={checklistQuery.data || []}
                isLoading={checklistQuery.isLoading}
                isError={checklistQuery.isError}
                errorMessage={checklistQuery.error?.message}
                onRetry={() => checklistQuery.refetch()}
                checks={draft.checklistChecks}
                onToggleCheck={handleToggleCheck}
                onCreateItem={(payload) => createRule.mutateAsync(payload)}
                onUpdateItem={(args) => updateRule.mutateAsync(args)}
                onDeleteItem={(id) => deleteRule.mutateAsync(id)}
                onReorderItems={(ids) => reorderRules.mutateAsync(ids)}
                onResetDefaults={() => resetRules.mutateAsync()}
                isMutating={isChecklistMutating}
              />

              <DayReviewCard
                date={selectedDate}
                dayTrades={dayTrades}
                eodReview={draft.eodReview}
                lessons={draft.lessons}
                disciplineRating={draft.disciplineRating}
                onChange={patchDraft}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
