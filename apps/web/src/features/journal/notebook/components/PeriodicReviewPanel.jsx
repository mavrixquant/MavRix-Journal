import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Check,
  Save,
  Award,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PORTFOLIO_ALL_LIVE_ID,
  PORTFOLIO_ALL_DEMO_ID,
  getBehaviorTagMeta,
} from '@mavrix/shared';
import {
  usePeriodicReview,
  usePeriodicReviewsList,
  useUpsertPeriodicReview,
} from '@/shared/api/proFeatures';
import { fmtMoney, fmtPct, toneColor } from '@/features/dashboard/components/viz/format';

const GRADES = ['A+', 'A', 'B', 'C', 'D'];

export function getIsoWeekKey(date = new Date()) {
  const dt = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt - yearStart) / 86_400_000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getMonthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function shiftIsoWeek(weekKey, delta) {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey);
  if (!match) return getIsoWeekKey();
  const year = Number(match[1]);
  const week = Number(match[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Dow = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4.getTime() - (jan4Dow - 1) * 86_400_000);
  const target = new Date(week1Monday.getTime() + (week - 1 + delta) * 7 * 86_400_000);
  const y = target.getUTCFullYear();
  const m = target.getUTCMonth();
  const d = target.getUTCDate();
  return getIsoWeekKey(new Date(y, m, d));
}

function shiftMonthKey(monthKey, delta) {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return getMonthKey();
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
}

function makeActionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 10);
  }
  return `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export default function PeriodicReviewPanel({
  accounts = [],
  initialPeriodType,
  initialPeriodKey,
}) {
  const [periodType, setPeriodType] = useState(
    initialPeriodType === 'monthly' ? 'monthly' : 'weekly'
  );
  const [periodKey, setPeriodKey] = useState(() => {
    if (initialPeriodType === 'monthly' && /^\d{4}-\d{2}$/.test(initialPeriodKey || '')) {
      return initialPeriodKey;
    }
    if (/^\d{4}-W\d{2}$/.test(initialPeriodKey || '')) {
      return initialPeriodKey;
    }
    return initialPeriodType === 'monthly' ? getMonthKey() : getIsoWeekKey();
  });
  const [accountId, setAccountId] = useState('');

  useEffect(() => {
    if (initialPeriodType === 'monthly' || initialPeriodType === 'weekly') {
      setPeriodType(initialPeriodType);
      if (initialPeriodType === 'monthly' && /^\d{4}-\d{2}$/.test(initialPeriodKey || '')) {
        setPeriodKey(initialPeriodKey);
      } else if (initialPeriodType === 'weekly' && /^\d{4}-W\d{2}$/.test(initialPeriodKey || '')) {
        setPeriodKey(initialPeriodKey);
      }
    }
  }, [initialPeriodType, initialPeriodKey]);

  const reviewQuery = usePeriodicReview({ periodType, periodKey, accountId: accountId || undefined });
  const historyQuery = usePeriodicReviewsList(periodType);
  const saveMut = useUpsertPeriodicReview();

  const [draft, setDraft] = useState({
    summary: '',
    winsHighlights: '',
    mistakesToFix: '',
    processGrade: '',
    actionItems: [],
  });
  const [dirty, setDirty] = useState(false);
  const [newActionText, setNewActionText] = useState('');

  const hydratedKeyRef = `${periodType}:${periodKey}:${reviewQuery.data?.review?.updatedAt || 'new'}`;
  useEffect(() => {
    const rev = reviewQuery.data?.review;
    if (!rev) return;
    setDraft({
      summary: rev.summary || '',
      winsHighlights: rev.winsHighlights || '',
      mistakesToFix: rev.mistakesToFix || '',
      processGrade: rev.processGrade || '',
      actionItems: Array.isArray(rev.actionItems) ? rev.actionItems : [],
    });
    setDirty(false);
  }, [hydratedKeyRef, reviewQuery.data?.review]);

  const switchType = (nextType) => {
    if (nextType === periodType) return;
    setPeriodType(nextType);
    setPeriodKey(nextType === 'monthly' ? getMonthKey() : getIsoWeekKey());
  };

  const stepPeriod = (delta) => {
    setPeriodKey((prev) =>
      periodType === 'monthly' ? shiftMonthKey(prev, delta) : shiftIsoWeek(prev, delta)
    );
  };

  const resetCurrentPeriod = () => {
    setPeriodKey(periodType === 'monthly' ? getMonthKey() : getIsoWeekKey());
  };

  const patch = (fields) => {
    setDraft((prev) => ({ ...prev, ...fields }));
    setDirty(true);
  };

  const handleAddAction = (e) => {
    e.preventDefault();
    const text = newActionText.trim().slice(0, 240);
    if (!text) return;
    if (draft.actionItems.length >= 30) {
      toast.error('Maximum 30 action items per review');
      return;
    }
    patch({
      actionItems: [...draft.actionItems, { id: makeActionId(), text, done: false }],
    });
    setNewActionText('');
  };

  const toggleAction = (id) => {
    patch({
      actionItems: draft.actionItems.map((it) =>
        it.id === id ? { ...it, done: !it.done } : it
      ),
    });
  };

  const removeAction = (id) => {
    patch({
      actionItems: draft.actionItems.filter((it) => it.id !== id),
    });
  };

  const handleSave = async () => {
    try {
      await saveMut.mutateAsync({
        periodType,
        periodKey,
        accountId: accountId || null,
        summary: draft.summary,
        winsHighlights: draft.winsHighlights,
        mistakesToFix: draft.mistakesToFix,
        actionItems: draft.actionItems,
        processGrade: draft.processGrade,
      });
      setDirty(false);
      toast.success(`${periodType === 'monthly' ? 'Monthly' : 'Weekly'} review saved`);
    } catch (err) {
      toast.error(err?.message || 'Could not save review');
    }
  };

  const liveDemoAccounts = useMemo(
    () => accounts.filter((a) => a.type === 'Live' || a.type === 'Demo'),
    [accounts]
  );

  const stats = reviewQuery.data?.stats || {
    fromDate: '',
    toDate: '',
    tradeCount: 0,
    wins: 0,
    losses: 0,
    winRate: 0,
    profitFactor: 0,
    netPnl: 0,
    avgExecutionScore: null,
    bestDay: null,
    worstDay: null,
    topSymbols: [],
    topTags: [],
  };

  const savedHistory = historyQuery.data || [];

  return (
    <div className="nb-rev-root">
      <div className="nb-bar">
        <div className="nb-date-nav">
          <div className="nb-seg" role="group" aria-label="Review cadence">
            <button
              type="button"
              className={`nb-seg-btn${periodType === 'weekly' ? ' is-active' : ''}`}
              onClick={() => switchType('weekly')}
            >
              Weekly
            </button>
            <button
              type="button"
              className={`nb-seg-btn${periodType === 'monthly' ? ' is-active' : ''}`}
              onClick={() => switchType('monthly')}
            >
              Monthly
            </button>
          </div>

          <button
            type="button"
            className="nb-nav-btn is-icon"
            onClick={() => stepPeriod(-1)}
            aria-label="Previous period"
          >
            <ChevronLeft size={15} />
          </button>

          {periodType === 'monthly' ? (
            <input
              type="month"
              className="nb-date-input"
              value={periodKey}
              onChange={(e) => /^\d{4}-\d{2}$/.test(e.target.value) && setPeriodKey(e.target.value)}
              aria-label="Select month"
            />
          ) : (
            <span className="nb-period-pill">{periodKey}</span>
          )}

          <button
            type="button"
            className="nb-nav-btn"
            onClick={resetCurrentPeriod}
          >
            Current
          </button>

          <button
            type="button"
            className="nb-nav-btn is-icon"
            onClick={() => stepPeriod(1)}
            aria-label="Next period"
          >
            <ChevronRight size={15} />
          </button>

          {stats.fromDate && (
            <span className="nb-card-sub">
              {stats.fromDate} → {stats.toDate}
            </span>
          )}
        </div>

        <div className="nb-bar-right">
          <select
            className="nb-scope-select"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            aria-label="Scope trades for review scorecard"
          >
            <option value="">All Live &amp; Demo</option>
            <option value={PORTFOLIO_ALL_LIVE_ID}>Portfolio: All Live</option>
            <option value={PORTFOLIO_ALL_DEMO_ID}>Portfolio: All Demo</option>
            {liveDemoAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.type})
              </option>
            ))}
          </select>

          <div className="nb-save-wrap">
            {dirty && <span className="nb-save-state is-dirty">Unsaved changes</span>}
            <button
              type="button"
              className="nb-save-btn"
              onClick={handleSave}
              disabled={saveMut.isPending}
            >
              <Save size={13} />
              <span>{saveMut.isPending ? 'Saving…' : 'Save Review'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="nb-grid">
        <aside className="nb-rail">
          <section className="nb-card" aria-label="Auto Scorecard">
            <div className="nb-card-head">
              <div className="nb-card-title-group">
                <h2 className="nb-card-title">Period Scorecard</h2>
                <span className="nb-card-sub">{stats.tradeCount} trades</span>
              </div>
              <TrendingUp size={14} style={{ color: 'var(--accent)' }} />
            </div>
            <div className="nb-card-body">
              <div className="nb-rev-kpis">
                <div className="nb-rev-kpi">
                  <span className="nb-metric-k">Net P&amp;L</span>
                  <span className="nb-rev-kpi-val" style={{ color: toneColor(stats.netPnl) }}>
                    {fmtMoney(stats.netPnl)}
                  </span>
                </div>
                <div className="nb-rev-kpi">
                  <span className="nb-metric-k">Win Rate</span>
                  <span className="nb-rev-kpi-val">{fmtPct(stats.winRate, 1)}</span>
                  <span className="nb-card-sub">{stats.wins}W / {stats.losses}L</span>
                </div>
                <div className="nb-rev-kpi">
                  <span className="nb-metric-k">Profit Factor</span>
                  <span className="nb-rev-kpi-val">
                    {stats.profitFactor >= 99 ? '∞' : Number(stats.profitFactor || 0).toFixed(2)}
                  </span>
                </div>
                <div className="nb-rev-kpi">
                  <span className="nb-metric-k">Avg Exec Score</span>
                  <span className="nb-rev-kpi-val">
                    {stats.avgExecutionScore != null ? `${stats.avgExecutionScore}/5` : '—'}
                  </span>
                </div>
              </div>

              {(stats.bestDay || stats.worstDay) && (
                <div className="nb-rev-days">
                  {stats.bestDay && (
                    <div className="nb-rev-day-row">
                      <span className="nb-label">Best Day</span>
                      <span style={{ color: 'var(--nb-win)', fontFamily: 'var(--nb-mono)', fontSize: 12, fontWeight: 700 }}>
                        {stats.bestDay.date} · {fmtMoney(stats.bestDay.pnl)}
                      </span>
                    </div>
                  )}
                  {stats.worstDay && (
                    <div className="nb-rev-day-row">
                      <span className="nb-label">Worst Day</span>
                      <span style={{ color: 'var(--nb-loss)', fontFamily: 'var(--nb-mono)', fontSize: 12, fontWeight: 700 }}>
                        {stats.worstDay.date} · {fmtMoney(stats.worstDay.pnl)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {stats.topSymbols?.length > 0 && (
                <div className="nb-field-group">
                  <span className="nb-label">Top Symbols</span>
                  <div className="nb-rev-chips">
                    {stats.topSymbols.map((s) => (
                      <span key={s.symbol} className="nb-symbol-chip">
                        <span>{s.symbol}</span>
                        <span style={{ color: toneColor(s.netPnl), fontSize: 10.5 }}>
                          {fmtMoney(s.netPnl)}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {stats.topTags?.length > 0 && (
                <div className="nb-field-group">
                  <span className="nb-label">Frequent Habits / Mistakes</span>
                  <div className="nb-rev-chips">
                    {stats.topTags.map((t) => {
                      const meta = getBehaviorTagMeta(t.tag);
                      return (
                        <span key={t.tag} className="nb-symbol-chip">
                          <span>{meta?.label || t.tag}</span>
                          <span style={{ color: 'var(--nb-ink-3)', fontSize: 10.5 }}>×{t.count}</span>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="nb-card" aria-label="Saved Reviews">
            <div className="nb-card-head">
              <div className="nb-card-title-group">
                <h2 className="nb-card-title">Past Reviews</h2>
                <span className="nb-card-sub">{savedHistory.length}</span>
              </div>
              <Award size={14} style={{ color: 'var(--accent)' }} />
            </div>
            <div className="nb-card-body">
              {savedHistory.length === 0 ? (
                <div className="nb-state-msg" style={{ padding: '10px 4px' }}>
                  No saved {periodType} reviews yet.
                </div>
              ) : (
                <div className="nb-rev-history">
                  {savedHistory.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`nb-rev-hist-item${item.periodKey === periodKey ? ' is-active' : ''}`}
                      onClick={() => setPeriodKey(item.periodKey)}
                    >
                      <span className="nb-rev-hist-key">{item.periodKey}</span>
                      <span className="nb-rev-hist-right">
                        {item.processGrade && (
                          <span className="nb-grade-badge">{item.processGrade}</span>
                        )}
                        {item.statsSnapshot?.netPnl != null && (
                          <span style={{ color: toneColor(item.statsSnapshot.netPnl), fontSize: 11.5 }}>
                            {fmtMoney(item.statsSnapshot.netPnl)}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        </aside>

        <div className="nb-main">
          <section className="nb-card" aria-label="Review Reflection">
            <div className="nb-card-head">
              <div className="nb-card-title-group">
                <h2 className="nb-card-title">
                  {periodType === 'monthly' ? 'Monthly Performance Review' : 'Weekly Performance Review'}
                </h2>
                <span className="nb-card-sub">{periodKey}</span>
              </div>
              <div className="nb-rating-row" role="group" aria-label="Process grade">
                <span className="nb-label" style={{ marginRight: 6 }}>Process Grade</span>
                {GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    className={`nb-rating-btn${draft.processGrade === g ? ' is-active' : ''}`}
                    onClick={() => patch({ processGrade: draft.processGrade === g ? '' : g })}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="nb-card-body">
              <div className="nb-field-group">
                <label className="nb-label" htmlFor="rev-summary">
                  Executive Summary &amp; Market Regime Notes
                </label>
                <textarea
                  id="rev-summary"
                  className="nb-textarea"
                  rows={4}
                  placeholder="How did market conditions evolve? Did your sizing and playbook selection match the regime?"
                  value={draft.summary}
                  onChange={(e) => patch({ summary: e.target.value })}
                />
              </div>

              <div className="nb-review-grid">
                <div className="nb-field-group">
                  <label className="nb-label" htmlFor="rev-wins">
                    Edge &amp; Execution Highlights
                  </label>
                  <textarea
                    id="rev-wins"
                    className="nb-textarea"
                    rows={5}
                    placeholder="Best A+ setups executed cleanly, patience moments, winners let run..."
                    value={draft.winsHighlights}
                    onChange={(e) => patch({ winsHighlights: e.target.value })}
                  />
                </div>

                <div className="nb-field-group">
                  <label className="nb-label" htmlFor="rev-mistakes">
                    Mistakes &amp; Behavioral Leaks to Fix
                  </label>
                  <textarea
                    id="rev-mistakes"
                    className="nb-textarea"
                    rows={5}
                    placeholder="Overtrading after losses, moving stops, FOMO entries, breaking daily cap..."
                    value={draft.mistakesToFix}
                    onChange={(e) => patch({ mistakesToFix: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </section>

          <section className="nb-card" aria-label="Action Items">
            <div className="nb-card-head">
              <div className="nb-card-title-group">
                <h2 className="nb-card-title">Next-Period Action Items</h2>
                <span className="nb-card-sub">
                  {draft.actionItems.filter((a) => a.done).length}/{draft.actionItems.length} completed
                </span>
              </div>
            </div>

            <div className="nb-card-body">
              {draft.actionItems.length > 0 && (
                <div className="nb-check-list">
                  {draft.actionItems.map((item) => (
                    <div
                      key={item.id}
                      className={`nb-check-row${item.done ? ' is-checked' : ''}`}
                    >
                      <button
                        type="button"
                        className="nb-check-toggle"
                        onClick={() => toggleAction(item.id)}
                      >
                        <span className={`nb-check-box${item.done ? ' is-checked' : ''}`}>
                          {item.done && <Check size={12} strokeWidth={3} />}
                        </span>
                        <span
                          className="nb-check-text"
                          style={item.done ? { textDecoration: 'line-through' } : undefined}
                        >
                          {item.text}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="nb-icon-btn is-danger"
                        onClick={() => removeAction(item.id)}
                        aria-label="Remove action item"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <form className="nb-watchlist-form" onSubmit={handleAddAction}>
                <input
                  type="text"
                  className="nb-input"
                  maxLength={240}
                  placeholder="Add a concrete rule adjustment or focus drill for next period…"
                  value={newActionText}
                  onChange={(e) => setNewActionText(e.target.value)}
                />
                <button type="submit" className="nb-ghost-btn" style={{ height: 35, padding: '0 14px' }}>
                  <Plus size={13} /> Add Item
                </button>
              </form>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
